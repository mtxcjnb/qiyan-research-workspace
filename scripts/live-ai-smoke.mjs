import assert from 'node:assert/strict';
import { sampleDocument, demoExperiment } from '../public/research-model.js';

const base = process.env.QIYAN_TEST_URL || 'http://127.0.0.1:4173';
const target = new URL(base);
if (target.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(target.hostname) || target.username || target.password) {
  throw new Error('This test only accepts a local HTTP server.');
}
const parts = [];
for await (const chunk of process.stdin) parts.push(chunk);
const apiKey = Buffer.concat(parts).toString('utf8').trim();
if (!apiKey) throw new Error('Provide a DeepSeek test key on stdin.');
const model = 'deepseek-flash';
let cookie = '';

async function request(path, payload, useCookie = true) {
  const headers = { ...(payload ? { 'Content-Type': 'application/json' } : {}), ...(useCookie && cookie ? { Cookie: cookie } : {}) };
  const response = await fetch(new URL(path, target), { headers, ...(payload && { method: 'POST', body: JSON.stringify(payload) }),
    redirect: 'error', signal: AbortSignal.timeout(65000) });
  const raw = await response.text();
  if (raw.includes(apiKey)) throw new Error(`${path}: response exposed the credential`);
  return { status: response.status, headers: response.headers, data: JSON.parse(raw) };
}
function expectLive(result) {
  const error = typeof result.data.error === 'string' ? result.data.error : '';
  assert.equal(result.status, 200, error);
  assert.equal(result.data.provider, 'deepseek');
  assert.equal(result.data.isDemo, false);
  assert.equal(result.data.model, model);
}

try {
  const activated = await request('/api/ai/test', { connection: { provider: 'deepseek', model, apiKey } });
  const header = activated.headers.get('set-cookie') || '';
  assert.ok(!header.includes(apiKey), 'Cookie must not contain the credential');
  cookie = header.split(';')[0];
  expectLive(activated);
  assert.match(header, /HttpOnly; SameSite=Strict/);
  expectLive(await request('/api/ai/session'));
  assert.equal((await request('/api/ai/session', undefined, false)).data.isDemo, true);
  console.log('PASS official DeepSeek connection and independent status request');

  const chapter = sampleDocument();
  const tests = [
    ['explore.suggest', { interest:'生物数据' }, result => !!result.field && result.options?.length >= 2 && result.options.every(o=>o.problem && o.reason && o.en)],
    ['reading.analyze', { title: chapter.title, sections: chapter.sections }, result => result.questions?.length === 4 && result.questions.every(question =>
      chapter.sections.some(section => section.id === question.anchor.sectionId && section.text.includes(question.anchor.quote)))],
    ['reading.feedback', { question: '能把合成实验结果推广到真实数据吗？', answer: '不能，因为图使用标签构造，只有八个节点。', anchor: { quote: '我们构造 8 个节点。' } }, result => !!result.comment && !!result.nextQuestion],
    ['reading.summary', { answers: [{ question: '为什么不能推广？', answer: '因为标签泄漏。' }] }, result => !!result.next && result.understanding?.[0]?.answer === '因为标签泄漏。'],
    ['experiment.evaluate', { form: demoExperiment().form, related: [] }, result => result.dimensions?.length === 5],
    ['code.generate', { task: 'metrics', intent: '用标准库计算并打印 3、1、2 的中位数。' }, result => /print\(/.test(result.code) && !!result.explanation],
    ['code.debug', { code: 'pritn(3)', error: "NameError: name 'pritn' is not defined" }, result => result.changed && result.code.includes('print(3)')],
    ['growth.report', { topic: '教学测试', records: [{ id: 'test-reflection-1', title: '核对合成实验', include: true, type: 'reflection', topic: '教学测试', initial: '结果可以推广。', revised: '数据存在标签泄漏。', evidence: '构图时使用真实标签。' }] }, result => result.markdown?.includes('test-reflection-1')]
  ];
  let failures = 0;
  for (let start = 0; start < tests.length; start += 3) {
    const outcomes = await Promise.allSettled(tests.slice(start, start + 3).map(async ([action, data, validate]) => {
      const result = await request('/api/ai', { action, data, provider: 'deepseek', model });
      expectLive(result);
      assert.ok(validate(result.data.result), 'Missing expected result fields');
    }));
    for (const [offset, outcome] of outcomes.entries()) {
      const [action] = tests[start + offset];
      if (outcome.status === 'fulfilled') console.log(`PASS real DeepSeek ${action}`);
      else { failures++; console.error(`FAIL real DeepSeek ${action}: ${outcome.reason.message}`); }
    }
  }
  if (failures) process.exitCode = 1;
} finally {
  if (cookie) {
    const disconnected = await request('/api/ai/disconnect', {});
    assert.equal(disconnected.status, 200);
    assert.equal((await request('/api/ai/session')).data.expired, true);
    console.log('PASS test connection removed from server memory');
  }
}
