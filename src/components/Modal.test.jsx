import { describe, it, expect, vi } from 'vitest';
import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Modal, { ConfirmModal } from './Modal';

describe('Modal', () => {
  it('exposes itself as a labelled dialog', () => {
    render(
      <Modal open onClose={() => {}} title="Edit receipt">
        <p>Body</p>
      </Modal>
    );

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAccessibleName('Edit receipt');
  });

  it('renders nothing when closed', () => {
    render(
      <Modal open={false} onClose={() => {}} title="Hidden">
        <p>Body</p>
      </Modal>
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('moves focus into the dialog on open', async () => {
    render(
      <Modal open onClose={() => {}} title="Focus">
        <input aria-label="First field" data-autofocus />
      </Modal>
    );

    await vi.waitFor(() =>
      expect(screen.getByLabelText('First field')).toHaveFocus()
    );
  });

  it('closes on Escape', async () => {
    const onClose = vi.fn();
    render(
      <Modal open onClose={onClose} title="Escapable">
        <p>Body</p>
      </Modal>
    );

    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalled();
  });

  it('ignores Escape when it is not dismissible', async () => {
    const onClose = vi.fn();
    render(
      <Modal open onClose={onClose} title="Busy" dismissible={false}>
        <p>Body</p>
      </Modal>
    );

    await userEvent.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: /close dialog/i })).not.toBeInTheDocument();
  });

  // Without a trap, Tab walks out of the dialog and into the page underneath,
  // which is visually covered — the old modals had no trap at all.
  it('keeps Tab inside the dialog', async () => {
    render(
      <>
        <button type="button">Outside</button>
        <Modal open onClose={() => {}} title="Trapped">
          <input aria-label="Inside field" data-autofocus />
        </Modal>
      </>
    );

    const inside = screen.getByLabelText('Inside field');
    await vi.waitFor(() => expect(inside).toHaveFocus());

    // Cycle right through and make sure focus never lands on "Outside".
    for (let i = 0; i < 6; i++) {
      await userEvent.tab();
      expect(screen.getByRole('button', { name: 'Outside' })).not.toHaveFocus();
      expect(screen.getByRole('dialog')).toContainElement(document.activeElement);
    }
  });

  it('returns focus to where it came from on close', async () => {
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Open
          </button>
          <Modal open={open} onClose={() => setOpen(false)} title="Restoring">
            <p>Body</p>
          </Modal>
        </>
      );
    }

    render(<Harness />);
    const trigger = screen.getByRole('button', { name: 'Open' });

    await userEvent.click(trigger);
    await screen.findByRole('dialog');

    await userEvent.keyboard('{Escape}');
    await vi.waitFor(() => expect(trigger).toHaveFocus());
  });
});

describe('ConfirmModal', () => {
  it('reports the choice back', async () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();

    render(
      <ConfirmModal
        open
        title="Delete this receipt?"
        message="$9.90 on 2024-03-15."
        confirmLabel="Delete"
        destructive
        onConfirm={onConfirm}
        onCancel={onCancel}
      />
    );

    expect(screen.getByText('$9.90 on 2024-03-15.')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onConfirm).toHaveBeenCalledOnce();

    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it('locks both buttons while the action runs', () => {
    render(
      <ConfirmModal
        open
        title="Working"
        message="Please wait."
        busy
        onConfirm={() => {}}
        onCancel={() => {}}
      />
    );

    expect(screen.getByRole('button', { name: /working/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /cancel/i })).toBeDisabled();
  });
});
