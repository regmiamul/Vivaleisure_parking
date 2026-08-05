import './ImportProgress.css';

/**
 * Per-file progress for bulk operations.
 *
 * The old bulk upload showed a single generic spinner for the whole batch, so
 * a 20-receipt import looked identical to a hung app for several minutes, with
 * no way to stop it.
 */
export default function ImportProgress({ state, onCancel }) {
  const { active, done, total, label, errors } = state;

  if (!active && errors.length === 0) return null;

  const percent = total > 0 ? Math.round((done / total) * 100) : 0;

  return (
    <section className="card import-progress" aria-live="polite">
      {active && (
        <>
          <div className="import-progress-header">
            <h2>
              {total > 0 ? `Importing ${done + 1} of ${total}` : 'Reading the file…'}
            </h2>
            <button type="button" className="btn btn-secondary btn-small" onClick={onCancel}>
              Cancel
            </button>
          </div>

          <div
            className="progress-track"
            role="progressbar"
            aria-valuenow={percent}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Import progress"
          >
            <div className="progress-fill" style={{ width: `${percent}%` }} />
          </div>

          {label && <p className="import-progress-label">{label}</p>}
        </>
      )}

      {errors.length > 0 && (
        <details className="import-errors" open={!active}>
          <summary>
            {errors.length} item{errors.length === 1 ? '' : 's'} could not be imported
          </summary>
          <ul>
            {errors.slice(0, 25).map((error, index) => (
              <li key={`${error.name}-${index}`}>
                <strong>{error.name}:</strong> {error.message}
              </li>
            ))}
            {errors.length > 25 && <li>…and {errors.length - 25} more</li>}
          </ul>
        </details>
      )}
    </section>
  );
}
