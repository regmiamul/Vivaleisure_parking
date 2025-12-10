// PDF Generator - Merge multiple ticket images into 2-5 pages
import { PDFDocument, rgb } from 'pdf-lib';
import { supabase, STORAGE_BUCKETS } from '../config/supabase';
import { fromDatabaseFormat, formatDDMMYY, parseDDMMYY } from './dateUtils';

// Format date to DD/MM/YY format for display
function formatDateForPDF(dateString) {
  if (!dateString || dateString === 'Not found') {
    return dateString;
  }
  
  try {
    // If it's in database format (YYYY-MM-DD), convert it
    if (dateString.includes('-') && dateString.length === 10) {
      return fromDatabaseFormat(dateString);
    }
    
    // If it's already in DD/MM/YY format, return as is
    const parsed = parseDDMMYY(dateString);
    if (parsed) {
      return formatDDMMYY(parsed);
    }
    
    // Fallback: try to parse and format
    return dateString;
  } catch (error) {
    console.warn('Error formatting date for PDF:', error, dateString);
    return dateString; // Return original if error
  }
}

export async function generatePDF(tickets, userId) {
  try {
    // Create a new PDF document
    const pdfDoc = await PDFDocument.create();

    // A4 page dimensions (in points)
    const pageWidth = 595.28;  // A4 width
    const pageHeight = 841.89; // A4 height
    const margin = 40;
    const contentWidth = pageWidth - (margin * 2);
    const contentHeight = pageHeight - (margin * 2);

    // Calculate images per page (4-6 images per page)
    const imagesPerRow = 2;
    const imagesPerColumn = 3;
    const imagesPerPage = imagesPerRow * imagesPerColumn; // 6 images per page
    const imageWidth = (contentWidth - (margin * (imagesPerRow - 1))) / imagesPerRow;
    const imageHeight = (contentHeight - 100 - (margin * (imagesPerColumn - 1))) / imagesPerColumn; // Reserve 100pt for header

    let currentPage = null;
    let imagesOnCurrentPage = 0;
    let pageNumber = 1;

    // Add header function
    const addPageHeader = (page, pageNum, totalPages) => {
      const fontSize = 12;
      page.drawText(`Parking Receipts - Page ${pageNum} of ${totalPages}`, {
        x: margin,
        y: pageHeight - margin - 20,
        size: fontSize,
      });
      // User ID removed per user request
    };

    const totalPages = Math.ceil(tickets.length / imagesPerPage);

    // Process each ticket
    for (let i = 0; i < tickets.length; i++) {
      const ticket = tickets[i];

      // Create new page if needed
      if (imagesOnCurrentPage === 0) {
        currentPage = pdfDoc.addPage([pageWidth, pageHeight]);
        addPageHeader(currentPage, pageNumber, totalPages);
        pageNumber++;
      }

      // Calculate position (needed for both success and error cases)
      const row = Math.floor(imagesOnCurrentPage / imagesPerRow);
      const col = imagesOnCurrentPage % imagesPerRow;
      const x = margin + (col * (imageWidth + margin));
      const y = pageHeight - margin - 100 - (row * (imageHeight + margin)) - imageHeight;

      // Load and embed image
      // Note: image_base64 is truncated (first 1000 chars only), so we rely on image_url
      if (ticket.image_url) {
        try {
          let imageBytes;
          
          // Fetch image from URL with better error handling
          console.log(`Fetching image from: ${ticket.image_url}`);
          
          let imageResponse;
          try {
            // First try simple fetch (works for public buckets)
            imageResponse = await fetch(ticket.image_url);
            
            // If we get 406, try with explicit Accept header
            if (imageResponse.status === 406) {
              console.log('Got 406, retrying with Accept header...');
              imageResponse = await fetch(ticket.image_url, {
                headers: {
                  'Accept': 'image/jpeg,image/png,image/*,*/*',
                }
              });
            }
          } catch (fetchError) {
            console.error('Fetch error (CORS or network):', fetchError);
            // Try to get signed URL as fallback
            if (ticket.image_url.includes(STORAGE_BUCKETS.TICKET_IMAGES)) {
              const pathMatch = ticket.image_url.match(/ticket-images\/(.+)$/);
              if (pathMatch) {
                const filePath = pathMatch[1];
                console.log(`Trying signed URL for path: ${filePath}`);
                const { data: signedUrlData } = await supabase.storage
                  .from(STORAGE_BUCKETS.TICKET_IMAGES)
                  .createSignedUrl(filePath, 3600); // 1 hour expiry
                
                if (signedUrlData?.signedUrl) {
                  console.log(`Using signed URL: ${signedUrlData.signedUrl}`);
                  imageResponse = await fetch(signedUrlData.signedUrl);
                } else {
                  throw fetchError;
                }
              } else {
                throw fetchError;
              }
            } else {
              throw fetchError;
            }
          }
          
          if (!imageResponse || !imageResponse.ok) {
            console.error(`Image fetch failed: ${imageResponse?.status} ${imageResponse?.statusText}`);
            throw new Error(`Failed to fetch image: ${imageResponse?.status || 'Unknown'} ${imageResponse?.statusText || 'Error'}`);
          }
          
          imageBytes = await imageResponse.arrayBuffer();
          
          if (!imageBytes || imageBytes.byteLength === 0) {
            throw new Error('Image data is empty');
          }
          
          console.log(`Successfully fetched image, size: ${imageBytes.byteLength} bytes`);
          
          // Determine image type from URL or content
          let image;
          const imageUrl = ticket.image_url.toLowerCase();
          // Try PNG first, fallback to JPG
          try {
            if (imageUrl.includes('.png') || imageUrl.includes('png')) {
              image = await pdfDoc.embedPng(imageBytes);
            } else {
              image = await pdfDoc.embedJpg(imageBytes);
            }
          } catch (embedError) {
            // If PNG fails, try JPG
            if (imageUrl.includes('.png') || imageUrl.includes('png')) {
              console.warn('PNG embed failed, trying JPG:', embedError);
              image = await pdfDoc.embedJpg(imageBytes);
            } else {
              throw embedError;
            }
          }

          // Scale image to fit
          const imageDims = image.scale(0.5); // Scale down to fit
          const scaledWidth = Math.min(imageDims.width, imageWidth);
          const scaledHeight = (scaledWidth / imageDims.width) * imageDims.height;
          const finalHeight = Math.min(scaledHeight, imageHeight);
          const finalWidth = (finalHeight / scaledHeight) * scaledWidth;

          // Center image in cell
          const xOffset = (imageWidth - finalWidth) / 2;
          const yOffset = (imageHeight - finalHeight) / 2;

          // Draw image
          currentPage.drawImage(image, {
            x: x + xOffset,
            y: y + yOffset,
            width: finalWidth,
            height: finalHeight,
          });

          // Add ticket info below image
          const infoY = y - 15;
          currentPage.drawText(`Date: ${formatDateForPDF(ticket.date)}`, {
            x: x,
            y: infoY,
            size: 8,
          });
          currentPage.drawText(`Cost: $${ticket.cost}`, {
            x: x,
            y: infoY - 10,
            size: 8,
          });

        } catch (imageError) {
          console.error(`Error processing image for ticket ${ticket.id}:`, imageError);
          console.error(`Image URL was: ${ticket.image_url}`);
          console.error(`Error details:`, imageError.message);
          
          // Draw placeholder if image fails (using pre-calculated position)
          currentPage.drawRectangle({
            x: x,
            y: y,
            width: imageWidth,
            height: imageHeight,
            borderColor: rgb(0.7, 0.7, 0.7),
            borderWidth: 1,
          });
          currentPage.drawText(`Image unavailable`, {
            x: x + 10,
            y: y + imageHeight / 2,
            size: 10,
            color: rgb(0.5, 0.5, 0.5),
          });
          currentPage.drawText(`Date: ${formatDateForPDF(ticket.date)}`, {
            x: x,
            y: y - 15,
            size: 8,
          });
          currentPage.drawText(`Cost: $${ticket.cost}`, {
            x: x,
            y: y - 25,
            size: 8,
          });
        }
      } else {
        // No image URL available - draw placeholder
        currentPage.drawRectangle({
          x: x,
          y: y,
          width: imageWidth,
          height: imageHeight,
          borderColor: rgb(0.7, 0.7, 0.7),
          borderWidth: 1,
        });
        currentPage.drawText(`No image`, {
          x: x + 10,
          y: y + imageHeight / 2,
          size: 10,
          color: rgb(0.5, 0.5, 0.5),
        });
        currentPage.drawText(`Date: ${formatDateForPDF(ticket.date)}`, {
          x: x,
          y: y - 15,
          size: 8,
        });
        currentPage.drawText(`Cost: $${ticket.cost}`, {
          x: x,
          y: y - 25,
          size: 8,
        });
      }

      imagesOnCurrentPage++;

      // Move to next page if current page is full
      if (imagesOnCurrentPage >= imagesPerPage) {
        imagesOnCurrentPage = 0;
      }
    }

    // Add summary page if there are multiple pages
    if (totalPages > 1) {
      const summaryPage = pdfDoc.addPage([pageWidth, pageHeight]);
      summaryPage.drawText('Reimbursement Summary', {
        x: margin,
        y: pageHeight - margin - 30,
        size: 18,
      });

      let yPos = pageHeight - margin - 80;
      summaryPage.drawText(`Total Tickets: ${tickets.length}`, {
        x: margin,
        y: yPos,
        size: 12,
      });
      yPos -= 25;

      const totalAmount = tickets.reduce((sum, t) => sum + parseFloat(t.cost), 0);
      summaryPage.drawText(`Total Amount: $${totalAmount.toFixed(2)}`, {
        x: margin,
        y: yPos,
        size: 12,
      });
      yPos -= 25;

      summaryPage.drawText(`Date Range: ${formatDateForPDF(tickets[0]?.date)} to ${formatDateForPDF(tickets[tickets.length - 1]?.date)}`, {
        x: margin,
        y: yPos,
        size: 12,
      });
    }

    // Generate PDF bytes
    const pdfBytes = await pdfDoc.save();
    return new Blob([pdfBytes], { type: 'application/pdf' });
  } catch (error) {
    console.error('Error generating PDF:', error);
    throw error;
  }
}

