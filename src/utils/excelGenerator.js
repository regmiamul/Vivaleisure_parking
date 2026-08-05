/**
 * Spreadsheet export and import, both on ExcelJS.
 *
 * The importer used to run on `xlsx` (SheetJS), which carries unpatched
 * prototype-pollution and ReDoS advisories in every version published to npm.
 * ExcelJS was already a dependency for the export side and reads .xlsx fine, so
 * `xlsx` is gone.
 *
 * This module is imported dynamically — it pulls in ~900 KB of ExcelJS that
 * nobody needs until they export.
 */
import ExcelJS from 'exceljs';
import { saveAs } from 'file-saver';
import { centsToDollars, parseAmount, MIN_COST_CENTS, MAX_COST_CENTS } from '../lib/money';
import { formatDisplayDate, parseToIso, validateReceiptDate } from './dateUtils';

/**
 * Build the reimbursement workbook.
 *
 * @param {Array<{date: string, costCents: number}>} tickets
 * @param {{ periodStart?: string, periodEnd?: string }} [meta]
 * @returns {Promise<Blob>}
 */
export async function generateExcelWorkbook(tickets, meta = {}) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Vivaleisure Parking';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Parking Receipts');

  sheet.columns = [
    { header: 'Date', key: 'date', width: 14 },
    { header: 'Amount', key: 'amount', width: 14 },
    { header: 'Flagged for review', key: 'review', width: 20 },
  ];

  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFE8EAF6' },
  };

  for (const ticket of tickets) {
    sheet.addRow({
      date: formatDisplayDate(ticket.date),
      amount: centsToDollars(ticket.costCents),
      review: ticket.needsReview ? 'Yes' : '',
    });
  }

  const firstDataRow = 2;
  const lastDataRow = sheet.rowCount;

  // A live SUM() rather than a value baked in by JavaScript, so the total still
  // adds up if anyone edits a row in Excel.
  const totalRow = sheet.addRow({
    date: 'TOTAL',
    amount:
      lastDataRow >= firstDataRow
        ? { formula: `SUM(B${firstDataRow}:B${lastDataRow})` }
        : 0,
  });
  totalRow.font = { bold: true };
  totalRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFD4E157' },
  };

  sheet.addRow({});
  const summaryHeader = sheet.addRow({ date: 'Summary' });
  summaryHeader.font = { bold: true };

  sheet.addRow({ date: 'Receipts', amount: tickets.length });
  if (meta.periodStart && meta.periodEnd) {
    sheet.addRow({
      date: 'Period',
      amount: `${formatDisplayDate(meta.periodStart)} – ${formatDisplayDate(meta.periodEnd)}`,
    });
  }
  sheet.addRow({ date: 'Generated', amount: formatDisplayDate(todayIsoLocal()) });

  sheet.getColumn('amount').numFmt = '$#,##0.00';
  sheet.getRow(1).alignment = { vertical: 'middle' };
  sheet.views = [{ state: 'frozen', ySplit: 1 }];

  const buffer = await workbook.xlsx.writeBuffer();
  return new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

function todayIsoLocal() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

/** Generate and download in one step. */
export async function exportExcel(tickets, filename = 'parking-receipts.xlsx', meta) {
  const blob = await generateExcelWorkbook(tickets, meta);
  saveAs(blob, filename);
}

/**
 * Read receipts out of a spreadsheet.
 *
 * The old importer assumed every cell was a string: it passed `row.Cost`
 * straight into `.replace('$','')`, which throws for the numbers Excel actually
 * produces. The exception was swallowed and the return value ignored, so an
 * import reported success and imported nothing.
 *
 * Here every row is validated, and both the rows that parsed and the rows that
 * did not are handed back so the UI can report what happened.
 *
 * @param {File|Blob|ArrayBuffer} file
 * @returns {Promise<{
 *   rows: Array<{ rowNumber: number, dateIso: string, costCents: number }>,
 *   errors: Array<{ rowNumber: number, message: string }>,
 * }>}
 */
export async function parseSpreadsheet(file) {
  const buffer = file instanceof ArrayBuffer ? file : await file.arrayBuffer();

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);

  const sheet = workbook.worksheets[0];
  if (!sheet) {
    return { rows: [], errors: [{ rowNumber: 0, message: 'The file has no sheets' }] };
  }

  const { dateColumn, costColumn, headerRowNumber } = findColumns(sheet);
  if (dateColumn === null || costColumn === null) {
    return {
      rows: [],
      errors: [
        {
          rowNumber: 0,
          message:
            'Could not find a "Date" and an "Amount" (or "Cost") column in the first sheet',
        },
      ],
    };
  }

  const rows = [];
  const errors = [];

  sheet.eachRow((row, rowNumber) => {
    if (rowNumber <= headerRowNumber) return;

    const rawDate = cellValue(row.getCell(dateColumn));
    const rawCost = cellValue(row.getCell(costColumn));

    // Skip rows that are entirely blank, and the TOTAL row our own export adds.
    if (rawDate === null && rawCost === null) return;
    if (typeof rawDate === 'string' && /^(total|summary|receipts|period|generated)$/i.test(rawDate.trim())) {
      return;
    }

    const dateIso = parseToIso(rawDate);
    if (!dateIso) {
      errors.push({ rowNumber, message: `Could not read the date "${display(rawDate)}"` });
      return;
    }

    const dateCheck = validateReceiptDate(dateIso);
    if (!dateCheck.ok) {
      errors.push({ rowNumber, message: `${formatDisplayDate(dateIso)}: ${dateCheck.error}` });
      return;
    }

    const costCents = parseAmount(rawCost);
    if (costCents === null) {
      errors.push({ rowNumber, message: `Could not read the amount "${display(rawCost)}"` });
      return;
    }
    if (costCents < MIN_COST_CENTS || costCents > MAX_COST_CENTS) {
      errors.push({
        rowNumber,
        message: `Amount "${display(rawCost)}" is outside the accepted range`,
      });
      return;
    }

    rows.push({ rowNumber, dateIso, costCents });
  });

  return { rows, errors };
}

/**
 * Locate the date and amount columns by header name, scanning the first few
 * rows so a title row above the headers doesn't break the import.
 */
function findColumns(sheet) {
  const DATE_HEADERS = /^(date|receipt date|transaction date|day)$/i;
  const COST_HEADERS = /^(cost|amount|total|price|fee|value)$/i;

  const lastRowToCheck = Math.min(sheet.rowCount, 5);

  for (let rowNumber = 1; rowNumber <= lastRowToCheck; rowNumber++) {
    const row = sheet.getRow(rowNumber);
    let dateColumn = null;
    let costColumn = null;

    row.eachCell((cell, colNumber) => {
      const text = String(cellValue(cell) ?? '').trim();
      if (dateColumn === null && DATE_HEADERS.test(text)) dateColumn = colNumber;
      if (costColumn === null && COST_HEADERS.test(text)) costColumn = colNumber;
    });

    if (dateColumn !== null && costColumn !== null) {
      return { dateColumn, costColumn, headerRowNumber: rowNumber };
    }
  }

  return { dateColumn: null, costColumn: null, headerRowNumber: 1 };
}

/** Unwrap the several shapes an ExcelJS cell value can take. */
function cellValue(cell) {
  const value = cell?.value;
  if (value === null || value === undefined || value === '') return null;

  // Formula cells carry their computed result alongside the expression.
  if (typeof value === 'object' && 'result' in value) return value.result ?? null;
  // Rich text.
  if (typeof value === 'object' && Array.isArray(value.richText)) {
    return value.richText.map((part) => part.text).join('');
  }
  // Hyperlink.
  if (typeof value === 'object' && 'text' in value) return value.text;

  return value;
}

function display(value) {
  if (value === null || value === undefined) return '(blank)';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 30);
}
