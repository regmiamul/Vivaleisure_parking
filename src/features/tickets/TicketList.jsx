import { formatCents } from '../../lib/money';
import { formatDisplayDate, formatLongDate } from '../../utils/dateUtils';
import './TicketList.css';

/**
 * The receipt list.
 *
 * Actions are keyed by ticket id, never by index — the old code passed the
 * array position into the edit handler, which pointed at a different receipt
 * once the list reloaded and re-sorted.
 */
export default function TicketList({
  tickets,
  pendingUploads = [],
  loading,
  total,
  hasMore,
  onLoadMore,
  onEdit,
  onDelete,
  onOpenImage,
  busyId = null,
}) {
  const isEmpty = tickets.length === 0 && pendingUploads.length === 0;

  return (
    <section className="card" aria-labelledby="receipts-heading">
      <div className="section-header">
        <h2 id="receipts-heading">
          Receipts{' '}
          <span className="section-count">
            {total > 0 ? `(${total})` : tickets.length > 0 ? `(${tickets.length})` : ''}
          </span>
        </h2>
      </div>

      {pendingUploads.length > 0 && (
        <div className="pending-uploads" role="status">
          <span aria-hidden="true">📶</span>
          <span>
            {pendingUploads.length} receipt{pendingUploads.length === 1 ? '' : 's'} waiting
            to upload. {"They'll"} send automatically when {"you're"} back online.
          </span>
        </div>
      )}

      {loading && tickets.length === 0 ? (
        <div className="loading">
          <div className="spinner" aria-hidden="true" />
          <p>Loading your receipts…</p>
        </div>
      ) : isEmpty ? (
        <div className="empty-state">
          <div className="empty-state-icon" aria-hidden="true">
            📄
          </div>
          <p className="empty-state-text">No receipts yet</p>
          <p className="empty-state-hint">
            Scan one with the camera, or add it by hand.
          </p>
        </div>
      ) : (
        <>
          <ul className="tickets-list">
            {pendingUploads.map((entry) => (
              <li key={entry.id} className="ticket-card ticket-card-queued">
                <div className="ticket-thumb ticket-thumb-placeholder" aria-hidden="true">
                  ⏳
                </div>
                <div className="ticket-info">
                  <p className="ticket-date">{formatDisplayDate(entry.dateIso)}</p>
                  <p className="ticket-cost">{formatCents(entry.costCents)}</p>
                  <span className="badge badge-queued">Waiting to upload</span>
                </div>
              </li>
            ))}

            {tickets.map((ticket) => {
              const busy = busyId === ticket.id;
              return (
                <li key={ticket.id} className="ticket-card">
                  {ticket.imageUrl ? (
                    <button
                      type="button"
                      className="ticket-thumb-button"
                      onClick={() => onOpenImage(ticket)}
                      aria-label={`View the receipt from ${formatLongDate(ticket.date)}`}
                    >
                      <img
                        src={ticket.imageUrl}
                        alt=""
                        className="ticket-thumb"
                        loading="lazy"
                        decoding="async"
                      />
                    </button>
                  ) : (
                    <div className="ticket-thumb ticket-thumb-placeholder" aria-hidden="true">
                      🅿️
                    </div>
                  )}

                  <div className="ticket-info">
                    <p className="ticket-date">{formatDisplayDate(ticket.date)}</p>
                    <p className="ticket-cost">{formatCents(ticket.costCents)}</p>
                    <div className="ticket-badges">
                      {ticket.needsReview && !ticket.isFinalized && (
                        <span className="badge badge-review">Needs review</span>
                      )}
                      {ticket.isFinalized && (
                        <span className="badge badge-finalized">Submitted</span>
                      )}
                    </div>
                  </div>

                  <div className="ticket-actions">
                    {ticket.isFinalized ? (
                      <span className="ticket-locked" title="Part of a submitted reimbursement">
                        🔒
                      </span>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => onEdit(ticket)}
                          className="ticket-button"
                          disabled={busy}
                          aria-label={`Edit the receipt from ${formatLongDate(ticket.date)}`}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => onDelete(ticket)}
                          className="ticket-button ticket-button-danger"
                          disabled={busy}
                          aria-label={`Delete the receipt from ${formatLongDate(ticket.date)}`}
                        >
                          {busy ? '…' : 'Delete'}
                        </button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>

          {hasMore && (
            <div className="load-more">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={onLoadMore}
                disabled={loading}
              >
                {loading ? 'Loading…' : 'Show more'}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
