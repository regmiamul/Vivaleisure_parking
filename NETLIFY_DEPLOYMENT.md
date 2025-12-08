# Deploy to Netlify - Step by Step Guide

## Your Repository URL
**https://github.com/regmiamul/Vivaleisure_parking**

## Step-by-Step Deployment

### Step 1: Sign Up / Login to Netlify
1. Go to **https://www.netlify.com**
2. Click **"Sign up"** or **"Log in"**
3. Choose **"Sign up with GitHub"** (recommended)
4. Authorize Netlify to access your GitHub account

### Step 2: Add New Site
1. In Netlify Dashboard, click **"Add new site"**
2. Select **"Import an existing project"**
3. Click **"Deploy with GitHub"**
4. Authorize Netlify if prompted

### Step 3: Select Your Repository
1. In the repository list, find **`Vivaleisure_parking`**
2. If it doesn't appear:
   - Click **"Configure the Netlify app on GitHub"**
   - Select **"All repositories"** or **"Only select repositories"**
   - If selecting specific, choose **`Vivaleisure_parking`**
   - Click **"Install"**
   - Go back and refresh the repository list
3. Click on **`Vivaleisure_parking`** to select it

### Step 4: Configure Build Settings
Netlify should auto-detect Create React App. Verify these settings:

**Branch to deploy:** `main`  
**Base directory:** (leave empty)  
**Build command:** `npm run build`  
**Publish directory:** `build`

If settings are wrong, click **"Show advanced"** and update them.

### Step 5: Add Environment Variables
**⚠️ IMPORTANT:** Add these before deploying!

1. Click **"Show advanced"** → **"New variable"**
2. Add these variables one by one:

   **Variable 1:**
   - Key: `REACT_APP_SUPABASE_URL`
   - Value: `your_supabase_url_here` (from your `.env` file)

   **Variable 2:**
   - Key: `REACT_APP_SUPABASE_ANON_KEY`
   - Value: `your_supabase_anon_key_here` (from your `.env` file)

3. Click **"Add variable"** after each one

### Step 6: Deploy
1. Click **"Deploy site"**
2. Wait 2-3 minutes for build to complete
3. Your app will be live at: `https://random-name-12345.netlify.app`

### Step 7: Custom Domain (Optional)
1. Go to **Site settings** → **Domain management**
2. Click **"Add custom domain"**
3. Enter your domain name
4. Follow DNS configuration instructions

## After Deployment

### Automatic Deployments
✅ **Every push to `main` branch** = Automatic deployment  
✅ **Pull requests** = Deploy previews  
✅ **Private repos** = Fully supported (free tier)

### View Deployments
- Go to **"Deploys"** tab to see all deployments
- Click on any deploy to see build logs
- Click **"Publish deploy"** to make it live

### Update Environment Variables
1. Go to **Site settings** → **Environment variables**
2. Click **"Add variable"** or **"Edit"**
3. Click **"Trigger deploy"** to redeploy with new variables

## Troubleshooting

### Build Fails?
1. Check **Deploy logs** in Netlify dashboard
2. Common issues:
   - Missing environment variables
   - Build command wrong
   - Node version mismatch

### Environment Variables Not Working?
1. Make sure they start with `REACT_APP_`
2. Go to **Deploys** → **Trigger deploy** → **Clear cache and deploy site**
3. Check build logs for errors

### Repository Not Showing?
1. Go to **Team settings** → **Git**
2. Click **"Configure Netlify app on GitHub"**
3. Make sure repository access is granted
4. Refresh repository list

### Build Succeeds But App Doesn't Work?
1. Check browser console for errors
2. Verify environment variables are set correctly
3. Check Netlify build logs for warnings
4. Make sure `build` folder is being published

## Quick Checklist
- ✅ Netlify account created
- ✅ GitHub connected
- ✅ Repository selected
- ✅ Build settings configured (`npm run build`, `build` directory)
- ✅ Environment variables added (`REACT_APP_SUPABASE_URL`, `REACT_APP_SUPABASE_ANON_KEY`)
- ✅ Site deployed successfully

## Need Help?
- Netlify Docs: https://docs.netlify.com
- Support: https://www.netlify.com/support

