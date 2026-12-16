import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { Readable } from 'node:stream';
import { createApp } from '../server.mjs';
import { createBilling } from '../billing.mjs';
import { renderResumePdf } from '../resume-pdf.mjs';
import { extractResume, HttpError } from '../resume.mjs';

const resume = 'Alex Example\nExperience\nBuilt the customer reporting API and maintained its tests.';
const answer = 'I measured response times and cached frequently used reports.';

// Exercise the production request listener without binding a port or using vendor accounts.
function request(server, method, url, body, headers = {}) {
  const bytes = Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body) ?? '');
  const req = Object.assign(Readable.from(bytes.length ? [bytes] : []), {
    method, url, socket: { remoteAddress: '127.0.0.1' }, headers: { 'content-type': 'application/json', ...headers },
  });
  return new Promise(resolve => {
    let status, headers = {};
    server.emit('request', req, {
      setHeader(name, value) { headers[name] = value; },
      writeHead(code, fields) { status = code; Object.assign(headers, fields); },
      end(data) { resolve({ status, headers, body: headers['Content-Type'].startsWith('application/json') ? JSON.parse(data) : data }); },
    });
  });
}

test('upload, roast, rewrite, and extract all three exported PDFs', async t => {
  const before = 'Built the customer reporting API';
  const after = 'Developed the customer reporting API';
  const ai = {
    roast: async () => ({ score: 5 }),
    improve: async () => ({ suggestions: [{ section: 'Experience', before, after, why: 'Clarity' }] }),
  };
  const server = await createApp({ env: {}, billingDb: ':memory:', ai });
  t.after(() => server.emit('close'));
  const pdf = renderResumePdf(resume);
  const upload = await request(server, 'POST', '/api/uploads', { name: 'Alex.pdf', size: pdf.length });
  assert.equal(upload.status, 201);
  const { id, url } = upload.body;
  assert.equal((await request(server, 'PUT', url, pdf)).status, 200);
  assert.equal((await request(server, 'POST', url + '/complete', {})).status, 200);
  const path = '/api/resumes/' + id;
  assert.equal((await request(server, 'POST', path + '/roast', {})).body.score, 5);
  assert.equal((await request(server, 'POST', path + '/improve', {})).body.suggestions[0].before, before);
  for (const template of ['modern', 'classic', 'compact']) {
    const result = await request(server, 'POST', path + '/pdf', { template, accepted: [0] });
    assert.equal(result.status, 200);
    const text = await extractResume(result.body, 'pdf');
    assert.ok(text.includes(after) && text.includes('maintained its tests') && !text.includes(before));
  }
  assert.equal((await request(server, 'POST', path + '/pdf', { accepted: [1] })).status, 400);
});

test('paid interview releases the first reservation and spends one credit on a saved answer', async t => {
  const webhookSecret = 'youpi_whsec_setup';
  const env = {
    YOUPI_API_URL: 'https://pay.youpi.test',
    YOUPI_MERCHANT_ID: '00000000-0000-0000-0000-000000000001',
    YOUPI_MERCHANT_API_KEY: 'youpi_key_setup',
    YOUPI_WEBHOOK_SECRET: webhookSecret,
    YOUPI_UPI_ID: 'vamshibilla93-1@okhdfcbank',
  };
  let session;
  const ai = {
    checkVoice() {}, async closeVoice() {},
    interviewPlan: async () => ({ questions: [{ text: 'What did you build?', quote: 'reporting API' }] }),
    interviewFeedback: async () => ({ score: 80 }),
    async createVoice(_env, value) {
      session = value;
      await worker({ state: 'ready', identity: 'honu' });
      return {};
    },
  };
  t.mock.method(globalThis, 'fetch', async () => Response.json({ paymentId: 'youpi_pay_setup', checkoutUrl: 'https://pay.youpi.test/checkout/youpi_pay_setup' }, { status: 201 }));
  const server = await createApp({ env, ai, billingDb: ':memory:', extract: async () => resume });
  t.after(() => server.emit('close'));
  const worker = data => request(server, 'POST', '/api/interviews/' + session.id + '/worker', data, {
    authorization: 'Bearer ' + session.workerKey,
  });
  const order = await request(server, 'POST', '/api/billing/orders', { plan: 'single' });
  const browser = { cookie: order.headers['Set-Cookie'].split(';')[0] };
  const event = { event: 'SUCCESS', paymentId: order.body.sessionId, orderId: order.body.orderId, amountPaise: 4900, utr: '123456789012' };
  const bytes = Buffer.from(JSON.stringify(event));
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac('sha256', webhookSecret).update(timestamp + '.' + bytes.toString()).digest('hex');
  assert.equal((await request(server, 'POST', '/api/billing/webhook', bytes, {
    'x-youpi-timestamp': timestamp, 'x-youpi-signature': 'sha256=' + signature,
  })).status, 200);
  const upload = await request(server, 'POST', '/api/uploads', { name: 'Example.pdf', size: 1 });
  await request(server, 'PUT', upload.body.url, Buffer.from('x'));
  await request(server, 'POST', upload.body.url + '/complete', {});
  const start = () => request(server, 'POST', '/api/interviews', { resumeId: upload.body.id, minutes: 15, style: 'friendly' }, browser);
  const finish = () => request(server, 'POST', '/api/interviews/' + session.id + '/finish', {}, browser);
  assert.equal((await start()).status, 201);
  await worker({ state: 'started' });
  assert.equal((await finish()).body.answered, 0);
  assert.equal((await start()).status, 201);
  await worker({ state: 'started' });
  await worker({ index: 0, text: answer });
  assert.equal((await finish()).body.answered, 1);
  assert.equal((await start()).status, 402);
});

test('interview role, readiness, reconnect, saved answers and retryable feedback', async t => {
  let session, feedbackCalls = 0;
  const ai = {
    checkVoice() {}, async closeVoice() {},
    async interviewPlan(_env, _text, options) {
      assert.equal(options.role, 'Backend engineer');
      return { questions: Array.from({ length: options.count }, (_, i) => ({ text: 'Question ' + i, quote: 'reporting API' })) };
    },
    async createVoice(_env, value) {
      session = value;
      await worker({ state: 'ready', identity: 'honu' });
      return { url: 'wss://example.invalid', token: 'fixture' };
    },
    async interviewFeedback(_env, _text, turns) {
      assert.equal(turns[0].answer, answer);
      if (++feedbackCalls === 1) throw new HttpError(502, 'Temporary provider failure');
      return { score: 79 };
    },
  };
  const server = await createApp({ env: { HONU_FREE_INTERVIEWS: 'true' }, billingDb: ':memory:', ai, extract: async () => resume });
  t.after(() => server.emit('close'));
  const worker = data => request(server, 'POST', '/api/interviews/' + session.id + '/worker', data,
    { authorization: 'Bearer ' + session.workerKey });
  const upload = await request(server, 'POST', '/api/uploads', { name: 'Alex.pdf', size: 1 });
  await request(server, 'PUT', upload.body.url, Buffer.from('x'));
  await request(server, 'POST', upload.body.url + '/complete', {});
  const setup = await request(server, 'POST', '/api/interviews', { resumeId: upload.body.id, role: ' Backend engineer ', minutes: 15, style: 'friendly' });
  assert.equal(setup.status, 201);
  const path = '/api/interviews/' + session.id;
  assert.equal((await worker({ state: 'started' })).status, 200);
  for (let i = 0; i < 2; i++) assert.equal((await worker({ index: 0, text: answer })).status, 200);
  const progress = (await request(server, 'GET', path + '/progress')).body;
  assert.equal(progress.question.index, 1);
  assert.equal(progress.worker, 'honu');
  assert.equal(progress.answers.length, 1);
  await worker({ state: 'left' });
  const pending = await request(server, 'POST', path + '/finish', {});
  assert.equal(pending.body.feedbackPending, true);
  assert.equal(pending.body.turns[0].answer, answer);
  for (let i = 0; i < 2; i++) {
    const result = (await request(server, 'POST', path + '/finish', {})).body;
    assert.equal(result.answered, 1);
    assert.equal(result.feedback.score, 79);
    assert.deepEqual(result.turns, [{ question: 'Question 0', answer }]);
  }
  assert.equal(feedbackCalls, 2);
});

test('YouPI-PG payments grant credits once; abandoned calls release holds', async t => {
  const webhookSecret = 'youpi_whsec_fixture';
  const env = {
    YOUPI_API_URL: 'https://pay.youpi.test',
    YOUPI_MERCHANT_ID: '00000000-0000-0000-0000-000000000001',
    YOUPI_MERCHANT_API_KEY: 'youpi_key_fixture',
    YOUPI_WEBHOOK_SECRET: webhookSecret,
    YOUPI_UPI_ID: 'vamshibilla93-1@okhdfcbank',
  };
  const billing = createBilling(env, ':memory:');
  t.after(() => billing.close());
  const req = { headers: {}, socket: {} };
  t.mock.method(globalThis, 'fetch', async url => {
    if (String(url).endsWith('/api/v1/payments')) {
      return Response.json({ paymentId: 'youpi_pay_test', checkoutUrl: 'https://pay.youpi.test/checkout/youpi_pay_test' }, { status: 201 });
    }
    return Response.json({ paymentId: 'youpi_pay_test', status: 'INITIATED', amountPaise: 4900 });
  });
  const res = { setHeader(_name, cookie) { req.headers.cookie = cookie.split(';')[0]; } };
  assert.equal(billing.status(req).upiId, 'vamshibilla93-1@okhdfcbank');
  assert.deepEqual(billing.status(req).plans.map(p => [p.credits, p.amount]), [[1, 4900], [20, 49900]]);
  const order = await billing.createOrder(req, res, 'single');
  assert.equal(order.upiId, 'vamshibilla93-1@okhdfcbank');
  assert.ok(order.upiUri.startsWith('upi://pay?pa=vamshibilla93-1%40okhdfcbank'));
  assert.throws(() => billing.confirmBrowser({ headers: {} }, order.sessionId), { status: 409 });
  assert.deepEqual(billing.confirmBrowser(req, order.sessionId), { ok: true });
  assert.equal((await billing.verify(req, { sessionId: order.sessionId })).pending, true);
  const bytes = Buffer.from(JSON.stringify({ event: 'SUCCESS', paymentId: order.sessionId, orderId: order.orderId, amountPaise: 4900, utr: '123456789012' }));
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac('sha256', webhookSecret).update(timestamp + '.' + bytes.toString()).digest('hex');
  const headers = { 'x-youpi-timestamp': timestamp, 'x-youpi-signature': 'sha256=' + signature };
  for (let i = 0; i < 2; i++) billing.webhook(bytes, headers);
  assert.equal((await billing.verify(req, { sessionId: order.sessionId })).credits, 1);
  const wallet = billing.wallet(req);
  billing.reserve(wallet, 'abandoned');
  billing.start('abandoned', 45);
  billing.release('abandoned');
  assert.equal(billing.status(req).credits, 1);
  billing.reserve(wallet, 'answered');
  billing.start('answered', 15);
  billing.consume('answered');
  billing.consume('answered');
  billing.release('answered');
  assert.equal(billing.status(req).credits, 0);
  assert.throws(() => billing.reserve(wallet, 'extra'), { status: 402 });
});

