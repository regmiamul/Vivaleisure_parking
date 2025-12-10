// App.jsx

import React, { useState, useEffect, useRef, useCallback } from 'react';
import Tesseract from 'tesseract.js';
import Webcam from 'react-webcam';
import * as XLSX from 'xlsx';
import authService from './services/authService';
import ticketService from './services/ticketService';
import Login from './components/Login';
import UserManagement from './components/UserManagement';
import ReimbursementManager from './components/ReimbursementManager';
import { exportExcelWithTotals } from './utils/excelGenerator';
import { parseDDMMYY, formatDDMMYY, toDatabaseFormat, fromDatabaseFormat, isValidDDMMYY } from './utils/dateUtils';
import './App.css';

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
  const [facingMode, setFacingMode] = useState('environment'); // 'environment' = back camera, 'user' = front camera
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [showAutoConfirmModal, setShowAutoConfirmModal] = useState(false);
  const [reviewData, setReviewData] = useState(null); // { date, cost, image, rawText, confidence }
  const [isMobile, setIsMobile] = useState(false);
  const webcamRef = useRef(null);
  const fileInputRef = useRef(null);

  useEffect(() => {
    // Check if user is logged in
    const currentUser = authService.getCurrentUser();
    if (currentUser) {
      setUser(currentUser);
      loadTickets();
    }
    
    // Detect if device is mobile
    const checkMobile = () => {
      const isMobileDevice = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent) ||
                             (window.innerWidth <= 768 && window.innerHeight <= 1024);
      setIsMobile(isMobileDevice);
    };
    
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  // Prevent body scroll when camera is open
  useEffect(() => {
    if (showCamera) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [showCamera]);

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

  // Enhanced OCR processing - focused on date and cost extraction
  const processImage = async (imageData) => {
    try {
      // Use OCR settings optimized for date and cost extraction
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

  // Robust date extraction - always parse as DD/MM/YY format
  const extractDate = (text) => {
    const datePatterns = [
      // Receipt date patterns: extract only date part, ignore time
      /(?:receipt|date|issued)[\s:]*(\d{1,2}[/\-.]\d{1,2}[/\-.]\d{2,4})/i,
      // Entry date patterns
      /(?:entry|entered)[\s:]*(\d{1,2}[/\-.]\d{1,2}[/\-.]\d{2,4})/i,
      // Exit date patterns
      /(?:exit|exited)[\s:]*(\d{1,2}[/\-.]\d{1,2}[/\-.]\d{2,4})/i,
      // Transaction date
      /(?:transaction|trans)[\s:]*(\d{1,2}[/\-.]\d{1,2}[/\-.]\d{2,4})/i,
      // General date patterns (extract date before any time)
      /(\d{1,2}[/\-.]\d{1,2}[/\-.]\d{2,4})(?:\s|$)/,
      // Date without time
      /(\d{1,2}[/\-.]\d{1,2}[/\-.]\d{2,4})/,
    ];

    for (const pattern of datePatterns) {
      const match = text.match(pattern);
      if (match) {
        const datePart = match[1] || match[0];
        
        // Extract only date part, remove any trailing time
        let normalizedDate = datePart.trim().split(/\s+/)[0]; // Take only first part (date)
        
        // Parse as DD/MM/YY and validate
        const parsedDate = parseDDMMYY(normalizedDate);
        if (parsedDate && isValidDDMMYY(normalizedDate)) {
          // Return in DD/MM/YY format
          return formatDDMMYY(parsedDate);
        }
      }
    }

    // Fallback: find any date-like pattern (without time)
    const fallbackMatch = text.match(/(\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4})/);
    if (fallbackMatch) {
      const dateOnly = fallbackMatch[1].trim().split(/\s+/)[0]; // Remove time if present
      const parsedDate = parseDDMMYY(dateOnly);
      if (parsedDate && isValidDDMMYY(dateOnly)) {
        return formatDDMMYY(parsedDate);
      }
    }

    return 'Not found';
  };

  // Robust cost extraction - ignores $ sign and handles misread $ as 3 or 5
  const extractCost = (text) => {
    const foundAmounts = [];
    
    // Step 1: Look for amounts with context keywords (most reliable)
    // These patterns ignore $ sign completely and look for numbers after keywords
    const contextualPatterns = [
      // Total paid (highest priority)
      /(?:total\s+paid|amount\s+paid|paid|payment)[\s:]*([35]?\d+\.\d{2})/i,
      // Net total
      /(?:net\s+total|net)[\s:]*([35]?\d+\.\d{2})/i,
      // Gross total
      /(?:gross\s+total|gross)[\s:]*([35]?\d+\.\d{2})/i,
      // Total (with context)
      /(?:^|\n)\s*total[\s:]*([35]?\d+\.\d{2})/i,
    ];

    for (const pattern of contextualPatterns) {
      const matches = [...text.matchAll(new RegExp(pattern, 'gi'))];
      matches.forEach(match => {
        let amountStr = match[1];
        // If amount starts with 3 or 5, check if it's likely a misread $ sign
        // Remove leading 3 or 5 if the remaining amount is reasonable (likely $ was misread)
        if (/^[35]\d+\.\d{2}$/.test(amountStr)) {
          const withoutPrefix = amountStr.substring(1);
          const amountWithoutPrefix = parseFloat(withoutPrefix);
          // If removing 3/5 gives a reasonable amount (0.50-1000), it's likely a misread $
          if (amountWithoutPrefix >= 0.50 && amountWithoutPrefix <= 1000) {
            amountStr = withoutPrefix;
          }
        }
        const amount = parseFloat(amountStr);
        if (amount > 0 && amount < 10000) {
          foundAmounts.push({
            amount,
            match: match[0],
            priority: match[0].toLowerCase().includes('paid') ? 1 : 
                     match[0].toLowerCase().includes('net') ? 2 : 3
          });
        }
      });
    }

    // Step 2: If no contextual match, look for standalone amounts
    if (foundAmounts.length === 0) {
      // Look for amounts that might have $ misread as 3 or 5
      const standalonePatterns = [
        /([35]\d+\.\d{2})/g, // 3 or 5 followed by digits.decimal (potential misread $)
        /(\d+\.\d{2})/g, // Any amount with decimal
      ];

      for (const pattern of standalonePatterns) {
        const matches = [...text.matchAll(pattern)];
        matches.forEach(match => {
          let amountStr = match[1];
          // Check if leading 3 or 5 is likely a misread $ sign
          if (/^[35]\d+\.\d{2}$/.test(amountStr)) {
            const withoutPrefix = amountStr.substring(1);
            const amountWithoutPrefix = parseFloat(withoutPrefix);
            // If removing 3/5 gives a reasonable amount, treat it as misread $
            if (amountWithoutPrefix >= 0.50 && amountWithoutPrefix <= 1000) {
              amountStr = withoutPrefix;
            }
          }
          const amount = parseFloat(amountStr);
          // Filter reasonable amounts
          if (amount > 0.50 && amount < 10000) {
            // Check context around the match
            const matchIndex = match.index;
            const contextBefore = text.substring(Math.max(0, matchIndex - 30), matchIndex).toLowerCase();
            const contextAfter = text.substring(matchIndex + match[0].length, Math.min(text.length, matchIndex + match[0].length + 30)).toLowerCase();
            const hasContext = /(total|paid|cost|amount|net|gross|fee|price)/.test(contextBefore + contextAfter);
            
            foundAmounts.push({
              amount,
              match: match[0],
              priority: hasContext ? 4 : 5
            });
          }
        });
      }
    }

    // Step 3: Prioritize and select best match
    if (foundAmounts.length > 0) {
      // Sort by priority first, then by amount (higher amounts are usually totals)
      foundAmounts.sort((a, b) => {
        if (a.priority !== b.priority) {
          return a.priority - b.priority;
        }
        return b.amount - a.amount; // Higher amount = more likely to be total
      });
      
      // Prefer "total paid" or "net total" if found
      const totalPaid = foundAmounts.find(a => a.priority <= 2);
      
      if (totalPaid) {
        return `$${totalPaid.amount.toFixed(2)}`;
      }
      
      // Otherwise use the highest priority match
      return `$${foundAmounts[0].amount.toFixed(2)}`;
    }

    return 'Not found';
  };

  // Validate date format - always use DD/MM/YY format
  const isValidDate = (dateString) => {
    return isValidDDMMYY(dateString);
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
      setShowCamera(false); // Close camera immediately
      setScanning(true);
      
      // Compress image before processing
      const compressedImage = await compressImage(imageSrc, 800, 0.7);
      const entry = await processImage(compressedImage);
      
      // Compress image further for storage
      entry.image = await compressImage(compressedImage, 600, 0.6);
      
      setScanning(false);
      
      // Auto-detect if confidence > 55% and data is valid
      if (entry.confidence > 55 && entry.date !== 'Not found' && entry.cost !== 'Not found') {
        // Show auto-confirm modal instead of immediately saving
        setReviewData({
          date: entry.date,
          cost: entry.cost,
          image: entry.image,
          rawText: entry.rawText || '',
          confidence: entry.confidence || 0,
          needsReview: entry.needsReview || false
        });
        setShowAutoConfirmModal(true);
        return;
      }
      
      // Show review modal for manual review (low confidence or missing data)
      setReviewData({
        date: entry.date,
        cost: entry.cost,
        image: entry.image,
        rawText: entry.rawText || '',
        confidence: entry.confidence || 0,
        needsReview: entry.needsReview || false
      });
      setShowReviewModal(true);
    }
  }, [processImage, compressImage]);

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
      const d1 = parseDDMMYY(a.date);
      const d2 = parseDDMMYY(b.date);
      if (!d1 || !d2) return 0;
      return d1 - d2;
    });

    // Save each ticket to Supabase
    for (const entry of sorted) {
      // Convert date to database format before saving
      const dbDate = toDatabaseFormat(entry.date);
      if (!dbDate) {
        alert(`Invalid date format for ticket: ${entry.date}. Please edit manually.`);
        continue;
      }
      
      const ticketEntry = {
        ...entry,
        date: dbDate // Store in YYYY-MM-DD format for database
      };
      
      const result = await ticketService.createTicket(ticketEntry);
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
      // Validate date format
      if (!isValidDDMMYY(manualDate)) {
        alert('Please enter a valid date in DD/MM/YY format (e.g., 15/03/24)');
        return;
      }
      
      // Convert to database format
      const dbDate = toDatabaseFormat(manualDate);
      if (!dbDate) {
        alert('Invalid date format. Please use DD/MM/YY format (e.g., 15/03/24)');
        return;
      }
      
      const entry = {
        date: dbDate, // Store in YYYY-MM-DD format for database
        cost: manualCost.startsWith('$') ? manualCost : `$${manualCost}`,
        image: ''
      };
      
      const result = await ticketService.createTicket(entry);
      
      if (result.success) {
        await loadTickets();
        setManualDate('');
        setManualCost('');
        setShowManualEntry(false);
      } else {
        alert('Error saving ticket: ' + result.error);
      }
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
    // Convert database date (YYYY-MM-DD) to display format (DD/MM/YY)
    setEditDate(fromDatabaseFormat(entry.date));
    // Ensure cost is displayed correctly (it's stored as number in DB)
    const costValue = typeof entry.cost === 'number' ? entry.cost.toString() : entry.cost.replace('$', '');
    setEditCost(costValue);
    setShowEditModal(true);
  };

  const saveEdit = async () => {
    if (editingIndex !== null && editDate && editCost) {
      // Validate date format
      if (!isValidDDMMYY(editDate)) {
        alert('Please enter a valid date in DD/MM/YY format (e.g., 15/03/24)');
        return;
      }
      
      // Convert to database format
      const dbDate = toDatabaseFormat(editDate);
      if (!dbDate) {
        alert('Invalid date format. Please use DD/MM/YY format (e.g., 15/03/24)');
        return;
      }
      
      // Update ticket in Supabase
      const ticket = data[editingIndex];
      // Ensure cost is a number (remove $ if present)
      const costValue = editCost.toString().replace('$', '').trim();
      const result = await ticketService.updateTicket(ticket.id, {
        date: dbDate, // Store in YYYY-MM-DD format for database
        cost: parseFloat(costValue) || 0,
        needs_review: false
      });
      
      if (result.success) {
        await loadTickets();
        setShowEditModal(false);
        setEditingIndex(null);
        setEditDate('');
        setEditCost('');
      } else {
        alert('Error updating ticket: ' + result.error);
        return;
      }
    }
  };

  // Save reviewed ticket after photo capture
  const saveReviewedTicket = async () => {
    if (!reviewData || !reviewData.date || !reviewData.cost) {
      alert('Please enter both date and cost');
      return;
    }

    // Validate date format
    if (!isValidDDMMYY(reviewData.date)) {
      alert('Please enter a valid date in DD/MM/YY format (e.g., 15/03/24)');
      return;
    }
    
    // Convert to database format
    const dbDate = toDatabaseFormat(reviewData.date);
    if (!dbDate) {
      alert('Invalid date format. Please use DD/MM/YY format (e.g., 15/03/24)');
      return;
    }

    // Format cost properly (ensure it's a string with $ if needed)
    let costValue = reviewData.cost.toString().replace('$', '').trim();
    if (!costValue) {
      alert('Please enter a valid cost');
      return;
    }

    const entry = {
      date: dbDate, // Store in YYYY-MM-DD format for database
      cost: costValue.startsWith('$') ? costValue : `$${costValue}`,
      image: reviewData.image,
      rawText: reviewData.rawText || '',
      confidence: reviewData.confidence || 0,
      needsReview: reviewData.needsReview || false
    };

    const result = await ticketService.createTicket(entry);
    if (result.success) {
      await loadTickets();
      setShowReviewModal(false);
      setReviewData(null);
    } else {
      alert('Error saving ticket: ' + result.error);
    }
  };

  // Retake photo
  const retakePhoto = () => {
    setShowReviewModal(false);
    setShowAutoConfirmModal(false);
    setReviewData(null);
    setShowCamera(true);
  };

  // Confirm and save auto-detected ticket
  const confirmAutoDetected = async () => {
    if (!reviewData || !reviewData.date || !reviewData.cost) {
      alert('Please enter both date and cost');
      return;
    }

    // Validate date format
    if (!isValidDDMMYY(reviewData.date)) {
      alert('Please enter a valid date in DD/MM/YY format (e.g., 15/03/24)');
      return;
    }
    
    // Convert to database format
    const dbDate = toDatabaseFormat(reviewData.date);
    if (!dbDate) {
      alert('Invalid date format. Please use DD/MM/YY format (e.g., 15/03/24)');
      return;
    }

    // Format cost properly
    let costValue = reviewData.cost.toString().replace('$', '').trim();
    if (!costValue) {
      alert('Please enter a valid cost');
      return;
    }

    const entry = {
      date: dbDate, // Store in YYYY-MM-DD format for database
      cost: costValue.startsWith('$') ? costValue : `$${costValue}`,
      image: reviewData.image,
      rawText: reviewData.rawText || '',
      confidence: reviewData.confidence || 0,
      needsReview: reviewData.needsReview || false
    };

    const result = await ticketService.createTicket(entry);
    if (result.success) {
      await loadTickets();
      setShowAutoConfirmModal(false);
      setReviewData(null);
      // Show success message
      alert(`✅ Ticket saved successfully! (Confidence: ${Math.round(reviewData.confidence)}%)`);
    } else {
      alert('Error saving ticket: ' + result.error);
    }
  };

  // Edit auto-detected ticket (switch to review modal)
  const editAutoDetected = () => {
    setShowAutoConfirmModal(false);
    setShowReviewModal(true);
  };

  // Show login if not authenticated
  if (!user) {
    return <Login onLogin={handleLogin} />;
  }

  const handleHome = () => {
    setShowReimbursements(false);
    setShowUserManagement(false);
  };

  return (
    <div className="App">
      <div className="app-container">
        {/* Header with Navigation */}
        <div className="app-header">
          <div className="app-header-top">
            <h1 className="app-title">
              <span className="app-title-icon">🚗</span>
              Vivaleisure Parking
            </h1>
            <div className="user-info">
              <span className="user-name">{user.name}</span>
              <span className="user-badge">{user.role}</span>
            </div>
      </div>

          {/* Navigation Menu */}
          <div className="nav-menu">
            <button
              onClick={handleHome}
              className="nav-button nav-button-home"
            >
              🏠 Home
            </button>
            <button
              onClick={() => {
                setShowReimbursements(!showReimbursements);
                setShowUserManagement(false);
              }}
              className="nav-button nav-button-reimbursements"
            >
              💰 Reimbursements
            </button>
            {authService.isAdmin() && (
              <button
                onClick={() => {
                  setShowUserManagement(!showUserManagement);
                  setShowReimbursements(false);
                }}
                className="nav-button nav-button-users"
              >
                👥 Users
              </button>
            )}
            <button
              onClick={handleLogout}
              className="nav-button nav-button-logout"
            >
              🚪 Logout
            </button>
          </div>
        </div>

        {/* Reimbursement Manager */}
        {showReimbursements && (
          <div className="card">
            <ReimbursementManager userId={user.id} userName={user.name} />
          </div>
        )}

        {/* User Management (Admin Only) */}
        {showUserManagement && authService.isAdmin() && (
          <div className="card">
            <UserManagement />
          </div>
        )}

        {/* Hide ticket scanning if showing reimbursements */}
        {!showReimbursements && !showUserManagement && (
          <div>

            {/* Action Buttons */}
            <div className="action-buttons">
              <button onClick={handleCameraScan} className="action-button action-button-primary">
                <span className="action-button-icon">📷</span>
                <span>Camera Scan</span>
              </button>

              <button onClick={handleUploadFile} className="action-button action-button-primary">
                <span className="action-button-icon">🖼️</span>
                <span>Upload File</span>
              </button>

              <button onClick={handleManualEntry} className="action-button action-button-primary">
                <span className="action-button-icon">✏️</span>
                <span>Manual Entry</span>
              </button>

              <button onClick={handleImportExcel} className="action-button action-button-primary">
                <span className="action-button-icon">📊</span>
                <span>Import Excel</span>
              </button>

              <button onClick={exportToExcel} className="action-button action-button-success">
                <span className="action-button-icon">📤</span>
                <span>Export Excel</span>
              </button>

              <button onClick={clearData} className="action-button action-button-danger">
                <span className="action-button-icon">🗑️</span>
                <span>Clear All</span>
              </button>
            </div>

      {/* Hidden file input - camera capture on mobile, file picker on desktop */}
        <input
        ref={fileInputRef}
          type="file"
          accept="image/*"
          capture={isMobile ? "environment" : undefined}
          multiple
          onChange={handleBulkUpload}
          style={{ display: 'none' }}
        />

            {/* Camera View - Fullscreen */}
            {showCamera && (
              <div className="camera-container">
                {/* Header with close button */}
                <div className="camera-header-fullscreen">
                  <button
                    onClick={() => setShowCamera(false)}
                    className="camera-close-button"
                    aria-label="Close camera"
                  >
                    ✕
                  </button>
                  {isMobile && (
                    <button
                      onClick={() => setFacingMode(facingMode === 'environment' ? 'user' : 'environment')}
                      className="camera-flip-button"
                    >
                      {facingMode === 'environment' ? '📷 Front' : '📷 Back'}
                    </button>
                  )}
                </div>

                {/* Camera Feed */}
                <div className="webcam-wrapper">
                  <Webcam
                    audio={false}
                    ref={webcamRef}
                    screenshotFormat="image/jpeg"
                    imageSmoothing={true}
                    videoConstraints={isMobile ? {
                      facingMode: facingMode,
                      width: { ideal: 1280 },
                      height: { ideal: 720 }
                    } : {
                      // Desktop: use default camera, higher resolution
                      width: { ideal: 1920 },
                      height: { ideal: 1080 }
                    }}
                    style={{
                      width: '100%',
                      height: '100%',
                      display: 'block',
                    }}
                  />
                </div>

                {/* Bottom Controls */}
                <div className="camera-controls-fullscreen">
                  <button 
                    onClick={capture} 
                    className="camera-capture-button"
                    aria-label="Capture photo"
                  >
                    <div className="camera-capture-button-inner"></div>
                  </button>
                </div>
              </div>
            )}

            {/* Manual Entry Form */}
            {showManualEntry && (
              <div className="card" style={{ maxWidth: '500px', margin: '0 auto 20px' }}>
                <h3 style={{ marginTop: 0, marginBottom: '20px', color: '#667eea' }}>Manual Entry</h3>
                <div className="form-group">
                  <label className="form-label">Date (DD/MM/YY):</label>
                  <input
                    type="text"
                    value={manualDate}
                    onChange={(e) => setManualDate(e.target.value)}
                    placeholder="DD/MM/YY (e.g., 15/03/24)"
                    className="form-input"
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Cost:</label>
                  <input
                    type="text"
                    value={manualCost}
                    onChange={(e) => setManualCost(e.target.value)}
                    placeholder="$0.00"
                    className="form-input"
                  />
                </div>
                <div className="form-actions">
                  <button onClick={saveManualEntry} className="btn btn-primary">
                    Save
                  </button>
                  <button onClick={() => {
                    setShowManualEntry(false);
                    setManualDate('');
                    setManualCost('');
                  }} className="btn btn-secondary">
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {/* Scanning Indicator */}
            {scanning && (
              <div className="card">
                <div className="loading">
                  <div className="spinner"></div>
                  <p>🔄 Processing image with OCR... Please wait.</p>
                  <p style={{ fontSize: '14px', opacity: 0.8 }}>
                    This may take 10-30 seconds depending on image quality
                  </p>
                </div>
              </div>
            )}

            {/* Auto-Confirm Modal - High Confidence Detection */}
            {showAutoConfirmModal && reviewData && (
              <div className="modal-overlay" onClick={(e) => {
                e.stopPropagation();
              }}>
                <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '600px' }}>
                  <div className="modal-header">
                    <h3 className="modal-title">✅ Auto-Detected Ticket</h3>
                    <button className="modal-close" onClick={retakePhoto}>×</button>
                  </div>
                  <p style={{ fontSize: '14px', color: '#666', marginBottom: '20px' }}>
                    High confidence detection ({Math.round(reviewData.confidence)}%). Please confirm the details below:
                  </p>
                  
                  {/* Preview Image */}
                  {reviewData.image && (
                    <div style={{ marginBottom: '20px', textAlign: 'center' }}>
                      <img
                        src={reviewData.image}
                        alt="Captured receipt"
                        style={{
                          maxWidth: '100%',
                          maxHeight: '300px',
                          borderRadius: '8px',
                          border: '2px solid #e0e0e0',
                        }}
                      />
                    </div>
                  )}

                  {/* Display Detected Data */}
                  <div style={{ 
                    marginBottom: '20px', 
                    padding: '15px', 
                    backgroundColor: '#e8f5e9',
                    borderRadius: '8px',
                    border: '2px solid #4caf50'
                  }}>
                    <div style={{ marginBottom: '10px' }}>
                      <strong style={{ color: '#2e7d32' }}>📅 Date:</strong>
                      <div style={{ fontSize: '18px', fontWeight: '600', color: '#333', marginTop: '5px' }}>
                        {reviewData.date}
                      </div>
                    </div>
                    <div>
                      <strong style={{ color: '#2e7d32' }}>💰 Cost:</strong>
                      <div style={{ fontSize: '20px', fontWeight: '700', color: '#667eea', marginTop: '5px' }}>
                        ${reviewData.cost.toString().replace('$', '')}
                      </div>
                    </div>
                  </div>

                  <div className="form-actions" style={{ marginTop: '25px' }}>
                    <button onClick={confirmAutoDetected} className="btn btn-primary" style={{ flex: 1, backgroundColor: '#4caf50' }}>
                      ✓ Confirm & Save
                    </button>
                    <button onClick={editAutoDetected} className="btn btn-secondary" style={{ flex: 1 }}>
                      ✏️ Edit Details
                    </button>
                    <button onClick={retakePhoto} className="btn btn-secondary" style={{ flex: 1 }}>
                      📷 Retake Photo
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Review Modal - After Photo Capture */}
            {showReviewModal && reviewData && (
              <div className="modal-overlay" onClick={(e) => {
                // Don't close on overlay click - require explicit action
                e.stopPropagation();
              }}>
                <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '600px' }}>
                  <div className="modal-header">
                    <h3 className="modal-title">📸 Review Scanned Receipt</h3>
                    <button className="modal-close" onClick={retakePhoto}>×</button>
                  </div>
                  <p style={{ fontSize: '14px', color: '#666', marginBottom: '20px' }}>
                    Please verify the scanned information. You can edit if needed, then save or retake the photo.
                  </p>
                  
                  {/* Preview Image */}
                  {reviewData.image && (
                    <div style={{ marginBottom: '20px', textAlign: 'center' }}>
                      <img
                        src={reviewData.image}
                        alt="Captured receipt"
                        style={{
                          maxWidth: '100%',
                          maxHeight: '300px',
                          borderRadius: '8px',
                          border: '2px solid #e0e0e0',
                        }}
                      />
                    </div>
                  )}

                  <div className="form-group">
                    <label className="form-label">Date (DD/MM/YY):</label>
                    <input
                      type="text"
                      value={reviewData.date}
                      onChange={(e) => setReviewData({ ...reviewData, date: e.target.value })}
                      placeholder="DD/MM/YY (e.g., 15/03/24)"
                      className="form-input"
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Cost:</label>
                    <input
                      type="text"
                      value={reviewData.cost ? (reviewData.cost.toString().replace('$', '')) : ''}
                      onChange={(e) => {
                        let value = e.target.value;
                        // Remove $ if user types it, we'll add it back
                        value = value.replace('$', '').trim();
                        setReviewData({ ...reviewData, cost: value });
                      }}
                      placeholder="0.00"
                      className="form-input"
                    />
      </div>

                  {reviewData.confidence > 0 && (
                    <div style={{ 
                      marginBottom: '15px', 
                      padding: '10px', 
                      backgroundColor: reviewData.confidence > 70 ? '#e8f5e9' : '#fff3cd',
                      borderRadius: '8px',
                      fontSize: '14px',
                      color: '#333'
                    }}>
                      <strong>OCR Confidence:</strong> {Math.round(reviewData.confidence)}%
                      {reviewData.confidence < 70 && (
                        <span style={{ display: 'block', marginTop: '5px', fontSize: '12px' }}>
                          ⚠️ Low confidence - please verify the extracted data
                        </span>
                      )}
                    </div>
                  )}

                  <div className="form-actions" style={{ marginTop: '25px' }}>
                    <button onClick={saveReviewedTicket} className="btn btn-primary" style={{ flex: 1 }}>
                      ✓ Save Ticket
                    </button>
                    <button onClick={retakePhoto} className="btn btn-secondary" style={{ flex: 1 }}>
                      📷 Retake Photo
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Edit Modal */}
            {showEditModal && (
              <div className="modal-overlay" onClick={() => {
                setShowEditModal(false);
                setEditingIndex(null);
                setEditDate('');
                setEditCost('');
              }}>
                <div className="modal-content" onClick={(e) => e.stopPropagation()}>
                  <div className="modal-header">
                    <h3 className="modal-title">⚠️ Review & Edit Extracted Data</h3>
                    <button className="modal-close" onClick={() => {
                      setShowEditModal(false);
                      setEditingIndex(null);
                      setEditDate('');
                      setEditCost('');
                    }}>×</button>
                  </div>
                  <p style={{ fontSize: '14px', color: '#666', marginBottom: '20px' }}>
                    Please verify and correct the extracted information:
                  </p>
                  <div className="form-group">
                    <label className="form-label">Date (DD/MM/YY):</label>
                    <input
                      type="text"
                      value={editDate}
                      onChange={(e) => setEditDate(e.target.value)}
                      placeholder="DD/MM/YY (e.g., 15/03/24)"
                      className="form-input"
                    />
                  </div>
                  <div className="form-group">
                    <label className="form-label">Cost:</label>
                    <input
                      type="text"
                      value={editCost}
                      onChange={(e) => setEditCost(e.target.value)}
                      placeholder="0.00"
                      className="form-input"
                    />
                  </div>
                  <div className="form-actions">
                    <button onClick={saveEdit} className="btn btn-primary">
                      ✓ Save
        </button>
                    <button onClick={() => {
                      setShowEditModal(false);
                      setEditingIndex(null);
                      setEditDate('');
                      setEditCost('');
                    }} className="btn btn-secondary">
                      Cancel
        </button>
      </div>
                </div>
              </div>
            )}


            {/* Scanned Receipts Section */}
            <div className="card">
              <h2 style={{
                margin: '0 0 20px 0',
                fontSize: '24px',
                fontWeight: 'bold',
                color: '#667eea',
              }}>
                Scanned Receipts ({data.length})
              </h2>
              {data.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-state-icon">📄</div>
                  <div className="empty-state-text">No receipts scanned yet</div>
                </div>
              ) : (
                <div className="tickets-list">
          {data.map((entry, index) => (
                    <div key={entry.id || index} className="ticket-card">
                      {entry.image_url && (
                        <img
                          src={entry.image_url}
                          alt="receipt"
                          style={{
                            width: '80px',
                            height: '80px',
                            objectFit: 'cover',
                            borderRadius: '8px',
                            marginRight: '15px',
                            cursor: 'pointer',
                          }}
                          onClick={() => window.open(entry.image_url, '_blank')}
                          onError={(e) => {
                            if (entry.image_base64) {
                              e.target.src = entry.image_base64;
                            }
                          }}
                        />
                      )}
                      <div className="ticket-info">
                        <div className="ticket-date">{fromDatabaseFormat(entry.date)}</div>
                        <div className="ticket-cost">${typeof entry.cost === 'number' ? entry.cost.toFixed(2) : entry.cost}</div>
                        {entry.needsReview && (
                          <span style={{
                            display: 'inline-block',
                            backgroundColor: '#ff9800',
                            color: '#fff',
                            padding: '2px 8px',
                            borderRadius: '4px',
                            fontSize: '11px',
                            marginTop: '5px',
                            fontWeight: 'bold',
                          }}>
                            ⚠️ Review Needed
                          </span>
                        )}
                        {entry.is_finalized && (
                          <span style={{
                            display: 'inline-block',
                            backgroundColor: '#4caf50',
                            color: '#fff',
                            padding: '2px 8px',
                            borderRadius: '4px',
                            fontSize: '11px',
                            marginTop: '5px',
                            fontWeight: 'bold',
                          }}>
                            ✓ Finalized
                          </span>
                        )}
                      </div>
                      {!entry.is_finalized && (
                        <div className="ticket-actions">
                          <button
                            onClick={() => handleEdit(index)}
                            className="ticket-button ticket-button-edit"
                          >
                            ✏️ Edit
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Mobile Tips Section */}
            <div className="card" style={{
              background: 'linear-gradient(135deg, #ffeaa7 0%, #fdcb6e 100%)',
            }}>
              <h3 style={{
                marginTop: 0,
                marginBottom: '15px',
                fontSize: '20px',
                fontWeight: 'bold',
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                color: '#2d3436',
              }}>
                <span>📱</span>
                Mobile Tips:
              </h3>
              <ul style={{
                margin: 0,
                paddingLeft: '20px',
                fontSize: '16px',
                lineHeight: '1.8',
                color: '#2d3436',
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
    </div>
  );
};

export default App;
