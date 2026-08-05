/**
 * Reimbursements.
 *
 * Finalizing used to be five sequential writes from the browser — upload PDF,
 * upload Excel, insert the reimbursement, insert the ticket links, mark the
 * tickets finalized. A failure at step four left a reimbursement whose receipts
 * were still claimable, so the same parking could be submitted twice.
 *
 * Now the files are uploaded first (an orphaned file is harmless rubbish) and
 * the entire database change happens inside one `finalize_reimbursement()`
 * transaction, which also takes row locks so two concurrent finalizes cannot
 * claim the same receipts.
 */
import supabase, {
  TABLES,
  STORAGE_BUCKETS,
  SIGNED_URL_TTL_SECONDS,
} from '../lib/supabase';
import ticketService from './ticketService';
import { toReimbursement } from '../lib/mappers';
import { logger, toUserMessage } from '../lib/logger';

const REIMBURSEMENT_COLUMNS =
  'id, user_id, period_start, period_end, total_cents, ticket_count, ' +
  'pdf_path, excel_path, status, finalized_at, finalized_by, paid_at, paid_by, ' +
  'notes, created_at, updated_at';

class ReimbursementService {
  async #requireUserId() {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (!session?.user) throw new Error('Not signed in');
    return session.user.id;
  }

  async getUserReimbursements() {
    try {
      const userId = await this.#requireUserId();

      const { data, error } = await supabase
        .from(TABLES.REIMBURSEMENTS)
        .select(REIMBURSEMENT_COLUMNS)
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      if (error) throw error;
      return { success: true, reimbursements: (data ?? []).map(toReimbursement) };
    } catch (error) {
      logger.error('Could not load reimbursements', error);
      return { success: false, error: toUserMessage(error), reimbursements: [] };
    }
  }

  /**
   * Every user's reimbursements. Non-admins get an empty list back from RLS
   * rather than an error, so the admin check here is only about not rendering
   * a pointless empty screen.
   */
  async getAllReimbursements({ status = null } = {}) {
    try {
      let query = supabase
        .from(TABLES.REIMBURSEMENTS)
        .select(`${REIMBURSEMENT_COLUMNS}, profiles:user_id ( id, name, email, username )`)
        .order('created_at', { ascending: false });

      if (status) query = query.eq('status', status);

      const { data, error } = await query;
      if (error) throw error;

      return { success: true, reimbursements: (data ?? []).map(toReimbursement) };
    } catch (error) {
      logger.error('Could not load all reimbursements', error);
      return { success: false, error: toUserMessage(error), reimbursements: [] };
    }
  }

  /**
   * Generate the PDF and spreadsheet, upload both, then commit the whole
   * database change atomically.
   *
   * @param {{
   *   userId: string,
   *   startIso: string,
   *   endIso: string,
   *   notes?: string,
   *   onProgress?: (message: string) => void,
   * }} options
   */
  async finalizeReimbursement({ userId, startIso, endIso, notes = '', onProgress }) {
    const report = (message) => onProgress?.(message);

    try {
      if (!userId) throw new Error('A user is required');
      if (endIso < startIso) {
        return { success: false, error: 'The end date is before the start date.' };
      }

      report('Collecting receipts…');
      const ticketsResult = await ticketService.getTicketsByDateRange(startIso, endIso);
      if (!ticketsResult.success) {
        return { success: false, error: ticketsResult.error };
      }

      const tickets = ticketsResult.tickets;
      if (tickets.length === 0) {
        return {
          success: false,
          error: 'No pending receipts fall inside that date range.',
        };
      }

      // Generating the id up front lets the storage paths be deterministic, so
      // a retry overwrites rather than accumulating orphans.
      const reimbursementId = crypto.randomUUID();
      const pdfPath = `${userId}/${reimbursementId}.pdf`;
      const excelPath = `${userId}/${reimbursementId}.xlsx`;

      // pdf-lib and exceljs are ~1.2 MB together and only needed here, so they
      // are loaded on demand rather than shipped in the initial bundle.
      report('Building the PDF…');
      const [{ generateReimbursementPdf }, { generateExcelWorkbook }] = await Promise.all([
        import('../utils/pdfGenerator'),
        import('../utils/excelGenerator'),
      ]);

      const withUrls = await ticketService.withSignedUrls(tickets);
      const pdfBlob = await generateReimbursementPdf(withUrls, {
        periodStart: startIso,
        periodEnd: endIso,
        notes,
      });

      report('Building the spreadsheet…');
      const excelBlob = await generateExcelWorkbook(tickets, {
        periodStart: startIso,
        periodEnd: endIso,
      });

      report('Uploading documents…');
      const [pdfUpload, excelUpload] = await Promise.all([
        supabase.storage
          .from(STORAGE_BUCKETS.REIMBURSEMENT_PDFS)
          .upload(pdfPath, pdfBlob, { contentType: 'application/pdf', upsert: true }),
        supabase.storage
          .from(STORAGE_BUCKETS.REIMBURSEMENT_EXCEL)
          .upload(excelPath, excelBlob, {
            contentType:
              'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            upsert: true,
          }),
      ]);

      if (pdfUpload.error) throw pdfUpload.error;
      if (excelUpload.error) throw excelUpload.error;

      // One transaction: insert the record, link the receipts, mark them
      // finalized. Either all of it happens or none of it does.
      report('Finalizing…');
      const { data, error } = await supabase.rpc('finalize_reimbursement', {
        p_id: reimbursementId,
        p_user_id: userId,
        p_start: startIso,
        p_end: endIso,
        p_pdf_path: pdfPath,
        p_excel_path: excelPath,
        p_notes: notes || null,
      });

      if (error) {
        // The DB rejected it, so the uploaded files describe nothing. Tidy up.
        await Promise.all([
          supabase.storage.from(STORAGE_BUCKETS.REIMBURSEMENT_PDFS).remove([pdfPath]),
          supabase.storage.from(STORAGE_BUCKETS.REIMBURSEMENT_EXCEL).remove([excelPath]),
        ]).catch(() => {});
        throw error;
      }

      const row = Array.isArray(data) ? data[0] : data;
      return { success: true, reimbursement: toReimbursement(row) };
    } catch (error) {
      logger.error('Could not finalize reimbursement', error);
      return { success: false, error: toUserMessage(error) };
    }
  }

  /** Attach signed download URLs for the PDF and spreadsheet. */
  async withSignedUrls(reimbursement) {
    if (!reimbursement) return reimbursement;

    const sign = async (bucket, path) => {
      if (!path) return null;
      const { data, error } = await supabase.storage
        .from(bucket)
        .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
      if (error) {
        logger.warn('Could not sign document URL', error);
        return null;
      }
      return data.signedUrl;
    };

    const [pdfUrl, excelUrl] = await Promise.all([
      sign(STORAGE_BUCKETS.REIMBURSEMENT_PDFS, reimbursement.pdfPath),
      sign(STORAGE_BUCKETS.REIMBURSEMENT_EXCEL, reimbursement.excelPath),
    ]);

    return { ...reimbursement, pdfUrl, excelUrl };
  }

  /** Sign a whole list in parallel, for the history view. */
  async withSignedUrlsAll(reimbursements) {
    return Promise.all(reimbursements.map((r) => this.withSignedUrls(r)));
  }

  /** Admin only; enforced inside the function, not here. */
  async markPaid(reimbursementId, paid = true) {
    try {
      const { data, error } = await supabase.rpc('mark_reimbursement_paid', {
        p_id: reimbursementId,
        p_paid: paid,
      });
      if (error) throw error;

      const row = Array.isArray(data) ? data[0] : data;
      return { success: true, reimbursement: toReimbursement(row) };
    } catch (error) {
      logger.error('Could not update reimbursement status', error);
      return { success: false, error: toUserMessage(error) };
    }
  }

  /**
   * Delete a reimbursement and release its receipts back to pending.
   * The RPC does both in one transaction.
   */
  async deleteReimbursement(reimbursementId) {
    try {
      const { data: existing } = await supabase
        .from(TABLES.REIMBURSEMENTS)
        .select('pdf_path, excel_path')
        .eq('id', reimbursementId)
        .maybeSingle();

      const { error } = await supabase.rpc('delete_reimbursement', {
        p_id: reimbursementId,
      });
      if (error) throw error;

      // Only once the row is gone — leaving the files behind on a failed
      // delete is better than deleting files for a row that still exists.
      if (existing?.pdf_path) {
        await supabase.storage
          .from(STORAGE_BUCKETS.REIMBURSEMENT_PDFS)
          .remove([existing.pdf_path])
          .catch((err) => logger.warn('Orphaned PDF', err));
      }
      if (existing?.excel_path) {
        await supabase.storage
          .from(STORAGE_BUCKETS.REIMBURSEMENT_EXCEL)
          .remove([existing.excel_path])
          .catch((err) => logger.warn('Orphaned spreadsheet', err));
      }

      return { success: true };
    } catch (error) {
      logger.error('Could not delete reimbursement', error);
      return { success: false, error: toUserMessage(error) };
    }
  }
}

export default new ReimbursementService();
