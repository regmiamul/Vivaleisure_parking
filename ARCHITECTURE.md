# Parking Receipt Reimbursement System - Architecture

## Overview
Multi-user system for scanning parking tickets daily, storing them in Supabase, and generating reimbursement reports after 30-40 days.

## Database Schema (Supabase/PostgreSQL)

### 1. `users` table
```sql
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  email TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  is_active BOOLEAN DEFAULT TRUE
);
```

### 2. `tickets` table
```sql
CREATE TABLE tickets (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  cost DECIMAL(10, 2) NOT NULL,
  image_url TEXT NOT NULL, -- Supabase Storage URL
  image_base64 TEXT, -- Fallback/backup
  ocr_text TEXT, -- Raw OCR text for debugging
  confidence DECIMAL(5, 2), -- OCR confidence score
  needs_review BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX idx_tickets_user_id ON tickets(user_id);
CREATE INDEX idx_tickets_date ON tickets(date);
CREATE INDEX idx_tickets_user_date ON tickets(user_id, date);
```

### 3. `reimbursements` table
```sql
CREATE TABLE reimbursements (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  total_amount DECIMAL(10, 2) NOT NULL,
  ticket_count INTEGER NOT NULL,
  pdf_url TEXT, -- Generated PDF in Supabase Storage
  excel_url TEXT, -- Generated Excel in Supabase Storage
  status TEXT DEFAULT 'pending', -- pending, finalized, paid
  finalized_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

CREATE INDEX idx_reimbursements_user_id ON reimbursements(user_id);
CREATE INDEX idx_reimbursements_status ON reimbursements(status);
```

### 4. `reimbursement_tickets` junction table
```sql
CREATE TABLE reimbursement_tickets (
  reimbursement_id UUID REFERENCES reimbursements(id) ON DELETE CASCADE,
  ticket_id UUID REFERENCES tickets(id) ON DELETE CASCADE,
  PRIMARY KEY (reimbursement_id, ticket_id)
);
```

## Supabase Storage Buckets

1. **`ticket-images`** - Store individual ticket images
   - Public: No (private)
   - File size limit: 5MB per file
   - Allowed MIME types: image/jpeg, image/png

2. **`reimbursement-pdfs`** - Store generated PDF reports
   - Public: No (private)
   - File size limit: 10MB per file

3. **`reimbursement-excel`** - Store generated Excel files
   - Public: No (private)
   - File size limit: 5MB per file

## Workflow

### Daily Ticket Scanning (User)
1. User logs in
2. Scans 1 ticket per day
3. OCR extracts date and cost
4. Image uploaded to Supabase Storage
5. Ticket record created in `tickets` table
6. User can review/edit if OCR failed

### Reimbursement Finalization (Admin/System)
1. After 30-40 days, trigger reimbursement process
2. Query all tickets for user in date range
3. Generate merged PDF (2-5 pages max):
   - Compress/resize images to fit multiple per page
   - Use PDF library (jsPDF or PDFKit)
   - Max 4-6 images per page
4. Generate Excel sheet:
   - Date, Cost columns
   - Total row at bottom
   - Format as currency
5. Upload PDF and Excel to Supabase Storage
6. Create reimbursement record
7. Mark tickets as included in reimbursement
8. Send notification to user/admin

## Technology Stack

### Frontend (React)
- React 19
- Supabase JS Client
- jsPDF + html2canvas (for PDF generation)
- ExcelJS (already installed)
- Tesseract.js (OCR)

### Backend (Supabase)
- PostgreSQL Database
- Supabase Storage
- Row Level Security (RLS) policies
- Supabase Auth (optional, or use custom auth)

### PDF Generation Strategy
- Use `jsPDF` with `html2canvas`
- Or use `pdf-lib` for more control
- Compress images before adding to PDF
- Fit 4-6 images per page (A4)
- Add header/footer with user info

## Security Considerations

1. **Row Level Security (RLS)**
   - Users can only see/edit their own tickets
   - Admins can see all tickets
   - Storage policies restrict access

2. **Authentication**
   - Supabase Auth (email/password)
   - Or custom JWT tokens
   - Role-based access (user/admin)

3. **Data Validation**
   - Validate image uploads
   - Sanitize OCR extracted data
   - Validate date ranges

## Implementation Phases

### Phase 1: Database Setup
- Create Supabase project
- Set up tables and relationships
- Configure Storage buckets
- Set up RLS policies

### Phase 2: User Management
- Authentication system
- User dashboard
- Profile management

### Phase 3: Ticket Scanning
- Update OCR app to connect to Supabase
- Image upload to Storage
- Ticket CRUD operations
- Daily limit enforcement (1 ticket/day)

### Phase 4: Reimbursement System
- PDF generation service
- Excel generation (already done)
- Reimbursement finalization workflow
- Admin dashboard

### Phase 5: Notifications & Reporting
- Email notifications
- Admin reports
- User reimbursement history

## Recommended Packages

```json
{
  "dependencies": {
    "@supabase/supabase-js": "^2.39.0",
    "jspdf": "^2.5.1",
    "html2canvas": "^1.4.1",
    "pdf-lib": "^1.17.1", // Alternative to jsPDF
    "date-fns": "^2.30.0" // Date utilities
  }
}
```

## API Endpoints (Supabase Functions or REST)

1. `POST /api/tickets` - Create new ticket
2. `GET /api/tickets` - Get user's tickets
3. `PUT /api/tickets/:id` - Update ticket
4. `DELETE /api/tickets/:id` - Delete ticket
5. `POST /api/reimbursements/finalize` - Finalize reimbursement
6. `GET /api/reimbursements/:id/pdf` - Download PDF
7. `GET /api/reimbursements/:id/excel` - Download Excel

## Next Steps

1. Set up Supabase project
2. Create database schema
3. Install Supabase client
4. Update app to use Supabase
5. Implement PDF generation
6. Build reimbursement workflow

