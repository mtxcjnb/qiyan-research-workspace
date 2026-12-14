import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { sampleDocument, splitText, demoExperiment, newGrowthRecord, saveExperimentVersion, versionDiff, buildReport } from '../public/research-model.js';
import { mockResponse, callAI } from '../lib/ai.mjs';

test('text import splits actual headings without inventing body content', () => {
  const sections = splitText('# Research problem\nFirst paragraph.\n\n## Evidence\nSecond paragraph.');
  assert.equal(sections.length, 2);
  assert.equal(sections[0].title, 'Research problem');
  assert.equal(sections[1].text, 'Second paragraph.');
  assert.equal(new Set(sections.map(s => s.id)).size, 2);
  assert.deepEqual(splitText('   '), []);
});
test('reading analysis auto-generates structured highlights citing real sections and exact snippets', () => {
  const doc = sampleDocument();
  const result = mockResponse('reading.analyze', { title: doc.title, sections: doc.sections });
  assert.ok(result.oneLineSummary);
  assert.ok(result.overview);
  assert.equal(result.highlights.length, 4);
  for (const h of result.highlights) {
    const section = doc.sections.find(s => s.id === h.anchor.sectionId);
    assert.ok(section, `missing section ${h.anchor.sectionId}`);
    assert.ok(section.text.includes(h.anchor.quote));
    assert.ok(Array.isArray(h.keyPoints) && h.keyPoints.length >= 1);
  }
  assert.equal(result.highlights[2].anchor.sectionId, 'results');
  assert.ok(Array.isArray(result.keyTerms) && result.keyTerms.length >= 1);
  assert.ok(Array.isArray(result.sectionSummaries) && result.sectionSummaries.length === doc.sections.length);
  assert.throws(() => mockResponse('reading.analyze', { sections: [] }), /正文/);
  assert.throws(() => mockResponse('reading.analyze', { sections: [null] }), /章节/);
});
test('experiment analysis auto-extracts setup, key results, and rigor critique from uploaded paper', () => {
  const doc = sampleDocument();
  const result = mockResponse('experiment.analyze', { title: doc.title, sections: doc.sections });
  assert.equal(result.hasExperiments, true);
  assert.ok(result.overview);
  for (const field of ['datasets', 'baselines', 'metrics', 'variables', 'implementation']) {
    assert.ok(result.setup[field], `missing setup.${field}`);
  }
  assert.ok(Array.isArray(result.keyResults) && result.keyResults.length >= 1);
  for (const r of result.keyResults) {
    const section = doc.sections.find(s => s.id === r.anchor.sectionId);
    assert.ok(section.text.includes(r.anchor.quote));
  }
  assert.ok(result.rigor.strengths.length >= 1);
  assert.ok(result.rigor.flaws.length >= 1);
  assert.ok(result.rigor.reproducibility);
  assert.ok(result.rigor.suggestions.length >= 1);
  assert.throws(() => mockResponse('experiment.analyze', { sections: [] }), /正文/);
});
test('local analysis preserves decimal numbers, deduplicates short sections, and avoids misclassifying metrics or flaws', () => {
  const doc = sampleDocument();
  const reading = mockResponse('reading.analyze', { title: doc.title, sections: doc.sections });
  const exp = mockResponse('experiment.analyze', { title: doc.title, sections: doc.sections });
  const serialized = JSON.stringify({ reading, exp });
  assert.doesNotMatch(serialized, /\d\.\s+\d/, 'decimal numbers must not have spaces inserted after the decimal point');
  assert.match(serialized, /0\.65/);
  assert.match(serialized, /75\.0%/);
  assert.doesNotMatch(exp.setup.metrics, /能否提高节点分类的准确率？/);
  assert.ok(exp.rigor.flaws.every(f => !f.includes('仅用自身特征')));

  const singleSentence = mockResponse('reading.analyze', {
    title: '短摘要',
    sections: [{ id: 's1', title: '摘要', text: '本文提出一种准确率达 92.5% 的轻量级图分类方法。' }]
  });
  const hl = singleSentence.highlights[0];
  assert.ok(hl.keyPoints.every(kp => kp !== hl.summary));

  const manySections = Array.from({ length: 95 }, (_, i) => ({ id: `sec-${i + 1}`, title: `Section ${i + 1}`, text: `Content for section ${i + 1} with accuracy 85.5%.` }));
  const compacted = mockResponse('reading.analyze', { title: 'Long PDF', sections: manySections });
  assert.equal(compacted.highlights.length, 4);
  assert.throws(() => mockResponse('reading.analyze', { title: 'Too Many', sections: Array.from({ length: 301 }, (_, i) => ({ id: `s${i}`, title: 'T', text: 'x' })) }), { status: 400 });
});
test('feedback is labelled as structural assistance and rejects an empty answer', () => {
  assert.throws(() => mockResponse('reading.feedback', { answer: '  ' }), /先写下/);
  const response = mockResponse('reading.feedback', { answer: '表1显示75%，但样本量小，因此不能推广。' });
  assert.match(response.comment, /证据线索/);
  assert.match(response.disclaimer, /不判断答案正确性/);
});
test('reading summary only contains supplied answers, never inferred competence', () => {
  const result = mockResponse('reading.summary', { answers: [{ question: 'Why?', answer: 'Small sample', hintsUsed: 2 }, { answer: '' }], unresolved: 'Need a fair baseline' });
  assert.equal(result.understanding.length, 1);
  assert.equal(result.understanding[0].answer, 'Small sample');
  assert.equal(result.unresolved, 'Need a fair baseline');
});
test('versions are immutable and require a genuine field change', () => {
  const experiment = demoExperiment();
  const first = saveExperimentVersion(experiment);
  experiment.form.metrics = 'Accuracy and confidence intervals';
  experiment.form.changeReason = 'Add uncertainty reporting';
  const second = saveExperimentVersion(experiment);
  assert.equal(second.number, 2);
  assert.notEqual(first.form.metrics, experiment.form.metrics);
  assert.equal(second.changes.find(c => c.key === 'metrics').after, experiment.form.metrics);
  experiment.form.changeReason = 'Reason alone is not a new scheme';
  assert.equal(saveExperimentVersion(experiment), null);
  assert.equal(versionDiff(first.form, second.form).length, 1);
});
test('evaluation has five evidence-based dimensions with bounded novelty claims', () => {
  const result = mockResponse('experiment.evaluate', { form: demoExperiment().form, related: [] });
  assert.equal(result.dimensions.length, 5);
  for (const d of result.dimensions) for (const k of ['evidence', 'judgment', 'uncertainty', 'suggestion']) assert.ok(d[k]);
  assert.match(result.scope, /不能判断/);
  assert.match(result.dimensions[2].judgment, /假设/);
  assert.equal('score' in result, false);
});
test('growth report excludes unchecked, deleted and other-topic records', () => {
  const included = newGrowthRecord({ id: 'source-01', topic: 'Graphs', question: 'Can labels leak?', initial: 'Always improves', revised: 'Only under specific conditions', evidence: 'Table 1 and method assumptions' });
  const unchecked = newGrowthRecord({ include: false, topic: 'Graphs', question: 'DO_NOT_INCLUDE' });
  const another = newGrowthRecord({ topic: 'Vision', question: 'ANOTHER_TOPIC' });
  const report = buildReport([included, unchecked, another], 'Graphs');
  assert.match(report, /source-01/); assert.match(report, /Always improves/);
  assert.doesNotMatch(report, /DO_NOT_INCLUDE|ANOTHER_TOPIC/);
  assert.equal((report.match(/^## [1-6]\./gm) || []).length, 6);
  assert.doesNotMatch(buildReport([], 'Graphs'), /Always improves/);
});
test('debugging fixes a narrow reproducible typo and never silently substitutes unrelated code', () => {
  const result = mockResponse('code.debug', { code: 'pritn(1 + 2)', error: "NameError: name 'pritn' is not defined" });
  assert.equal(result.code, 'print(1 + 2)'); assert.equal(result.changed, true);
  const unknown = mockResponse('code.debug', { code: 'print(1 / 0)', error: 'ZeroDivisionError' });
  assert.equal(unknown.code, 'print(1 / 0)'); assert.equal(unknown.changed, false);
});
test('AI defaults to labelled demo and never treats an invalid provider as demo', async () => {
  const result = await callAI('code.generate', { task: 'metrics' });
  assert.equal(result.isDemo, true); assert.equal(result.provider, 'mock');
  await assert.rejects(callAI('code.generate', {}, { provider: 'unrecognized' }), /有效的 API 服务/);
  assert.throws(() => mockResponse('unknown', {}), /未知/);
});
test('all shipped Python templates actually execute and reproduce teaching results', async () => {
  const { loadPyodide } = await import('pyodide');
  let output = '';
  const py = await loadPyodide({ indexURL: fileURLToPath(new URL('../node_modules/pyodide/', import.meta.url)), stdout: text => { output += text + '\n'; } });
  for (const task of ['graph', 'metrics', 'split']) {
    output = '';
    const globals = py.toPy({});
    try { await py.runPythonAsync(mockResponse('code.generate', { task }).code, { globals }); }
    finally { globals.destroy(); }
    assert.ok(output.length > 0);
    if (task === 'graph') { assert.match(output, /75\.0%/); assert.match(output, /alpha = 0.5 准确率: 100.0%/); }
    if (task === 'metrics') assert.match(output, /准确率: 0.75/);
    if (task === 'split') assert.match(output, /划分无重叠/);
  }
});
