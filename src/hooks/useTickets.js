/**
 * Receipt list state, plus the offline outbox.
 *
 * Saving goes through here so there is one place that decides between "send it
 * now" and "queue it": both the camera flow and the bulk importer get offline
 * support without repeating the logic.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import ticketService, { TICKET_PAGE_SIZE } from '../services/ticketService';
import * as outbox from '../offline/outbox';
import { useOnlineStatus } from './useOnlineStatus';
import { logger } from '../lib/logger';

export function useTickets(userId, { onQueued, onFlushed } = {}) {
  const [tickets, setTickets] = useState([]);
  const [pending, setPending] = useState([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);

  const online = useOnlineStatus();
  // Keep the newest callbacks without making the flush effect re-run.
  const callbacks = useRef({ onQueued, onFlushed });
  callbacks.current = { onQueued, onFlushed };

  const loadPending = useCallback(async () => {
    if (!userId) return;
    try {
      setPending(await outbox.listPending(userId));
    } catch (error) {
      logger.warn('Could not read the offline queue', error);
    }
  }, [userId]);

  const load = useCallback(
    async (nextPage = 0, { append = false } = {}) => {
      if (!userId) return;
      setLoading(true);

      const result = await ticketService.getUserTickets({ page: nextPage });
      if (result.success) {
        const withUrls = await ticketService.withSignedUrls(result.tickets);
        setTickets((current) => (append ? [...current, ...withUrls] : withUrls));
        setTotal(result.total);
        setHasMore(result.hasMore);
        setPage(nextPage);
      }

      setLoading(false);
    },
    [userId]
  );

  const loadMore = useCallback(() => {
    if (hasMore && !loading) void load(page + 1, { append: true });
  }, [hasMore, loading, page, load]);

  const refresh = useCallback(async () => {
    await Promise.all([load(0), loadPending()]);
  }, [load, loadPending]);

  useEffect(() => {
    if (userId) void refresh();
  }, [userId, refresh]);

  /**
   * Send a queued receipt, or queue it if that fails.
   * @returns {Promise<{ status: 'saved'|'queued'|'failed', error?: string }>}
   */
  const saveTicket = useCallback(
    async (input) => {
      if (!userId) return { status: 'failed', error: 'Not signed in' };

      const id = input.id ?? crypto.randomUUID();

      if (!online) {
        await outbox.enqueue({ ...input, id, userId });
        await loadPending();
        callbacks.current.onQueued?.();
        return { status: 'queued' };
      }

      const result = await ticketService.createTicket({ ...input, id });

      if (result.success) return { status: 'saved', ticket: result.ticket };

      // A network failure is worth retrying later; a rejected value is not.
      if (/cannot reach the server/i.test(result.error ?? '')) {
        await outbox.enqueue({ ...input, id, userId });
        await loadPending();
        callbacks.current.onQueued?.();
        return { status: 'queued' };
      }

      return { status: 'failed', error: result.error };
    },
    [userId, online, loadPending]
  );

  // Drain the queue whenever the connection comes back.
  useEffect(() => {
    if (!userId || !online) return undefined;

    let cancelled = false;

    const run = async () => {
      const queued = await outbox.listPending(userId);
      if (queued.length === 0 || cancelled) return;

      const result = await outbox.flush(userId, (ticket) =>
        ticketService.createTicket(ticket)
      );
      if (cancelled) return;

      await loadPending();
      if (result.sent > 0) {
        await load(0);
        callbacks.current.onFlushed?.(result);
      } else if (result.dropped > 0) {
        callbacks.current.onFlushed?.(result);
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [userId, online, load, loadPending]);

  return {
    tickets,
    pendingUploads: pending,
    total,
    hasMore,
    loading,
    pageSize: TICKET_PAGE_SIZE,
    load,
    loadMore,
    refresh,
    saveTicket,
    online,
  };
}
