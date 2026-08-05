import { useCallback, useEffect, useRef, useState } from 'react';
import CameraCapture from './CameraCapture';
import TicketFormModal from './TicketFormModal';
import TicketList from './TicketList';
import ImportProgress from './ImportProgress';
import { ConfirmModal } from '../../components/Modal';
import { useTickets } from '../../hooks/useTickets';
import { useToast } from '../../components/toastContext';
import ticketService from '../../services/ticketService';
import { parseReceipt } from '../../utils/ocr';
import { recognise, terminateOcrWorker } from '../../utils/ocrWorker';
import { prepareDataUrl, prepareImage } from '../../utils/image';
import { formatCents } from '../../lib/money';
import { logger } from '../../lib/logger';
import './TicketsScreen.css';

const EMPTY_IMPORT = { active: false, done: 0, total: 0, label: '', errors: [] };

export default function TicketsScreen({ user }) {
  const toast = useToast();

  const {
    tickets,
    pendingUploads,
    total,
    hasMore,
    loading,
    loadMore,
    refresh,
    saveTicket,
    online,
  } = useTickets(user.id, {
    onQueued: () =>
      toast.info('Saved on this device. It will upload when you are back online.'),
    onFlushed: ({ sent, dropped }) => {
      if (sent > 0) toast.success(`Uploaded ${sent} receipt${sent === 1 ? '' : 's'}.`);
      if (dropped > 0) {
        toast.error(
          `${dropped} receipt${dropped === 1 ? '' : 's'} could not be uploaded and ${
            dropped === 1 ? 'was' : 'were'
          } discarded.`
        );
      }
    },
  });

  const [cameraOpen, setCameraOpen] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [importState, setImportState] = useState(EMPTY_IMPORT);

  const imageInputRef = useRef(null);
  const excelInputRef = useRef(null);
  const previewUrlRef = useRef(null);
  const abortRef = useRef(null);

  // Object URLs and the OCR worker both leak if they outlive the screen.
  useEffect(
    () => () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      abortRef.current?.abort();
      void terminateOcrWorker();
    },
    []
  );

  const setPreview = useCallback((blob) => {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = blob ? URL.createObjectURL(blob) : null;
    return previewUrlRef.current;
  }, []);

  const closeForm = useCallback(() => {
    setForm(null);
    setPreview(null);
  }, [setPreview]);

  // ---------------------------------------------------------------------------
  // Scanning
  // ---------------------------------------------------------------------------

  const scanBlob = useCallback(
    async (ocrBlob, storageBlob) => {
      const { text, confidence } = await recognise(ocrBlob, {
        signal: abortRef.current?.signal,
      });
      const parsed = parseReceipt(text, confidence);

      return {
        mode: 'review',
        initial: { dateIso: parsed.dateIso ?? '', costCents: parsed.costCents },
        imageUrl: setPreview(storageBlob),
        imageBlob: storageBlob,
        ocrNotes: parsed.notes,
        ocrConfidence: confidence,
        ocrText: text,
        needsReview: parsed.needsReview,
      };
    },
    [setPreview]
  );

  const handleCapture = useCallback(
    async (dataUrl) => {
      setCameraOpen(false);
      setScanning(true);
      abortRef.current = new AbortController();

      try {
        const { ocrBlob, storageBlob } = await prepareDataUrl(dataUrl);
        setForm(await scanBlob(ocrBlob, storageBlob));
      } catch (error) {
        if (error.name !== 'AbortError') {
          logger.error('Scan failed', error);
          toast.error('That photo could not be scanned. Try again, or add it by hand.');
        }
      } finally {
        setScanning(false);
      }
    },
    [scanBlob, toast]
  );

  const cancelScan = useCallback(() => {
    abortRef.current?.abort();
    setScanning(false);
    setImportState(EMPTY_IMPORT);
  }, []);

  // ---------------------------------------------------------------------------
  // Bulk image upload
  // ---------------------------------------------------------------------------

  const handleImageFiles = useCallback(
    async (event) => {
      const files = Array.from(event.target.files ?? []);
      event.target.value = ''; // let the same file be picked again
      if (files.length === 0) return;

      // One image: scan it and open the review dialog, same as the camera.
      if (files.length === 1) {
        setScanning(true);
        abortRef.current = new AbortController();
        try {
          const { ocrBlob, storageBlob } = await prepareImage(files[0]);
          setForm(await scanBlob(ocrBlob, storageBlob));
        } catch (error) {
          if (error.name !== 'AbortError') {
            logger.error('Scan failed', error);
            toast.error('That image could not be scanned.');
          }
        } finally {
          setScanning(false);
        }
        return;
      }

      // Several images: scan and save each, reporting progress per file.
      abortRef.current = new AbortController();
      const errors = [];
      let saved = 0;
      let queued = 0;
      let flagged = 0;

      setImportState({ active: true, done: 0, total: files.length, label: '', errors: [] });

      for (const [index, file] of files.entries()) {
        if (abortRef.current.signal.aborted) break;

        setImportState((state) => ({
          ...state,
          done: index,
          label: file.name,
        }));

        try {
          const { ocrBlob, storageBlob } = await prepareImage(file);
          const { text, confidence } = await recognise(ocrBlob, {
            signal: abortRef.current.signal,
          });
          const parsed = parseReceipt(text, confidence);

          if (!parsed.dateIso || parsed.costCents === null) {
            errors.push({
              name: file.name,
              message: parsed.notes[0] ?? 'Could not read this receipt',
            });
            continue;
          }

          const result = await saveTicket({
            dateIso: parsed.dateIso,
            costCents: parsed.costCents,
            imageBlob: storageBlob,
            ocrText: text,
            confidence,
            // Anything uncertain is saved but flagged, so the user can fix it
            // from the list rather than being interrupted mid-batch.
            needsReview: parsed.needsReview,
          });

          if (result.status === 'saved') saved++;
          else if (result.status === 'queued') queued++;
          else errors.push({ name: file.name, message: result.error });

          if (parsed.needsReview && result.status !== 'failed') flagged++;
        } catch (error) {
          if (error.name === 'AbortError') break;
          logger.error(`Could not import ${file.name}`, error);
          errors.push({ name: file.name, message: 'Could not read this file' });
        }
      }

      setImportState({ ...EMPTY_IMPORT, errors });
      await refresh();

      if (saved + queued > 0) {
        toast.success(
          `Added ${saved + queued} receipt${saved + queued === 1 ? '' : 's'}` +
            (flagged > 0 ? ` — ${flagged} flagged for review.` : '.')
        );
      }
      if (errors.length > 0) {
        toast.error(
          `${errors.length} file${errors.length === 1 ? '' : 's'} could not be read.`
        );
      }
    },
    [scanBlob, saveTicket, refresh, toast]
  );

  // ---------------------------------------------------------------------------
  // Spreadsheet import
  // ---------------------------------------------------------------------------

  const handleExcelFile = useCallback(
    async (event) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file) return;

      setImportState({ active: true, done: 0, total: 0, label: file.name, errors: [] });

      try {
        const { parseSpreadsheet } = await import('../../utils/excelGenerator');
        const { rows, errors } = await parseSpreadsheet(file);

        if (rows.length === 0) {
          setImportState({ ...EMPTY_IMPORT, errors: errors.map(toImportError) });
          toast.error(
            errors[0]?.message ?? 'No usable rows were found in that spreadsheet.'
          );
          return;
        }

        setImportState((state) => ({ ...state, total: rows.length }));

        let saved = 0;
        const failures = errors.map(toImportError);

        for (const [index, row] of rows.entries()) {
          setImportState((state) => ({ ...state, done: index, label: `Row ${row.rowNumber}` }));

          const result = await saveTicket({
            dateIso: row.dateIso,
            costCents: row.costCents,
            imageBlob: null,
            needsReview: false,
          });

          if (result.status === 'failed') {
            failures.push({ name: `Row ${row.rowNumber}`, message: result.error });
          } else {
            saved++;
          }
        }

        setImportState({ ...EMPTY_IMPORT, errors: failures });
        await refresh();

        if (saved > 0) {
          toast.success(`Imported ${saved} receipt${saved === 1 ? '' : 's'}.`);
        }
        if (failures.length > 0) {
          toast.error(
            `${failures.length} row${failures.length === 1 ? '' : 's'} could not be imported.`
          );
        }
      } catch (error) {
        logger.error('Spreadsheet import failed', error);
        setImportState(EMPTY_IMPORT);
        toast.error('That file could not be read as a spreadsheet.');
      }
    },
    [saveTicket, refresh, toast]
  );

  const handleExport = useCallback(async () => {
    if (tickets.length === 0) {
      toast.info('There are no receipts to export yet.');
      return;
    }
    try {
      const { exportExcel } = await import('../../utils/excelGenerator');
      const all = await ticketService.getUserTickets({ page: 0, pageSize: 1000 });
      await exportExcel(all.success ? all.tickets : tickets, 'parking-receipts.xlsx');
      toast.success('Spreadsheet downloaded.');
    } catch (error) {
      logger.error('Export failed', error);
      toast.error('Could not build the spreadsheet.');
    }
  }, [tickets, toast]);

  // ---------------------------------------------------------------------------
  // Saving from the dialog
  // ---------------------------------------------------------------------------

  const handleSave = useCallback(
    async ({ dateIso, costCents }) => {
      setSaving(true);

      try {
        if (form?.mode === 'edit') {
          const result = await ticketService.updateTicket(form.ticketId, {
            dateIso,
            costCents,
            needsReview: false,
          });
          if (!result.success) {
            toast.error(result.error);
            return;
          }
          toast.success('Receipt updated.');
        } else {
          const result = await saveTicket({
            dateIso,
            costCents,
            imageBlob: form?.imageBlob ?? null,
            ocrText: form?.ocrText,
            confidence: form?.ocrConfidence,
            // The user has just confirmed the values, so clear the flag.
            needsReview: false,
          });

          if (result.status === 'failed') {
            toast.error(result.error);
            return;
          }
          if (result.status === 'saved') toast.success('Receipt saved.');
        }

        closeForm();
        await refresh();
      } finally {
        setSaving(false);
      }
    },
    [form, saveTicket, refresh, closeForm, toast]
  );

  const handleDelete = useCallback(
    (ticket) =>
      setConfirm({
        title: 'Delete this receipt?',
        message: `${formatCents(ticket.costCents)} on ${ticket.date}. This cannot be undone.`,
        confirmLabel: 'Delete',
        destructive: true,
        run: async () => {
          setBusyId(ticket.id);
          const result = await ticketService.deleteTicket(ticket.id);
          setBusyId(null);

          if (!result.success) {
            toast.error(result.error);
            return;
          }
          toast.success('Receipt deleted.');
          await refresh();
        },
      }),
    [refresh, toast]
  );

  const handleClearAll = useCallback(() => {
    const pendingCount = tickets.filter((t) => !t.isFinalized).length;

    if (pendingCount === 0) {
      toast.info('There are no unsubmitted receipts to clear.');
      return;
    }

    setConfirm({
      title: 'Clear unsubmitted receipts?',
      // Finalized receipts are the evidence behind a submitted claim; the old
      // "Clear All" deleted those too.
      message:
        `This deletes your ${pendingCount} unsubmitted receipt` +
        `${pendingCount === 1 ? '' : 's'}. Receipts already included in a ` +
        'reimbursement are kept. This cannot be undone.',
      confirmLabel: 'Delete them',
      destructive: true,
      run: async () => {
        const result = await ticketService.deleteAllPendingTickets();
        if (!result.success) {
          toast.error(result.error);
          return;
        }
        toast.success(`Deleted ${result.deleted} receipt${result.deleted === 1 ? '' : 's'}.`);
        await refresh();
      },
    });
  }, [tickets, refresh, toast]);

  const openImage = useCallback(
    async (ticket) => {
      const url = ticket.imageUrl ?? (await ticketService.getSignedImageUrl(ticket.imagePath));
      if (url) window.open(url, '_blank', 'noopener,noreferrer');
      else toast.error('That image is no longer available.');
    },
    [toast]
  );

  return (
    <>
      {!online && (
        <div className="offline-banner" role="status">
          <span aria-hidden="true">📴</span> Offline — receipts are saved on this device
          and upload automatically.
        </div>
      )}

      <div className="action-buttons">
        <button
          type="button"
          onClick={() => setCameraOpen(true)}
          className="action-button action-button-primary"
        >
          <span className="action-button-icon" aria-hidden="true">
            📷
          </span>
          <span>Scan a receipt</span>
        </button>

        <button
          type="button"
          onClick={() => imageInputRef.current?.click()}
          className="action-button"
        >
          <span className="action-button-icon" aria-hidden="true">
            🖼️
          </span>
          <span>Upload photos</span>
        </button>

        <button
          type="button"
          onClick={() => setForm({ mode: 'create', initial: null })}
          className="action-button"
        >
          <span className="action-button-icon" aria-hidden="true">
            ✏️
          </span>
          <span>Add by hand</span>
        </button>

        <button
          type="button"
          onClick={() => excelInputRef.current?.click()}
          className="action-button"
        >
          <span className="action-button-icon" aria-hidden="true">
            📊
          </span>
          <span>Import a spreadsheet</span>
        </button>

        <button type="button" onClick={handleExport} className="action-button action-button-success">
          <span className="action-button-icon" aria-hidden="true">
            📤
          </span>
          <span>Export</span>
        </button>

        <button
          type="button"
          onClick={handleClearAll}
          className="action-button action-button-danger"
        >
          <span className="action-button-icon" aria-hidden="true">
            🗑️
          </span>
          <span>Clear unsubmitted</span>
        </button>
      </div>

      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleImageFiles}
        hidden
      />
      <input
        ref={excelInputRef}
        type="file"
        accept=".xlsx,.xlsm"
        onChange={handleExcelFile}
        hidden
      />

      <CameraCapture
        open={cameraOpen}
        onCapture={handleCapture}
        onClose={() => setCameraOpen(false)}
        busy={scanning}
      />

      {scanning && (
        <div className="card scanning-card" role="status">
          <div className="spinner" aria-hidden="true" />
          <p>Reading the receipt…</p>
          <p className="scanning-hint">The first scan takes longer while the reader loads.</p>
          <button type="button" className="btn btn-secondary" onClick={cancelScan}>
            Cancel
          </button>
        </div>
      )}

      <ImportProgress state={importState} onCancel={cancelScan} />

      <TicketFormModal
        open={Boolean(form)}
        mode={form?.mode ?? 'create'}
        initial={form?.initial}
        imageUrl={form?.imageUrl}
        ocrNotes={form?.ocrNotes ?? []}
        ocrConfidence={form?.ocrConfidence ?? null}
        saving={saving}
        onSave={handleSave}
        onRetake={
          form?.mode === 'review'
            ? () => {
                closeForm();
                setCameraOpen(true);
              }
            : undefined
        }
        onClose={closeForm}
      />

      <TicketList
        tickets={tickets}
        pendingUploads={pendingUploads}
        loading={loading}
        total={total}
        hasMore={hasMore}
        onLoadMore={loadMore}
        onOpenImage={openImage}
        busyId={busyId}
        onEdit={(ticket) =>
          setForm({
            mode: 'edit',
            ticketId: ticket.id,
            initial: { dateIso: ticket.date, costCents: ticket.costCents },
            imageUrl: ticket.imageUrl,
          })
        }
        onDelete={handleDelete}
      />

      <ConfirmModal
        open={Boolean(confirm)}
        title={confirm?.title ?? ''}
        message={confirm?.message ?? ''}
        confirmLabel={confirm?.confirmLabel}
        destructive={confirm?.destructive}
        busy={busyId !== null}
        onCancel={() => setConfirm(null)}
        onConfirm={async () => {
          const action = confirm;
          setConfirm(null);
          await action?.run();
        }}
      />

      <section className="card tips-card">
        <h2>Getting a good scan</h2>
        <ul>
          <li>Hold the phone 20–30 cm above the receipt.</li>
          <li>Even light, no shadow across the paper and no glare.</li>
          <li>Lay the receipt flat and keep it all inside the frame.</li>
          <li>Wait for the camera to focus — the text should look sharp.</li>
          <li>Shoot straight down, not at an angle.</li>
        </ul>
      </section>
    </>
  );
}

function toImportError(error) {
  return { name: `Row ${error.rowNumber}`, message: error.message };
}
