import { useEffect, useState } from 'react';
import Modal from '../../components/Modal';
import { formatCents, parseCostOrError } from '../../lib/money';
import { todayIso, validateReceiptDate } from '../../utils/dateUtils';
import './TicketFormModal.css';

/**
 * One dialog for adding, reviewing and editing a receipt.
 *
 * The app previously had three near-identical modals with three copies of the
 * validation, which is how the review flow ended up accepting values the manual
 * flow rejected.
 *
 * Dates use `<input type="date">`: it yields ISO directly, opens a native
 * picker on a phone, and removes the DD/MM/YY text parsing entirely.
 */
export default function TicketFormModal({
  open,
  mode = 'create', // 'create' | 'review' | 'edit'
  initial,
  imageUrl,
  ocrNotes = [],
  ocrConfidence = null,
  saving = false,
  onSave,
  onRetake,
  onClose,
}) {
  const [dateIso, setDateIso] = useState('');
  const [amount, setAmount] = useState('');
  const [errors, setErrors] = useState({});

  useEffect(() => {
    if (!open) return;
    setDateIso(initial?.dateIso ?? '');
    setAmount(
      initial?.costCents != null ? formatCents(initial.costCents, { symbol: false }) : ''
    );
    setErrors({});
  }, [open, initial]);

  const handleSubmit = (event) => {
    event.preventDefault();
    if (saving) return;

    const nextErrors = {};

    const dateCheck = validateReceiptDate(dateIso);
    if (!dateCheck.ok) nextErrors.date = dateCheck.error;

    const costCheck = parseCostOrError(amount);
    if ('error' in costCheck) nextErrors.amount = costCheck.error;

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    onSave({ dateIso, costCents: costCheck.cents });
  };

  const title =
    mode === 'edit'
      ? 'Edit receipt'
      : mode === 'review'
        ? 'Check the scan'
        : 'Add a receipt';

  return (
    <Modal
      open={open}
      onClose={saving ? () => {} : onClose}
      title={title}
      dismissible={!saving}
      size={imageUrl ? 'large' : 'medium'}
      footer={
        <>
          <button
            type="submit"
            form="ticket-form"
            className="btn btn-primary"
            disabled={saving}
          >
            {saving ? 'Saving…' : 'Save receipt'}
          </button>
          {onRetake && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onRetake}
              disabled={saving}
            >
              Retake photo
            </button>
          )}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
            disabled={saving}
          >
            Cancel
          </button>
        </>
      }
    >
      {ocrNotes.length > 0 && (
        <div className="ocr-notes" role="status">
          <strong>Please check:</strong>
          <ul>
            {ocrNotes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </div>
      )}

      {imageUrl && (
        <div className="ticket-preview">
          <img src={imageUrl} alt="The receipt you photographed" />
        </div>
      )}

      <form id="ticket-form" onSubmit={handleSubmit} noValidate>
        <div className="form-group">
          <label className="form-label" htmlFor="ticket-date">
            Date
          </label>
          <input
            id="ticket-date"
            type="date"
            className="form-input"
            value={dateIso}
            max={todayIso()}
            onChange={(event) => setDateIso(event.target.value)}
            required
            data-autofocus
            aria-invalid={Boolean(errors.date)}
            aria-describedby={errors.date ? 'ticket-date-error' : undefined}
          />
          {errors.date && (
            <p className="form-error" id="ticket-date-error" role="alert">
              {errors.date}
            </p>
          )}
        </div>

        <div className="form-group">
          <label className="form-label" htmlFor="ticket-amount">
            Amount
          </label>
          <div className="amount-field">
            <span className="amount-prefix" aria-hidden="true">
              $
            </span>
            <input
              id="ticket-amount"
              type="text"
              /* decimal, not number: a numeric keypad without a spinner, and
                 no silent value loss when the field is momentarily invalid */
              inputMode="decimal"
              className="form-input"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              placeholder="0.00"
              required
              aria-invalid={Boolean(errors.amount)}
              aria-describedby={errors.amount ? 'ticket-amount-error' : undefined}
            />
          </div>
          {errors.amount && (
            <p className="form-error" id="ticket-amount-error" role="alert">
              {errors.amount}
            </p>
          )}
        </div>

        {ocrConfidence !== null && ocrConfidence > 0 && (
          <p className={`ocr-confidence ${ocrConfidence >= 70 ? 'good' : 'poor'}`}>
            Scan quality: {Math.round(ocrConfidence)}%
          </p>
        )}
      </form>
    </Modal>
  );
}
