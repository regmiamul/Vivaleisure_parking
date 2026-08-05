import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import TicketFormModal from './TicketFormModal';

function renderForm(props = {}) {
  return render(
    <TicketFormModal
      open
      mode="create"
      initial={null}
      saving={false}
      onSave={() => {}}
      onClose={() => {}}
      {...props}
    />
  );
}

describe('TicketFormModal', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2024-06-15T10:00:00'));
  });
  afterEach(() => vi.useRealTimers());

  it('saves a valid receipt as an ISO date and integer cents', async () => {
    const onSave = vi.fn();
    renderForm({ onSave });

    await userEvent.type(screen.getByLabelText(/date/i), '2024-06-10');
    await userEvent.type(screen.getByLabelText(/amount/i), '12.50');
    await userEvent.click(screen.getByRole('button', { name: /save receipt/i }));

    expect(onSave).toHaveBeenCalledWith({ dateIso: '2024-06-10', costCents: 1250 });
  });

  it('accepts an amount typed with a dollar sign', async () => {
    const onSave = vi.fn();
    renderForm({ onSave });

    await userEvent.type(screen.getByLabelText(/date/i), '2024-06-10');
    await userEvent.type(screen.getByLabelText(/amount/i), '$8.00');
    await userEvent.click(screen.getByRole('button', { name: /save receipt/i }));

    expect(onSave).toHaveBeenCalledWith({ dateIso: '2024-06-10', costCents: 800 });
  });

  it('refuses a future date and says so', async () => {
    const onSave = vi.fn();
    renderForm({ onSave });

    await userEvent.type(screen.getByLabelText(/date/i), '2025-01-01');
    await userEvent.type(screen.getByLabelText(/amount/i), '5.00');
    await userEvent.click(screen.getByRole('button', { name: /save receipt/i }));

    expect(onSave).not.toHaveBeenCalled();
    expect(await screen.findByRole('alert')).toHaveTextContent(/future/i);
  });

  it('refuses an unparseable amount', async () => {
    const onSave = vi.fn();
    renderForm({ onSave });

    await userEvent.type(screen.getByLabelText(/date/i), '2024-06-10');
    await userEvent.type(screen.getByLabelText(/amount/i), 'abc');
    await userEvent.click(screen.getByRole('button', { name: /save receipt/i }));

    expect(onSave).not.toHaveBeenCalled();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  it('refuses zero', async () => {
    const onSave = vi.fn();
    renderForm({ onSave });

    await userEvent.type(screen.getByLabelText(/date/i), '2024-06-10');
    await userEvent.type(screen.getByLabelText(/amount/i), '0');
    await userEvent.click(screen.getByRole('button', { name: /save receipt/i }));

    expect(onSave).not.toHaveBeenCalled();
    expect(await screen.findByRole('alert')).toHaveTextContent(/greater than zero/i);
  });

  it('pre-fills from an existing receipt when editing', () => {
    renderForm({
      mode: 'edit',
      initial: { dateIso: '2024-03-15', costCents: 990 },
    });

    expect(screen.getByLabelText(/date/i)).toHaveValue('2024-03-15');
    expect(screen.getByLabelText(/amount/i)).toHaveValue('9.90');
  });

  it('surfaces what the scanner was unsure about', () => {
    renderForm({
      mode: 'review',
      initial: { dateIso: '2024-03-15', costCents: null },
      ocrNotes: ['No amount found', 'Date could be DD/MM or MM/DD — please confirm'],
    });

    expect(screen.getByText('No amount found')).toBeInTheDocument();
    expect(screen.getByText(/DD\/MM or MM\/DD/)).toBeInTheDocument();
  });

  it('disables every action while a save is in flight', () => {
    renderForm({ saving: true, onRetake: () => {} });

    expect(screen.getByRole('button', { name: /saving/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /retake/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /cancel/i })).toBeDisabled();
  });

  it('only offers Retake when reviewing a photo', () => {
    const { rerender } = renderForm({ mode: 'create' });
    expect(screen.queryByRole('button', { name: /retake/i })).not.toBeInTheDocument();

    rerender(
      <TicketFormModal
        open
        mode="review"
        initial={null}
        saving={false}
        onSave={() => {}}
        onClose={() => {}}
        onRetake={() => {}}
      />
    );
    expect(screen.getByRole('button', { name: /retake/i })).toBeInTheDocument();
  });
});
