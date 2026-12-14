import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { callAI, testAI } from '../lib/ai.mjs';
import { connectionConfig, deepseek, completionPayload, resolveProxyAddress } from '../lib/model-provider.mjs';
import { demoExperiment } from '../public/research-model.js';

const config = { provider: 'compatible', baseURL: 'https://api.example.com/v1', model: 'example-model', apiKey: 'test-only-api-key' };

test('open interests use the configured model and reject incomplete suggestions', async () => {
  const input = { interest:'生物数据' };
  const option = { name:'数据可视化', problem:'不同图表怎样展示观察偏差？', reason:'比较数据的呈现方式', method:'比较两种图表', need:'公开汇总数据', baseline:'表格', zh:'数据可视化', en:'data visualization', synonym:'visual analytics' };
  const result = await callAI('explore.suggest', input, config, async (_, messages) => {
    assert.deepEqual(JSON.parse(messages[1].content),input);
    return JSON.stringify({field:'数据分析',options:[option,{...option,name:'质量评估'}]});
  });
  assert.equal(result.isDemo,false);
  assert.equal(result.result.options[0].en,option.en);
  await assert.rejects(callAI('explore.suggest',input,config,async ()=>'{"options":[]}'),{status:502});
  await assert.rejects(callAI('explore.suggest',{interest:'   '},config),{status:400});
});

test('connection stays on the intended HTTPS endpoint', () => {
  assert.equal(connectionConfig(config).endpoint.href, 'https://api.example.com/v1/chat/completions');
  assert.equal(connectionConfig({ ...config, baseURL: 'https://api.example.com/v1/chat/completions/' }).endpoint.href, 'https://api.example.com/v1/chat/completions');
  assert.equal(connectionConfig({ ...config, provider: 'deepseek' }).endpoint.href, 'https://api.deepseek.com/chat/completions');
  for (const baseURL of ['https://127.1/v1', 'https://0x7f000001/v1', 'https://192.168.1.2/v1', 'https://100.64.0.10/v1', 'https://169.254.169.254/v1', 'https://[::1]/v1', 'https://service.local/v1', 'http://api.example.com/v1', 'https://api.example.com:8443/v1', 'https://a:b@api.example.com/v1', 'https://api.example.com/v1?key=value']) {
    assert.throws(() => connectionConfig({ ...config, baseURL }), { status: 400 });
  }
  assert.throws(() => connectionConfig({ ...config, apiKey: 'example\ninvalid' }), { status: 400 });
});

test('test makes one small completion and checks structured output without revealing credentials', async () => {
  let attempts = 0;
  const result = await testAI(config, async (connection, messages, options) => {
    attempts++;
    assert.equal(connection.apiKey, config.apiKey);
    assert.equal(options.test, true);
    assert.match(messages[1].content, /"ok":true/);
    return '{"ok":true}';
  });
  assert.equal(attempts, 1);
  assert.deepEqual(result, { provider: 'compatible', model: 'example-model', isDemo: false });
  await assert.rejects(testAI(config, async () => 'OK'), { status: 422 });
  assert.equal((await testAI({ provider: 'mock' }, () => assert.fail('Demo must stay offline'))).isDemo, true);
});

test('all live actions return usable and labelled results', async () => {
  const chapter = { id: 'source', title: 'Results', text: 'Evidence is not causality.' };
  const highlights = Array.from({ length: 4 }, (_, i) => ({
    category: ['研究问题与动机', '核心方法与思路', '关键发现与结论', '局限与可延伸方向'][i],
    summary: '基于原文提炼的核心要点',
    keyPoints: ['要点一', '要点二'],
    anchor: { sectionId: chapter.id, quote: chapter.text }
  }));
  const readingAnswer = {
    oneLineSummary: '一句话总结论文',
    overview: '整体导读',
    highlights,
    keyTerms: [{ term: '因果推断', explanation: '区分相关与因果的方法' }],
    sectionSummaries: [{ sectionId: chapter.id, takeaway: '本节强调证据不等同于因果。' }]
  };
  const expAnalysisAnswer = {
    overview: '论文实验概述',
    hasExperiments: true,
    setup: { datasets: '测试数据', baselines: '基线 A', metrics: '准确率', variables: '权重', implementation: '原文未明确说明' },
    keyResults: [{ title: '主实验结果', finding: '对比结果说明', anchor: { sectionId: chapter.id, quote: chapter.text } }],
    rigor: { strengths: ['对照清晰'], flaws: ['样本较小'], reproducibility: '缺少代码链接', suggestions: ['补充重复实验'] }
  };
  const dimension = { evidence: '引用实验字段', judgment: '待核对', uncertainty: '条件有限', suggestion: '小样本验证' };
  const cases = [
    ['reading.analyze', { title: 'Test Paper', sections: [chapter] }, readingAnswer, result => assert.equal(result.highlights[0].anchor.sectionTitle, chapter.title)],
    ['experiment.analyze', { title: 'Test Paper', sections: [chapter] }, expAnalysisAnswer, result => assert.equal(result.keyResults[0].anchor.sectionTitle, chapter.title)],
    ['reading.feedback', { answer: '不确定' }, { comment: '补充依据', nextQuestion: '依据是什么？' }, result => assert.equal(result.comment, '补充依据')],
    ['reading.summary', { answers: [{ question: '为什么', answer: '要公平比较' }] }, { next: '对比基线', understanding: [{ answer: '模型改写原答' }] }, result => assert.equal(result.understanding[0].answer, '要公平比较')],
    ['experiment.evaluate', { form: demoExperiment().form, related: [] }, { dimensions: Array(5).fill(dimension) }, result => assert.equal(result.dimensions[4].dimension, '实验严谨性')],
    ['code.generate', { task: 'graph', intent: '打印结果' }, { code: 'print(1)', explanation: '验证输出' }, result => assert.equal(result.code, 'print(1)')],
    ['code.debug', { code: 'pritn(1)' }, { code: 'print(1)', explanation: '拼写错误' }, result => assert.equal(result.changed, true)],
    ['growth.report', { topic: '图', records: [{ id: 'r0', title: '选中', topic: '图', include: true, run: 'UNSENT_RUN' }, { id: 'r1', title: 'UNSENT_UNCHECKED', topic: '图' }, { id: 'r2', title: 'UNSENT_TOPIC', topic: '其他', include: true }] }, { markdown: '# 反思报告\n来自 r0' }, result => assert.match(result.markdown, /r0/)]
  ];
  for (const [action, data, answer, check] of cases) {
    const result = await callAI(action, data, config, async (connection, messages) => {
      assert.equal(connection.model, config.model);
      assert.doesNotMatch(JSON.stringify(messages), /UNSENT_|test-only-api-key/);
      return JSON.stringify(answer);
    });
    assert.equal(result.isDemo, false, action);
    assert.equal(result.model, config.model, action);
    assert.equal(result.provider, config.provider, action);
    assert.equal('apiKey' in result, false, action);
    check(result.result);
  }
});

test('unverified quotes, unusable responses and provider errors do not fall back to mock results', async () => {
  const badHighlight = { category: '证据', summary: '概述', keyPoints: ['要点'], anchor: { sectionId: 'source', quote: '捏造的原文' } };
  await assert.rejects(callAI('reading.analyze', { sections: [{ id: 'source', title: '结果', text: '实际内容' }] }, config, async () => JSON.stringify({ oneLineSummary: '摘要', overview: '导读', highlights: Array(4).fill(badHighlight), keyTerms: [{ term: '术语', explanation: '解释' }], sectionSummaries: [] })), { status: 502 });
  await assert.rejects(callAI('experiment.analyze', { sections: [{ id: 'source', title: '结果', text: '实际内容' }] }, config, async () => JSON.stringify({ overview: '概述', hasExperiments: true, setup: { datasets: 'a', baselines: 'b', metrics: 'c', variables: 'd', implementation: 'e' }, keyResults: [{ title: '结果', finding: '发现', anchor: { sectionId: 'source', quote: '捏造的原文' } }], rigor: { strengths: ['a'], flaws: ['b'], reproducibility: 'c', suggestions: ['d'] } })), { status: 502 });
  await assert.rejects(callAI('code.generate', {}, config, async () => '{}'), { status: 502 });
  await assert.rejects(callAI('code.generate', {}, config, async () => { throw Object.assign(new Error('upstream authorization failure'), { status: 401 }); }), { status: 401 });
});

test('DeepSeek defaults to deepseek-flash with thinking mode disabled by default', () => {
  assert.equal(deepseek.model, 'deepseek-flash');
  const dsConfig = connectionConfig({ provider: 'deepseek', model: deepseek.model, apiKey: 'sk-test-key' });
  const payload = completionPayload(dsConfig, [{ role: 'user', content: 'hi' }]);
  assert.equal(payload.model, 'deepseek-flash');
  assert.deepEqual(payload.thinking, { type: 'disabled' });
  assert.deepEqual(payload.response_format, { type: 'json_object' });

  const dsThinking = connectionConfig({ provider: 'deepseek', model: 'deepseek-v4-pro', apiKey: 'sk-test-key', thinking: true });
  assert.deepEqual(completionPayload(dsThinking, [{ role: 'user', content: 'hi' }]).thinking, { type: 'enabled' });
  assert.deepEqual(completionPayload(dsThinking, [{ role: 'user', content: 'hi' }], { test: true }).thinking, { type: 'disabled' });

  const dsViaCompatible = connectionConfig({ provider: 'compatible', baseURL: 'https://api.deepseek.com', model: 'deepseek-flash', apiKey: 'sk-test-key' });
  assert.deepEqual(completionPayload(dsViaCompatible, [{ role: 'user', content: 'hi' }]).thinking, { type: 'disabled' });
});

test('quote verification normalizes whitespace from PDF-extracted text', async () => {
  const chapter = { id: 'p1', title: 'Results', text: 'Evidence is\n  not   causality.\tCheck\nTable 1.' };
  const normQuote = 'Evidence is not causality. Check Table 1.';
  const highlights = Array.from({ length: 4 }, (_, i) => ({
    category: ['研究问题与动机', '核心方法与思路', '关键发现与结论', '局限与可延伸方向'][i],
    summary: '基于原文提炼的核心要点',
    keyPoints: ['要点一'],
    anchor: { sectionId: chapter.id, quote: normQuote }
  }));
  const readingAnswer = {
    oneLineSummary: '一句话总结',
    overview: '整体导读',
    highlights,
    keyTerms: [{ term: '因果', explanation: '解释' }],
    sectionSummaries: [{ sectionId: chapter.id, takeaway: '本节要点' }]
  };
  const result = await callAI('reading.analyze', { title: 'PDF Paper', sections: [chapter] }, config, async () => JSON.stringify(readingAnswer));
  assert.equal(result.result.highlights[0].anchor.quote, normQuote);
});

test('resolveProxyAddress falls back across DoH servers and distinguishes DNS timeout from private IP rejection', async () => {
  const makeMockRequest = handlers => (opts, onResponse) => {
    const req = new EventEmitter();
    req.end = () => {
      const handler = handlers[opts.hostname];
      if (!handler || handler.error) {
        queueMicrotask(() => req.emit('error', new Error('timeout')));
        return;
      }
      const res = new EventEmitter();
      res.statusCode = handler.statusCode ?? 200;
      res.setEncoding = () => {};
      res.destroy = () => {};
      queueMicrotask(() => {
        onResponse(res);
        res.emit('data', JSON.stringify(handler.body));
        res.emit('end');
      });
    };
    return req;
  };

  // Fallback from 223.5.5.5 timeout to 8.8.8.8 public IPv4
  const resolved = await new Promise((resolve, reject) => {
    resolveProxyAddress('api.deepseek.com', (err, addrs) => err ? reject(err) : resolve(addrs), {
      requestFn: makeMockRequest({
        '223.5.5.5': { error: true },
        '8.8.8.8': { body: { Status: 0, Answer: [{ type: 1, data: '104.18.26.90' }] } }
      })
    });
  });
  assert.deepEqual(resolved, [{ address: '104.18.26.90', family: 4 }]);

  // All DoH servers fail -> 504 DNS timeout, not private IP rejection
  const timeoutErr = await new Promise(resolve => {
    resolveProxyAddress('api.deepseek.com', err => resolve(err), {
      requestFn: makeMockRequest({ '223.5.5.5': { error: true }, '8.8.8.8': { error: true } })
    });
  });
  assert.equal(timeoutErr.status, 504);
  assert.match(timeoutErr.message, /DNS 解析超时/);

  // DoH resolves to private IP -> 400 rejectedAddress
  const privateErr = await new Promise(resolve => {
    resolveProxyAddress('internal.example.com', err => resolve(err), {
      requestFn: makeMockRequest({
        '223.5.5.5': { body: { Status: 0, Answer: [{ type: 1, data: '192.168.1.10' }] } }
      })
    });
  });
  assert.equal(privateErr.status, 400);
  assert.match(privateErr.message, /不支持本机、内网或保留地址/);
});

test('domestic vendor presets produce valid endpoints and safe max_tokens limits', () => {
  const qwen = connectionConfig({
    provider: 'compatible',
    baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus',
    apiKey: 'sk-qwen-test'
  });
  assert.equal(qwen.endpoint.href, 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions');
  assert.equal(completionPayload(qwen, [{ role: 'user', content: 'hi' }]).max_tokens, 7000);

  const zhipu = connectionConfig({
    provider: 'compatible',
    baseURL: 'https://open.bigmodel.cn/api/paas/v4',
    model: 'glm-4-flash',
    apiKey: 'zhipu-test-key.secret'
  });
  assert.equal(zhipu.endpoint.href, 'https://open.bigmodel.cn/api/paas/v4/chat/completions');
  assert.equal(completionPayload(zhipu, [{ role: 'user', content: 'hi' }]).max_tokens, 4095);

  const kimi8k = connectionConfig({
    provider: 'compatible',
    baseURL: 'https://api.moonshot.cn/v1',
    model: 'moonshot-v1-8k',
    apiKey: 'sk-kimi-test'
  });
  assert.equal(kimi8k.endpoint.href, 'https://api.moonshot.cn/v1/chat/completions');
  assert.equal(completionPayload(kimi8k, [{ role: 'user', content: 'hi' }]).max_tokens, 3072);

  const kimi32k = connectionConfig({
    provider: 'compatible',
    baseURL: 'https://api.moonshot.cn/v1',
    model: 'moonshot-v1-32k',
    apiKey: 'sk-kimi-test'
  });
  assert.equal(completionPayload(kimi32k, [{ role: 'user', content: 'hi' }]).max_tokens, 7000);
});
