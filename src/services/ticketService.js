/**
 * Receipts.
 *
 * Every method returns `{ success, ... }` rather than throwing, because most
 * call sites want to show a message rather than unwind.
 *
 * The `.eq('user_id', ...)` filters here are for correctness and index use, not
 * security — RLS is what actually prevents reading someone else's receipts.
 */
import supabase, {
  TABLES,
  STORAGE_BUCKETS,
  SIGNED_URL_TTL_SECONDS,
} from '../lib/supabase';
import { toTicket } from '../lib/mappers';
import { logger, toUserMessage } from '../lib/logger';

const TICKET_COLUMNS =
  'id, user_id, date, cost_cents, image_path, ocr_text, confidence, ' +
  'needs_review, is_finalized, created_at, updated_at';

export const TICKET_PAGE_SIZE = 50;

class TicketService {
  async #requireUserId() {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.user) throw new Error('Not signed in');
    return session.user.id;
  }

  /**
   * A page of the signed-in user's receipts, newest first.
   *
   * The old version fetched every receipt the user had ever created on each
   * render of the list.
   *
   * @param {{ page?: number, pageSize?: number, pendingOnly?: boolean }} options
   */
  async getUserTickets({ page = 0, pageSize = TICKET_PAGE_SIZE, pendingOnly = false } = {}) {
    try {
      const userId = await this.#requireUserId();
      const from = page * pageSize;

      let query = supabase
        .from(TABLES.TICKETS)
        .select(TICKET_COLUMNS, { count: 'exact' })
        .eq('user_id', userId)
        .order('date', { ascending: false })
        .order('created_at', { ascending: false })
        .range(from, from + pageSize - 1);

      if (pendingOnly) query = query.eq('is_finalized', false);

      const { data, error, count } = await query;
      if (error) throw error;

      return {
        success: true,
        tickets: (data ?? []).map(toTicket),
        total: count ?? 0,
        hasMore: from + (data?.length ?? 0) < (count ?? 0),
      };
    } catch (error) {
      logger.error('Could not load receipts', error);
      return { success: false, error: toUserMessage(error), tickets: [], total: 0 };
    }
  }

  /** Every pending receipt, paged through. Used by the reimbursement screen. */
  async getAllPendingTickets() {
    try {
      const userId = await this.#requireUserId();
      const all = [];

      for (let page = 0; page < 100; page++) {
        const from = page * 1000;
        const { data, error } = await supabase
          .from(TABLES.TICKETS)
          .select(TICKET_COLUMNS)
          .eq('user_id', userId)
          .eq('is_finalized', false)
          .order('date', { ascending: true })
          .range(from, from + 999);

        if (error) throw error;
        all.push(...(data ?? []).map(toTicket));
        if (!data || data.length < 1000) break;
      }

      return { success: true, tickets: all };
    } catch (error) {
      logger.error('Could not load pending receipts', error);
      return { success: false, error: toUserMessage(error), tickets: [] };
    }
  }

  /**
   * Attach short-lived signed URLs to a list of tickets.
   *
   * Buckets are private now, so there is no permanent URL to store. Signing is
   * batched — one request per bucket rather than one per image.
   *
   * @param {Array<object>} tickets
   */
  async withSignedUrls(tickets) {
    const paths = tickets.map((t) => t.imagePath).filter(Boolean);
    if (paths.length === 0) return tickets;

    try {
      const { data, error } = await supabase.storage
        .from(STORAGE_BUCKETS.TICKET_IMAGES)
        .createSignedUrls(paths, SIGNED_URL_TTL_SECONDS);

      if (error) throw error;

      const urlByPath = new Map(
        (data ?? [])
          .filter((entry) => entry.signedUrl && !entry.error)
          .map((entry) => [entry.path, entry.signedUrl])
      );

      return tickets.map((ticket) => ({
        ...ticket,
        imageUrl: ticket.imagePath ? (urlByPath.get(ticket.imagePath) ?? null) : null,
      }));
    } catch (error) {
      // A missing thumbnail is not worth failing the whole list over.
      logger.warn('Could not sign image URLs', error);
      return tickets;
    }
  }

  /** A signed URL for one image, e.g. to open it full size. */
  async getSignedImageUrl(imagePath) {
    if (!imagePath) return null;
    const { data, error } = await supabase.storage
      .from(STORAGE_BUCKETS.TICKET_IMAGES)
      .createSignedUrl(imagePath, SIGNED_URL_TTL_SECONDS);

    if (error) {
      logger.warn('Could not sign image URL', error);
      return null;
    }
    return data.signedUrl;
  }

  /**
   * Create a receipt.
   *
   * @param {{
   *   dateIso: string,
   *   costCents: number,
   *   imageBlob?: Blob|null,
   *   ocrText?: string,
   *   confidence?: number,
   *   needsReview?: boolean,
   *   id?: string,
   * }} input
   */
  async createTicket(input) {
    try {
      const userId = await this.#requireUserId();
      const ticketId = input.id ?? crypto.randomUUID();

      let imagePath = null;
      if (input.imageBlob) {
        // The path's first segment is the owner's uid; the storage policy
        // compares it against auth.uid().
        const candidate = `${userId}/${ticketId}.jpg`;
        const { error: uploadError } = await supabase.storage
          .from(STORAGE_BUCKETS.TICKET_IMAGES)
          .upload(candidate, input.imageBlob, {
            contentType: 'image/jpeg',
            upsert: true,
          });

        if (uploadError) {
          // Better to keep the amount and the date than to lose the receipt
          // entirely because the image would not upload.
          logger.warn('Image upload failed; saving receipt without it', uploadError);
        } else {
          imagePath = candidate;
        }
      }

      const { data, error } = await supabase
        .from(TABLES.TICKETS)
        .insert({
          id: ticketId,
          user_id: userId,
          date: input.dateIso,
          cost_cents: input.costCents,
          image_path: imagePath,
          // Keep OCR text bounded; it is only ever used for debugging.
          ocr_text: (input.ocrText ?? '').slice(0, 2000),
          confidence: input.confidence ?? null,
          needs_review: Boolean(input.needsReview),
        })
        .select(TICKET_COLUMNS)
        .single();

      if (error) {
        if (imagePath) {
          await supabase.storage
            .from(STORAGE_BUCKETS.TICKET_IMAGES)
            .remove([imagePath])
            .catch(() => {});
        }
        throw error;
      }

      return { success: true, ticket: toTicket(data) };
    } catch (error) {
      logger.error('Could not save receipt', error);
      return { success: false, error: toUserMessage(error) };
    }
  }

  /**
   * Update a receipt by id.
   *
   * The old code addressed rows by their index in a React state array, which
   * went stale as soon as the list reloaded and re-sorted — so an edit could
   * land on a different receipt than the one on screen.
   *
   * @param {string} ticketId
   * @param {{ dateIso?: string, costCents?: number, needsReview?: boolean }} updates
   */
  async updateTicket(ticketId, updates) {
    try {
      if (!ticketId) throw new Error('A ticket id is required');
      const userId = await this.#requireUserId();

      const patch = {};
      if (updates.dateIso !== undefined) patch.date = updates.dateIso;
      if (updates.costCents !== undefined) patch.cost_cents = updates.costCents;
      if (updates.needsReview !== undefined) patch.needs_review = updates.needsReview;

      if (Object.keys(patch).length === 0) {
        return { success: false, error: 'Nothing to update' };
      }

      const { data, error } = await supabase
        .from(TABLES.TICKETS)
        .update(patch)
        .eq('id', ticketId)
        .eq('user_id', userId)
        .select(TICKET_COLUMNS)
        .maybeSingle();

      if (error) throw error;
      if (!data) {
        // RLS filtered the row out: it is finalized, or not this user's.
        return {
          success: false,
          error: 'That receipt can no longer be edited.',
        };
      }

      return { success: true, ticket: toTicket(data) };
    } catch (error) {
      logger.error('Could not update receipt', error);
      return { success: false, error: toUserMessage(error) };
    }
  }

  /** Delete one receipt and its image. Finalized receipts are refused by RLS. */
  async deleteTicket(ticketId) {
    try {
      const userId = await this.#requireUserId();

      const { data, error } = await supabase
        .from(TABLES.TICKETS)
        .delete()
        .eq('id', ticketId)
        .eq('user_id', userId)
        .select('image_path')
        .maybeSingle();

      if (error) throw error;
      if (!data) {
        return {
          success: false,
          error: 'That receipt is part of a finalized reimbursement.',
        };
      }

      if (data.image_path) {
        await supabase.storage
          .from(STORAGE_BUCKETS.TICKET_IMAGES)
          .remove([data.image_path])
          .catch((err) => logger.warn('Orphaned receipt image', err));
      }

      return { success: true };
    } catch (error) {
      logger.error('Could not delete receipt', error);
      return { success: false, error: toUserMessage(error) };
    }
  }

  /**
   * Delete every *pending* receipt.
   *
   * Finalized receipts are deliberately excluded: they are the evidence behind
   * a submitted reimbursement. The old "Clear All" deleted those too, one row
   * at a time, silently destroying the audit trail.
   */
  async deleteAllPendingTickets() {
    try {
      const userId = await this.#requireUserId();

      const { data, error } = await supabase
        .from(TABLES.TICKETS)
        .delete()
        .eq('user_id', userId)
        .eq('is_finalized', false)
        .select('image_path');

      if (error) throw error;

      const paths = (data ?? []).map((row) => row.image_path).filter(Boolean);
      if (paths.length > 0) {
        await supabase.storage
          .from(STORAGE_BUCKETS.TICKET_IMAGES)
          .remove(paths)
          .catch((err) => logger.warn('Orphaned receipt images', err));
      }

      return { success: true, deleted: data?.length ?? 0 };
    } catch (error) {
      logger.error('Could not clear receipts', error);
      return { success: false, error: toUserMessage(error) };
    }
  }

  /** Pending receipts inside a date range, for the reimbursement preview. */
  async getTicketsByDateRange(startIso, endIso) {
    try {
      const userId = await this.#requireUserId();

      const { data, error } = await supabase
        .from(TABLES.TICKETS)
        .select(TICKET_COLUMNS)
        .eq('user_id', userId)
        .eq('is_finalized', false)
        .gte('date', startIso)
        .lte('date', endIso)
        .order('date', { ascending: true });

      if (error) throw error;
      return { success: true, tickets: (data ?? []).map(toTicket) };
    } catch (error) {
      logger.error('Could not load receipts for that period', error);
      return { success: false, error: toUserMessage(error), tickets: [] };
    }
  }
}

export default new TicketService();
