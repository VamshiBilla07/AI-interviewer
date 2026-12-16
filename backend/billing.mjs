import { randomBytes } from 'node:crypto';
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

/*
 * Payment gateway integration (Dodo Payments / YouPI-PG) is commented out.
 * Interviews run in free mode without requiring checkout or webhook verification.
 *
 * function verifyYoupiSignature(bytes, headers, secret) { ... }
 * function buildUpiUri(upiId, amountPaise, orderId, credits) { ... }
 * async function createYoupiSession(orderId, plan, returnUrl) { ... }
 * async function fetchYoupiStatus(paymentId) { ... }
 */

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

  const enabled = false;
  const freeInterviews = true;

  const lookupWallet = db.prepare('SELECT id FROM wallets WHERE id = ?');
  const balance = db.prepare(`SELECT credits - (SELECT count(*) FROM interview_holds WHERE wallet = ? AND consumed = 0 AND expires > ?) AS available FROM wallets WHERE id = ?`);
  const pruneHolds = db.prepare('DELETE FROM interview_holds WHERE expires < ?');

  function wallet(req) {
    const match = /(?:^|;\s*)honu_wallet=([\w-]{43})(?:;|$)/.exec(req.headers.cookie ?? '');
    return match ? lookupWallet.get(match[1])?.id ?? null : null;
  }
  function credits(id) { return id ? balance.get(id, Date.now(), id)?.available ?? 0 : 0; }

  async function createOrder() {
    throw new HttpError(409, 'Interviews are free; payment gateway integration is disabled.');
  }

  async function verify() {
    throw new HttpError(503, 'Payment gateway integration is disabled.');
  }

  function webhook() {
    throw new HttpError(503, 'Payment gateway integration is disabled.');
  }

  return {
    wallet, createOrder, verify, webhook,
    confirmBrowser(req, _sessionId) {
      const id = wallet(req);
      if (!id) throw new HttpError(409, 'Payment gateway integration is disabled.');
      return { ok: true };
    },
    status: req => ({ credits: credits(wallet(req)), plans, checkoutEnabled: enabled, freeInterviews }),
    reserve() {},
    start() {},
    consume() {},
    release() {},
    prune: () => pruneHolds.run(Date.now() - 2 * 60 * 60_000),
    close: () => db.close(),
  };
}
