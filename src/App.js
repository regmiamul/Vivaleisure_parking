// App.jsx

import React, { useState, useEffect, useRef, useCallback } from 'react';
import Tesseract from 'tesseract.js';
import { saveAs } from 'file-saver';
import ExcelJS from 'exceljs';
import Webcam from 'react-webcam';
import * as XLSX from 'xlsx';
import authService from './services/authService';
import ticketService from './services/ticketService';
import Login from './components/Login';
import UserManagement from './components/UserManagement';
import ReimbursementManager from './components/ReimbursementManager';
import { exportExcelWithTotals } from './utils/excelGenerator';

const App = () => {
  const [user, setUser] = useState(null);
  const [data, setData] = useState([]);
  const [scanning, setScanning] = useState(false);
  const [showCamera, setShowCamera] = useState(false);
  const [showManualEntry, setShowManualEntry] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showUserManagement, setShowUserManagement] = useState(false);
  const [showReimbursements, setShowReimbursements] = useState(false);
  const [editingIndex, setEditingIndex] = useState(null);
  const [manualDate, setManualDate] = useState('');
  const [manualCost, setManualCost] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editCost, setEditCost] = useState('');
  const webcamRef = useRef(null);
  const fileInputRef = useRef(null);

  useEffect(() => {
    // Check if user is logged in
    const currentUser = authService.getCurrentUser();
    if (currentUser) {
      setUser(currentUser);
      loadTickets();
    }
  }, []);

  const loadTickets = async () => {
    const result = await ticketService.getUserTickets();
    if (result.success) {
      setData(result.tickets);
    }
  };

  const handleLogin = (loggedInUser) => {
    setUser(loggedInUser);
    loadTickets();
  };

  const handleLogout = () => {
    authService.logout();
    setUser(null);
    setData([]);
  };

  // Enhanced OCR processing with multiple extraction methods
  const processImage = async (imageData) => {
    try {
      // Use better OCR settings for higher accuracy
      const result = await Tesseract.recognize(imageData, 'eng', {
        logger: m => {
          if (m.status === 'recognizing text') {
            // Can show progress if needed
          }
        }
      });
      
      const rawText = result.data.text;
      const confidence = result.data.confidence;

      // Clean and normalize text
      let cleanText = rawText
        .replace(/[^\x20-\x7E\n]/g, '') // Remove non-printable chars except newlines
        .replace(/\s+/g, ' ') // Normalize whitespace
        .replace(/\n+/g, '\n'); // Normalize newlines

      // Extract date using multiple patterns and fallbacks
      const extractedDate = extractDate(cleanText);
      
      // Extract cost using multiple patterns and fallbacks
      const extractedCost = extractCost(cleanText);

      return {
        date: extractedDate,
        cost: extractedCost,
        image: imageData,
        rawText: cleanText.substring(0, 500), // Store first 500 chars for debugging
        confidence: confidence || 0,
        needsReview: extractedDate === 'Not found' || extractedCost === 'Not found'
      };
    } catch (error) {
      console.error('OCR Error:', error);
      return {
        date: 'Error',
        cost: 'Error',
        image: imageData,
        rawText: '',
        confidence: 0,
        needsReview: true
      };
    }
  };

  // Robust date extraction with multiple patterns
  const extractDate = (text) => {
    const datePatterns = [
      // Receipt date patterns: DD/MM/YY HH:MM or MM/DD/YY HH:MM
      /(?:receipt|date|issued)[\s:]*(\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4})\s*(\d{1,2}:\d{2})?/i,
      // Entry date patterns
      /(?:entry|entered)[\s:]*(\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4})\s*(\d{1,2}:\d{2})?/i,
      // Exit date patterns
      /(?:exit|exited)[\s:]*(\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4})\s*(\d{1,2}:\d{2})?/i,
      // Transaction date
      /(?:transaction|trans)[\s:]*(\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4})\s*(\d{1,2}:\d{2})?/i,
      // General date patterns with time
      /(\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4})\s+(\d{1,2}:\d{2}(?::\d{2})?)/,
      // Date without time (prioritize recent dates)
      /(\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4})/,
    ];

    for (const pattern of datePatterns) {
      const match = text.match(pattern);
      if (match) {
        const datePart = match[1] || match[0];
        const timePart = match[2] || '';
        
        // Normalize date format
        let normalizedDate = datePart.trim();
        if (timePart) {
          normalizedDate += ` ${timePart.trim()}`;
        }
        
        // Validate date is reasonable (not too old or future)
        if (isValidDate(normalizedDate)) {
          return normalizedDate;
        }
      }
    }

    // Fallback: find any date-like pattern
    const fallbackMatch = text.match(/(\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4})/);
    if (fallbackMatch) {
      return fallbackMatch[1];
    }

    return 'Not found';
  };

  // Robust cost extraction with multiple patterns
  const extractCost = (text) => {
    const costPatterns = [
      // Total paid (highest priority)
      /(?:total\s+paid|amount\s+paid|paid|payment)[\s:]*\$?\s*(\d+\.\d{2})/i,
      // Net total
      /(?:net\s+total|net)[\s:]*\$?\s*(\d+\.\d{2})/i,
      // Gross total
      /(?:gross\s+total|gross)[\s:]*\$?\s*(\d+\.\d{2})/i,
      // Total (with context)
      /(?:^|\n)\s*total[\s:]*\$?\s*(\d+\.\d{2})/i,
      // Amount with $ sign
      /\$\s*(\d+\.\d{2})/,
      // Amount without $ sign but with decimal
      /(\d+\.\d{2})/,
    ];

    const foundAmounts = [];
    
    for (const pattern of costPatterns) {
      const matches = [...text.matchAll(new RegExp(pattern, 'gi'))];
      matches.forEach(match => {
        const amount = parseFloat(match[1]);
        if (amount > 0 && amount < 10000) { // Reasonable range
          foundAmounts.push({
            amount,
            match: match[0],
            pattern: pattern.toString()
          });
        }
      });
    }

    // Prioritize: Total Paid > Net Total > Gross Total > Any amount
    if (foundAmounts.length > 0) {
      // Sort by amount (usually total is highest)
      foundAmounts.sort((a, b) => b.amount - a.amount);
      
      // Prefer "total paid" or "net total" if found
      const totalPaid = foundAmounts.find(a => 
        a.match.toLowerCase().includes('paid') || 
        a.match.toLowerCase().includes('net')
      );
      
      if (totalPaid) {
        return `$${totalPaid.amount.toFixed(2)}`;
      }
      
      // Otherwise use the highest amount
      return `$${foundAmounts[0].amount.toFixed(2)}`;
    }

    return 'Not found';
  };

  // Validate date is reasonable
  const isValidDate = (dateString) => {
    try {
      const parts = dateString.split(/[\/\-\.\s]/);
      if (parts.length < 3) return false;
      
      let day = parseInt(parts[0]);
      let month = parseInt(parts[1]);
      let year = parseInt(parts[2]);
      
      // Handle 2-digit years
      if (year < 100) {
        year = year < 50 ? 2000 + year : 1900 + year;
      }
      
      // Basic validation
      if (month < 1 || month > 12) return false;
      if (day < 1 || day > 31) return false;
      if (year < 2020 || year > 2030) return false;
      
      const date = new Date(year, month - 1, day);
      return date.getFullYear() === year && 
             date.getMonth() === month - 1 && 
             date.getDate() === day;
    } catch {
      return false;
    }
  };

  // Compress image to reduce storage size
  const compressImage = (imageDataUrl, maxWidth = 800, quality = 0.7) => {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;

        // Calculate new dimensions
        if (width > maxWidth) {
          height = (height * maxWidth) / width;
          width = maxWidth;
        }

        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);

        // Convert to compressed JPEG
        const compressedDataUrl = canvas.toDataURL('image/jpeg', quality);
        resolve(compressedDataUrl);
      };
      img.onerror = () => resolve(imageDataUrl); // Fallback to original if compression fails
      img.src = imageDataUrl;
    });
  };

  const readFileAsDataURL = (file) => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result);
      reader.readAsDataURL(file);
    });
  };


  const handleCameraScan = () => {
    setShowCamera(true);
  };

  const capture = useCallback(async () => {
    const imageSrc = webcamRef.current.getScreenshot();
    if (imageSrc) {
      setShowCamera(false);
      setScanning(true);
      
      // Compress image before processing
      const compressedImage = await compressImage(imageSrc, 800, 0.7);
      const entry = await processImage(compressedImage);
      
      // Compress image further for storage
      entry.image = await compressImage(compressedImage, 600, 0.6);
      
      // Save to Supabase
      const result = await ticketService.createTicket(entry);
      if (result.success) {
        await loadTickets();
        
        // Show edit modal if data needs review
        if (entry.needsReview) {
          // Reload tickets to get the new one, then find its index
          const ticketsResult = await ticketService.getUserTickets();
          if (ticketsResult.success && ticketsResult.tickets.length > 0) {
            const newTicket = ticketsResult.tickets.find(t => 
              t.date === entry.date && parseFloat(t.cost) === parseFloat(entry.cost.replace('$', ''))
            );
            if (newTicket) {
              const index = ticketsResult.tickets.findIndex(t => t.id === newTicket.id);
              setEditingIndex(index);
              setEditDate(entry.date);
              setEditCost(entry.cost);
              setShowEditModal(true);
            }
          }
        }
      } else {
        alert('Error saving ticket: ' + result.error);
        return;
      }
      
      setScanning(false);
    }
  }, [data]);

  const handleUploadFile = () => {
    fileInputRef.current?.click();
  };

  const handleBulkUpload = async (event) => {
    const files = Array.from(event.target.files);
    if (files.length === 0) return;

    setScanning(true);
    const entries = [];

    for (const file of files) {
      const imageData = await readFileAsDataURL(file);
      
      // Compress image before processing
      const compressedImage = await compressImage(imageData, 800, 0.7);
      const entry = await processImage(compressedImage);
      
      // Compress further for storage
      entry.image = await compressImage(compressedImage, 600, 0.6);
      
      entries.push(entry);
      
      // If entry needs review, show edit modal for last entry
      if (entry.needsReview && entries.length === files.length) {
        setTimeout(() => {
          setEditingIndex(data.length + entries.length - 1);
          setEditDate(entry.date);
          setEditCost(entry.cost);
          setShowEditModal(true);
        }, 100);
      }
    }

    const sorted = entries.sort((a, b) => {
      const d1 = new Date(a.date);
      const d2 = new Date(b.date);
      return d1 - d2;
    });

    const newData = [...data, ...sorted].sort((a, b) => {
      const d1 = new Date(a.date);
      const d2 = new Date(b.date);
      return d1 - d2;
    });

    // Save each ticket to Supabase
    for (const entry of sorted) {
      const result = await ticketService.createTicket(entry);
      if (!result.success) {
        alert(`Error saving ticket: ${result.error}`);
      }
    }
    
    await loadTickets();
    setScanning(false);
  };

  const handleManualEntry = () => {
    setShowManualEntry(true);
  };

  const saveManualEntry = async () => {
    if (manualDate && manualCost) {
      const entry = {
        date: manualDate,
        cost: manualCost.startsWith('$') ? manualCost : `$${manualCost}`,
        image: ''
      };
      const newData = [...data, entry].sort((a, b) => {
        const d1 = new Date(a.date);
        const d2 = new Date(b.date);
        return d1 - d2;
      });
      // Update ticket in Supabase
      const ticket = data[editingIndex];
      const result = await ticketService.updateTicket(ticket.id, {
        date: editDate,
        cost: editCost.startsWith('$') ? editCost : `$${editCost}`,
        needs_review: false
      });
      
      if (result.success) {
        await loadTickets();
      } else {
        alert('Error updating ticket: ' + result.error);
        return;
      }
      setManualDate('');
      setManualCost('');
      setShowManualEntry(false);
    }
  };

  const handleImportExcel = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.xlsx,.xls';
    input.onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;

      const reader = new FileReader();
      reader.onload = async (e) => {
        const fileData = new Uint8Array(e.target.result);
        const workbook = XLSX.read(fileData, { type: 'array' });
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];
        const jsonData = XLSX.utils.sheet_to_json(worksheet);

        const importedData = jsonData.map(row => ({
          date: row.Date || row.date || '',
          cost: row.Cost || row.cost || '',
          image: row.Image || row.image || ''
        }));

        const newData = [...data, ...importedData].sort((a, b) => {
          const d1 = new Date(a.date);
          const d2 = new Date(b.date);
          return d1 - d2;
        });

        // Import tickets to Supabase
        for (const entry of importedData) {
          if (entry.date && entry.cost) {
            await ticketService.createTicket(entry);
          }
        }
        await loadTickets();
      };
      reader.readAsArrayBuffer(file);
    };
    input.click();
  };

  const exportToExcel = async () => {
    // Use the new excel generator with totals
    await exportExcelWithTotals(data, 'parking_receipts.xlsx');
  };

  const clearData = async () => {
    if (window.confirm("Are you sure you want to clear all scanned data?")) {
      // Delete all tickets
      for (const ticket of data) {
        await ticketService.deleteTicket(ticket.id);
      }
      await loadTickets();
    }
  };

  const handleEdit = (index) => {
    const entry = data[index];
    setEditingIndex(index);
    setEditDate(entry.date);
    setEditCost(entry.cost);
    setShowEditModal(true);
  };

  const saveEdit = async () => {
    if (editingIndex !== null && editDate && editCost) {
      const newData = [...data];
      newData[editingIndex] = {
        ...newData[editingIndex],
        date: editDate,
        cost: editCost.startsWith('$') ? editCost : `$${editCost}`,
        needsReview: false
      };
      // Update ticket in Supabase
      const ticket = data[editingIndex];
      const result = await ticketService.updateTicket(ticket.id, {
        date: editDate,
        cost: editCost.startsWith('$') ? editCost : `$${editCost}`,
        needs_review: false
      });
      
      if (result.success) {
        await loadTickets();
        setShowEditModal(false);
      } else {
        alert('Error updating ticket: ' + result.error);
        return;
      }
      setEditingIndex(null);
      setEditDate('');
      setEditCost('');
    }
  };

  // Show login if not authenticated
  if (!user) {
    return <Login onLogin={handleLogin} />;
  }

  return (
    <div style={{
      fontFamily: 'Arial, sans-serif',
      padding: '20px',
      maxWidth: '1200px',
      margin: '0 auto',
      backgroundColor: '#f5f5f5',
      minHeight: '100vh',
    }}>
      {/* Header with User Info */}
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: '20px',
        padding: '15px',
        backgroundColor: '#fff',
        borderRadius: '8px',
        boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
      }}>
        <h1 style={{
          margin: 0,
          color: '#1976d2',
          fontSize: '28px',
          fontWeight: 'bold',
        }}>
          Vivaleisure Parking Receipt Scanner
        </h1>
        <div style={{ display: 'flex', gap: '15px', alignItems: 'center' }}>
          <span style={{ color: '#666' }}>
            {user.name} ({user.role})
          </span>
          <button
            onClick={() => setShowReimbursements(!showReimbursements)}
            style={{
              padding: '8px 16px',
              backgroundColor: '#9c27b0',
              color: 'white',
              border: 'none',
              borderRadius: '6px',
              cursor: 'pointer',
              fontWeight: '600',
            }}
          >
            💰 Reimbursements
          </button>
          {authService.isAdmin() && (
            <button
              onClick={() => setShowUserManagement(!showUserManagement)}
              style={{
                padding: '8px 16px',
                backgroundColor: '#ff9800',
                color: 'white',
                border: 'none',
                borderRadius: '6px',
                cursor: 'pointer',
                fontWeight: '600',
              }}
            >
              👥 Manage Users
            </button>
          )}
          <button
            onClick={handleLogout}
            style={{
              padding: '8px 16px',
              backgroundColor: '#e53935',
        color: 'white',
              border: 'none',
              borderRadius: '6px',
              cursor: 'pointer',
              fontWeight: '600',
            }}
          >
            Logout
          </button>
        </div>
      </div>

      {/* Reimbursement Manager */}
      {showReimbursements && (
        <div style={{ marginBottom: '30px' }}>
          <ReimbursementManager userId={user.id} userName={user.name} />
        </div>
      )}

      {/* User Management (Admin Only) */}
      {showUserManagement && authService.isAdmin() && (
        <div style={{ marginBottom: '30px' }}>
          <UserManagement />
        </div>
      )}

      {/* Hide ticket scanning if showing reimbursements */}
      {!showReimbursements && !showUserManagement && (
        <div>

      {/* Action Buttons */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(4, 1fr)',
        gap: '15px',
        marginBottom: '30px',
        maxWidth: '900px',
        margin: '0 auto 30px',
      }}>
        <button onClick={handleCameraScan} style={{
          ...buttonStyle,
          backgroundColor: '#2196f3',
          padding: '15px 20px',
          fontSize: '16px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '8px',
        }}>
          <span style={{ fontSize: '24px' }}>📷</span>
          <span>Camera Scan</span>
        </button>

        <button onClick={handleUploadFile} style={{
          ...buttonStyle,
          backgroundColor: '#2196f3',
          padding: '15px 20px',
          fontSize: '16px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '8px',
        }}>
          <span style={{ fontSize: '24px' }}>🖼️</span>
          <span>Upload File</span>
        </button>

        <button onClick={handleManualEntry} style={{
          ...buttonStyle,
          backgroundColor: '#2196f3',
          padding: '15px 20px',
          fontSize: '16px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '8px',
        }}>
          <span style={{ fontSize: '24px' }}>✏️</span>
          <span>Manual Entry</span>
        </button>

        <button onClick={handleImportExcel} style={{
          ...buttonStyle,
          backgroundColor: '#2196f3',
          padding: '15px 20px',
          fontSize: '16px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '8px',
        }}>
          <span style={{ fontSize: '24px' }}>📊</span>
          <span>Import Excel</span>
        </button>

        <button onClick={exportToExcel} style={{
          ...buttonStyle,
          backgroundColor: '#4caf50',
          padding: '15px 20px',
          fontSize: '16px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '8px',
        }}>
          <span style={{ fontSize: '24px' }}>📤</span>
          <span>Export Excel</span>
        </button>

        <button onClick={clearData} style={{
          ...buttonStyle,
          backgroundColor: '#e53935',
          padding: '15px 20px',
          fontSize: '16px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '8px',
        }}>
          <span style={{ fontSize: '24px' }}>🗑️</span>
          <span>Clear All</span>
        </button>
      </div>

      {/* Hidden file input */}
        <input
        ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          onChange={handleBulkUpload}
        style={{ display: 'none' }}
      />

      {/* Camera View */}
      {showCamera && (
        <div style={{
          textAlign: 'center',
          marginBottom: '30px',
          padding: '20px',
          backgroundColor: '#fff',
          borderRadius: '8px',
          boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
        }}>
          <div style={{
            backgroundColor: '#fff3cd',
            border: '1px solid #ffc107',
            borderRadius: '8px',
            padding: '15px',
            marginBottom: '20px',
            textAlign: 'left',
          }}>
            <strong>📸 Photo Tips for Best Results:</strong>
            <ul style={{ margin: '10px 0 0 20px', fontSize: '14px' }}>
              <li>Hold camera steady 8-12 inches from receipt</li>
              <li>Ensure receipt is flat and fully visible</li>
              <li>Use good lighting (avoid shadows)</li>
              <li>Make sure text is clear and not blurry</li>
              <li>Align receipt edges with camera frame</li>
            </ul>
          </div>
          <Webcam
            audio={false}
            ref={webcamRef}
            screenshotFormat="image/jpeg"
            imageSmoothing={true}
            style={{
              width: '100%',
              maxWidth: '640px',
              borderRadius: '8px',
              marginBottom: '15px',
              border: '3px solid #1976d2',
            }}
          />
          <div>
            <button onClick={capture} style={{
              ...buttonStyle,
              backgroundColor: '#4caf50',
              marginRight: '10px',
              padding: '12px 24px',
            }}>
              📸 Capture Photo
            </button>
            <button onClick={() => setShowCamera(false)} style={{
              ...buttonStyle,
              backgroundColor: '#757575',
              padding: '12px 24px',
            }}>
              ❌ Cancel
            </button>
          </div>
        </div>
      )}

      {/* Manual Entry Form */}
      {showManualEntry && (
        <div style={{
          marginBottom: '30px',
          padding: '20px',
          backgroundColor: '#fff',
          borderRadius: '8px',
          boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
          maxWidth: '500px',
          margin: '0 auto 30px',
        }}>
          <h3 style={{ marginTop: 0, marginBottom: '15px' }}>Manual Entry</h3>
          <div style={{ marginBottom: '15px' }}>
            <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold' }}>
              Date:
            </label>
            <input
              type="text"
              value={manualDate}
              onChange={(e) => setManualDate(e.target.value)}
              placeholder="MM/DD/YYYY"
              style={{
                width: '100%',
                padding: '8px',
                fontSize: '16px',
                border: '1px solid #ddd',
                borderRadius: '4px',
              }}
            />
          </div>
          <div style={{ marginBottom: '15px' }}>
            <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold' }}>
              Cost:
            </label>
            <input
              type="text"
              value={manualCost}
              onChange={(e) => setManualCost(e.target.value)}
              placeholder="$0.00"
              style={{
                width: '100%',
                padding: '8px',
                fontSize: '16px',
                border: '1px solid #ddd',
                borderRadius: '4px',
              }}
            />
          </div>
          <div>
            <button onClick={saveManualEntry} style={{
              ...buttonStyle,
              backgroundColor: '#4caf50',
              marginRight: '10px',
            }}>
              Save
            </button>
            <button onClick={() => {
              setShowManualEntry(false);
              setManualDate('');
              setManualCost('');
            }} style={{
              ...buttonStyle,
              backgroundColor: '#757575',
            }}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Scanning Indicator */}
      {scanning && (
        <div style={{
          textAlign: 'center',
          padding: '20px',
          marginBottom: '30px',
          backgroundColor: '#fff',
          borderRadius: '8px',
        }}>
          <p style={{ fontSize: '18px', color: '#1976d2', margin: 0 }}>
            🔄 Processing image with OCR... Please wait.
          </p>
          <p style={{ fontSize: '14px', color: '#666', marginTop: '10px' }}>
            This may take 10-30 seconds depending on image quality
          </p>
      </div>
      )}

      {/* Edit Modal */}
      {showEditModal && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(0,0,0,0.5)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
        }}>
          <div style={{
            backgroundColor: '#fff',
            borderRadius: '8px',
            padding: '30px',
            maxWidth: '500px',
            width: '90%',
            boxShadow: '0 4px 20px rgba(0,0,0,0.3)',
          }}>
            <h3 style={{ marginTop: 0, marginBottom: '20px', color: '#e53935' }}>
              ⚠️ Review & Edit Extracted Data
            </h3>
            <p style={{ fontSize: '14px', color: '#666', marginBottom: '20px' }}>
              Please verify and correct the extracted information:
            </p>
            <div style={{ marginBottom: '15px' }}>
              <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold' }}>
                Date:
              </label>
              <input
                type="text"
                value={editDate}
                onChange={(e) => setEditDate(e.target.value)}
                placeholder="MM/DD/YYYY HH:MM"
                style={{
                  width: '100%',
                  padding: '10px',
                  fontSize: '16px',
                  border: '2px solid #ddd',
                  borderRadius: '4px',
                }}
              />
            </div>
            <div style={{ marginBottom: '20px' }}>
              <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold' }}>
                Cost:
              </label>
              <input
                type="text"
                value={editCost}
                onChange={(e) => setEditCost(e.target.value)}
                placeholder="$0.00"
                style={{
                  width: '100%',
                  padding: '10px',
                  fontSize: '16px',
                  border: '2px solid #ddd',
                  borderRadius: '4px',
                }}
              />
            </div>
            <div style={{ display: 'flex', gap: '10px' }}>
              <button onClick={saveEdit} style={{
                ...buttonStyle,
                backgroundColor: '#4caf50',
                padding: '12px 24px',
                flex: 1,
              }}>
                ✓ Save
        </button>
              <button onClick={() => {
                setShowEditModal(false);
                setEditingIndex(null);
                setEditDate('');
                setEditCost('');
              }} style={{
                ...buttonStyle,
                backgroundColor: '#757575',
                padding: '12px 24px',
                flex: 1,
              }}>
                Cancel
        </button>
      </div>
          </div>
        </div>
      )}


      {/* Scanned Receipts Section */}
      <div style={{
        backgroundColor: '#fff',
        borderRadius: '8px',
        padding: '20px',
        boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
        marginBottom: '30px',
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <h2 style={{
            margin: 0,
            fontSize: '24px',
            fontWeight: 'bold',
          }}>
            Scanned Receipts ({data.length})
          </h2>
        </div>
        {data.length === 0 ? (
          <p style={{
            textAlign: 'center',
            color: '#999',
            fontSize: '16px',
            padding: '40px',
          }}>
            No receipts scanned yet
          </p>
        ) : (
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))',
            gap: '20px',
          }}>
          {data.map((entry, index) => (
              <div key={index} style={{
                border: entry.needsReview ? '2px solid #ff9800' : '1px solid #ddd',
                borderRadius: '8px',
                padding: '15px',
                backgroundColor: entry.needsReview ? '#fff3cd' : '#f9f9f9',
                position: 'relative',
              }}>
                {entry.needsReview && (
                  <div style={{
                    position: 'absolute',
                    top: '10px',
                    right: '10px',
                    backgroundColor: '#ff9800',
                    color: '#fff',
                    padding: '4px 8px',
                    borderRadius: '4px',
                    fontSize: '12px',
                    fontWeight: 'bold',
                  }}>
                    ⚠️ Review
                  </div>
                )}
                {entry.image_url && (
                  <img
                    src={entry.image_url}
                    alt="receipt"
                    style={{
                      width: '100%',
                      borderRadius: '4px',
                      marginBottom: '10px',
                      cursor: 'pointer',
                    }}
                    onClick={() => window.open(entry.image_url, '_blank')}
                    onError={(e) => {
                      // Fallback to base64 if URL fails
                      if (entry.image_base64) {
                        e.target.src = entry.image_base64;
                      }
                    }}
                  />
                )}
                <div style={{ fontSize: '14px' }}>
                  <div style={{ marginBottom: '5px' }}>
                    <strong>Date:</strong> {entry.date}
                  </div>
                  <div style={{ marginBottom: '10px' }}>
                    <strong>Cost:</strong> ${entry.cost}
                  </div>
                  {entry.confidence && (
                    <div style={{ fontSize: '12px', color: '#666', marginBottom: '10px' }}>
                      Confidence: {Math.round(entry.confidence)}%
                    </div>
                  )}
                  {!entry.is_finalized && (
                    <button
                      onClick={() => handleEdit(index)}
                      style={{
                        ...buttonStyle,
                        backgroundColor: '#2196f3',
                        padding: '6px 12px',
                        fontSize: '12px',
                        width: '100%',
                      }}
                    >
                      ✏️ Edit
                    </button>
                  )}
                  {entry.is_finalized && (
                    <div style={{ fontSize: '12px', color: '#4caf50', fontWeight: 'bold' }}>
                      ✓ Finalized
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Mobile Tips Section */}
      <div style={{
        backgroundColor: '#e3f2fd',
        borderRadius: '8px',
        padding: '20px',
        marginTop: '30px',
      }}>
        <h3 style={{
          marginTop: 0,
          marginBottom: '15px',
          fontSize: '20px',
          fontWeight: 'bold',
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
        }}>
          <span>📱</span>
          Mobile Tips:
        </h3>
        <ul style={{
          margin: 0,
          paddingLeft: '20px',
          fontSize: '16px',
          lineHeight: '1.8',
        }}>
          <li><strong>Distance:</strong> Hold phone steady 8-12 inches from receipt</li>
          <li><strong>Lighting:</strong> Ensure good, even lighting (avoid shadows and glare)</li>
          <li><strong>Position:</strong> Keep receipt flat and fully visible in frame</li>
          <li><strong>Focus:</strong> Wait for camera to focus - text should be sharp and clear</li>
          <li><strong>Angle:</strong> Take photo straight-on, not at an angle</li>
          <li><strong>Quality:</strong> Higher resolution photos work better</li>
        </ul>
      </div>
        </div>
      )}
    </div>
  );
};

const buttonStyle = {
  border: 'none',
  borderRadius: '8px',
  cursor: 'pointer',
  color: '#fff',
  fontWeight: 'bold',
  transition: 'opacity 0.2s',
};

export default App;
