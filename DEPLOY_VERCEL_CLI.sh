#!/bin/bash
# Deploy to Vercel via CLI

echo "🚀 Deploying to Vercel..."
echo ""

# Make sure you're in the project directory
cd /Users/amulregmi/Desktop/Vivaleisure_parking

# Login to Vercel (if not already logged in)
echo "Checking Vercel login status..."
vercel whoami || vercel login

echo ""
echo "Starting deployment..."
echo ""

# Deploy
vercel

echo ""
echo "✅ Deployment complete!"
echo ""
echo "Next steps:"
echo "1. Set environment variables in Vercel dashboard:"
echo "   - REACT_APP_SUPABASE_URL"
echo "   - REACT_APP_SUPABASE_ANON_KEY"
echo "2. Redeploy after setting variables: vercel --prod"

