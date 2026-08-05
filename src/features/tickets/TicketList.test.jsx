import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import TicketList from './TicketList';
import { toTicket } from '../../lib/mappers';

/** Build an app-shaped ticket by putting a database row through the mapper. */
function ticketFromRow(overrides = {}) {
  return toTicket({
    id: 'ticket-1',
    user_id: 'user-1',
    date: '2024-03-15',
    cost_cents: 990,
    image_path: null,
    ocr_text: '',
    confidence: 88,
    needs_review: false,
    is_finalized: false,
    created_at: '2024-03-15T10:00:00Z',
    updated_at: '2024-03-15T10:00:00Z',
    ...overrides,
  });
}

const noop = () => {};

function renderList(props = {}) {
  return render(
    <TicketList
      tickets={[]}
      pendingUploads={[]}
      loading={false}
      total={0}
      hasMore={false}
      onLoadMore={noop}
      onEdit={noop}
      onDelete={noop}
      onOpenImage={noop}
      {...props}
    />
  );
}

describe('TicketList', () => {
  it('renders the date and amount', () => {
    renderList({ tickets: [ticketFromRow()], total: 1 });

    expect(screen.getByText('15/03/24')).toBeInTheDocument();
    expect(screen.getByText('$9.90')).toBeInTheDocument();
  });

  // The regression: the list checked `entry.needsReview` while rows from the
  // database carry `needs_review`, so this badge was unreachable. Building the
  // fixture from a raw row through the mapper is what makes the test meaningful
  // — pass a hand-written camelCase object and the bug hides again.
  it('shows the review badge for a flagged receipt', () => {
    renderList({ tickets: [ticketFromRow({ needs_review: true })], total: 1 });
    expect(screen.getByText(/needs review/i)).toBeInTheDocument();
  });

  it('does not show the review badge for a clean receipt', () => {
    renderList({ tickets: [ticketFromRow({ needs_review: false })], total: 1 });
    expect(screen.queryByText(/needs review/i)).not.toBeInTheDocument();
  });

  it('marks a submitted receipt and hides its edit controls', () => {
    renderList({ tickets: [ticketFromRow({ is_finalized: true })], total: 1 });

    expect(screen.getByText(/submitted/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /edit/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /delete/i })).not.toBeInTheDocument();
  });

  it('hides the review badge once a receipt is submitted', () => {
    renderList({
      tickets: [ticketFromRow({ needs_review: true, is_finalized: true })],
      total: 1,
    });
    expect(screen.queryByText(/needs review/i)).not.toBeInTheDocument();
  });

  // The old code passed the array index into the edit handler, which pointed at
  // a different receipt once the list reloaded and re-sorted.
  it('passes the whole ticket to the edit handler, not an index', async () => {
    const onEdit = vi.fn();
    const tickets = [
      ticketFromRow({ id: 'a', date: '2024-03-15' }),
      ticketFromRow({ id: 'b', date: '2024-03-14', cost_cents: 500 }),
    ];
    renderList({ tickets, total: 2, onEdit });

    await userEvent.click(screen.getAllByRole('button', { name: /edit the receipt/i })[1]);

    expect(onEdit).toHaveBeenCalledOnce();
    expect(onEdit.mock.calls[0][0].id).toBe('b');
  });

  it('shows queued offline receipts alongside saved ones', () => {
    renderList({
      tickets: [ticketFromRow()],
      total: 1,
      pendingUploads: [{ id: 'queued-1', dateIso: '2024-03-16', costCents: 450 }],
    });

    // The banner and the per-row badge both say this, hence getAllByText.
    expect(screen.getAllByText(/waiting to upload/i).length).toBeGreaterThan(0);
    expect(screen.getByRole('status')).toHaveTextContent(/1 receipt waiting to upload/i);
    expect(screen.getByText('$4.50')).toBeInTheDocument();
  });

  it('shows the empty state when there is nothing at all', () => {
    renderList();
    expect(screen.getByText(/no receipts yet/i)).toBeInTheDocument();
  });

  it('offers to load more only when more exist', () => {
    const { rerender } = renderList({ tickets: [ticketFromRow()], total: 60, hasMore: true });
    expect(screen.getByRole('button', { name: /show more/i })).toBeInTheDocument();

    rerender(
      <TicketList
        tickets={[ticketFromRow()]}
        pendingUploads={[]}
        loading={false}
        total={1}
        hasMore={false}
        onLoadMore={noop}
        onEdit={noop}
        onDelete={noop}
        onOpenImage={noop}
      />
    );
    expect(screen.queryByRole('button', { name: /show more/i })).not.toBeInTheDocument();
  });
});
