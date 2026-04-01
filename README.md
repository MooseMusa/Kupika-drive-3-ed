# 🍳 Kupika Drive 3 — Website & Backend

Fundraising platform for iConnect Initiative's Kupika Drive 3.
Empowering women in Turkana through community cooking and support.

**Event Date:** 2nd May 2026  
**Goal:** KSh 200,000  
**Contact:** Margaret Muriithi — +254 711 491 584

---

## 🚀 Quick Start

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment
```bash
cp .env.example .env
# Edit .env with your real Daraja API keys
```

### 3. Start server
```bash
npm start           # Production
npm run dev         # Development (auto-reload)
```

Visit: http://localhost:3000

---

## 📲 M-Pesa Daraja Setup

### Step-by-step:

1. **Register** at [developer.safaricom.co.ke](https://developer.safaricom.co.ke)
2. **Create an App** → get your Consumer Key & Consumer Secret
3. **Get your Passkey** from the M-Pesa Express (STK Push) section
4. **Set your Shortcode** — use `174379` for sandbox testing
5. **Set Callback URL** — must be public HTTPS (use ngrok for local dev)

### Testing with ngrok:
```bash
# Install ngrok: https://ngrok.com
ngrok http 3000
# Copy the https URL, e.g: https://abc123.ngrok.io
# Set in .env: MPESA_CALLBACK_URL=https://abc123.ngrok.io/api/mpesa/callback
```

### Sandbox test number:
```
Phone: 254708374149
PIN: any 4 digits
```

---

## 🏗️ Architecture

```
kupika-drive/
├── index.html       ← Frontend (store in same folder as server.js)
├── server.js        ← Express backend + Daraja API
├── package.json
├── .env.example     ← Copy to .env and fill in keys
└── README.md
```

### API Endpoints:

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | /api/donate | Initiate M-Pesa STK Push |
| POST | /api/mpesa/callback | Safaricom payment callback |
| GET | /api/payment/status/:id | Poll payment status |
| GET | /api/donations | Public donors list |
| POST | /api/admin/login | Admin authentication |
| GET | /api/admin/donations | Full admin donation list |
| POST | /api/admin/items | Log item donation |
| GET | /api/admin/items | Get all item donations |

---

## 🌐 Deployment Options

### Option A: Railway (Recommended — Free tier)
```bash
# 1. Push to GitHub
# 2. Connect repo to railway.app
# 3. Add environment variables in Railway dashboard
# 4. Deploy!
```

### Option B: Render
```bash
# 1. Push to GitHub
# 2. Create Web Service on render.com
# 3. Set environment variables
# 4. Deploy
```

### Option C: VPS (DigitalOcean / Linode)
```bash
# Install Node.js on your server
# Clone repo, set .env, run:
npm install
npm install -g pm2
pm2 start server.js --name kupika-drive
pm2 save
```

---

## 💜 Admin Access

- Triple-click the footer logo on the website to open admin login
- Or navigate to Admin tab in nav (appears after login)
- Default password: `kupika2026` (change in .env)

---

## 📦 Production Checklist

- [ ] Get real Daraja API keys from Safaricom
- [ ] Switch Daraja URLs from sandbox to production in server.js
- [ ] Set MPESA_CALLBACK_URL to your real domain
- [ ] Change ADMIN_PASSWORD in .env
- [ ] Set up a real database (MongoDB / PostgreSQL) to persist donations
- [ ] Add SSL certificate (Let's Encrypt)
- [ ] Set up email notifications for new donations

---

*Built for iConnect Initiative · Kakuma, Turkana County*
