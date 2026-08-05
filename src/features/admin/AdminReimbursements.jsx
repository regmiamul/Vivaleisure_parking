import { useCallback, useEffect, useMemo, useState } from 'react';
import { useToast } from '../../components/toastContext';
import { ConfirmModal } from '../../components/Modal';
import reimbursementService from '../../services/reimbursementService';
import { formatCents, sumCents } from '../../lib/money';
import { formatDisplayDate } from '../../utils/dateUtils';
import './AdminReimbursements.css';

/**
 * The admin view of everyone's claims.
 *
 * `getAllReimbursements()` existed in the service but nothing ever called it,
 * so an admin could not see anyone else's submissions and the 'paid' status in
 * the schema was unreachable from the UI.
 */
const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'finalized', label: 'Awaiting payment' },
  { key: 'paid', label: 'Paid' },
];

export default function AdminReimbursements() {
  const toast = useToast();

  const [reimbursements, setReimbursements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('finalized');
  const [busyId, setBusyId] = useState(null);
  const [confirm, setConfirm] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    const result = await reimbursementService.getAllReimbursements();

    if (result.success) {
      setReimbursements(
        await reimbursementService.withSignedUrlsAll(result.reimbursements)
      );
    } else {
      toast.error(result.error);
    }
    setLoading(false);
  }, [toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const visible = useMemo(
    () =>
      filter === 'all'
        ? reimbursements
        : reimbursements.filter((r) => r.status === filter),
    [reimbursements, filter]
  );

  const awaitingPayment = reimbursements.filter((r) => r.status !== 'paid');

  const setPaid = async (reimbursement, paid) => {
    setBusyId(reimbursement.id);
    const result = await reimbursementService.markPaid(reimbursement.id, paid);
    setBusyId(null);

    if (!result.success) {
      toast.error(result.error);
      return;
    }
    toast.success(
      paid
        ? `Marked ${formatCents(reimbursement.totalCents)} as paid.`
        : 'Moved back to awaiting payment.'
    );
    await load();
  };

  if (loading) {
    return (
      <div className="loading">
        <div className="spinner" aria-hidden="true" />
        <p>Loading claims…</p>
      </div>
    );
  }

  return (
    <div className="admin-reimbursements">
      <div className="section-header">
        <h2>All reimbursements</h2>
      </div>

      <dl className="summary-card">
        <div className="summary-item">
          <dt>Awaiting payment</dt>
          <dd>{awaitingPayment.length}</dd>
        </div>
        <div className="summary-item">
          <dt>Owed</dt>
          <dd>{formatCents(sumCents(awaitingPayment, (r) => r.totalCents))}</dd>
        </div>
        <div className="summary-item">
          <dt>Claims in total</dt>
          <dd>{reimbursements.length}</dd>
        </div>
      </dl>

      <div className="filter-tabs" role="tablist" aria-label="Filter claims by status">
        {FILTERS.map((option) => (
          <button
            key={option.key}
            type="button"
            role="tab"
            aria-selected={filter === option.key}
            className={`filter-tab ${filter === option.key ? 'active' : ''}`}
            onClick={() => setFilter(option.key)}
          >
            {option.label}
            <span className="filter-count">
              {option.key === 'all'
                ? reimbursements.length
                : reimbursements.filter((r) => r.status === option.key).length}
            </span>
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <p className="no-data">Nothing here.</p>
      ) : (
        <div className="table-scroll">
          <table className="admin-table">
            <thead>
              <tr>
                <th scope="col">Person</th>
                <th scope="col">Period</th>
                <th scope="col">Receipts</th>
                <th scope="col">Amount</th>
                <th scope="col">Status</th>
                <th scope="col">Documents</th>
                <th scope="col">Actions</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((reimbursement) => {
                const busy = busyId === reimbursement.id;
                return (
                  <tr key={reimbursement.id}>
                    <td>
                      <span className="user-name">
                        {reimbursement.user?.name ?? 'Unknown'}
                      </span>
                      <span className="user-email">{reimbursement.user?.email}</span>
                    </td>
                    <td>
                      {formatDisplayDate(reimbursement.periodStart)} –{' '}
                      {formatDisplayDate(reimbursement.periodEnd)}
                    </td>
                    <td>{reimbursement.ticketCount}</td>
                    <td className="amount-cell">{formatCents(reimbursement.totalCents)}</td>
                    <td>
                      <span className={`reimb-status status-${reimbursement.status}`}>
                        {reimbursement.status}
                      </span>
                      {reimbursement.paidAt && (
                        <span className="cell-hint">
                          {formatDisplayDate(reimbursement.paidAt.slice(0, 10))}
                        </span>
                      )}
                    </td>
                    <td>
                      <div className="doc-links">
                        {reimbursement.pdfUrl && (
                          <a
                            href={reimbursement.pdfUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            PDF
                          </a>
                        )}
                        {reimbursement.excelUrl && (
                          <a
                            href={reimbursement.excelUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            XLSX
                          </a>
                        )}
                      </div>
                    </td>
                    <td>
                      {reimbursement.status === 'paid' ? (
                        <button
                          type="button"
                          className="row-action"
                          disabled={busy}
                          onClick={() =>
                            setConfirm({
                              title: 'Mark as unpaid?',
                              message: `This moves ${formatCents(
                                reimbursement.totalCents
                              )} for ${reimbursement.user?.name} back to awaiting payment.`,
                              run: () => setPaid(reimbursement, false),
                            })
                          }
                        >
                          {busy ? '…' : 'Mark unpaid'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="row-action row-action-primary"
                          disabled={busy}
                          onClick={() =>
                            setConfirm({
                              title: 'Mark as paid?',
                              message: `${formatCents(reimbursement.totalCents)} to ${
                                reimbursement.user?.name
                              } for ${reimbursement.ticketCount} receipts.`,
                              run: () => setPaid(reimbursement, true),
                            })
                          }
                        >
                          {busy ? '…' : 'Mark paid'}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirm)}
        title={confirm?.title ?? ''}
        message={confirm?.message ?? ''}
        confirmLabel="Confirm"
        busy={busyId !== null}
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
