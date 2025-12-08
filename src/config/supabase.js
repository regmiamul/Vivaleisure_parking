// Supabase Client Configuration
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.REACT_APP_SUPABASE_URL;
const supabaseAnonKey = process.env.REACT_APP_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Missing Supabase environment variables. Please check your .env file.');
}

// Create Supabase client
export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
  },
});

// Storage bucket names
export const STORAGE_BUCKETS = {
  TICKET_IMAGES: 'ticket-images',
  REIMBURSEMENT_PDFS: 'eimbursement-pdfs', // Note: bucket name missing 'r' at start
  REIMBURSEMENT_EXCEL: 'reimbursement-excel',
};

// Database table names
export const TABLES = {
  USERS: 'users',
  TICKETS: 'tickets',
  REIMBURSEMENTS: 'reimbursements',
  REIMBURSEMENT_TICKETS: 'reimbursement_tickets',
};

export default supabase;

