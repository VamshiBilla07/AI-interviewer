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

test('free interview mode works with payment gateway integration commented out', async t => {
  const env = {};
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
  const server = await createApp({ env, ai, billingDb: ':memory:', extract: async () => resume });
  t.after(() => server.emit('close'));
  const worker = data => request(server, 'POST', '/api/interviews/' + session.id + '/worker', data, {
    authorization: 'Bearer ' + session.workerKey,
  });
  const billingStatus = await request(server, 'GET', '/api/billing');
  assert.equal(billingStatus.status, 200);
  assert.equal(billingStatus.body.freeInterviews, true);
  assert.equal(billingStatus.body.checkoutEnabled, false);
  assert.equal((await request(server, 'POST', '/api/billing/orders', { plan: 'single' })).status, 409);

  const upload = await request(server, 'POST', '/api/uploads', { name: 'Example.pdf', size: 1 });
  await request(server, 'PUT', upload.body.url, Buffer.from('x'));
  await request(server, 'POST', upload.body.url + '/complete', {});
  const start = () => request(server, 'POST', '/api/interviews', { resumeId: upload.body.id, minutes: 15, style: 'friendly' });
  const finish = () => request(server, 'POST', '/api/interviews/' + session.id + '/finish', {});
  assert.equal((await start()).status, 201);
  await worker({ state: 'started' });
  await worker({ index: 0, text: answer });
  assert.equal((await finish()).body.answered, 1);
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

/*
test('YouPI-PG payments grant credits once; abandoned calls release holds', async t => {
  ...
});
*/

