// Reimbursement Service - Supabase Integration
import supabase, { TABLES, STORAGE_BUCKETS } from '../config/supabase';
import authService from './authService';
import ticketService from './ticketService';
import { generatePDF } from '../utils/pdfGenerator';
import { generateExcelWithTotals } from '../utils/excelGenerator';

class ReimbursementService {
  // Get all reimbursements for current user
  async getUserReimbursements() {
    try {
      const user = authService.getCurrentUser();
      if (!user) {
        return { success: false, error: 'Not authenticated' };
      }

      const { data, error } = await supabase
        .from(TABLES.REIMBURSEMENTS)
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });

      if (error) throw error;
      return { success: true, reimbursements: data || [] };
    } catch (error) {
      console.error('Error fetching reimbursements:', error);
      return { success: false, error: error.message };
    }
  }

  // Get all reimbursements (admin only)
  async getAllReimbursements() {
    try {
      if (!authService.isAdmin()) {
        return { success: false, error: 'Admin access required' };
      }

      const { data, error } = await supabase
        .from(TABLES.REIMBURSEMENTS)
        .select(`
          *,
          users:user_id (
            id,
            name,
            email
          )
        `)
        .order('created_at', { ascending: false });

      if (error) throw error;
      return { success: true, reimbursements: data || [] };
    } catch (error) {
      console.error('Error fetching all reimbursements:', error);
      return { success: false, error: error.message };
    }
  }

  // Finalize reimbursement (create PDF, Excel, mark tickets as finalized)
  async finalizeReimbursement(userId, startDate, endDate, notes = '') {
    try {
      const currentUser = authService.getCurrentUser();
      if (!currentUser || (!authService.isAdmin() && currentUser.id !== userId)) {
        return { success: false, error: 'Unauthorized' };
      }

      // Get tickets for date range
      const ticketsResult = await ticketService.getTicketsByDateRange(startDate, endDate);
      if (!ticketsResult.success) {
        return { success: false, error: ticketsResult.error };
      }

      const tickets = ticketsResult.tickets;
      if (tickets.length === 0) {
        // Get all tickets to help debug
        const allTicketsResult = await ticketService.getUserTickets();
        const allTickets = allTicketsResult.success ? allTicketsResult.tickets : [];
        const pendingTickets = allTickets.filter(t => !t.is_finalized);
        
        return { 
          success: false, 
          error: `No tickets found for date range ${startDate} to ${endDate}. Found ${pendingTickets.length} pending tickets total. Please check your date range.` 
        };
      }

      // Calculate total
      const totalAmount = tickets.reduce((sum, ticket) => sum + parseFloat(ticket.cost), 0);

      // Generate PDF
      const pdfBlob = await generatePDF(tickets, userId);
      
      // Generate Excel
      const excelBlob = await generateExcelWithTotals(tickets);

      // Upload PDF to Supabase Storage
      const pdfFilename = `reimbursement_${userId}_${startDate}_${endDate}.pdf`;
      const pdfPath = `${userId}/${pdfFilename}`;

      const { error: pdfError } = await supabase.storage
        .from(STORAGE_BUCKETS.REIMBURSEMENT_PDFS)
        .upload(pdfPath, pdfBlob, {
          contentType: 'application/pdf',
          upsert: true
        });

      if (pdfError) {
        console.error('PDF upload error:', pdfError);
        // RLS policy error - need to fix storage policies
        if (pdfError.message.includes('row-level security') || pdfError.message.includes('policy')) {
          throw new Error(
            'Storage RLS policy blocking upload. ' +
            'Please go to Supabase Dashboard → Storage → ' + STORAGE_BUCKETS.REIMBURSEMENT_PDFS + ' → Policies ' +
            'and create a policy that allows INSERT for authenticated users, or make the bucket public temporarily.'
          );
        }
        throw new Error('Failed to upload PDF: ' + pdfError.message);
      }

      // Get PDF URL
      const { data: pdfUrlData } = supabase.storage
        .from(STORAGE_BUCKETS.REIMBURSEMENT_PDFS)
        .getPublicUrl(pdfPath);

      // Upload Excel to Supabase Storage
      const excelFilename = `reimbursement_${userId}_${startDate}_${endDate}.xlsx`;
      const excelPath = `${userId}/${excelFilename}`;

      const { error: excelError } = await supabase.storage
        .from(STORAGE_BUCKETS.REIMBURSEMENT_EXCEL)
        .upload(excelPath, excelBlob, {
          contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          upsert: true
        });

      if (excelError) {
        console.error('Excel upload error:', excelError);
        // RLS policy error - need to fix storage policies
        if (excelError.message.includes('row-level security') || excelError.message.includes('policy')) {
          throw new Error(
            'Storage RLS policy blocking upload. ' +
            'Please go to Supabase Dashboard → Storage → ' + STORAGE_BUCKETS.REIMBURSEMENT_EXCEL + ' → Policies ' +
            'and create a policy that allows INSERT for authenticated users, or make the bucket public temporarily.'
          );
        }
        throw new Error('Failed to upload Excel: ' + excelError.message);
      }

      // Get Excel URL
      const { data: excelUrlData } = supabase.storage
        .from(STORAGE_BUCKETS.REIMBURSEMENT_EXCEL)
        .getPublicUrl(excelPath);

      // Create reimbursement record
      const { data: reimbursement, error: reimbError } = await supabase
        .from(TABLES.REIMBURSEMENTS)
        .insert([
          {
            user_id: userId,
            period_start: startDate,
            period_end: endDate,
            total_amount: totalAmount,
            ticket_count: tickets.length,
            pdf_url: pdfUrlData.publicUrl,
            excel_url: excelUrlData.publicUrl,
            status: 'finalized',
            finalized_at: new Date().toISOString(),
            finalized_by: currentUser.id,
            notes: notes
          }
        ])
        .select()
        .single();

      if (reimbError) throw reimbError;

      // Link tickets to reimbursement
      const ticketLinks = tickets.map(ticket => ({
        reimbursement_id: reimbursement.id,
        ticket_id: ticket.id
      }));

      const { error: linkError } = await supabase
        .from(TABLES.REIMBURSEMENT_TICKETS)
        .insert(ticketLinks);

      if (linkError) throw linkError;

      // Mark tickets as finalized
      const ticketIds = tickets.map(t => t.id);
      const { error: updateError } = await supabase
        .from(TABLES.TICKETS)
        .update({ is_finalized: true })
        .in('id', ticketIds);

      if (updateError) throw updateError;

      return {
        success: true,
        reimbursement: reimbursement,
        pdfUrl: pdfUrlData.publicUrl,
        excelUrl: excelUrlData.publicUrl
      };
    } catch (error) {
      console.error('Error finalizing reimbursement:', error);
      return { success: false, error: error.message };
    }
  }

  // Get reimbursement details with tickets
  async getReimbursementDetails(reimbursementId) {
    try {
      const user = authService.getCurrentUser();
      if (!user) {
        return { success: false, error: 'Not authenticated' };
      }

      // Get reimbursement
      const { data: reimbursement, error: reimbError } = await supabase
        .from(TABLES.REIMBURSEMENTS)
        .select('*')
        .eq('id', reimbursementId)
        .single();

      if (reimbError) throw reimbError;

      // Check access (user can only see their own, admin can see all)
      if (!authService.isAdmin() && reimbursement.user_id !== user.id) {
        return { success: false, error: 'Unauthorized' };
      }

      // Get linked tickets
      const { data: ticketLinks, error: linkError } = await supabase
        .from(TABLES.REIMBURSEMENT_TICKETS)
        .select('ticket_id')
        .eq('reimbursement_id', reimbursementId);

      if (linkError) throw linkError;

      const ticketIds = ticketLinks.map(link => link.ticket_id);
      
      const { data: tickets, error: ticketsError } = await supabase
        .from(TABLES.TICKETS)
        .select('*')
        .in('id', ticketIds)
        .order('date', { ascending: true });

      if (ticketsError) throw ticketsError;

      return {
        success: true,
        reimbursement: reimbursement,
        tickets: tickets || []
      };
    } catch (error) {
      console.error('Error getting reimbursement details:', error);
      return { success: false, error: error.message };
    }
  }

  // Update reimbursement status
  async updateReimbursementStatus(reimbursementId, status) {
    try {
      if (!authService.isAdmin()) {
        return { success: false, error: 'Admin access required' };
      }

      const { data, error } = await supabase
        .from(TABLES.REIMBURSEMENTS)
        .update({ status: status })
        .eq('id', reimbursementId)
        .select()
        .single();

      if (error) throw error;
      return { success: true, reimbursement: data };
    } catch (error) {
      console.error('Error updating reimbursement status:', error);
      return { success: false, error: error.message };
    }
  }

  // Delete reimbursement and un-finalize tickets
  async deleteReimbursement(reimbursementId) {
    try {
      const user = authService.getCurrentUser();
      if (!user) {
        return { success: false, error: 'Not authenticated' };
      }

      // Get reimbursement details first
      const detailsResult = await this.getReimbursementDetails(reimbursementId);
      if (!detailsResult.success) {
        return { success: false, error: detailsResult.error };
      }

      const reimbursement = detailsResult.reimbursement;
      const tickets = detailsResult.tickets;

      // Check access (user can only delete their own, admin can delete any)
      if (!authService.isAdmin() && reimbursement.user_id !== user.id) {
        return { success: false, error: 'Unauthorized' };
      }

      // Un-finalize all linked tickets
      if (tickets.length > 0) {
        const ticketIds = tickets.map(t => t.id);
        const { error: updateError } = await supabase
          .from(TABLES.TICKETS)
          .update({ is_finalized: false })
          .in('id', ticketIds);

        if (updateError) {
          console.error('Error un-finalizing tickets:', updateError);
          // Continue with deletion even if un-finalizing fails
        }
      }

      // Delete PDF and Excel files from storage (optional cleanup)
      try {
        if (reimbursement.pdf_url) {
          const pdfPath = reimbursement.pdf_url.split('/').slice(-2).join('/'); // Get userId/filename
          await supabase.storage
            .from(STORAGE_BUCKETS.REIMBURSEMENT_PDFS)
            .remove([pdfPath]);
        }
        if (reimbursement.excel_url) {
          const excelPath = reimbursement.excel_url.split('/').slice(-2).join('/'); // Get userId/filename
          await supabase.storage
            .from(STORAGE_BUCKETS.REIMBURSEMENT_EXCEL)
            .remove([excelPath]);
        }
      } catch (storageError) {
        console.warn('Error deleting storage files (continuing):', storageError);
        // Continue with deletion even if storage cleanup fails
      }

      // Delete reimbursement (cascade will delete reimbursement_tickets links)
      const { error: deleteError } = await supabase
        .from(TABLES.REIMBURSEMENTS)
        .delete()
        .eq('id', reimbursementId);

      if (deleteError) throw deleteError;

      return { success: true };
    } catch (error) {
      console.error('Error deleting reimbursement:', error);
      return { success: false, error: error.message };
    }
  }
}

export default new ReimbursementService();

