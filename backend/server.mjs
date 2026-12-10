import { createServer } from 'node:http';
import { isIP } from 'node:net';
import { randomUUID } from 'node:crypto';
import { stat, readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve, sep, extname } from 'node:path';
import { MAX_FILE, HttpError, extractResume, formats } from './resume.mjs';
import { renderResumePdf } from './resume-pdf.mjs';
import { createStorage } from './storage.mjs';
import { createBilling } from './billing.mjs';
import { composeResume } from '../shared/resume-document.mjs';
import { defaultResumeTemplate, resumeTemplates } from '../shared/resume-templates.mjs';
import * as providers from './providers.mjs';

const minute = 60_000;
const hour = 60 * minute;
const dist = fileURLToPath(new URL('../frontend/dist', import.meta.url));
const staticTypes = {
  '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html; charset=utf-8',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8', '.apk': 'application/vnd.android.package-archive',
};
const voiceLengths = new Map([[15, 5], [30, 8], [45, 12]]);
const styles = new Set(['friendly', 'realistic', 'tough']);

function json(res, value, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}

function applySecurityHeaders(res, env) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  if (env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    let livekit = '';
    try {
      const origin = new URL(env.LIVEKIT_URL).origin;
      livekit = ' ' + origin + ' ' + origin.replace(/^wss:/, 'https:');
    } catch { /* Voice is optional; omit it from the production policy when unset. */ }
    res.setHeader('Content-Security-Policy', [
      "default-src 'self'", "base-uri 'self'", "object-src 'none'", "frame-ancestors 'none'",
      "form-action 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:", "font-src 'self' data:", "media-src 'self' blob:",
      "worker-src 'self' blob:", "connect-src 'self'" + livekit,
    ].join('; '));
  }
}

async function readBody(req, limit) {
  if (Number(req.headers['content-length']) > limit) {
    req.resume();
    throw new HttpError(413, 'The upload is too large.');
  }
  const pieces = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) {
      req.resume();
      throw new HttpError(413, 'The upload is too large.');
    }
    pieces.push(chunk);
  }
  return Buffer.concat(pieces);
}

async function readJson(req) {
  if (!req.headers['content-type']?.startsWith('application/json')) throw new HttpError(415, 'Expected JSON.');
  const body = await readBody(req, 16_384);
  try {
    const value = JSON.parse(body);
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch { /* Give malformed JSON and unexpected types the same error. */ }
  throw new HttpError(400, 'Expected a JSON object.');
}

function getRecord(records, id) {
  const record = records.get(id);
  if (!record || record.expires <= Date.now()) throw new HttpError(404, 'This session expired. Upload your resume again.');
  return record;
}

function once(record, key, work) {
  if (!record[key]) {
    record[key] = Promise.resolve().then(work).catch(error => {
      delete record[key];
      throw error;
    });
  }
  return record[key];
}

async function waitForVoiceWorker(ready) {
  let timer;
  try {
    return await Promise.race([
      ready,
      new Promise(resolve => { timer = setTimeout(() => resolve('unavailable'), 30_000); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function serveStatic(path, res) {
  const file = resolve(dist, '.' + (path === '/' ? '/index.html' : path));
  if (!file.startsWith(dist + sep) || !staticTypes[extname(file)]) throw new HttpError(404, 'Page not found.');
  if (!(await stat(file).catch(() => null))?.isFile()) throw new HttpError(404, 'Page not found. Build the frontend or run Vite.');
  res.writeHead(200, { 'Content-Type': staticTypes[extname(file)], 'X-Content-Type-Options': 'nosniff' });
  res.end(await readFile(file));
}

export async function createApp({ env = process.env, ai = providers, extract = extractResume, billingDb } = {}) {
  const storage = await createStorage(env);
  const billing = createBilling(env, billingDb);
  const resumes = new Map();
  const interviews = new Map();
  const allowances = new Map();

  function limit(req) {
    const peer = req.socket.remoteAddress;
    const client = req.headers['x-real-ip'];
    const address = env.HONU_PROXY_ADDRESS && peer === env.HONU_PROXY_ADDRESS && typeof client === 'string' && isIP(client)
      ? client : peer;
    const now = Date.now();
    let record = allowances.get(address);
    if (!record || now >= record.expires) {
      record = { count: 0, expires: now + minute };
      allowances.set(address, record);
    }
    if (++record.count > 30) throw new HttpError(429, 'Too many requests. Try again in a minute.');
  }

  const prune = setInterval(() => {
    const now = Date.now();
    for (const [id, record] of resumes) if (record.expires <= now) resumes.delete(id);
    for (const [id, record] of interviews) if (record.expires <= now) interviews.delete(id);
    for (const [id, record] of allowances) if (record.expires <= now) allowances.delete(id);
    billing.prune();
  }, minute).unref();

  async function route(req, res) {
    const path = new URL(req.url, 'http://localhost').pathname;
    const [api, resource, id, action, extra] = path.slice(1).split('/');
    if (api !== 'api' && req.method === 'GET') return serveStatic(path, res);

    if (path === '/api/health' && req.method === 'GET') return json(res, { ok: true });
    if (path === '/api/billing' && req.method === 'GET') return json(res, billing.status(req));
    if (api === 'api' && resource === 'billing' && id === 'orders' && action && !extra && req.method === 'GET') {
      return json(res, billing.confirmBrowser(req, action));
    }
    if (path === '/api/billing/orders' && req.method === 'POST') {
      limit(req);
      const { plan } = await readJson(req);
      return json(res, await billing.createOrder(req, res, plan), 201);
    }
    if (path === '/api/billing/verify' && req.method === 'POST') {
      limit(req);
      return json(res, await billing.verify(req, await readJson(req)));
    }
    if (path === '/api/billing/webhook' && req.method === 'POST') {
      billing.webhook(await readBody(req, 128_000), req.headers);
      return json(res, { ok: true });
    }

    if (path === '/api/uploads' && req.method === 'POST') {
      limit(req);
      const { name, size } = await readJson(req);
      const extension = typeof name === 'string' && /\.(pdf|docx?)$/i.exec(name)?.[1].toLowerCase();
      if (!extension || name.length > 255) throw new HttpError(400, 'Choose a PDF, DOC, or DOCX file.');
      if (!Number.isInteger(size) || size < 1 || size > MAX_FILE) throw new HttpError(400, 'Choose a file between 1 byte and 5 MB.');
      if (resumes.size >= 500 || [...resumes.values()].filter(item => !item.text).length >= 30) {
        throw new HttpError(503, 'Uploads are busy. Try again in a few minutes.');
      }
      const record = { id: randomUUID(), extension, size, name, type: formats[extension], expires: Date.now() + 5 * minute };
      resumes.set(record.id, record);
      try {
        return json(res, { id: record.id, ...(await storage.upload(record)) }, 201);
      } catch (error) {
        resumes.delete(record.id);
        throw error;
      }
    }

    if (api === 'api' && resource === 'uploads' && id && !extra) {
      const record = getRecord(resumes, id);
      if (!action && req.method === 'PUT' && storage.local) {
        if (record.parse || record.text || record.bytes) throw new HttpError(409, 'This upload was already received.');
        const bytes = await readBody(req, record.size);
        if (bytes.length !== record.size) throw new HttpError(422, 'The uploaded file size does not match.');
        if (record.parse || record.text || record.bytes) throw new HttpError(409, 'This upload was already received.');
        record.bytes = bytes;
        return json(res, { uploaded: true });
      }
      if (action === 'complete' && req.method === 'POST') {
        await once(record, 'parse', async () => {
          const bytes = await storage.receive(record);
          try {
            record.text = await extract(bytes, record.extension);
            record.expires = Date.now() + 2 * hour;
          } finally {
            await storage.remove(record).catch(() => console.error('Temporary resume object cleanup failed.'));
          }
        });
        return json(res, { id, name: record.name, extension: record.extension });
      }
    }

    if (api === 'api' && resource === 'resumes' && id && !extra) {
      const record = getRecord(resumes, id);
      if (!record.text) throw new HttpError(409, 'Finish uploading the resume first.');
      if (!action && req.method === 'GET') return json(res, { id, name: record.name, extension: record.extension, text: record.text });
      if (action === 'pdf' && req.method === 'POST') {
        limit(req);
        const { accepted, template = defaultResumeTemplate } = await readJson(req);
        if (typeof template !== 'string' || !Object.hasOwn(resumeTemplates, template)) {
          throw new HttpError(400, 'Choose a valid resume layout.');
        }
        const suggestions = record.improve ? (await record.improve).suggestions : [];
        if (!Array.isArray(accepted) || accepted.length > suggestions.length ||
            new Set(accepted).size !== accepted.length ||
            !accepted.every(index => Number.isInteger(index) && index >= 0 && index < suggestions.length)) {
          throw new HttpError(400, 'The selected rewrites are invalid. Reload the suggestions and try again.');
        }
        const { text } = composeResume(record.text, suggestions, accepted);
        const pdf = renderResumePdf(text, template);
        res.writeHead(200, {
          'Content-Type': 'application/pdf', 'Content-Length': pdf.length,
          'Content-Disposition': 'attachment; filename="revised-resume.pdf"', 'Cache-Control': 'no-store',
        });
        return res.end(pdf);
      }
      if (req.method === 'POST' && (action === 'roast' || action === 'improve')) {
        limit(req);
        const result = await once(record, action, () => ai[action](env, record.text));
        return json(res, action === 'improve' ? { ...result, text: record.text } : result);
      }
    }

    if (path === '/api/interviews' && req.method === 'POST') {
      limit(req);
      const { resumeId, minutes, style, role = '' } = await readJson(req);
      const record = getRecord(resumes, resumeId);
      if (!record.text || !voiceLengths.has(minutes) || !styles.has(style)) throw new HttpError(400, 'Choose a valid duration and interview style.');
      if (typeof role !== 'string' || role.length > 100) throw new HttpError(400, 'Use up to 100 characters for the interview role.');
      if (interviews.size >= 500 || [...interviews.values()].filter(item => !item.ended).length >= 100) {
        throw new HttpError(503, 'Interview rooms are busy. Try again in a few minutes.');
      }
      ai.checkVoice(env);
      const options = { minutes, style, count: voiceLengths.get(minutes), role: role.trim() };
      const session = {
        id: randomUUID(), identity: 'candidate-' + randomUUID(), room: 'honu-' + randomUUID(),
        workerKey: randomUUID(), options, resume: record, answers: [],
        expires: Date.now() + 2 * hour, workerReady: Promise.withResolvers(),
        wallet: billing.wallet(req),
      };
      billing.reserve(session.wallet, session.id);
      interviews.set(session.id, session);
      let voice;
      try {
        const planKey = 'plan-' + minutes + '-' + style;
        const makePlan = () => ai.interviewPlan(env, record.text, options);
        const plan = options.role ? await makePlan() : await once(record, planKey, makePlan);
        session.questions = plan.questions;
        voice = await ai.createVoice(env, session);
        const state = await waitForVoiceWorker(session.workerReady.promise);
        if (state !== 'ready') {
          console.error('Voice worker setup:', state);
          throw new HttpError(503, 'Honu couldnâ€™t open the interview room. Your balance is unchanged. Please try again in a moment.');
        }
        return json(res, { ...voice, id: session.id, options }, 201);
      } catch (error) {
        interviews.delete(session.id);
        billing.release(session.id);
        if (voice) {
          await ai.closeVoice(env, session.room).catch(() => console.error('Unclaimed interview room cleanup failed.'));
        }
        throw error;
      }
    }

    if (api === 'api' && resource === 'interviews' && id && !extra) {
      const session = getRecord(interviews, id);
      if (action === 'progress' && req.method === 'GET') {
        if (session.wallet !== billing.wallet(req)) throw new HttpError(403, 'This interview belongs to a different browser.');
        const index = session.answers.length;
        const question = session.started && !session.ended && session.questions[index];
        return json(res, {
          ended: Boolean(session.ended || index === session.questions.length), worker: session.worker,
          answers: session.answers.map((text, index) => ({ index, text, question: session.questions[index].text })),
          question: question ? { index, ...question } : null,
        });
      }
      if (action === 'worker') {
        if (req.headers.authorization !== 'Bearer ' + session.workerKey) throw new HttpError(403, 'Worker credentials are invalid.');
        if (req.method === 'GET') return json(res, { identity: session.identity, ...session.options, questions: session.questions });
        if (req.method === 'POST') {
          const { index, text, state, identity } = await readJson(req);
          if (state === 'ready' || state === 'failed') {
            if (state === 'ready') session.worker = identity;
            session.workerReady.resolve(state);
            return json(res, { saved: true });
          }
          if (state === 'started') {
            if (session.ended) throw new HttpError(409, 'The interview has ended.');
            if (!session.started) billing.start(session.id, session.options.minutes);
            session.started = true;
            return json(res, { saved: true });
          }
          if (state === 'left') {
            billing.release(session.id);
            session.ended = true;
            return json(res, { saved: true });
          }
          if (!Number.isInteger(index) || index < 0 || index >= session.questions.length || typeof text !== 'string' ||
              !text.trim() || text.length > 8_000) throw new HttpError(400, 'Invalid interview answer.');
          if (session.answers[index] === text) return json(res, { saved: true });
          if (!session.started || session.ended || index !== session.answers.length) {
            throw new HttpError(409, 'This question is no longer active.');
          }
          if (!session.answers.length) billing.consume(session.id);
          session.answers.push(text);
          return json(res, { saved: true });
        }
      }
      if (action === 'finish' && req.method === 'POST') {
        limit(req);
        if (session.wallet !== billing.wallet(req)) throw new HttpError(403, 'This interview belongs to a different browser.');
        const turns = session.answers.map((answer, index) => ({ question: session.questions[index].text, answer }));
        let feedbackPending = false;
        const feedback = await once(session, 'feedback', async () => {
          session.ended = true;
          billing.release(session.id);
          await once(session, 'close', () => ai.closeVoice(env, session.room)).catch(() => {
            console.error('Interview room cleanup failed.');
          });
          if (!session.answers.length) return null;
          return ai.interviewFeedback(env, session.resume.text, turns, session.options);
        }).catch(error => {
          if (!(error instanceof HttpError) || error.status < 500 || !turns.length) throw error;
          feedbackPending = true;
          return null;
        });
        return json(res, { feedback, feedbackPending, turns, answered: turns.length, total: session.options.count });
      }
    }

    throw new HttpError(404, 'That endpoint does not exist.');
  }

  const server = createServer({ requestTimeout: 30_000 }, (req, res) => {
    applySecurityHeaders(res, env);
    route(req, res).catch(error => {
      if (!(error instanceof HttpError)) console.error('Request failed:', error.code ?? error.name);
      if (!res.headersSent) json(res, { error: error instanceof HttpError ? error.message : 'Something went wrong. Try again.' }, error.status ?? 500);
      else res.destroy();
    });
  });
  server.once('close', () => {
    clearInterval(prune);
    billing.close();
  });
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  for (const relative of ['../.env', '../../.env']) {
    try {
      process.loadEnvFile(fileURLToPath(new URL(relative, import.meta.url)));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  const server = await createApp();
  const port = Number(process.env.PORT || 8787);
  const host = process.env.HOST || (process.env.PORT ? '0.0.0.0' : '127.0.0.1');
  server.listen(port, host, () => console.log('Honu API at http://' + host + ':' + port));
}

