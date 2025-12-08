# Fix Vercel CLI Login Issue

## Problem
Vercel CLI login failed because there's already an account with your GitHub email.

## Solution: Login with Email First

### Step 1: Login with Email
Run this command:
```bash
vercel login
```

When prompted:
- **Select:** "Email" (not GitHub)
- **Enter:** Your email address
- **Check email** for verification code
- **Enter code** when prompted

### Step 2: Link GitHub Account (Optional)
After logging in with email:
1. Go to https://vercel.com/account
2. Go to **"Connected Accounts"** or **"Git"** section
3. Click **"Connect GitHub"**
4. Authorize Vercel to access your GitHub

### Step 3: Deploy
Now you can deploy:
```bash
cd /Users/amulregmi/Desktop/Vivaleisure_parking
vercel
```

## Alternative: Use Email Login Directly

If you prefer to use email login only (no GitHub linking needed):

```bash
# Login with email
vercel login --email

# Or use this if above doesn't work
vercel login --github=false
```

## After Login

Once logged in, you can deploy:
```bash
vercel
```

Follow the prompts and your app will deploy!

