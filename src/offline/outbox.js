/**
 * Offline queue for receipts.
 *
 * Staff scan receipts in car parks, which is exactly where there is no signal.
 * Previously every save needed the network and simply failed without it.
 *
 * A receipt captured offline is written to IndexedDB — image blob included —
 * and replayed when the connection returns. Each entry carries the ticket id
 * generated at capture time, so replaying twice cannot create a duplicate.
 *
 * This replaces src/db.js, which implemented a full IndexedDB receipt store
 * that nothing ever imported.
 */
import { openDB } from 'idb';
import { logger } from '../lib/logger';

const DB_NAME = 'parking-outbox';
const DB_VERSION = 1;
const STORE = 'pending-tickets';

/** Give up on an entry after this many failed sends. */
const MAX_ATTEMPTS = 5;

let dbPromise = null;

function getDb() {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE)) {
          const store = db.createObjectStore(STORE, { keyPath: 'id' });
          store.createIndex('userId', 'userId');
          store.createIndex('queuedAt', 'queuedAt');
        }
      },
    });
  }
  return dbPromise;
}

/**
 * Queue a receipt for later upload.
 *
 * @param {{
 *   id: string,
 *   userId: string,
 *   dateIso: string,
 *   costCents: number,
 *   imageBlob?: Blob|null,
 *   ocrText?: string,
 *   confidence?: number,
 *   needsReview?: boolean,
 * }} ticket
 */
export async function enqueue(ticket) {
  const db = await getDb();
  const entry = {
    ...ticket,
    queuedAt: new Date().toISOString(),
    attempts: 0,
    lastError: null,
  };
  await db.put(STORE, entry);
  logger.debug('Queued a receipt for later upload', ticket.id);
  return entry;
}

/** Everything queued for one user, oldest first. */
export async function listPending(userId) {
  const db = await getDb();
  const all = await db.getAllFromIndex(STORE, 'userId', userId);
  return all.sort((a, b) => a.queuedAt.localeCompare(b.queuedAt));
}

export async function remove(id) {
  const db = await getDb();
  await db.delete(STORE, id);
}

async function recordFailure(entry, error) {
  const db = await getDb();
  const attempts = (entry.attempts ?? 0) + 1;

  if (attempts >= MAX_ATTEMPTS) {
    logger.warn(`Giving up on queued receipt ${entry.id} after ${attempts} attempts`);
    await db.delete(STORE, entry.id);
    return { dropped: true };
  }

  await db.put(STORE, { ...entry, attempts, lastError: String(error?.message ?? error) });
  return { dropped: false };
}

/**
 * Try to send everything queued for a user.
 *
 * @param {string} userId
 * @param {(ticket: object) => Promise<{success: boolean, error?: string}>} send
 * @returns {Promise<{ sent: number, failed: number, dropped: number }>}
 */
export async function flush(userId, send) {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { sent: 0, failed: 0, dropped: 0 };
  }

  const pending = await listPending(userId);
  let sent = 0;
  let failed = 0;
  let dropped = 0;

  for (const entry of pending) {
    try {
      const result = await send({
        id: entry.id,
        dateIso: entry.dateIso,
        costCents: entry.costCents,
        imageBlob: entry.imageBlob ?? null,
        ocrText: entry.ocrText,
        confidence: entry.confidence,
        needsReview: entry.needsReview,
      });

      if (result?.success) {
        await remove(entry.id);
        sent++;
        continue;
      }

      // A duplicate id means a previous attempt actually landed before the
      // response was lost. Treat it as delivered.
      if (/duplicate key/i.test(result?.error ?? '')) {
        await remove(entry.id);
        sent++;
        continue;
      }

      const outcome = await recordFailure(entry, result?.error);
      if (outcome.dropped) dropped++;
      else failed++;
    } catch (error) {
      const outcome = await recordFailure(entry, error);
      if (outcome.dropped) dropped++;
      else failed++;
      // A network failure means the rest will fail too; stop and retry later.
      if (isNetworkError(error)) break;
    }
  }

  if (sent > 0) logger.debug(`Uploaded ${sent} queued receipt(s)`);
  return { sent, failed, dropped };
}

function isNetworkError(error) {
  return /failed to fetch|networkerror|network request failed/i.test(
    String(error?.message ?? error)
  );
}
