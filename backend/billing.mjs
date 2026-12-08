import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { HttpError } from './resume.mjs';

const plans = [
  { id: 'single', credits: 1, amount: 4_900, productEnv: 'DODO_PRODUCT_SINGLE' },
  { id: 'bundle', credits: 20, amount: 49_900, productEnv: 'DODO_PRODUCT_BUNDLE' },
];
const walletCookie = 'honu_wallet';
const reserveFor = 5 * 60_000;
const defaultPath = fileURLToPath(new URL('../.data/credits.sqlite', import.meta.url));

function verifyWebhook(bytes, headers, secret) {
  const id = headers['webhook-id'];
  const timestamp = headers['webhook-timestamp'];
  const signatures = headers['webhook-signature'];
  if (typeof id !== 'string' || typeof timestamp !== 'string' || typeof signatures !== 'string' || !/^\d+$/.test(timestamp)) return false;
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > 300) return false;
  const key = Buffer.from(secret.replace(/^whsec_/, ''), 'base64');
  if (!key.length) return false;
  const expected = createHmac('sha256', key).update(id + '.' + timestamp + '.' + bytes.toString('utf8')).digest();
  return signatures.split(/\s+/).some(part => {
    const [version, value] = part.split(',', 2);
    if (version !== 'v1' || !value) return false;
    const actual = Buffer.from(value, 'base64');
    return actual.length === expected.length && timingSafeEqual(expected, actual);
  });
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

  // Payments are paused for local checks; remove HONU_DISABLE_PAYMENTS only when ready to test checkout.
  const paymentsDisabled = env.HONU_DISABLE_PAYMENTS === 'true';
  const enabled = !paymentsDisabled && Boolean(env.DODO_PAYMENTS_API_KEY && env.DODO_PAYMENTS_WEBHOOK_KEY && env.DODO_PRODUCT_SINGLE && env.DODO_PRODUCT_BUNDLE);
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

  async function createDodoSession(productId, returnUrl) {
    const environment = env.DODO_PAYMENTS_ENVIRONMENT === 'live_mode' ? 'live_mode' : 'test_mode';
    const base = environment === 'live_mode' ? 'https://live.dodopayments.com' : 'https://test.dodopayments.com';
    const response = await fetch(base + '/checkouts', {
      method: 'POST', signal: AbortSignal.timeout(12_000),
      headers: { Authorization: 'Bearer ' + env.DODO_PAYMENTS_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ product_cart: [{ product_id: productId, quantity: 1 }], return_url: returnUrl }),
    }).catch(() => { throw new HttpError(502, 'Dodo Payments could not be reached. Try again.'); });
    if (!response.ok) throw new HttpError(502, 'Dodo Payments could not create checkout. Check test credentials and product setup.');
    return response.json();
  }

  async function createOrder(req, res, planId) {
    if (freeInterviews) throw new HttpError(409, 'Interviews are free while test mode is enabled.');
    const plan = plans.find(item => item.id === planId);
    if (!plan) throw new HttpError(400, 'Choose a valid interview package.');
    if (!enabled) throw new HttpError(503, 'Dodo Payments checkout is not configured.');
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

    const checkout = await createDodoSession(env[plan.productEnv], returnUrl);
    if (typeof checkout.session_id !== 'string' || typeof checkout.checkout_url !== 'string' || !checkout.checkout_url.startsWith('https://')) {
      throw new HttpError(502, 'Dodo Payments returned an invalid checkout session.');
    }
    insertOrder.run(checkout.session_id, walletId, plan.amount, plan.credits);
    return { sessionId: checkout.session_id, checkoutUrl: checkout.checkout_url, credits: plan.credits };
  }

  function grant(payment) {
    return transaction(() => {
      const sessionId = payment?.checkout_session_id;
      const order = typeof sessionId === 'string' ? lookupOrder.get(sessionId) : null;
      if (!order) return false;
      const item = Array.isArray(payment.product_cart) ? payment.product_cart : [];
      const plan = plans.find(candidate => candidate.credits === order.credits);
      if (payment.status !== 'succeeded' || typeof payment.payment_id !== 'string' || !plan ||
          item.length !== 1 || item[0].product_id !== env[plan.productEnv] || item[0].quantity !== 1) {
        throw new HttpError(409, 'Dodo payment does not match the interview package.');
      }
      if (order.payment) {
        if (order.payment !== payment.payment_id) throw new HttpError(409, 'This checkout already has a recorded payment.');
        return false;
      }
      markPaid.run(payment.payment_id, order.id);
      addCredits.run(order.credits, order.wallet);
      return true;
    });
  }

  function verify(req, body) {
    if (paymentsDisabled) throw new HttpError(503, 'Payments are disabled during local testing.');
    const sessionId = body?.sessionId;
    const id = wallet(req);
    const order = typeof sessionId === 'string' ? lookupOrder.get(sessionId) : null;
    if (!id || !order || order.wallet !== id) throw new HttpError(404, 'This payment session is unavailable in this browser.');
    return { credits: credits(id), pending: !order.payment };
  }
  function webhook(bytes, headers) {
    if (paymentsDisabled) throw new HttpError(503, 'Payments are disabled during local testing.');
    if (!env.DODO_PAYMENTS_WEBHOOK_KEY) throw new HttpError(503, 'Dodo Payments webhook is not configured.');
    if (!verifyWebhook(bytes, headers, env.DODO_PAYMENTS_WEBHOOK_KEY)) throw new HttpError(400, 'Invalid Dodo Payments webhook signature.');
    let event;
    try { event = JSON.parse(bytes); } catch { throw new HttpError(400, 'Invalid webhook payload.'); }
    if (event?.type === 'payment.succeeded') {
      if (!event.data || typeof event.data !== 'object') throw new HttpError(400, 'Invalid succeeded payment.');
      grant(event.data);
    }
  }

  return {
    wallet, createOrder, verify, webhook,
    confirmBrowser(req, sessionId) {
      const id = wallet(req);
      if (!id || lookupOrder.get(sessionId)?.wallet !== id) throw new HttpError(409, 'Allow cookies for Honu, then reopen checkout so your credits reach this browser.');
      return { ok: true };
    },
    status: req => ({ credits: credits(wallet(req)), plans: plans.map(({ productEnv, ...plan }) => plan), checkoutEnabled: enabled && !freeInterviews, freeInterviews }),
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



