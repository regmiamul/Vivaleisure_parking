# Deploy to Vercel - Step by Step Guide

## Your Repository URL
Based on your git remote, your repo URL is:
**https://github.com/regmiamul/Vivaleisure_parking**

## Quick Deploy to Vercel

### Step 1: Sign up/Login to Vercel
1. Go to https://vercel.com
2. Sign up with GitHub (recommended) or email
3. Authorize Vercel to access your GitHub account

### Step 2: Import Your Repository
1. Click **"Add New..."** → **"Project"**
2. Click **"Import Git Repository"**
3. Find and select **`regmiamul/Vivaleisure_parking`**
4. Click **"Import"**

### Step 3: Configure Project Settings
Vercel will auto-detect Create React App. Verify these settings:

**Framework Preset:** Create React App  
**Root Directory:** `./` (leave as default)  
**Build Command:** `npm run build`  
**Output Directory:** `build`  
**Install Command:** `npm install`

### Step 4: Add Environment Variables
Click **"Environment Variables"** and add:

```
REACT_APP_SUPABASE_URL=your_supabase_url_here
REACT_APP_SUPABASE_ANON_KEY=your_supabase_anon_key_here
```

⚠️ **Important:** Replace with your actual Supabase credentials from `.env` file

### Step 5: Deploy
1. Click **"Deploy"**
2. Wait 2-3 minutes for build to complete
3. Your app will be live at: `https://vivaleisure-parking.vercel.app` (or similar)

### Step 6: Custom Domain (Optional)
1. Go to **Settings** → **Domains**
2. Add your custom domain if you have one

## Automatic Deployments

✅ **Every push to `main` branch** = Automatic deployment  
✅ **Pull requests** = Preview deployments  
✅ **Private repos** = Fully supported (free tier)

## After Deployment

1. Your app will be live at the Vercel URL
2. Share the URL with your team/users
3. All future pushes will auto-deploy

## Troubleshooting

### Build Fails?
- Check build logs in Vercel dashboard
- Ensure environment variables are set correctly
- Verify `package.json` has correct build script

### Environment Variables Not Working?
- Make sure they start with `REACT_APP_`
- Redeploy after adding/changing variables
- Check Vercel logs for errors

## Need Help?
- Vercel Docs: https://vercel.com/docs
- Support: https://vercel.com/support

