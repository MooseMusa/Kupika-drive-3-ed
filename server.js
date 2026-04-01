/**
 * KUPIKA DRIVE 3 — Backend Server
 * Node.js + Express + M-Pesa Daraja STK Push
 * 
 * SETUP:
 *   npm install express axios dotenv cors body-parser
 *   node server.js
 */

require('dotenv').config();
const express = require('express');
const axios = require('axios');
const cors = require('cors');
const bodyParser = require('body-parser');
const path = require('path');

const app = express();
app.use(cors());
app.use(bodyParser.json());
app.use(express.static(path.join(__dirname, '.')));

// ════════════════════════════════════════════
//  CONFIG — set these in your .env file
// ════════════════════════════════════════════
const CONFIG = {
  PORT: process.env.PORT || 3000,

  // Safaricom Daraja API — get from developer.safaricom.co.ke
  MPESA_CONSUMER_KEY:    process.env.MPESA_CONSUMER_KEY    || 'YOUR_CONSUMER_KEY',
  MPESA_CONSUMER_SECRET: process.env.MPESA_CONSUMER_SECRET || 'YOUR_CONSUMER_SECRET',
  MPESA_SHORTCODE:       process.env.MPESA_SHORTCODE       || '174379',        // test shortcode
  MPESA_PASSKEY:         process.env.MPESA_PASSKEY         || 'YOUR_PASSKEY',
  MPESA_CALLBACK_URL:    process.env.MPESA_CALLBACK_URL    || 'https://yourdomain.com/api/mpesa/callback',

  // Daraja API URLs
  MPESA_AUTH_URL:    'https://sandbox.safaricom.co.ke/oauth/v1/generate?grant_type=client_credentials',
  MPESA_STK_URL:     'https://sandbox.safaricom.co.ke/mpesa/stkpush/v1/processrequest',
  MPESA_QUERY_URL:   'https://sandbox.safaricom.co.ke/mpesa/stkpushquery/v1/query',

  // For PRODUCTION, switch to:
  // MPESA_AUTH_URL: 'https://api.safaricom.co.ke/oauth/v1/generate?grant_type=client_credentials',
  // MPESA_STK_URL:  'https://api.safaricom.co.ke/mpesa/stkpush/v1/processrequest',

  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || 'kupika2026',
  GOAL_AMOUNT: 200000,
};

// ════════════════════════════════════════════
//  IN-MEMORY DATABASE (replace with real DB in production)
// ════════════════════════════════════════════
let donations = [];
let pendingPayments = {}; // checkoutRequestId -> donation info
let itemDonations = [];

// ════════════════════════════════════════════
//  M-PESA HELPERS
// ════════════════════════════════════════════

/** Get OAuth access token from Safaricom */
async function getMpesaToken() {
  const credentials = Buffer.from(
    `${CONFIG.MPESA_CONSUMER_KEY}:${CONFIG.MPESA_CONSUMER_SECRET}`
  ).toString('base64');

  const response = await axios.get(CONFIG.MPESA_AUTH_URL, {
    headers: { Authorization: `Basic ${credentials}` },
  });

  return response.data.access_token;
}

/** Generate Base64 password for STK push */
function generatePassword() {
  const timestamp = new Date()
    .toISOString()
    .replace(/[-T:.Z]/g, '')
    .substring(0, 14);
  const rawStr = `${CONFIG.MPESA_SHORTCODE}${CONFIG.MPESA_PASSKEY}${timestamp}`;
  return {
    password: Buffer.from(rawStr).toString('base64'),
    timestamp,
  };
}

/** Format phone number to 254XXXXXXXXX */
function formatPhone(phone) {
  let p = phone.replace(/[\s\-\+]/g, '');
  if (p.startsWith('0')) p = '254' + p.substring(1);
  if (p.startsWith('+')) p = p.substring(1);
  if (!p.startsWith('254')) p = '254' + p;
  return p;
}

// ════════════════════════════════════════════
//  API ROUTES
// ════════════════════════════════════════════

/**
 * POST /api/donate
 * Initiates M-Pesa STK Push
 * Body: { phone, amount, name }
 */
app.post('/api/donate', async (req, res) => {
  const { phone, amount, name } = req.body;

  // Validation
  if (!phone || !amount) {
    return res.status(400).json({ success: false, message: 'Phone and amount are required' });
  }
  if (isNaN(amount) || amount < 1) {
    return res.status(400).json({ success: false, message: 'Invalid amount' });
  }

  const formattedPhone = formatPhone(phone);
  if (formattedPhone.length !== 12) {
    return res.status(400).json({ success: false, message: 'Invalid phone number format' });
  }

  try {
    // 1. Get access token
    const token = await getMpesaToken();

    // 2. Generate password + timestamp
    const { password, timestamp } = generatePassword();

    // 3. Initiate STK Push
    const stkResponse = await axios.post(
      CONFIG.MPESA_STK_URL,
      {
        BusinessShortCode: CONFIG.MPESA_SHORTCODE,
        Password: password,
        Timestamp: timestamp,
        TransactionType: 'CustomerPayBillOnline',
        Amount: Math.round(amount),
        PartyA: formattedPhone,
        PartyB: CONFIG.MPESA_SHORTCODE,
        PhoneNumber: formattedPhone,
        CallBackURL: CONFIG.MPESA_CALLBACK_URL,
        AccountReference: 'KupikaDrive3',
        TransactionDesc: 'Kupika Drive 3 Donation',
      },
      {
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      }
    );

    const { CheckoutRequestID, ResponseCode, ResponseDescription } = stkResponse.data;

    if (ResponseCode !== '0') {
      return res.status(400).json({ success: false, message: ResponseDescription });
    }

    // 4. Store pending payment
    pendingPayments[CheckoutRequestID] = {
      phone: formattedPhone,
      amount: parseFloat(amount),
      name: name || 'Anonymous',
      checkoutRequestId: CheckoutRequestID,
      initiatedAt: new Date().toISOString(),
      status: 'pending',
    };

    return res.json({
      success: true,
      checkoutRequestId: CheckoutRequestID,
      message: 'STK push sent! Please check your phone and enter your M-Pesa PIN.',
    });
  } catch (error) {
    console.error('M-Pesa STK error:', error.response?.data || error.message);
    return res.status(500).json({
      success: false,
      message: 'Failed to initiate M-Pesa payment. Please try again.',
      error: error.response?.data || error.message,
    });
  }
});

/**
 * POST /api/mpesa/callback
 * Safaricom sends payment result here
 */
app.post('/api/mpesa/callback', (req, res) => {
  const callbackData = req.body?.Body?.stkCallback;

  if (!callbackData) {
    return res.status(400).json({ message: 'Invalid callback data' });
  }

  const { CheckoutRequestID, ResultCode, ResultDesc, CallbackMetadata } = callbackData;
  const pending = pendingPayments[CheckoutRequestID];

  if (!pending) {
    console.warn('Unknown CheckoutRequestID:', CheckoutRequestID);
    return res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
  }

  if (ResultCode === 0) {
    // Payment successful — extract M-Pesa details
    const meta = {};
    CallbackMetadata?.Item?.forEach(item => {
      meta[item.Name] = item.Value;
    });

    const donation = {
      id: donations.length + 1,
      name: pending.name,
      phone: pending.phone,
      amount: meta.Amount || pending.amount,
      mpesaCode: meta.MpesaReceiptNumber || 'N/A',
      transactionDate: meta.TransactionDate || new Date().toISOString(),
      checkoutRequestId: CheckoutRequestID,
      status: 'confirmed',
      createdAt: new Date().toISOString(),
    };

    donations.unshift(donation);
    delete pendingPayments[CheckoutRequestID];

    console.log(`✅ Donation confirmed: ${donation.mpesaCode} — KSh ${donation.amount} from ${donation.name}`);
  } else {
    // Payment failed or cancelled
    if (pending) {
      pending.status = 'failed';
      pending.failReason = ResultDesc;
    }
    console.log(`❌ Payment failed: ${ResultDesc} (${CheckoutRequestID})`);
  }

  return res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
});

/**
 * GET /api/payment/status/:checkoutRequestId
 * Poll payment status (frontend polls every 3s)
 */
app.get('/api/payment/status/:checkoutRequestId', async (req, res) => {
  const { checkoutRequestId } = req.params;

  // Check confirmed donations first
  const confirmed = donations.find(d => d.checkoutRequestId === checkoutRequestId);
  if (confirmed) {
    return res.json({ status: 'confirmed', donation: confirmed });
  }

  // Check pending
  const pending = pendingPayments[checkoutRequestId];
  if (!pending) {
    return res.json({ status: 'not_found' });
  }
  if (pending.status === 'failed') {
    return res.json({ status: 'failed', reason: pending.failReason });
  }

  // If still pending, optionally query Safaricom directly
  try {
    const token = await getMpesaToken();
    const { password, timestamp } = generatePassword();

    const queryResponse = await axios.post(
      CONFIG.MPESA_QUERY_URL,
      {
        BusinessShortCode: CONFIG.MPESA_SHORTCODE,
        Password: password,
        Timestamp: timestamp,
        CheckoutRequestID: checkoutRequestId,
      },
      { headers: { Authorization: `Bearer ${token}` } }
    );

    const { ResultCode } = queryResponse.data;
    if (ResultCode === '0') {
      return res.json({ status: 'confirmed' });
    } else {
      return res.json({ status: 'pending' });
    }
  } catch {
    return res.json({ status: 'pending' });
  }
});

/**
 * GET /api/donations
 * Public — list of confirmed donations for donors wall
 */
app.get('/api/donations', (req, res) => {
  const total = donations.reduce((s, d) => s + d.amount, 0);
  const pct = Math.min(100, Math.round((total / CONFIG.GOAL_AMOUNT) * 100));
  return res.json({
    donations: donations.map(d => ({
      id: d.id,
      name: d.name,
      amount: d.amount,
      time: d.createdAt,
    })),
    total,
    goal: CONFIG.GOAL_AMOUNT,
    percentage: pct,
    count: donations.length,
  });
});

/**
 * POST /api/admin/login
 * Admin authentication
 */
app.post('/api/admin/login', (req, res) => {
  const { password } = req.body;
  if (password === CONFIG.ADMIN_PASSWORD) {
    return res.json({ success: true, token: Buffer.from('admin:' + Date.now()).toString('base64') });
  }
  return res.status(401).json({ success: false, message: 'Invalid password' });
});

/**
 * GET /api/admin/donations
 * Full donations list (admin only)
 */
app.get('/api/admin/donations', (req, res) => {
  const total = donations.reduce((s, d) => s + d.amount, 0);
  return res.json({
    donations,
    pending: Object.values(pendingPayments),
    total,
    goal: CONFIG.GOAL_AMOUNT,
    percentage: Math.min(100, Math.round((total / CONFIG.GOAL_AMOUNT) * 100)),
  });
});

/**
 * POST /api/admin/items
 * Log an item donation
 */
app.post('/api/admin/items', (req, res) => {
  const { item, qty, donor, notes } = req.body;
  if (!item) return res.status(400).json({ success: false, message: 'Item name required' });
  itemDonations.unshift({ id: itemDonations.length + 1, item, qty: qty || '—', donor: donor || 'Anonymous', notes: notes || '—', receivedAt: new Date().toISOString() });
  return res.json({ success: true, items: itemDonations });
});

/**
 * GET /api/admin/items
 */
app.get('/api/admin/items', (req, res) => {
  return res.json({ items: itemDonations });
});

// ════════════════════════════════════════════
//  SERVE FRONTEND
// ════════════════════════════════════════════
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// ════════════════════════════════════════════
//  START SERVER
// ════════════════════════════════════════════
app.listen(CONFIG.PORT, () => {
  console.log(`\n🍳 Kupika Drive 3 Server running on http://localhost:${CONFIG.PORT}`);
  console.log(`📲 M-Pesa Callback URL: ${CONFIG.MPESA_CALLBACK_URL}`);
  console.log(`🔑 Admin password: ${CONFIG.ADMIN_PASSWORD}`);
  console.log(`\n⚠️  IMPORTANT: Set real Daraja API keys in .env before going live!\n`);
});
