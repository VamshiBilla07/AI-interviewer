import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { HttpError } from './resume.mjs';

const plans = [
  { id: 'single', credits: 1, amount: 4_900 },
  { id: 'bundle', credits: 20, amount: 49_900 },
];
const walletCookie = 'honu_wallet';
const reserveFor = 5 * 60_000;
const defaultPath = fileURLToPath(new URL('../.data/credits.sqlite', import.meta.url));
const defaultUpiId = 'vamshibilla93-1@okhdfcbank';
const successStatuses = new Set(['SUCCESS', 'OBSERVED_SUCCESS', 'RECONCILED']);

function verifyYoupiSignature(bytes, headers, secret) {
  const sigHeader =
    headers['x-gateway-signature-v2'] ||
    headers['x-gateway-signature'] ||
    headers['x-youpi-signature'] ||
    headers['x-webhook-signature'] ||
    '';
  if (typeof sigHeader !== 'string' || !sigHeader.trim()) return false;
  const rawSig = sigHeader.trim().replace(/^sha256=/i, '');
  const timestamp = headers['x-gateway-timestamp'] || headers['x-youpi-timestamp'] || headers['x-webhook-timestamp'];
  const payloads = [bytes.toString('utf8')];
  if (typeof timestamp === 'string' && /^\d+$/.test(timestamp)) {
    const tsMs = timestamp.length > 12 ? Number(timestamp) : Number(timestamp) * 1000;
    if (Math.abs(Date.now() - tsMs) > 3_600_000) return false;
    payloads.unshift(timestamp + '.' + bytes.toString('utf8'));
  }
  return payloads.some(payload => {
    const expectedHex = createHmac('sha256', secret).update(payload).digest('hex');
    const a = Buffer.from(rawSig.toLowerCase(), 'utf8');
    const b = Buffer.from(expectedHex, 'utf8');
    return a.length === b.length && timingSafeEqual(a, b);
  });
}

function buildUpiUri(upiId, amountPaise, orderId, credits) {
  const params = new URLSearchParams({
    pa: upiId,
    pn: 'Honu',
    am: (amountPaise / 100).toFixed(2),
    cu: 'INR',
    tr: orderId,
    tn: `Honu ${credits} Interview Credit${credits === 1 ? '' : 's'}`,
  });
  return 'upi://pay?' + params.toString();
}

export function createBilling(env, path = env.HONU_BILLING_DB || defaultPath) {
  if (path !== ':memory:') mkdirSync(dirname(resolve(path)), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS wallets (
      id TEXT PRIMARY KEY,
      credits INTEGER NOT NULL DEFAULT 0 CHECK (credits >= 0)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      wallet TEXT NOT NULL REFERENCES wallets(id),
      amount INTEGER NOT NULL,
      credits INTEGER NOT NULL,
      payment TEXT UNIQUE
    ) STRICT;
    CREATE TABLE IF NOT EXISTS interview_holds (
      id TEXT PRIMARY KEY,
      wallet TEXT NOT NULL REFERENCES wallets(id),
      expires INTEGER NOT NULL,
      consumed INTEGER NOT NULL DEFAULT 0
    ) STRICT;
    CREATE INDEX IF NOT EXISTS holds_wallet ON interview_holds(wallet, consumed, expires);
  `);

  const paymentsDisabled = env.HONU_DISABLE_PAYMENTS === 'true';
  const youpiUrl = (env.YOUPI_API_URL || '').replace(/\/+$/, '');
  const youpiKey = env.YOUPI_MERCHANT_API_KEY || '';
  const youpiSecret = env.YOUPI_WEBHOOK_SECRET || '';
  const youpiMerchantId = env.YOUPI_MERCHANT_ID || '';
  const upiId = env.YOUPI_UPI_ID || defaultUpiId;
  const enabled = !paymentsDisabled && Boolean(youpiUrl && youpiKey && youpiSecret);
  const freeInterviews = paymentsDisabled || env.HONU_FREE_INTERVIEWS === 'true';

  const lookupWallet = db.prepare('SELECT id FROM wallets WHERE id = ?');
  const insertWallet = db.prepare('INSERT INTO wallets (id) VALUES (?)');
  const lookupOrder = db.prepare('SELECT * FROM orders WHERE id = ?');
  const insertOrder = db.prepare('INSERT INTO orders (id, wallet, amount, credits) VALUES (?, ?, ?, ?)');
  const markPaid = db.prepare('UPDATE orders SET payment = ? WHERE id = ? AND payment IS NULL');
  const addCredits = db.prepare('UPDATE wallets SET credits = credits + ? WHERE id = ?');
  const balance = db.prepare(`SELECT credits - (SELECT count(*) FROM interview_holds WHERE wallet = ? AND consumed = 0 AND expires > ?) AS available FROM wallets WHERE id = ?`);
  const holdCredit = db.prepare('INSERT INTO interview_holds (id, wallet, expires) VALUES (?, ?, ?)');
  const lookupHold = db.prepare('SELECT * FROM interview_holds WHERE id = ?');
  const markConsumed = db.prepare('UPDATE interview_holds SET consumed = 1 WHERE id = ?');
  const extendHold = db.prepare('UPDATE interview_holds SET expires = ? WHERE id = ? AND consumed = 0 AND expires > ?');
  const releaseHold = db.prepare('DELETE FROM interview_holds WHERE id = ? AND consumed = 0');
  const pruneHolds = db.prepare('DELETE FROM interview_holds WHERE expires < ?');

  function transaction(work) {
    db.exec('BEGIN IMMEDIATE');
    try { const result = work(); db.exec('COMMIT'); return result; }
    catch (error) { db.exec('ROLLBACK'); throw error; }
  }
  function wallet(req) {
    const match = /(?:^|;\s*)honu_wallet=([\w-]{43})(?:;|$)/.exec(req.headers.cookie ?? '');
    return match ? lookupWallet.get(match[1])?.id ?? null : null;
  }
  function credits(id) { return id ? balance.get(id, Date.now(), id)?.available ?? 0 : 0; }

  async function createYoupiSession(orderId, plan, returnUrl) {
    const headers = {
      'Content-Type': 'application/json',
      'X-Merchant-Key': youpiKey,
      Authorization: 'Bearer ' + youpiKey,
      'Idempotency-Key': orderId,
    };
    if (youpiMerchantId) headers['X-Merchant-Id'] = youpiMerchantId;
    const response = await fetch(youpiUrl + '/api/v1/payments', {
      method: 'POST',
      signal: AbortSignal.timeout(12_000),
      headers,
      body: JSON.stringify({
        orderId,
        amount: (plan.amount / 100).toFixed(2),
        currency: 'INR',
        method: env.YOUPI_PAYMENT_METHOD || 'MANUAL_UPI',
        description: `Honu ${plan.credits} Interview Credit${plan.credits === 1 ? '' : 's'}`,
        returnUrl,
        metadata: { planId: plan.id, credits: plan.credits, upiId },
      }),
    }).catch(() => { throw new HttpError(502, 'YouPI-PG could not be reached. Try again.'); });
    if (!response.ok) throw new HttpError(502, 'YouPI-PG could not create checkout. Check gateway credentials.');
    return response.json();
  }

  async function fetchYoupiStatus(paymentId) {
    const headers = { 'X-Merchant-Key': youpiKey, Authorization: 'Bearer ' + youpiKey };
    if (youpiMerchantId) headers['X-Merchant-Id'] = youpiMerchantId;
    const response = await fetch(youpiUrl + '/api/v1/payments/' + encodeURIComponent(paymentId), {
      signal: AbortSignal.timeout(8_000),
      headers,
    }).catch(() => null);
    if (!response?.ok) return null;
    return response.json().catch(() => null);
  }

  async function createOrder(req, res, planId) {
    if (freeInterviews) throw new HttpError(409, 'Interviews are free while test mode is enabled.');
    const plan = plans.find(item => item.id === planId);
    if (!plan) throw new HttpError(400, 'Choose a valid interview package.');
    if (!enabled) throw new HttpError(503, 'YouPI-PG checkout is not configured.');
    let walletId = wallet(req);
    if (!walletId) {
      walletId = randomBytes(32).toString('base64url');
      insertWallet.run(walletId);
      const secure = req.socket.encrypted || env.NODE_ENV === 'production' ? '; Secure' : '';
      res.setHeader('Set-Cookie', walletCookie + '=' + walletId + '; HttpOnly; SameSite=Lax; Path=/api; Max-Age=31536000' + secure);
    }
    const publicUrl = env.HONU_PUBLIC_URL || req.headers.origin || 'http://localhost:5173';
    let returnUrl;
    try {
      const parsed = new URL(publicUrl);
      if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(parsed.hostname))) throw new Error();
      parsed.searchParams.set('billing_return', '1');
      returnUrl = parsed.toString();
    } catch { throw new HttpError(500, 'Set HONU_PUBLIC_URL to the HTTPS app address (or use localhost in development).'); }

    const orderId = 'HONU-' + randomUUID().slice(0, 12).toUpperCase();
    const checkout = await createYoupiSession(orderId, plan, returnUrl);
    if (typeof checkout.paymentId !== 'string' || typeof checkout.checkoutUrl !== 'string' || !/^https?:\/\//.test(checkout.checkoutUrl)) {
      throw new HttpError(502, 'YouPI-PG returned an invalid checkout session.');
    }
    insertOrder.run(checkout.paymentId, walletId, plan.amount, plan.credits);
    return {
      sessionId: checkout.paymentId,
      orderId,
      checkoutUrl: checkout.checkoutUrl,
      credits: plan.credits,
      upiId,
      upiUri: buildUpiUri(upiId, plan.amount, orderId, plan.credits),
    };
  }

  function grant(payment) {
    return transaction(() => {
      const paymentId = payment?.paymentId;
      const order = typeof paymentId === 'string' ? lookupOrder.get(paymentId) : null;
      if (!order) return false;
      const amountPaise = Number(payment?.amountPaise);
      const status = payment?.status || payment?.event;
      if (!successStatuses.has(status) || !Number.isFinite(amountPaise) || amountPaise !== order.amount) {
        throw new HttpError(409, 'YouPI-PG payment does not match the interview package.');
      }
      const ref = typeof payment?.utr === 'string' && payment.utr.trim() ? payment.utr.trim() : paymentId;
      if (order.payment) {
        if (order.payment !== ref && order.payment !== paymentId) throw new HttpError(409, 'This checkout already has a recorded payment.');
        return false;
      }
      markPaid.run(ref, order.id);
      addCredits.run(order.credits, order.wallet);
      return true;
    });
  }

  async function verify(req, body) {
    if (paymentsDisabled) throw new HttpError(503, 'Payments are disabled during local testing.');
    const sessionId = body?.sessionId;
    const id = wallet(req);
    const order = typeof sessionId === 'string' ? lookupOrder.get(sessionId) : null;
    if (!id || !order || order.wallet !== id) throw new HttpError(404, 'This payment session is unavailable in this browser.');
    if (!order.payment && enabled) {
      const remote = await fetchYoupiStatus(order.id);
      if (successStatuses.has(remote?.status)) grant(remote);
    }
    const updated = lookupOrder.get(order.id);
    return { credits: credits(id), pending: !updated?.payment };
  }

  function webhook(bytes, headers) {
    if (paymentsDisabled) throw new HttpError(503, 'Payments are disabled during local testing.');
    if (!youpiSecret) throw new HttpError(503, 'YouPI-PG webhook is not configured.');
    if (!verifyYoupiSignature(bytes, headers, youpiSecret)) throw new HttpError(400, 'Invalid YouPI-PG webhook signature.');
    let event;
    try { event = JSON.parse(bytes); } catch { throw new HttpError(400, 'Invalid webhook payload.'); }
    if (successStatuses.has(event?.event) || successStatuses.has(event?.status)) {
      grant(event);
    }
  }

  return {
    wallet, createOrder, verify, webhook,
    confirmBrowser(req, sessionId) {
      const id = wallet(req);
      if (!id || lookupOrder.get(sessionId)?.wallet !== id) throw new HttpError(409, 'Allow cookies for Honu, then reopen checkout so your credits reach this browser.');
      return { ok: true };
    },
    status: req => ({ credits: credits(wallet(req)), plans, upiId, checkoutEnabled: enabled && !freeInterviews, freeInterviews }),
    reserve(id, interviewId) {
      if (freeInterviews) return;
      transaction(() => { if (credits(id) < 1) throw new HttpError(402, 'Buy or use an available interview credit to start.'); holdCredit.run(interviewId, id, Date.now() + reserveFor); });
    },
    start(interviewId, minutes) {
      if (freeInterviews) return;
      const now = Date.now();
      if (!extendHold.run(now + minutes * 60_000 + reserveFor, interviewId, now).changes) throw new HttpError(409, 'This interview reservation expired. Start again.');
    },
    consume(interviewId) {
      if (freeInterviews) return;
      transaction(() => {
        const hold = lookupHold.get(interviewId);
        if (hold?.consumed) return;
        if (!hold || hold.expires <= Date.now()) throw new HttpError(409, 'This interview reservation expired. Start again.');
        markConsumed.run(interviewId); addCredits.run(-1, hold.wallet);
      });
    },
    release(id) { if (!freeInterviews) releaseHold.run(id); },
    prune: () => pruneHolds.run(Date.now() - 2 * 60 * 60_000),
    close: () => db.close(),
  };
}
