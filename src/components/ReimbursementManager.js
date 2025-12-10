// Reimbursement Manager Component
import React, { useState, useEffect } from 'react';
import reimbursementService from '../services/reimbursementService';
import ticketService from '../services/ticketService';
import { fromDatabaseFormat } from '../utils/dateUtils';
import './ReimbursementManager.css';

const ReimbursementManager = ({ userId, userName }) => {
  const [tickets, setTickets] = useState([]);
  const [reimbursements, setReimbursements] = useState([]);
  const [loading, setLoading] = useState(false);
  const [showFinalizeForm, setShowFinalizeForm] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    loadData();
  }, [userId]);

  const loadData = async () => {
    setLoading(true);
    
    // Load all pending tickets (not finalized)
    const ticketsResult = await ticketService.getUserTickets();
    if (ticketsResult.success) {
      const pendingTickets = ticketsResult.tickets.filter(t => !t.is_finalized);
      setTickets(pendingTickets);
    }

    // Load reimbursements
    const reimbResult = await reimbursementService.getUserReimbursements();
    if (reimbResult.success) {
      setReimbursements(reimbResult.reimbursements);
    }

    setLoading(false);
  };

  const handleDeleteReimbursement = async (reimbursementId) => {
    if (!window.confirm('Are you sure you want to delete this reimbursement? This will un-finalize all linked tickets and cannot be undone.')) {
      return;
    }

    setLoading(true);
    setError('');
    setSuccess('');

    const result = await reimbursementService.deleteReimbursement(reimbursementId);
    
    if (result.success) {
      setSuccess('Reimbursement deleted successfully. Tickets have been un-finalized.');
      await loadData();
    } else {
      setError(result.error || 'Failed to delete reimbursement');
    }

    setLoading(false);
  };

  const handleFinalize = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!startDate || !endDate) {
      setError('Please select both start and end dates');
      return;
    }

    if (new Date(startDate) > new Date(endDate)) {
      setError('Start date must be before end date');
      return;
    }

    setLoading(true);

    const result = await reimbursementService.finalizeReimbursement(
      userId,
      startDate,
      endDate,
      notes
    );

    if (result.success) {
      setSuccess('Reimbursement finalized successfully!');
      setShowFinalizeForm(false);
      setStartDate('');
      setEndDate('');
      setNotes('');
      await loadData();
    } else {
      setError(result.error || 'Failed to finalize reimbursement');
    }

    setLoading(false);
  };

  const calculateDefaultDates = () => {
    // If we have tickets, use their actual date range
    if (tickets.length > 0) {
      const pendingTickets = tickets.filter(t => !t.is_finalized);
      if (pendingTickets.length > 0) {
        const ticketDates = pendingTickets.map(t => new Date(t.date)).sort((a, b) => a - b);
        const earliestDate = ticketDates[0];
        const latestDate = ticketDates[ticketDates.length - 1];
        
        return {
          start: earliestDate.toISOString().split('T')[0],
          end: latestDate.toISOString().split('T')[0]
        };
      }
    }

    // Default: last 35 days
    const end = new Date();
    const start = new Date();
    start.setDate(start.getDate() - 35);

    return {
      start: start.toISOString().split('T')[0],
      end: end.toISOString().split('T')[0]
    };
  };

  const handleQuickFinalize = async () => {
    const dates = calculateDefaultDates();
    setStartDate(dates.start);
    setEndDate(dates.end);
    setShowFinalizeForm(true);
  };

  if (loading && tickets.length === 0) {
    return <div className="loading">Loading...</div>;
  }

  const pendingTickets = tickets.filter(t => !t.is_finalized);
  const totalPending = pendingTickets.reduce((sum, t) => sum + parseFloat(t.cost), 0);

  return (
    <div className="reimbursement-manager">
      <div className="reimbursement-header">
        <h2>Reimbursement Management</h2>
        {userName && <p>User: {userName}</p>}
      </div>

      {/* Summary Card */}
      <div className="summary-card">
        <div className="summary-item">
          <span className="summary-label">Pending Tickets:</span>
          <span className="summary-value">{pendingTickets.length}</span>
        </div>
        <div className="summary-item">
          <span className="summary-label">Total Pending Amount:</span>
          <span className="summary-value">${totalPending.toFixed(2)}</span>
        </div>
        <div className="summary-item">
          <span className="summary-label">Completed Reimbursements:</span>
          <span className="summary-value">{reimbursements.length}</span>
        </div>
      </div>

      {/* Finalize Reimbursement */}
      {pendingTickets.length > 0 && (
        <div className="finalize-section">
          <button
            className="finalize-button"
            onClick={handleQuickFinalize}
            disabled={loading}
          >
            📄 Finalize Reimbursement ({pendingTickets.length} Pending Tickets)
          </button>
        </div>
      )}

      {/* Finalize Form */}
      {showFinalizeForm && (
        <div className="finalize-form">
          <h3>Finalize Reimbursement</h3>
          {error && <div className="error-message">{error}</div>}
          {success && <div className="success-message">{success}</div>}

          <form onSubmit={handleFinalize}>
            {pendingTickets.length > 0 && (
              <div style={{ 
                backgroundColor: '#e3f2fd', 
                padding: '15px', 
                borderRadius: '8px', 
                marginBottom: '20px',
                fontSize: '14px'
              }}>
                <strong>Available Tickets:</strong> {pendingTickets.length} tickets found
                <br />
                <strong>Date Range:</strong> {
                  pendingTickets.length > 0 ? 
                    `${fromDatabaseFormat(pendingTickets.reduce((min, t) => t.date < min.date ? t : min, pendingTickets[0]).date)} to ${fromDatabaseFormat(pendingTickets.reduce((max, t) => t.date > max.date ? t : max, pendingTickets[0]).date)}` 
                    : 'No tickets'
                }
                <br />
                <strong>Total Amount:</strong> ${totalPending.toFixed(2)}
              </div>
            )}
            <div className="form-row">
              <div className="form-group">
                <label>Start Date</label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  required
                />
              </div>
              <div className="form-group">
                <label>End Date</label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="form-group">
              <label>Notes (Optional)</label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
                placeholder="Additional notes..."
              />
            </div>

            <div className="form-actions">
              <button type="submit" className="submit-button" disabled={loading}>
                {loading ? 'Processing...' : 'Finalize & Generate PDF/Excel'}
              </button>
              <button
                type="button"
                className="cancel-button"
                onClick={() => {
                  setShowFinalizeForm(false);
                  setError('');
                  setSuccess('');
                }}
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Reimbursements List */}
      <div className="reimbursements-list">
        <h3>Reimbursement History</h3>
        {reimbursements.length === 0 ? (
          <p className="no-data">No reimbursements yet</p>
        ) : (
          <div className="reimbursements-grid">
            {reimbursements.map((reimb) => (
              <div key={reimb.id} className="reimbursement-card">
                <div className="reimb-header">
                  <span className="reimb-status">{reimb.status}</span>
                  <span className="reimb-date">
                    {fromDatabaseFormat(reimb.period_start)} - {fromDatabaseFormat(reimb.period_end)}
                  </span>
                </div>
                <div className="reimb-details">
                  <div>Tickets: {reimb.ticket_count}</div>
                  <div className="reimb-amount">Total: ${parseFloat(reimb.total_amount).toFixed(2)}</div>
                </div>
                <div className="reimb-actions">
                  {reimb.pdf_url && (
                    <a
                      href={reimb.pdf_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="download-link"
                    >
                      📄 PDF
                    </a>
                  )}
                  {reimb.excel_url && (
                    <a
                      href={reimb.excel_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="download-link"
                    >
                      📊 Excel
                    </a>
                  )}
                  <button
                    onClick={() => handleDeleteReimbursement(reimb.id)}
                    className="delete-link"
                    disabled={loading}
                  >
                    🗑️ Delete
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default ReimbursementManager;

