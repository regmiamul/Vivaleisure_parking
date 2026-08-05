import { useCallback, useEffect, useState } from 'react';
import Modal, { ConfirmModal } from '../../components/Modal';
import { useToast } from '../../components/toastContext';
import reimbursementService from '../../services/reimbursementService';
import ticketService from '../../services/ticketService';
import { formatCents, sumCents } from '../../lib/money';
import { formatDisplayDate, todayIso, addDays } from '../../utils/dateUtils';
import './ReimbursementManager.css';

export default function ReimbursementManager({ user }) {
  const toast = useToast();

  const [pendingTickets, setPendingTickets] = useState([]);
  const [reimbursements, setReimbursements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [progress, setProgress] = useState('');
  const [confirm, setConfirm] = useState(null);

  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);

    const [ticketsResult, reimbursementsResult] = await Promise.all([
      ticketService.getAllPendingTickets(),
      reimbursementService.getUserReimbursements(),
    ]);

    if (ticketsResult.success) setPendingTickets(ticketsResult.tickets);
    else toast.error(ticketsResult.error);

    if (reimbursementsResult.success) {
      setReimbursements(
        await reimbursementService.withSignedUrlsAll(reimbursementsResult.reimbursements)
      );
    } else {
      toast.error(reimbursementsResult.error);
    }

    setLoading(false);
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const totalPending = sumCents(pendingTickets);

  // Default the period to the receipts that actually exist, falling back to the
  // last five weeks when there are none.
  const openForm = () => {
    if (pendingTickets.length > 0) {
      const dates = pendingTickets.map((t) => t.date).sort();
      setStartDate(dates[0]);
      setEndDate(dates[dates.length - 1]);
    } else {
      setStartDate(addDays(todayIso(), -35));
      setEndDate(todayIso());
    }
    setNotes('');
    setFormError('');
    setFormOpen(true);
  };

  const ticketsInRange = pendingTickets.filter(
    (ticket) => (!startDate || ticket.date >= startDate) && (!endDate || ticket.date <= endDate)
  );
  const flaggedInRange = ticketsInRange.filter((t) => t.needsReview).length;

  const handleFinalize = async (event) => {
    event.preventDefault();
    if (submitting) return;

    if (!startDate || !endDate) {
      setFormError('Choose both a start and an end date.');
      return;
    }
    if (startDate > endDate) {
      setFormError('The start date must come before the end date.');
      return;
    }
    if (ticketsInRange.length === 0) {
      setFormError('No unsubmitted receipts fall inside that period.');
      return;
    }

    setFormError('');
    setSubmitting(true);
    setProgress('Starting…');

    const result = await reimbursementService.finalizeReimbursement({
      userId: user.id,
      startIso: startDate,
      endIso: endDate,
      notes,
      onProgress: setProgress,
    });

    setSubmitting(false);
    setProgress('');

    if (!result.success) {
      setFormError(result.error);
      return;
    }

    setFormOpen(false);
    toast.success(
      `Reimbursement submitted — ${result.reimbursement.ticketCount} receipts, ` +
        `${formatCents(result.reimbursement.totalCents)}.`
    );
    await load();
  };

  const handleDelete = (reimbursement) =>
    setConfirm({
      title: 'Delete this reimbursement?',
      message:
        `${formatCents(reimbursement.totalCents)} across ${reimbursement.ticketCount} ` +
        'receipts. The receipts go back to unsubmitted so they can be claimed again.',
      run: async () => {
        const result = await reimbursementService.deleteReimbursement(reimbursement.id);
        if (!result.success) {
          toast.error(result.error);
          return;
        }
        toast.success('Reimbursement deleted and receipts released.');
        await load();
      },
    });

  if (loading) {
    return (
      <div className="loading">
        <div className="spinner" aria-hidden="true" />
        <p>Loading…</p>
      </div>
    );
  }

  return (
    <div className="reimbursement-manager">
      <div className="section-header">
        <h2>Reimbursements</h2>
      </div>

      <dl className="summary-card">
        <div className="summary-item">
          <dt>Unsubmitted receipts</dt>
          <dd>{pendingTickets.length}</dd>
        </div>
        <div className="summary-item">
          <dt>Unsubmitted total</dt>
          <dd>{formatCents(totalPending)}</dd>
        </div>
        <div className="summary-item">
          <dt>Submitted claims</dt>
          <dd>{reimbursements.length}</dd>
        </div>
      </dl>

      {pendingTickets.length > 0 ? (
        <button type="button" className="finalize-button" onClick={openForm}>
          Submit {pendingTickets.length} receipt{pendingTickets.length === 1 ? '' : 's'} for
          reimbursement
        </button>
      ) : (
        <p className="no-data">
          Nothing to submit — scan some receipts first.
        </p>
      )}

      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title="Submit a reimbursement"
        dismissible={!submitting}
        footer={
          <>
            <button
              type="submit"
              form="finalize-form"
              className="btn btn-primary"
              disabled={submitting || ticketsInRange.length === 0}
            >
              {submitting ? (progress || 'Working…') : 'Submit and generate documents'}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setFormOpen(false)}
              disabled={submitting}
            >
              Cancel
            </button>
          </>
        }
      >
        <form id="finalize-form" onSubmit={handleFinalize} noValidate>
          {formError && (
            <div className="error-message" role="alert">
              {formError}
            </div>
          )}

          <div className="form-row">
            <div className="form-group">
              <label className="form-label" htmlFor="period-start">
                From
              </label>
              <input
                id="period-start"
                type="date"
                className="form-input"
                value={startDate}
                max={endDate || todayIso()}
                onChange={(event) => setStartDate(event.target.value)}
                required
                disabled={submitting}
                data-autofocus
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="period-end">
                To
              </label>
              <input
                id="period-end"
                type="date"
                className="form-input"
                value={endDate}
                min={startDate}
                max={todayIso()}
                onChange={(event) => setEndDate(event.target.value)}
                required
                disabled={submitting}
              />
            </div>
          </div>

          {/* Live preview, so the totals are visible before committing. */}
          <div className="range-preview" aria-live="polite">
            <p>
              <strong>{ticketsInRange.length}</strong> receipt
              {ticketsInRange.length === 1 ? '' : 's'} in this period, totalling{' '}
              <strong>{formatCents(sumCents(ticketsInRange))}</strong>
            </p>
            {flaggedInRange > 0 && (
              <p className="range-preview-warning">
                {flaggedInRange} {flaggedInRange === 1 ? 'is' : 'are'} flagged for review.
                Check {flaggedInRange === 1 ? 'it' : 'them'} before submitting — receipts
                cannot be edited afterwards.
              </p>
            )}
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="reimbursement-notes">
              Notes (optional)
            </label>
            <textarea
              id="reimbursement-notes"
              className="form-input"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              rows={3}
              maxLength={500}
              disabled={submitting}
            />
          </div>
        </form>
      </Modal>

      <div className="reimbursements-list">
        <h3>History</h3>

        {reimbursements.length === 0 ? (
          <p className="no-data">No reimbursements submitted yet.</p>
        ) : (
          <ul className="reimbursements-grid">
            {reimbursements.map((reimbursement) => (
              <li key={reimbursement.id} className="reimbursement-card">
                <div className="reimb-header">
                  <span className={`reimb-status status-${reimbursement.status}`}>
                    {reimbursement.status}
                  </span>
                  <span className="reimb-date">
                    {formatDisplayDate(reimbursement.periodStart)} –{' '}
                    {formatDisplayDate(reimbursement.periodEnd)}
                  </span>
                </div>

                <div className="reimb-details">
                  <span>
                    {reimbursement.ticketCount} receipt
                    {reimbursement.ticketCount === 1 ? '' : 's'}
                  </span>
                  <strong className="reimb-amount">
                    {formatCents(reimbursement.totalCents)}
                  </strong>
                </div>

                {reimbursement.notes && <p className="reimb-notes">{reimbursement.notes}</p>}

                <div className="reimb-actions">
                  {reimbursement.pdfUrl && (
                    <a
                      href={reimbursement.pdfUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="download-link"
                    >
                      PDF
                    </a>
                  )}
                  {reimbursement.excelUrl && (
                    <a
                      href={reimbursement.excelUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="download-link"
                    >
                      Spreadsheet
                    </a>
                  )}
                  {reimbursement.status !== 'paid' && (
                    <button
                      type="button"
                      onClick={() => handleDelete(reimbursement)}
                      className="delete-link"
                    >
                      Delete
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <ConfirmModal
        open={Boolean(confirm)}
        title={confirm?.title ?? ''}
        message={confirm?.message ?? ''}
        confirmLabel="Delete"
        destructive
        onCancel={() => setConfirm(null)}
        onConfirm={async () => {
          const action = confirm;
          setConfirm(null);
          await action?.run();
        }}
      />
    </div>
  );
}
