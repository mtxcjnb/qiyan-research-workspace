import assert from 'node:assert/strict';
import { sampleDocument, demoExperiment } from '../public/research-model.js';
const base = process.env.QIYAN_TEST_URL || 'http://127.0.0.1:4173';
const health = await (await fetch(`${base}/api/health`)).json();
assert.equal(health.version, '1.1.1');
const runner = `http://127.0.0.1:${health.runnerPort}`;
for (const path of ['/', '/workspace.js', '/research-model.js', '/workspace.css', '/api-settings.js', '/api-settings.css', '/vendor/pdf.mjs', '/vendor/pdf.worker.mjs']) {
  assert.equal((await fetch(base + path)).status, 200, path);
}
for (const action of ['explore.suggest', 'reading.analyze', 'reading.feedback', 'reading.summary', 'experiment.evaluate', 'code.generate', 'code.debug', 'growth.report']) {
  const payload = {
    'explore.suggest': { interest:'生物数据' },
    'reading.analyze': { sections: sampleDocument().sections }, 'reading.feedback': { answer: '表1显示改善，但因为标签构图，不能推广。' },
    'reading.summary': { answers: [{ question: '为什么？', answer: '需要公平比较。' }] }, 'experiment.evaluate': { form: demoExperiment().form, related: [] },
    'code.generate': { task: 'graph' }, 'code.debug': { code: 'pritn(3)', error: 'NameError' }, 'growth.report': { records: [] }
  }[action];
  const response = await fetch(`${base}/api/ai`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, data: payload }) });
  assert.equal(response.status, 200, action); const body = await response.json(); assert.equal(body.isDemo, true); console.log(`PASS ${action}`);
}
const bad = await fetch(`${base}/api/ai`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'reading.analyze', data: { sections: [null] } }) });
assert.equal(bad.status, 400);
const crossOrigin = await fetch(`${base}/api/ai`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'http://example.com' }, body: '{}' });
assert.equal(crossOrigin.status, 403);
const capabilities = await (await fetch(`${base}/api/ai/capabilities`)).json();
assert.deepEqual(capabilities.providers, ['mock', 'deepseek', 'compatible']);
const session = await fetch(`${base}/api/ai/session`);
assert.equal(session.headers.get('cache-control'), 'no-store');
assert.deepEqual(await session.json(), { provider: 'mock', isDemo: true });
const staleCookie = { Cookie: `qiyan_ai_session=${'a'.repeat(64)}` };
assert.equal((await (await fetch(`${base}/api/ai/session`, { headers: staleCookie })).json()).expired, true);
const expiredTask = await fetch(`${base}/api/ai`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...staleCookie }, body: JSON.stringify({ action: 'code.generate', provider: 'deepseek', model: capabilities.deepseek.model, data: {} }) });
assert.equal(expiredTask.status, 409);
const disconnect = await fetch(`${base}/api/ai/disconnect`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...staleCookie }, body: '{}' });
assert.match(disconnect.headers.get('set-cookie'), /HttpOnly; SameSite=Strict; Max-Age=0/);
assert.deepEqual(await disconnect.json(), { provider: 'mock', isDemo: true });
const testConnection = async (connection, headers = {}) => fetch(`${base}/api/ai/test`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ connection }) });
assert.deepEqual(await (await testConnection({ provider: 'mock' })).json(), { provider: 'mock', isDemo: true });
assert.equal((await testConnection({ provider: 'deepseek', model: capabilities.deepseek.model })).status, 400);
assert.equal((await testConnection({ provider: 'compatible', baseURL: 'https://127.0.0.1', model: 'test', apiKey: 'test-key' })).status, 400);
assert.equal((await testConnection({ provider: 'mock' }, { Origin: 'http://example.com' })).status, 403);
const frame = await fetch(runner);
assert.match(frame.headers.get('content-security-policy'), /connect-src 'self'/);
assert.match(frame.headers.get('content-security-policy'), /frame-ancestors/);
assert.equal((await fetch(`${runner}/api/ai`)).status, 404);
const wasm = await fetch(`${runner}/runtime/pyodide.asm.wasm`);
assert.equal(wasm.headers.get('content-type'), 'application/wasm');
assert.equal((await wasm.arrayBuffer()).byteLength > 9000000, true);
console.log('PASS pages, input validation, origin checks, runner isolation routes and local WASM assets');
