import crypto from 'node:crypto';
import http from 'node:http';
import { createPaymentApp } from '../apps/payment-api/src/index.js';
import { CheckoutServer } from '../apps/checkout-portal/src/server.js';
import { AdminServer } from '../apps/merchant-admin/src/server.js';
import { getDatabase, hashApiKey, runMigrations } from '@youpi/db';

const PORT = Number(process.env.PORT || 8080);
const publicOrigin = (
  process.env.YOUPI_PUBLIC_URL ||
  (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : '') ||
  `http://localhost:${PORT}`
).replace(/\/+$/, '');

process.env.BASE_PAYMENT_API_URL ||= publicOrigin;
process.env.BASE_CHECKOUT_URL ||= publicOrigin;
process.env.CHECKOUT_PUBLIC_URL ||= publicOrigin;
process.env.PAYMENT_API_URL ||= publicOrigin;
process.env.BASE_ADMIN_URL ||= `${publicOrigin}/admin`;
process.env.YOUPI_BIND_HOST ||= '0.0.0.0';
process.env.USE_SQLITE_FALLBACK ||= 'true';

const allowedOrigins = (process.env.YOUPI_ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
if (!allowedOrigins.includes(publicOrigin)) allowedOrigins.push(publicOrigin);
process.env.YOUPI_ALLOWED_ORIGINS = allowedOrigins.join(',');

const allowedReturnOrigins = (process.env.YOUPI_ALLOWED_RETURN_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
if (!allowedReturnOrigins.includes(publicOrigin)) allowedReturnOrigins.push(publicOrigin);
process.env.YOUPI_ALLOWED_RETURN_ORIGINS = allowedReturnOrigins.join(',');

// Initialize SQLite schema & configure merchant from env if provided
const db = getDatabase();
runMigrations(db);

const merchantId = process.env.YOUPI_MERCHANT_ID || '00000000-0000-0000-0000-000000000001';
const webhookUrl = process.env.HONU_WEBHOOK_URL || '';
const webhookSecret = process.env.YOUPI_WEBHOOK_SECRET || '';
const apiKey = process.env.YOUPI_MERCHANT_API_KEY || '';
const upiId = process.env.YOUPI_UPI_ID || 'vamshibilla93-1@okhdfcbank';
const now = new Date().toISOString();

if (webhookUrl && webhookSecret && apiKey) {
  const apiKeyHash = hashApiKey(apiKey);
  db.execute(
    `UPDATE merchants SET business_name = ?, webhook_url = ?, webhook_secret = ?, api_key_hash = ?, updated_at = ? WHERE id = ?`,
    ['Honu', webhookUrl, webhookSecret, apiKeyHash, now, merchantId]
  );
  db.execute(
    `UPDATE payment_receiving_accounts SET upi_id = ?, payee_name = ?, is_merchant_enabled = 1, is_active = 1, updated_at = ? WHERE merchant_id = ?`,
    [upiId, 'Honu', now, merchantId]
  );
  console.log(`[youpi-single-port] Configured merchant ${merchantId} -> ${upiId} (webhook: ${webhookUrl})`);
}

const paymentApp = createPaymentApp();
const checkoutServer = new CheckoutServer({ apiBaseUrl: publicOrigin }).createServer();
const adminServer = new AdminServer({ apiBaseUrl: publicOrigin }).createServer();

const server = http.createServer((req, res) => {
  const url = req.url || '/';
  if (url === '/health' || url.startsWith('/api/') || url === '/api') {
    return paymentApp.rawServer.emit('request', req, res);
  }
  if (url === '/admin' || url.startsWith('/admin/')) {
    req.url = url === '/admin' ? '/' : url.slice('/admin'.length) || '/';
    return adminServer.emit('request', req, res);
  }
  return checkoutServer.emit('request', req, res);
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[youpi-single-port] Listening on 0.0.0.0:${PORT} (${publicOrigin})`);
});
