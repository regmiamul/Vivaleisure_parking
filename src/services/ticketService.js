// Ticket Service - Supabase Integration
import supabase, { TABLES, STORAGE_BUCKETS } from '../config/supabase';
import authService from './authService';

class TicketService {
  // Get all tickets for current user
  async getUserTickets() {
    try {
      const user = authService.getCurrentUser();
      if (!user) {
        return { success: false, error: 'Not authenticated' };
      }

      const { data, error } = await supabase
        .from(TABLES.TICKETS)
        .select('*')
        .eq('user_id', user.id)
        .order('date', { ascending: false });

      if (error) throw error;
      return { success: true, tickets: data || [] };
    } catch (error) {
      console.error('Error fetching tickets:', error);
      return { success: false, error: error.message };
    }
  }

  // Upload image to Supabase Storage
  async uploadImage(imageDataUrl, ticketId) {
    try {
      const user = authService.getCurrentUser();
      if (!user) {
        return { success: false, error: 'Not authenticated' };
      }

      // Convert data URL to blob
      const response = await fetch(imageDataUrl);
      const blob = await response.blob();
      
      // Generate filename
      const filename = `${user.id}/${ticketId}.jpg`;
      
      // Upload to Supabase Storage
      const { data, error } = await supabase.storage
        .from(STORAGE_BUCKETS.TICKET_IMAGES)
        .upload(filename, blob, {
          contentType: 'image/jpeg',
          upsert: true
        });

      if (error) throw error;

      // Get public URL
      const { data: urlData } = supabase.storage
        .from(STORAGE_BUCKETS.TICKET_IMAGES)
        .getPublicUrl(filename);

      return { success: true, url: urlData.publicUrl, path: filename };
    } catch (error) {
      console.error('Error uploading image:', error);
      return { success: false, error: error.message };
    }
  }

  // Create new ticket
  async createTicket(ticketData) {
    try {
      const user = authService.getCurrentUser();
      if (!user) {
        return { success: false, error: 'Not authenticated' };
      }

      // Check if ticket already exists for this date
      const { data: existing } = await supabase
        .from(TABLES.TICKETS)
        .select('id')
        .eq('user_id', user.id)
        .eq('date', ticketData.date)
        .single();

      if (existing) {
        return { success: false, error: 'Ticket already exists for this date' };
      }

      // Generate ticket ID first
      const ticketId = crypto.randomUUID();

      // Upload image if provided
      let imageUrl = '';
      if (ticketData.image) {
        const uploadResult = await this.uploadImage(ticketData.image, ticketId);
        if (uploadResult.success) {
          imageUrl = uploadResult.url;
        }
      }

      // Create ticket record
      const ticketRecord = {
        user_id: user.id,
        date: ticketData.date,
        cost: parseFloat(ticketData.cost.replace('$', '')),
        image_url: imageUrl,
        image_base64: ticketData.image ? ticketData.image.substring(0, 1000) : null, // Store small preview
        ocr_text: ticketData.rawText || '',
        confidence: ticketData.confidence || 0,
        needs_review: ticketData.needsReview || false,
      };

      const { data, error } = await supabase
        .from(TABLES.TICKETS)
        .insert([ticketRecord])
        .select()
        .single();

      if (error) throw error;
      return { success: true, ticket: data };
    } catch (error) {
      console.error('Error creating ticket:', error);
      return { success: false, error: error.message };
    }
  }

  // Update ticket
  async updateTicket(ticketId, updates) {
    try {
      const user = authService.getCurrentUser();
      if (!user) {
        return { success: false, error: 'Not authenticated' };
      }

      const { data, error } = await supabase
        .from(TABLES.TICKETS)
        .update({
          ...updates,
          cost: typeof updates.cost === 'string' 
            ? parseFloat(updates.cost.replace('$', '')) 
            : updates.cost,
        })
        .eq('id', ticketId)
        .eq('user_id', user.id) // Ensure user owns this ticket
        .select()
        .single();

      if (error) throw error;
      return { success: true, ticket: data };
    } catch (error) {
      console.error('Error updating ticket:', error);
      return { success: false, error: error.message };
    }
  }

  // Delete ticket
  async deleteTicket(ticketId) {
    try {
      const user = authService.getCurrentUser();
      if (!user) {
        return { success: false, error: 'Not authenticated' };
      }

      // Get ticket to find image path
      const { data: ticket } = await supabase
        .from(TABLES.TICKETS)
        .select('image_url')
        .eq('id', ticketId)
        .eq('user_id', user.id)
        .single();

      // Delete from database
      const { error } = await supabase
        .from(TABLES.TICKETS)
        .delete()
        .eq('id', ticketId)
        .eq('user_id', user.id);

      if (error) throw error;

      // Delete image from storage if exists
      if (ticket?.image_url) {
        const filename = ticket.image_url.split('/').pop();
        await supabase.storage
          .from(STORAGE_BUCKETS.TICKET_IMAGES)
          .remove([`${user.id}/${filename}`]);
      }

      return { success: true };
    } catch (error) {
      console.error('Error deleting ticket:', error);
      return { success: false, error: error.message };
    }
  }

  // Get tickets for date range (for reimbursements)
  async getTicketsByDateRange(startDate, endDate) {
    try {
      const user = authService.getCurrentUser();
      if (!user) {
        return { success: false, error: 'Not authenticated' };
      }

      // Ensure dates are in YYYY-MM-DD format
      const start = new Date(startDate).toISOString().split('T')[0];
      const end = new Date(endDate).toISOString().split('T')[0];

      console.log('Querying tickets:', { userId: user.id, start, end });

      const { data, error } = await supabase
        .from(TABLES.TICKETS)
        .select('*')
        .eq('user_id', user.id)
        .gte('date', start)
        .lte('date', end)
        .eq('is_finalized', false)
        .order('date', { ascending: true });

      if (error) {
        console.error('Supabase query error:', error);
        throw error;
      }

      console.log(`Found ${data?.length || 0} tickets for date range ${start} to ${end}`);

      return { success: true, tickets: data || [] };
    } catch (error) {
      console.error('Error fetching tickets by date range:', error);
      return { success: false, error: error.message };
    }
  }
}

export default new TicketService();

