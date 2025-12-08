#!/bin/bash

# Test Supabase Storage Upload with curl
# This helps diagnose RLS policy issues

# Get these from your .env file or Supabase Dashboard
SUPABASE_URL="${REACT_APP_SUPABASE_URL:-https://your-project.supabase.co}"
SUPABASE_ANON_KEY="${REACT_APP_SUPABASE_ANON_KEY:-your-anon-key}"

# Test bucket name (the one with missing 'r')
BUCKET_NAME="eimbursement-pdfs"
TEST_FILE_PATH="test-user-id/test-file.pdf"

# Create a small test PDF file (minimal PDF content)
echo "%PDF-1.4
1 0 obj
<< /Type /Catalog /Pages 2 0 R >>
endobj
2 0 obj
<< /Type /Pages /Kids [3 0 R] /Count 1 >>
endobj
3 0 obj
<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>
endobj
xref
0 4
0000000000 65535 f 
0000000009 00000 n 
0000000058 00000 n 
0000000115 00000 n 
trailer
<< /Size 4 /Root 1 0 R >>
startxref
178
%%EOF" > test.pdf

echo "Testing Supabase Storage Upload..."
echo "URL: $SUPABASE_URL"
echo "Bucket: $BUCKET_NAME"
echo ""

# Test 1: Upload to storage
echo "=== Test 1: Upload PDF to Storage ==="
curl -X POST \
  "${SUPABASE_URL}/storage/v1/object/${BUCKET_NAME}/${TEST_FILE_PATH}" \
  -H "apikey: ${SUPABASE_ANON_KEY}" \
  -H "Authorization: Bearer ${SUPABASE_ANON_KEY}" \
  -H "Content-Type: application/pdf" \
  --data-binary "@test.pdf" \
  -v

echo ""
echo ""
echo "=== Test 2: List buckets ==="
curl -X GET \
  "${SUPABASE_URL}/storage/v1/bucket" \
  -H "apikey: ${SUPABASE_ANON_KEY}" \
  -H "Authorization: Bearer ${SUPABASE_ANON_KEY}" \
  | jq .

echo ""
echo ""
echo "=== Test 3: Check bucket policies ==="
echo "Go to Supabase Dashboard → Storage → ${BUCKET_NAME} → Policies"
echo "Make sure there are NO policies, or buckets are PUBLIC"

# Cleanup
rm -f test.pdf

echo ""
echo "=== Done ==="

