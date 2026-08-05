import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'Missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY. Copy .env.example to ' +
      '.env.local and fill them in.'
  );
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    flowType: 'pkce',
  },
});

export const STORAGE_BUCKETS = {
  TICKET_IMAGES: 'ticket-images',
  REIMBURSEMENT_PDFS: 'reimbursement-pdfs',
  REIMBURSEMENT_EXCEL: 'reimbursement-excel',
};

export const TABLES = {
  PROFILES: 'profiles',
  TICKETS: 'tickets',
  REIMBURSEMENTS: 'reimbursements',
  REIMBURSEMENT_TICKETS: 'reimbursement_tickets',
};

/** How long signed storage URLs stay valid. */
export const SIGNED_URL_TTL_SECONDS = 60 * 60;

export default supabase;
