/**
 * Reimbursement PDF: a cover sheet plus a grid of receipt photos.
 *
 * Loaded dynamically — pdf-lib is ~350 KB and only needed when finalizing.
 */
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { formatCents, sumCents } from '../lib/money';
import { formatLongDate } from './dateUtils';
import { logger } from '../lib/logger';

const A4 = { width: 595.28, height: 841.89 };
const MARGIN = 40;
const GRID_COLUMNS = 2;
const GRID_ROWS = 3;
const CELL_GAP = 18;
const CAPTION_HEIGHT = 24;
const HEADER_HEIGHT = 46;

/**
 * @param {Array<{date: string, costCents: number, imageUrl: string|null}>} tickets
 * @param {{ periodStart: string, periodEnd: string, notes?: string }} meta
 * @returns {Promise<Blob>}
 */
export async function generateReimbursementPdf(tickets, meta) {
  const pdf = await PDFDocument.create();
  pdf.setTitle('Parking reimbursement');
  pdf.setCreator('Vivaleisure Parking');

  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const fonts = { regular, bold };

  drawCoverPage(pdf, fonts, tickets, meta);

  // Fetch every image up front and in parallel. The old version awaited each
  // one inside the layout loop, so a 30-receipt PDF made 30 serial round trips.
  const images = await Promise.all(tickets.map((ticket) => fetchImage(ticket)));

  const perPage = GRID_COLUMNS * GRID_ROWS;
  const cellWidth = (A4.width - MARGIN * 2 - CELL_GAP * (GRID_COLUMNS - 1)) / GRID_COLUMNS;
  const cellHeight =
    (A4.height - MARGIN * 2 - HEADER_HEIGHT - CELL_GAP * (GRID_ROWS - 1)) / GRID_ROWS;
  const imageHeight = cellHeight - CAPTION_HEIGHT;
  const totalPages = Math.max(1, Math.ceil(tickets.length / perPage));

  let page = null;

  for (let index = 0; index < tickets.length; index++) {
    const slot = index % perPage;

    if (slot === 0) {
      page = pdf.addPage([A4.width, A4.height]);
      const pageNumber = Math.floor(index / perPage) + 1;
      page.drawText(`Parking receipts — page ${pageNumber} of ${totalPages}`, {
        x: MARGIN,
        y: A4.height - MARGIN - 12,
        size: 11,
        font: bold,
      });
      page.drawLine({
        start: { x: MARGIN, y: A4.height - MARGIN - 22 },
        end: { x: A4.width - MARGIN, y: A4.height - MARGIN - 22 },
        thickness: 0.5,
        color: rgb(0.8, 0.8, 0.85),
      });
    }

    const column = slot % GRID_COLUMNS;
    const row = Math.floor(slot / GRID_COLUMNS);
    const cellX = MARGIN + column * (cellWidth + CELL_GAP);
    const cellTop = A4.height - MARGIN - HEADER_HEIGHT - row * (cellHeight + CELL_GAP);
    const imageBottom = cellTop - imageHeight;

    await drawCell(pdf, page, fonts, {
      ticket: tickets[index],
      image: images[index],
      x: cellX,
      y: imageBottom,
      width: cellWidth,
      height: imageHeight,
    });
  }

  const bytes = await pdf.save();
  return new Blob([bytes], { type: 'application/pdf' });
}

function drawCoverPage(pdf, fonts, tickets, meta) {
  const page = pdf.addPage([A4.width, A4.height]);
  let y = A4.height - MARGIN - 30;

  page.drawText('Parking reimbursement', {
    x: MARGIN,
    y,
    size: 22,
    font: fonts.bold,
  });
  y -= 34;

  page.drawLine({
    start: { x: MARGIN, y },
    end: { x: A4.width - MARGIN, y },
    thickness: 1,
    color: rgb(0.4, 0.45, 0.9),
  });
  y -= 34;

  const total = sumCents(tickets);
  const lines = [
    ['Period', `${formatLongDate(meta.periodStart)} to ${formatLongDate(meta.periodEnd)}`],
    ['Receipts', String(tickets.length)],
    ['Total claimed', formatCents(total)],
  ];

  const flagged = tickets.filter((t) => t.needsReview).length;
  if (flagged > 0) {
    lines.push(['Flagged for review', `${flagged} of ${tickets.length}`]);
  }

  for (const [label, value] of lines) {
    page.drawText(`${label}:`, { x: MARGIN, y, size: 11, font: fonts.regular });
    page.drawText(value, { x: MARGIN + 130, y, size: 11, font: fonts.bold });
    y -= 20;
  }

  if (meta.notes) {
    y -= 14;
    page.drawText('Notes', { x: MARGIN, y, size: 11, font: fonts.bold });
    y -= 16;
    for (const line of wrapText(meta.notes, fonts.regular, 10, A4.width - MARGIN * 2)) {
      if (y < MARGIN + 120) break;
      page.drawText(line, { x: MARGIN, y, size: 10, font: fonts.regular });
      y -= 14;
    }
  }

  // Itemised list, so the totals can be checked without flipping through the
  // photo pages.
  y -= 24;
  page.drawText('Itemised', { x: MARGIN, y, size: 12, font: fonts.bold });
  y -= 18;

  page.drawText('Date', { x: MARGIN, y, size: 9, font: fonts.bold });
  page.drawText('Amount', { x: MARGIN + 160, y, size: 9, font: fonts.bold });
  y -= 14;

  for (const ticket of tickets) {
    if (y < MARGIN + 30) {
      page.drawText('…continued in the receipt pages', {
        x: MARGIN,
        y,
        size: 9,
        font: fonts.regular,
        color: rgb(0.4, 0.4, 0.4),
      });
      break;
    }
    page.drawText(formatLongDate(ticket.date), {
      x: MARGIN,
      y,
      size: 9,
      font: fonts.regular,
    });
    page.drawText(formatCents(ticket.costCents), {
      x: MARGIN + 160,
      y,
      size: 9,
      font: fonts.regular,
    });
    y -= 13;
  }
}

/** @returns {Promise<{bytes: ArrayBuffer, type: 'png'|'jpg'} | null>} */
async function fetchImage(ticket) {
  if (!ticket.imageUrl) return null;

  try {
    const response = await fetch(ticket.imageUrl);
    if (!response.ok) {
      logger.warn(`Receipt image returned ${response.status}`);
      return null;
    }

    const bytes = await response.arrayBuffer();
    if (bytes.byteLength === 0) return null;

    // Sniff the magic bytes rather than trusting the URL's extension — signed
    // URLs carry a query string and the old extension check misfired on it.
    const header = new Uint8Array(bytes.slice(0, 8));
    const isPng =
      header[0] === 0x89 && header[1] === 0x50 && header[2] === 0x4e && header[3] === 0x47;
    const isJpg = header[0] === 0xff && header[1] === 0xd8;

    if (!isPng && !isJpg) {
      logger.warn('Receipt image is neither PNG nor JPEG');
      return null;
    }

    return { bytes, type: isPng ? 'png' : 'jpg' };
  } catch (error) {
    logger.warn('Could not fetch a receipt image', error);
    return null;
  }
}

async function drawCell(pdf, page, fonts, { ticket, image, x, y, width, height }) {
  let embedded = null;

  if (image) {
    try {
      embedded =
        image.type === 'png'
          ? await pdf.embedPng(image.bytes)
          : await pdf.embedJpg(image.bytes);
    } catch (error) {
      logger.warn('Could not embed a receipt image', error);
    }
  }

  if (embedded) {
    // Fit inside the cell without distorting the aspect ratio.
    const scale = Math.min(width / embedded.width, height / embedded.height, 1);
    const drawWidth = embedded.width * scale;
    const drawHeight = embedded.height * scale;

    page.drawImage(embedded, {
      x: x + (width - drawWidth) / 2,
      y: y + (height - drawHeight) / 2,
      width: drawWidth,
      height: drawHeight,
    });
  } else {
    page.drawRectangle({
      x,
      y,
      width,
      height,
      borderColor: rgb(0.78, 0.78, 0.82),
      borderWidth: 1,
    });
    const label = ticket.imageUrl ? 'Image unavailable' : 'No photo';
    const labelWidth = fonts.regular.widthOfTextAtSize(label, 10);
    page.drawText(label, {
      x: x + (width - labelWidth) / 2,
      y: y + height / 2,
      size: 10,
      font: fonts.regular,
      color: rgb(0.55, 0.55, 0.6),
    });
  }

  const caption = `${formatLongDate(ticket.date)}   ${formatCents(ticket.costCents)}`;
  page.drawText(caption, {
    x,
    y: y - 14,
    size: 9,
    font: fonts.bold,
  });

  if (ticket.needsReview) {
    page.drawText('flagged for review', {
      x,
      y: y - 24,
      size: 7,
      font: fonts.regular,
      color: rgb(0.85, 0.45, 0),
    });
  }
}

function wrapText(text, font, size, maxWidth) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) > maxWidth && current) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);

  return lines.slice(0, 8);
}
