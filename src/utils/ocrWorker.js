/**
 * A single, reused Tesseract worker.
 *
 * `Tesseract.recognize()` creates a worker, downloads the English language data
 * (~15 MB), runs one image, and tears the worker down again. The old code
 * called it once per image, so a 20-receipt bulk upload paid that cost twenty
 * times over.
 *
 * Here the worker is created once, kept alive, and idles out after a few
 * minutes so it isn't holding memory on a phone all afternoon.
 */
import { logger } from '../lib/logger';

/** Terminate the worker after this long with no work. */
const IDLE_TIMEOUT_MS = 3 * 60 * 1000;

let workerPromise = null;
let idleTimer = null;
/** Serialises recognise calls — one worker cannot run two images at once. */
let queue = Promise.resolve();

async function createWorker() {
  // tesseract.js is ~1 MB plus its wasm; keep it out of the initial bundle.
  const { createWorker: create } = await import('tesseract.js');

  const worker = await create('eng', 1, {
    logger: (message) => {
      if (message.status === 'recognizing text') {
        logger.debug(`OCR ${Math.round((message.progress ?? 0) * 100)}%`);
      }
    },
  });

  await worker.setParameters({
    // Receipts are printed text, not handwriting or a single word.
    tessedit_pageseg_mode: '6', // assume a uniform block of text
    preserve_interword_spaces: '1',
  });

  return worker;
}

function scheduleIdleTermination() {
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    void terminateOcrWorker();
  }, IDLE_TIMEOUT_MS);
}

/** Warm the worker up, e.g. when the camera opens, so the first scan is quick. */
export function preloadOcrWorker() {
  if (!workerPromise) {
    workerPromise = createWorker().catch((error) => {
      workerPromise = null;
      throw error;
    });
  }
  return workerPromise;
}

/**
 * Run OCR on one image.
 *
 * Calls are queued rather than run concurrently, so a bulk upload feeds images
 * through the single worker in order.
 *
 * @param {Blob|string|HTMLCanvasElement} image
 * @param {{ signal?: AbortSignal }} [options]
 * @returns {Promise<{ text: string, confidence: number }>}
 */
export function recognise(image, { signal } = {}) {
  const run = async () => {
    if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');

    clearTimeout(idleTimer);
    const worker = await preloadOcrWorker();

    if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');

    try {
      const { data } = await worker.recognize(image);
      return {
        text: data.text ?? '',
        confidence: typeof data.confidence === 'number' ? data.confidence : 0,
      };
    } finally {
      scheduleIdleTermination();
    }
  };

  // Keep the chain alive even when one image fails.
  const result = queue.then(run, run);
  queue = result.catch(() => {});
  return result;
}

export async function terminateOcrWorker() {
  clearTimeout(idleTimer);
  const pending = workerPromise;
  workerPromise = null;

  if (!pending) return;
  try {
    const worker = await pending;
    await worker.terminate();
  } catch (error) {
    logger.debug('OCR worker teardown failed', error);
  }
}
