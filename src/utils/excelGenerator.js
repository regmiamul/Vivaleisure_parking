// Excel Generator with Totals
import ExcelJS from 'exceljs';
import { saveAs } from 'file-saver';
import { fromDatabaseFormat } from './dateUtils';

export async function generateExcelWithTotals(tickets) {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Parking Receipts');

  // Set column headers
  worksheet.columns = [
    { header: 'Date', key: 'date', width: 20 },
    { header: 'Cost', key: 'cost', width: 15 },
  ];

  // Style header row
  worksheet.getRow(1).font = { bold: true };
  worksheet.getRow(1).fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFE0E0E0' }
  };

  // Add ticket data
  let totalAmount = 0;
  tickets.forEach((ticket) => {
    const cost = parseFloat(ticket.cost);
    totalAmount += cost;
    
    // Convert date from database format (YYYY-MM-DD) to display format (DD/MM/YY)
    const displayDate = fromDatabaseFormat(ticket.date);
    
    worksheet.addRow({
      date: displayDate,
      cost: cost
    });
  });

  // Add total row
  const totalRow = worksheet.addRow({
    date: 'TOTAL',
    cost: totalAmount
  });

  // Style total row
  totalRow.font = { bold: true };
  totalRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFD4E157' }
  };

  // Format cost column as currency
  worksheet.getColumn('cost').numFmt = '$#,##0.00';

  // Add summary section
  worksheet.addRow({}); // Empty row
  const summaryRow1 = worksheet.addRow({ date: 'Summary:', cost: '' });
  summaryRow1.font = { bold: true };
  
  worksheet.addRow({ date: 'Total Tickets:', cost: tickets.length });
  worksheet.addRow({ date: 'Total Amount:', cost: totalAmount });
  worksheet.getRow(worksheet.rowCount).font = { bold: true };
  worksheet.getRow(worksheet.rowCount).getCell('cost').numFmt = '$#,##0.00';

  // Generate buffer
  const buffer = await workbook.xlsx.writeBuffer();
  return new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

// Export function for direct download
export async function exportExcelWithTotals(tickets, filename = 'parking_receipts.xlsx') {
  const blob = await generateExcelWithTotals(tickets);
  saveAs(blob, filename);
}

