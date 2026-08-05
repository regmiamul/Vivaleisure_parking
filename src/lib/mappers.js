/**
 * Translation between Postgres rows (snake_case) and app objects (camelCase).
 *
 * Mixing the two conventions is what made the "Review Needed" badge dead code:
 * the UI checked `entry.needsReview` while rows carried `needs_review`, so the
 * condition was always false. Every row now passes through here exactly once,
 * on the way out of a service.
 */

/** @param {object} row */
export function toTicket(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    date: row.date, // ISO YYYY-MM-DD, as stored
    costCents: row.cost_cents,
    imagePath: row.image_path ?? null,
    ocrText: row.ocr_text ?? '',
    confidence: row.confidence === null ? null : Number(row.confidence),
    needsReview: Boolean(row.needs_review),
    isFinalized: Boolean(row.is_finalized),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    // Populated on demand by ticketService.withSignedUrls().
    imageUrl: null,
  };
}

/** @param {object} row */
export function toReimbursement(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    periodStart: row.period_start,
    periodEnd: row.period_end,
    totalCents: row.total_cents,
    ticketCount: row.ticket_count,
    pdfPath: row.pdf_path ?? null,
    excelPath: row.excel_path ?? null,
    status: row.status,
    finalizedAt: row.finalized_at,
    finalizedBy: row.finalized_by,
    paidAt: row.paid_at,
    paidBy: row.paid_by,
    notes: row.notes ?? '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    // Joined in by the admin queries.
    user: row.profiles ? toProfile(row.profiles) : null,
    pdfUrl: null,
    excelUrl: null,
  };
}

/** @param {object} row */
export function toProfile(row) {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    username: row.username,
    role: row.role,
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
    lastLogin: row.last_login ?? null,
  };
}

/** Row shape returned by the admin_user_summary() RPC. */
export function toUserSummary(row) {
  if (!row) return null;
  return {
    id: row.user_id,
    name: row.name,
    email: row.email,
    username: row.username,
    role: row.role,
    isActive: Boolean(row.is_active),
    lastLogin: row.last_login ?? null,
    pendingTickets: Number(row.pending_tickets ?? 0),
    pendingCents: Number(row.pending_cents ?? 0),
    ticketsNeedingReview: Number(row.tickets_needing_review ?? 0),
    unpaidReimbursements: Number(row.unpaid_reimbursements ?? 0),
  };
}
