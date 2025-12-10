// Date utility functions for consistent DD/MM/YY format handling

/**
 * Parse a date string in DD/MM/YY format to a Date object
 * @param {string} dateString - Date string in DD/MM/YY format
 * @returns {Date|null} - Parsed Date object or null if invalid
 */
export function parseDDMMYY(dateString) {
  if (!dateString || dateString === 'Not found' || dateString === 'Error') {
    return null;
  }

  try {
    // Remove any time portion - focus only on date
    const dateOnly = dateString.trim().split(/\s+/)[0];
    
    // Split by common separators
    const parts = dateOnly.split(/[\/\-\.]/);
    if (parts.length < 3) return null;
    
    const day = parseInt(parts[0], 10);
    const month = parseInt(parts[1], 10);
    let year = parseInt(parts[2], 10);
    
    // Handle 2-digit years
    if (year < 100) {
      year = year < 50 ? 2000 + year : 1900 + year;
    }
    
    // Validate ranges
    if (month < 1 || month > 12) return null;
    if (day < 1 || day > 31) return null;
    if (year < 1900 || year > 2100) return null;
    
    // Create date object (month is 0-indexed in JavaScript)
    const date = new Date(year, month - 1, day);
    
    // Verify the date is valid (e.g., not Feb 30)
    if (date.getFullYear() !== year || 
        date.getMonth() !== month - 1 || 
        date.getDate() !== day) {
      return null;
    }
    
    return date;
  } catch (error) {
    console.warn('Error parsing date:', error, dateString);
    return null;
  }
}

/**
 * Format a Date object to DD/MM/YY string
 * @param {Date|string} date - Date object or date string
 * @returns {string} - Formatted date string in DD/MM/YY format
 */
export function formatDDMMYY(date) {
  if (!date) return '';
  
  try {
    let dateObj;
    if (date instanceof Date) {
      dateObj = date;
    } else if (typeof date === 'string') {
      // Try to parse if it's a string
      dateObj = parseDDMMYY(date) || new Date(date);
      if (isNaN(dateObj.getTime())) {
        return date; // Return original if can't parse
      }
    } else {
      return '';
    }
    
    if (isNaN(dateObj.getTime())) {
      return '';
    }
    
    const day = String(dateObj.getDate()).padStart(2, '0');
    const month = String(dateObj.getMonth() + 1).padStart(2, '0');
    const year = dateObj.getFullYear();
    const yearShort = year % 100;
    
    return `${day}/${month}/${yearShort}`;
  } catch (error) {
    console.warn('Error formatting date:', error, date);
    return '';
  }
}

/**
 * Convert DD/MM/YY format to YYYY-MM-DD for database storage
 * @param {string} dateString - Date string in DD/MM/YY format
 * @returns {string|null} - Date string in YYYY-MM-DD format or null if invalid
 */
export function toDatabaseFormat(dateString) {
  const date = parseDDMMYY(dateString);
  if (!date) return null;
  
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  
  return `${year}-${month}-${day}`;
}

/**
 * Convert YYYY-MM-DD database format to DD/MM/YY display format
 * @param {string} dateString - Date string in YYYY-MM-DD format
 * @returns {string} - Date string in DD/MM/YY format
 */
export function fromDatabaseFormat(dateString) {
  if (!dateString) return '';
  
  try {
    // Handle YYYY-MM-DD format
    if (dateString.includes('-')) {
      const parts = dateString.split('-');
      if (parts.length === 3) {
        const year = parseInt(parts[0], 10);
        const month = parseInt(parts[1], 10);
        const day = parseInt(parts[2], 10);
        const yearShort = year % 100;
        return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${String(yearShort).padStart(2, '0')}`;
      }
    }
    
    // If already in DD/MM/YY format, return as is
    return dateString;
  } catch (error) {
    console.warn('Error converting from database format:', error, dateString);
    return dateString;
  }
}

/**
 * Validate if a date string is in DD/MM/YY format and is valid
 * @param {string} dateString - Date string to validate
 * @returns {boolean} - True if valid DD/MM/YY date
 */
export function isValidDDMMYY(dateString) {
  if (!dateString || dateString === 'Not found' || dateString === 'Error') {
    return false;
  }
  
  const date = parseDDMMYY(dateString);
  if (!date) return false;
  
  // Allow any past date, and up to 1 day in the future
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  
  const checkDate = new Date(date);
  checkDate.setHours(0, 0, 0, 0);
  
  // If date is in the past, always allow it
  if (checkDate < today) {
    return true;
  }
  
  // For today and future dates: allow up to 1 day in the future
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(23, 59, 59, 999);
  
  return checkDate <= tomorrow;
}

