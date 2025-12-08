# Vercel Import Troubleshooting

## Issue: Repository Not Showing After Import

### Step 1: Check GitHub Integration
1. Go to Vercel Dashboard → **Settings** → **Git**
2. Make sure **GitHub** is connected
3. If not connected, click **"Connect GitHub"**
4. Authorize Vercel to access your repositories

### Step 2: Grant Repository Access
1. In Vercel → **Settings** → **Git** → **GitHub**
2. Click **"Configure GitHub App"** or **"Install GitHub App"**
3. Select **"All repositories"** OR **"Only select repositories"**
4. If selecting specific repos, make sure **`Vivaleisure_parking`** is checked
5. Click **"Install"** or **"Save"**

### Step 3: Refresh and Try Again
1. Go back to Vercel Dashboard
2. Click **"Add New..."** → **"Project"**
3. Click **"Import Git Repository"**
4. Your repository should now appear

### Step 4: If Still Not Showing

#### Option A: Search for Repository
1. In the import screen, use the **search bar**
2. Type: `Vivaleisure_parking` or `regmiamul/Vivaleisure_parking`
3. It should appear in search results

#### Option B: Check Repository Visibility
1. Go to GitHub → Your repository
2. Make sure it's not archived
3. Make sure you have admin access

#### Option C: Manual Import via URL
1. In Vercel import screen, look for **"Import from URL"** option
2. Enter: `https://github.com/regmiamul/Vivaleisure_parking`
3. Click import

### Step 5: Alternative - Deploy via Vercel CLI

If web import doesn't work, use CLI:

```bash
# Install Vercel CLI
npm i -g vercel

# Login to Vercel
vercel login

# Deploy from your project directory
cd /Users/amulregmi/Desktop/Vivaleisure_parking
vercel

# Follow prompts:
# - Link to existing project? No
# - Project name? vivaleisure-parking
# - Directory? ./
# - Override settings? No
```

### Common Issues:

#### Issue: "Repository not found"
- **Solution:** Make sure Vercel GitHub App has access to your private repo
- Go to GitHub → Settings → Applications → Authorized OAuth Apps
- Find Vercel and ensure it has access

#### Issue: "No repositories available"
- **Solution:** Re-authorize Vercel
- Vercel Dashboard → Settings → Git → Disconnect GitHub → Reconnect

#### Issue: Repository shows but import fails
- **Solution:** Check repository settings
- Make sure it's not archived
- Make sure you're the owner or have admin access

### Quick Checklist:
- ✅ GitHub account connected to Vercel?
- ✅ Vercel GitHub App installed?
- ✅ Repository access granted?
- ✅ Repository not archived?
- ✅ You have admin access?

### Still Having Issues?
Try the Vercel CLI method - it's more reliable for private repos!

