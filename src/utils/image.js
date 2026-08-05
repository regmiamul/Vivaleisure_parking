/**
 * Image preparation for scanning and storage.
 *
 * Two different sizes are wanted from one capture: a larger one for OCR (more
 * pixels means better recognition) and a smaller JPEG for storage. Both are
 * produced from a single decode.
 *
 * Blobs rather than data URLs: a base64 data URL is a third larger than the
 * bytes it encodes, and the old flow carried several of them through React
 * state, which is what made bulk uploads so heavy on a phone.
 */
import { logger } from '../lib/logger';

const OCR_MAX_EDGE = 1600;
const STORAGE_MAX_EDGE = 1000;
const STORAGE_QUALITY = 0.72;

/**
 * @param {Blob|File} file
 * @returns {Promise<{ ocrBlob: Blob, storageBlob: Blob, width: number, height: number }>}
 */
export async function prepareImage(file) {
  const bitmap = await decode(file);

  try {
    const ocrBlob = await drawToBlob(bitmap, OCR_MAX_EDGE, 0.92);
    const storageBlob = await drawToBlob(bitmap, STORAGE_MAX_EDGE, STORAGE_QUALITY);

    return {
      ocrBlob,
      storageBlob,
      width: bitmap.width,
      height: bitmap.height,
    };
  } finally {
    bitmap.close?.();
  }
}

/** Turn a webcam data URL into the same pair of blobs. */
export async function prepareDataUrl(dataUrl) {
  const response = await fetch(dataUrl);
  return prepareImage(await response.blob());
}

async function decode(file) {
  // createImageBitmap handles EXIF orientation and decodes off the main thread.
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch (error) {
      logger.debug('createImageBitmap failed; falling back to <img>', error);
    }
  }

  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('That file could not be read as an image'));
    };
    img.src = url;
  });
}

function drawToBlob(source, maxEdge, quality) {
  const sourceWidth = source.width;
  const sourceHeight = source.height;
  const scale = Math.min(1, maxEdge / Math.max(sourceWidth, sourceHeight));

  const width = Math.max(1, Math.round(sourceWidth * scale));
  const height = Math.max(1, Math.round(sourceHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext('2d');
  // Receipts are thin dark text; smoothing when downscaling keeps it legible.
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);
  context.drawImage(source, 0, 0, width, height);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Could not encode the image'));
      },
      'image/jpeg',
      quality
    );
  });
}
