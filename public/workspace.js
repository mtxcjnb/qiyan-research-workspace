import { createPaperStudio } from './paper-studio.js';
import { storePaperData, getPaperData, deletePaperData, deletePdf } from './paper-pdf.js';
import { now, uid, sampleDocument, newExperiment, demoExperiment, newGrowthRecord, saveExperimentVersion, versionDiff, fieldLabels } from './research-model.js';

const KEY = 'qiyan-research-v2';
const ALT_KEY = 'qiyan-research-v3';
const el = id => document.getElementById(id);
const copy = value => structuredClone(value);

export function createResearchWorkspace(bridge) {
  const { esc, icon, toast, showDialog, dateLabel, ai } = bridge;
  let state;
  try { state = JSON.parse(localStorage.getItem(KEY)); } catch { /* Fresh workspace. */ }
  if (!state || !Array.isArray(state.documents) || !Array.isArray(state.records)) {
    let migrated = null;
    try { migrated = JSON.parse(localStorage.getItem(ALT_KEY)); } catch { /* Ignore broken cache. */ }
    const experiment = demoExperiment();
    const docs = Array.isArray(migrated?.documents) ? migrated.documents : [];
    state = {
      documents: docs,
      activeDocId: migrated?.activeDocId || docs[0]?.id || '',
      sessions: migrated?.sessions && typeof migrated.sessions === 'object' ? migrated.sessions : {},
      experiments: [experiment],
      activeExpId: experiment.id,
      records: Array.isArray(migrated?.records) ? migrated.records : [],
      trash: Array.isArray(migrated?.trash) ? migrated.trash : [],
      exTab: 'design',
      recordFilter: 'all',
      topicFilter: '全部主题',
      report: '',
      reportEditing: false
    };
  }
  state.sessions ||= {};
  state.trash ||= [];
  state.documents = Array.isArray(state.documents)
    ? state.documents.filter(d => d && d.id !== 'teaching-graph-01')
    : [];
  if (!state.documents.some(d => d.id === state.activeDocId)) {
    state.activeDocId = state.documents[0]?.id || '';
  }
  if (!Array.isArray(state.experiments) || !state.experiments.length) {
    const experiment = demoExperiment();
    experiment.form.topic = state.documents[0]?.topic || '';
    state.experiments = [experiment];
    state.activeExpId = experiment.id;
  }
  state.activeExpId ||= state.experiments[0].id;
  state.exTab ||= 'design';

  let busy = '', savingTimer, noteSelection = '', runnerFrame, runnerOrigin, runnerReady, activeRun;
  const idbAvailable = typeof indexedDB !== 'undefined';
  const hydratingDocs = new Set();
  const documentById = () => state.documents.find(d => d.id === state.activeDocId) || state.documents[0] || null;
  const experimentById = () => state.experiments.find(e => e.id === state.activeExpId) || state.experiments[0];

  function compactForLocalStorage() {
    if (!idbAvailable) return state;
    const compactDocs = state.documents.map(doc => {
      if (doc.sections?.length || doc.storedInIdb) {
        const { sections, study, ...meta } = doc;
        return { ...meta, sections: [], storedInIdb: true, sectionCount: sections?.length || doc.sectionCount || 0 };
      }
      return doc;
    });
    const compactSessions = {};
    for (const [id, sess] of Object.entries(state.sessions || {})) {
      if (sess?.studio?.translations && Object.keys(sess.studio.translations).length) {
        compactSessions[id] = { ...sess, studio: { ...sess.studio, translations: {} } };
      } else {
        compactSessions[id] = sess;
      }
    }
    return { ...state, documents: compactDocs, sessions: compactSessions };
  }

  function persistHeavyDocs() {
    if (!idbAvailable) return;
    for (const doc of state.documents) {
      if (!doc?.id || hydratingDocs.has(doc.id) || !doc.sections?.length) continue;
      const translations = state.sessions[doc.id]?.studio?.translations || {};
      storePaperData(doc.id, { sections: doc.sections, study: doc.study, translations }).catch(() => {});
    }
  }

  async function hydratePapers() {
    if (!idbAvailable) return;
    const pendingDocs = state.documents.filter(d => d?.storedInIdb && !d.sections?.length);
    if (!pendingDocs.length) return;
    pendingDocs.forEach(d => hydratingDocs.add(d.id));
    await Promise.all(pendingDocs.map(async doc => {
      try {
        const data = await getPaperData(doc.id);
        if (data) {
          if (Array.isArray(data.sections) && data.sections.length) doc.sections = data.sections;
          if (data.study) doc.study = data.study;
          if (data.translations && Object.keys(data.translations).length) {
            const s = session(doc);
            s.studio ||= { marks: [], translations: {}, chat: { reading: [], experiment: [] }, draft: { reading: doc.direction?.question || '' }, quotes: {} };
            s.studio.translations = { ...data.translations, ...s.studio.translations };
          }
        }
      } catch { /* Ignore missing IDB entry. */ }
      finally { hydratingDocs.delete(doc.id); }
    }));
    rerender();
  }

  function removeDocument(docId) {
    state.documents = state.documents.filter(d => d.id !== docId);
    delete state.sessions[docId];
    hydratingDocs.delete(docId);
    if (state.activeDocId === docId) state.activeDocId = state.documents[0]?.id || '';
    if (idbAvailable) {
      deletePdf(docId);
      deletePaperData(docId);
    }
    save();
    rerender();
  }

  function session(doc = documentById()) {
    if (!doc) {
      return {
        mode: 'guided',
        sectionId: '',
        notes: [],
        answers: {},
        analysis: null,
        summary: null,
        unresolved: '',
        noteDraft: '',
        answerDrafts: {},
        currentQuestion: 0
      };
    }
    const s = state.sessions[doc.id] ||= {
      mode: 'guided',
      sectionId: doc.sections[0]?.id || '',
      notes: [],
      answers: {},
      analysis: null,
      summary: null,
      unresolved: '',
      noteDraft: '',
      answerDrafts: {},
      currentQuestion: 0
    };
    s.mode ||= 'guided';
    s.sectionId ??= doc.sections[0]?.id || '';
    s.notes ||= [];
    s.answers ||= {};
    s.answerDrafts ||= {};
    s.unresolved ??= '';
    s.noteDraft ??= '';
    return s;
  }

  function save() {
    persistHeavyDocs();
    try { localStorage.setItem(KEY, JSON.stringify(compactForLocalStorage())); return true; }
    catch { toast('浏览器存储空间不足，请先删除旧论文或导出资料；当前修改暂存在本页。'); return false; }
  }
  function delayedSave() { clearTimeout(savingTimer); savingTimer = setTimeout(save, 450); }
  function addRecord(data) {
    const record = newGrowthRecord(data);
    state.records.unshift(record);
    state.reportStale = true;
    save();
    return record;
  }
  function rerender() {
    if (['reading', 'experiment', 'growth'].includes(bridge.getPage())) {
      render(bridge.getPage(), el('secondary-view'));
    }
  }
  function button(action, text, name = '', extra = '', primary = false) {
    return `<button type="button" class="${primary ? 'primary-button' : 'outline-button'}" data-r-action="${action}" ${extra}>${name ? icon(name) : ''}${text}</button>`;
  }
  function header(eyebrow, title, subtitle, actions = '') {
    return `<div class="research-page-head"><div><div class="eyebrow">${eyebrow}</div><h1>${title}</h1><p>${subtitle}</p></div><div class="button-row">${actions}</div></div>`;
  }
  function aiBadge() { return `<a href="#api" class="demo-badge" title="更改模型 API 设置">${esc(ai.currentLabel())}</a>`; }
  function sourceLine(source) { return `<p class="ai-history">生成来源：${esc(ai.sourceLabel(source))}</p>`; }
  function infoBar(text) { return `<div class="research-notice">${icon('info')}<span>${text}</span>${aiBadge()}</div>`; }
  function textField(key, label, value, options = {}) {
    const attrs = `id="exp-${key}" data-exp-field="${key}" maxlength="${options.max || 4000}" placeholder="${esc(options.placeholder || '')}"`;
    return `<label class="research-field ${options.wide ? 'wide' : ''}" for="exp-${key}"><span>${esc(label)}${options.required ? '<b>*</b>' : ''}</span>${options.short ? `<input ${attrs} value="${esc(value || '')}">` : `<textarea ${attrs} rows="${options.rows || 3}">${esc(value || '')}</textarea>`}</label>`;
  }
  function formatInlineMarkdown(raw) {
    return esc(raw).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  }
  function markdown(text) {
    const lines = String(text ?? '').replace(/\r\n/g, '\n').split('\n');
    const out = [];
    let inList = false;
    const closeList = () => { if (inList) { out.push('</ul>'); inList = false; } };
    for (const line of lines) {
      const listMatch = line.match(/^\s*[-*]\s+(.+)$/);
      if (listMatch) {
        if (!inList) { out.push('<ul>'); inList = true; }
        out.push(`<li>${formatInlineMarkdown(listMatch[1])}</li>`);
      } else if (inList && /^  +\S/.test(line) && out.length && out[out.length - 1].endsWith('</li>')) {
        out[out.length - 1] = out[out.length - 1].slice(0, -5) + `<br>${formatInlineMarkdown(line.trim())}</li>`;
      } else if (/^###?\s+/.test(line)) {
        closeList();
        out.push(`<h3>${formatInlineMarkdown(line.replace(/^#+\s+/, ''))}</h3>`);
      } else if (/^#\s+/.test(line)) {
        closeList();
        out.push(`<h2>${formatInlineMarkdown(line.slice(2))}</h2>`);
      } else if (line.trim()) {
        closeList();
        out.push(`<p>${formatInlineMarkdown(line)}</p>`);
      } else {
        closeList();
        out.push('<div class="report-space"></div>');
      }
    }
    closeList();
    return out.join('');
  }

  const requestAI = ai.run;
  async function task(label, callback) {
    if (busy) { toast('请等待当前操作完成。'); return; }
    busy = label; rerender();
    try { await callback(); }
    catch (error) { toast((error.name === 'TimeoutError' ? '请求超时。' : error.message) + ' 可重试，或到「API 设置」选择演示模式后再操作。'); }
    finally { busy = ''; save(); rerender(); }
  }

  function currentQuestion(doc = documentById()) {
    const s = session(doc);
    return s.analysis?.questions?.[s.currentQuestion || 0];
  }

  function renderReader() {
    const doc = documentById(), s = session(doc), section = doc.sections.find(p => p.id === s.sectionId) || doc.sections[0];
    if (section) s.sectionId = section.id;
    const q = currentQuestion(doc), answer = q ? s.answers[q.id] : null;
    const currentText = q ? (s.answerDrafts[q.id] ?? answer?.current ?? '') : '';
    const marked = s.notes.filter(n => n.sectionId === section?.id && n.quote).at(-1)?.quote;
    let body = section?.text || '';
    if (marked && body.includes(marked)) {
      const position = body.indexOf(marked);
      body = esc(body.slice(0, position)) + `<mark>${esc(marked)}</mark>` + esc(body.slice(position + marked.length));
    } else body = esc(body);
    const completed = Object.values(s.answers).filter(a => a.current).length;
    return header('READ. QUESTION. THINK AGAIN.', '让阅读，成为思考的开始。', '带着问题阅读，用原文建立判断，再把疑问带到下一步。', button('import-dialog', '导入论文', 'plus') + button('sample-reading', '教学示例', 'book')) +
      infoBar(`${esc(doc.source)}。${doc.kind === 'teaching' ? '文中数据为教学合成数据，不是已发表论文的实验结论。' : '正文来自你导入的文本。模型生成的参考意见需要回到原文核对。'}`) +
      `<div class="reader-toolbar"><label>当前文献<select id="reading-document" aria-label="选择阅读文献">${state.documents.map(d => `<option value="${esc(d.id)}" ${d.id === doc.id ? 'selected' : ''}>${esc(d.title)}</option>`).join('')}</select></label><div class="segmented" aria-label="阅读模式"><button data-r-action="mode" data-value="self" class="${s.mode === 'self' ? 'active' : ''}" aria-pressed="${s.mode === 'self'}">自主阅读</button><button data-r-action="mode" data-value="guided" class="${s.mode === 'guided' ? 'active' : ''}" aria-pressed="${s.mode === 'guided'}">引导式阅读</button></div>${button('reader-export', '导出笔记', 'download')}</div>
      <div class="reader-grid"><aside class="reader-navigation panel"><span class="panel-eyebrow">READING MAP</span><h2>阅读导航</h2><p class="small-muted">${doc.sections.length} 个章节 / 页</p><nav>${doc.sections.map(sec => `<button data-r-action="section" data-id="${esc(sec.id)}" class="${section?.id === sec.id ? 'active' : ''}">${esc(sec.title)}${s.notes.some(n => n.sectionId === sec.id) ? '<i></i>' : ''}</button>`).join('') || '<p class="small-muted">导入正文后生成导航。</p>'}</nav><div class="reader-progress"><span>${s.finished ? '已完成本次阅读' : '思考进度'}</span><div class="progress-track"><progress max="4" value="${completed}"></progress></div><small>${completed} / 4 个引导问题已作答</small></div>${button('reading-search', '继续检索线索', 'search')}</aside>
      <article class="reading-paper panel"><div class="paper-kicker"><span>${doc.kind === 'teaching' ? '教学阅读材料' : '用户导入正文'}</span><span>${s.mode === 'self' ? '自主阅读' : '引导阅读'}</span></div><h2>${esc(doc.title)}</h2><div class="paper-source-line">${esc(doc.topic || '未设置主题')} · ${esc(doc.source)}</div>${section ? `<div class="reading-section-title"><h3>${esc(section.title)}</h3><span>选中文字可做标注</span></div><div id="paper-body" class="paper-body">${body}</div><div class="paper-page-nav">${button('prev-section', '上一节', '', section.id === doc.sections[0]?.id ? 'disabled' : '')}<span>${doc.sections.indexOf(section) + 1} / ${doc.sections.length}</span>${button('next-section', '下一节', 'arrow-right', section.id === doc.sections.at(-1)?.id ? 'disabled' : '')}</div>` : `<div class="reader-empty">${icon('file')}<h3>先添加正文，才能开始引导阅读。</h3><p>当前只有文献元数据。请粘贴可阅读文本或上传 PDF，不会根据标题虚构论文内容。</p>${button('import-dialog', '为这篇文献导入正文', 'plus', '', true)}</div>`}
      <div class="annotation-editor"><div class="panel-title-row"><h3>标注与我的问题</h3><span>自动保存草稿</span></div><div id="quote-preview" class="quote-preview">${noteSelection ? `选中：${esc(noteSelection)}` : '选中上方原文片段，或直接写下你的问题。'}</div><textarea id="reading-note" rows="3" maxlength="4000" placeholder="这句话的依据是什么？哪些假设还需要验证？">${esc(s.noteDraft)}</textarea><div class="button-row"><select id="note-kind" aria-label="笔记类型"><option value="question">我的疑问</option><option value="note">阅读笔记</option><option value="author">作者明确指出的局限</option><option value="inference">我的推测 · 待验证</option></select>${button('save-note', '保存标注', 'plus')}</div><div class="reading-notes">${s.notes.map(n => `<div class="reading-note-item"><div><span class="note-kind">${esc({ question: '我的疑问', note: '阅读笔记', author: '作者局限 · 用户标注', inference: '我的推测 · 待验证' }[n.kind])}</span><button class="icon-button" data-r-action="delete-note" data-id="${esc(n.id)}" aria-label="删除笔记">${icon('x')}</button></div>${n.quote ? `<button class="note-quote" data-r-action="note-anchor" data-id="${esc(n.id)}">“${esc(n.quote)}”</button>` : ''}<p>${esc(n.text)}</p><small>${esc(n.sectionTitle)} · ${dateLabel(n.at, true)}</small></div>`).join('') || '<p class="small-muted">你的标注会保留章节位置，方便之后回到原文。</p>'}</div></div></article>
      <aside class="thinking-panel panel"><div class="panel-title-row"><h2>${icon('sparkles')}${s.mode === 'self' ? '阅读提示与反思' : '思考工作区'}</h2>${aiBadge()}</div><p class="small-muted">先写下自己的理解，再获取反馈。生成结果基于提供的阅读材料。</p>${!s.analysis?.questions ? `<div class="thinking-start">${icon('sprout')}<h3>从一个具体问题开始</h3><p>按研究问题、方法、证据、局限四个角度，生成绑定正文片段的引导问题。</p>${button('analyze-reading', busy || '生成引导问题', 'sparkles', busy || !doc.sections.length ? 'disabled' : '', true)}</div>` : `${sourceLine(s.analysis.aiSource)}${!s.finished && !Object.values(s.answers).some(item => item.attempts?.length) && !Object.values(s.answerDrafts).some(text => text.trim()) ? button('analyze-reading', '重新生成问题', 'sparkles', busy ? 'disabled' : '') : ''}<div class="question-nav">${s.analysis.questions.map((item, i) => `<button data-r-action="question" data-index="${i}" class="${i === (s.currentQuestion || 0) ? 'active' : ''}">${i + 1}${s.answers[item.id] ? ' ✓' : ''}</button>`).join('')}</div><span class="question-category">${esc(q.category)}</span><h3 class="reading-question">${esc(q.question)}</h3><button class="question-anchor" data-r-action="anchor" data-id="${esc(q.anchor.sectionId)}">${icon('link')}定位：${esc(q.anchor.sectionTitle)}<q>${esc(q.anchor.quote)}</q></button><label class="research-field" for="reading-answer"><span>我的理解${answer ? ' · 可修改后再次提交' : ''}</span><textarea id="reading-answer" rows="6" maxlength="8000" placeholder="我的判断是……依据是……还不能确定的是……">${esc(currentText)}</textarea></label>${button('submit-answer', busy || '提交并获取反馈', 'arrow-right', busy ? 'disabled' : '', true)}<div class="hint-actions">${button('hint', `逐级提示 ${Math.min((answer?.hints || 0), 3)}/3`, 'info')}${button('explain', '查看解释', 'book')}</div>${(answer?.hints || 0) > 0 ? `<div class="hint-box"><strong>已经使用的提示</strong>${q.hints.slice(0, answer.hints).map((hint, i) => `<p>${i + 1}. ${esc(hint)}</p>`).join('')}</div>` : ''}${answer?.showExplanation ? `<div class="hint-box"><strong>解释示范</strong><p>${esc(q.explanation)}</p></div>` : ''}${answer?.feedback ? `<div class="feedback-box"><strong>作答反馈</strong>${sourceLine(answer.feedback.aiSource)}<p>${esc(answer.feedback.comment)}</p><p>${esc(answer.feedback.nextQuestion)}</p><small>${esc(answer.feedback.disclaimer)}</small></div>` : ''}${answer?.first && answer.first !== answer.current ? `<div class="understanding-change"><span>最初理解</span><p>${esc(answer.first)}</p><span>现在的理解</span><p>${esc(answer.current)}</p></div>` : ''}`}
      <div class="reader-wrapup"><label class="research-field" for="reading-unresolved"><span>仍未解决的问题</span><textarea id="reading-unresolved" rows="3" maxlength="3000" placeholder="下一步，我想确认……">${esc(s.unresolved)}</textarea></label><div class="button-row">${button('summary-reading', busy || '汇总本次阅读', 'file', busy ? 'disabled' : '')}${button('to-experiment', '转为实验想法', 'flask')}</div>${s.summary ? `<div class="reading-summary"><h3>本次阅读小结</h3>${sourceLine(s.summary.aiSource)}${s.summary.understanding.map(a => `<p><strong>${esc(a.question)}</strong><br>${esc(a.answer)}</p>`).join('')}<p>待解决：${esc(s.summary.unresolved || '尚未填写')}</p><p>${esc(s.summary.next)}</p>${button('finish-reading', s.finished ? '已完成阅读 · 更新总结' : '完成阅读并保存成长记录', 'check')}</div>` : ''}</div></aside></div>`;
  }

  function signature(experiment) {
    return JSON.stringify({
      form: Object.fromEntries(Object.entries(experiment.form).filter(([key]) => key !== 'changeReason')),
      related: experiment.related.map(p => [p.id, p.similarity, p.difference])
    });
  }

  function renderExperiment() {
    const experiment = experimentById(), f = experiment.form;
    const tab = state.exTab || 'design';
    const tabs = [['design', '方案设计'], ['evaluation', '评估与证据'], ['code', '代码实验'], ['versions', '版本历史']];
    let html = header('FROM A QUESTION TO AN EXPERIMENT', '把想法，变成可验证的问题。', '明确假设，设计公平比较，在资源约束中做一次可复现的探索。', button('new-experiment', '新建方案', 'plus') + button('demo-experiment', '载入教学方案', 'sparkles')) +
      infoBar('方案与版本保存在浏览器。评估、代码生成与调试由当前模型设置决定；Python 输出来自浏览器实际执行。') +
      `<div class="experiment-toolbar"><label>当前方案<select id="experiment-select" aria-label="选择实验方案">${state.experiments.map(e => `<option value="${esc(e.id)}" ${e.id === experiment.id ? 'selected' : ''}>${esc(e.form.title || '未命名方案')}</option>`).join('')}</select></label><span class="draft-state">${icon('check-circle')}草稿在当前浏览器自动保存</span>${button('save-version', '保存方案版本', 'check', '', true)}</div><div class="research-tabs">${tabs.map(([key, label]) => `<button data-r-action="exp-tab" data-value="${key}" class="${tab === key ? 'active' : ''}">${label}${key === 'versions' ? `<span>${experiment.versions.length}</span>` : ''}</button>`).join('')}</div>`;
    if (tab === 'design') html += `<div class="experiment-grid"><section class="panel experiment-form"><div class="panel-title-row"><h2>实验设计画布</h2><span>从具体问题开始</span></div><details class="panel innovation-lesson"><summary><strong>科研创新到底是什么？</strong></summary>
      <p>对照已有研究，用证据说明：我们多知道了什么，或多能做什么？</p>
      <fieldset class="evidence-choice"><legend>换了模型和测试集，准确率提高 4 个百分点。这说明什么？</legend>
      <label><input type="radio" name="innovation-claim"> 新模型更好。<span>测试集也变了。先在同一批数据上比较，才知道改模型是否有效。</span></label>
      <label><input type="radio" name="innovation-claim"> 目前只知道两次分数不同。<span>对。公平比较回答“有效吗”，查最接近的已有工作回答“新在哪里”。</span></label></fieldset>
      <details><summary>没有提分，也能有贡献吗？</summary><p>可以。例如，已有方法靠邻居信息提高分类准确率。你若用对照实验发现它在哪些条件下失效，并核实前人还未说明这个边界，就补上了一条新认识。</p></details>
      <p><strong>试写一句</strong>　前人已知____；我想检验____；判断依据是____。</p></details><div class="experiment-fields">${textField('title', '方案名称', f.title, { short: true, wide: true, max: 160 })}${textField('topic', '研究主题', f.topic, { short: true, wide: true, max: 150, placeholder: '例如：图神经网络，用于检索与成长记录分组' })}${textField('question', '研究问题', f.question, { wide: true, required: true, placeholder: '什么条件下，什么方法能改善什么问题？' })}${textField('hypothesis', '研究假设', f.hypothesis, { wide: true, required: true, placeholder: '如果改变……，预期……，因为……' })}${textField('variables', '自变量与因变量', f.variables)}${textField('controls', '对照条件', f.controls)}${textField('data', '数据来源与划分', f.data)}${textField('metrics', '评价指标', f.metrics)}${textField('steps', '实验步骤', f.steps, { wide: true, rows: 5 })}${textField('resources', '设备、技能与预算', f.resources, { wide: true })}${textField('changeReason', '本次修改原因', f.changeReason, { wide: true, placeholder: '哪些反馈或证据让你改变了方案？保存后续版本时需要填写。' })}</div><div class="button-row">${button('save-version', '保存方案版本', 'check', '', true)}${button('evaluate', busy || '获取五维评估', 'sparkles', busy ? 'disabled' : '')}${button('export-experiment', '导出方案', 'download')}</div></section><aside class="design-aside"><section class="panel"><span class="panel-eyebrow">THINK BEFORE YOU RUN</span><h2>一次好的实验，回答一个问题。</h2><ol class="design-checklist"><li><b>01</b><div>问题足够具体吗？<small>说清对象、条件与想比较的差异。</small></div></li><li><b>02</b><div>比较足够公平吗？<small>基线、数据划分和预算应保持一致。</small></div></li><li><b>03</b><div>证据足够充分吗？<small>记录随机种子、重复与失败样本。</small></div></li><li><b>04</b><div>资源是否允许？<small>先做最小验证，再扩大规模。</small></div></li></ol></section><section class="explain-panel"><h3 class="explain-title">${icon('route')}从阅读到实验</h3><p>${esc(experiment.source?.label || '教学方案可以直接修改；你也可以从阅读区把一个疑问带到这里。')}</p>${button('go-reading', '回到阅读空间', 'book')}</section></aside></div>`;
    if (tab === 'evaluation') html += renderEvaluation(experiment);
    if (tab === 'code') html += renderCode(experiment);
    if (tab === 'versions') html += renderVersions(experiment);
    return html;
  }

  function renderEvaluation(experiment) {
    const a = experiment.assessment;
    const stale = a && a.signature !== signature(experiment);
    return `<div class="evaluation-grid"><section><div class="panel related-panel"><div class="panel-title-row"><h2>相关工作与检索范围</h2><span>先找依据，再谈差异</span></div><div class="related-search"><input id="related-query" maxlength="150" aria-label="相关工作检索关键词" placeholder="用主题关键词查找相关工作" value="${esc(experiment.relatedQuery || experiment.form.topic || '')}">${button('search-related', busy || '检索相关论文', 'search', busy ? 'disabled' : '')}</div><div class="button-row">${button('use-current-papers', '关联当前推荐清单', 'link')}${button('research-from-experiment', '前往文献探索', 'external')}</div><p class="small-muted">${esc(experiment.relatedScope || '尚未关联文献。可实时检索，或关联模块一当前清单；两种来源都会如实标注。')}</p><div class="related-papers">${experiment.related.map((p, index) => `<article><div class="panel-title-row"><h3>${index + 1}. <a href="${safeUrl(p.url)}" target="_blank" rel="noopener noreferrer">${esc(p.title)} ↗</a></h3><button class="icon-button" data-r-action="remove-related" data-id="${esc(p.id)}" aria-label="移除相关论文">${icon('x')}</button></div><small>${esc(p.year || '未知年份')} · ${esc(p.id)}</small><div class="related-comparison"><label>我发现的相似点<textarea rows="2" maxlength="1500" data-related-id="${esc(p.id)}" data-related-field="similarity" placeholder="请依据原文填写，不根据标题判断">${esc(p.similarity || '')}</textarea></label><label>我的方案与它的差异<textarea rows="2" maxlength="1500" data-related-id="${esc(p.id)}" data-related-field="difference">${esc(p.difference || '')}</textarea></label></div></article>`).join('') || '<div class="compact-empty">暂时没有相关工作。没有依据时，不会生成“创新分数”。</div>'}</div></div><div class="assessment-heading"><h2>五个维度，逐项审视。</h2>${button('evaluate', busy || (a ? '重新评估当前方案' : '评估当前方案'), 'sparkles', busy ? 'disabled' : '', true)}</div>${stale ? '<div class="research-warning">方案或关联文献已修改，下面是旧版本评估。请重新评估后再采用。</div>' : ''}${a ? `<div class="assessment-scope">${esc(a.scope)}<br>基于方案版本 ${a.versionNumber} · ${dateLabel(a.at, true)} · ${esc(ai.sourceLabel(a.aiSource))} · 仅供参考</div>${a.missing.length ? `<div class="research-warning">尚缺字段：${esc(a.missing.join('、'))}</div>` : ''}${a.dimensions.map((d, index) => `<article class="panel assessment-card"><div class="assessment-number">0${index + 1}</div><div><h3>${esc(d.dimension)}</h3><dl><dt>依据</dt><dd>${esc(d.evidence)}</dd><dt>判断</dt><dd>${esc(d.judgment)}</dd><dt>不确定性</dt><dd>${esc(d.uncertainty)}</dd><dt>改进建议</dt><dd>${esc(d.suggestion)}</dd></dl></div></article>`).join('')}` : '<div class="compact-empty panel">填写研究问题与假设后，点击评估。输出包含依据、判断、不确定性与改进建议，不使用没有依据的总分。</div>'}</section><aside class="panel evaluation-aside"><span class="panel-eyebrow">EVIDENCE FIRST</span><h2>把“不确定”说清楚。</h2><p>新颖性需要和实际检索到的工作比较。没有全文证据时，应保留判断。</p><p>时间与费用是带假设的初步估算。先做小样本试跑，再修订估算。</p>${button('design-tab', '回去修改方案', 'arrow-right')}</aside></div>`;
  }

  function renderCode(experiment) {
    const latest = experiment.runs.at(-1);
    const running = activeRun?.expId === experiment.id;
    return `<div class="code-workspace"><section class="panel code-panel"><div class="panel-title-row"><h2>${icon('flask')}小型代码实验</h2><span>Python · 标准库</span></div><p class="small-muted">${ai.isDemo() ? '演示模式提供可编辑模板。' : '当前模型可根据编程意图生成与调试小段代码。'} 实际运行由浏览器 Python 环境完成。每次运行重置环境，执行上限 8 秒，输出截断至 20,000 字符。</p><div class="code-controls"><label>任务模板<select id="code-task"><option value="graph" ${experiment.codeTask === 'graph' ? 'selected' : ''}>邻居信息聚合</option><option value="metrics" ${experiment.codeTask === 'metrics' ? 'selected' : ''}>二分类评价指标</option><option value="split" ${experiment.codeTask === 'split' ? 'selected' : ''}>可复现数据划分</option></select></label>${button('generate-code', busy || (ai.isDemo() ? '生成示例代码' : '生成 Python 代码'), 'sparkles', busy ? 'disabled' : '')}<button class="text-button" data-r-action="download-code">下载 .py ↗</button></div><label class="research-field" for="code-prompt"><span>编程意图 / 预期结果</span><input id="code-prompt" maxlength="2000" value="${esc(experiment.codePrompt || '')}" placeholder="我想比较不同 α 下的准确率，并查看误分类样本。"></label><label class="code-editor-label" for="python-editor"><span>main.py</span><span>可直接修改 · 自动保存</span></label><textarea id="python-editor" class="python-editor" rows="20" maxlength="30000" spellcheck="false" autocapitalize="off" aria-label="Python 代码编辑器" placeholder="# 生成一个模板，或写下你的 Python 代码">${esc(experiment.code || '')}</textarea><div class="code-runbar"><div class="button-row">${button('run-code', running ? '运行中…' : '运行代码', 'arrow-right', running ? 'disabled' : '', true)}${button('stop-code', '停止', 'x', running ? '' : 'disabled')}${button('debug-code', busy || '分析报错', 'info', busy || running ? 'disabled' : '')}</div><span>${running ? esc(activeRun.status || '正在准备运行环境…') : '本机浏览器运行 · 不调用服务器执行 Python'}</span></div>${experiment.codeExplanation ? `<div class="code-explanation">${esc(experiment.codeExplanation)}${sourceLine(experiment.codeSource)}</div>` : ''}${experiment.debug ? `<div class="feedback-box"><strong>调试建议</strong>${sourceLine(experiment.debug.aiSource)}<p>${esc(experiment.debug.explanation)}</p>${experiment.debug.changed ? button('apply-debug', '应用建议代码', 'check') : ''}</div>` : ''}</section><aside class="panel console-panel"><div class="panel-title-row"><h2>运行结果</h2><span class="run-status ${latest?.error ? 'error' : ''}">${running ? 'RUNNING' : latest ? latest.error ? 'ERROR' : 'COMPLETED' : 'READY'}</span></div>${running ? `<div class="runtime-loading"><span class="spinner"></span><p>${esc(activeRun.status || '加载本地 Python 运行环境…')}</p><small>首次需加载约 13 MB 本地运行资源，无需外部模型服务。</small></div>` : latest ? `<div class="run-meta">实际执行 · ${dateLabel(latest.at, true)} · ${latest.elapsed ?? '—'} ms</div><pre class="console-output">${esc(latest.stdout || '（无标准输出）')}</pre>${latest.stderr ? `<pre class="console-error">${esc(latest.stderr)}</pre>` : ''}${latest.error ? `<pre class="console-error">${esc(latest.error)}</pre>` : ''}<p class="small-muted">结果来自最近一次执行的代码快照；修改编辑器不会改变历史结果。</p>` : '<div class="console-placeholder">运行结果会出现在这里。<br>修改输入，再比较输出如何变化。</div>'}<div class="run-history"><h3>最近运行</h3>${[...experiment.runs].reverse().slice(0, 5).map(r => `<button data-r-action="run-detail" data-id="${esc(r.id)}"><span class="${r.error ? 'error-dot' : 'success-dot'}"></span>${r.error ? '运行失败 / 停止' : '运行成功'}<small>${dateLabel(r.at, true)}</small></button>`).join('') || '<p class="small-muted">尚无运行记录。</p>'}</div><div class="runtime-boundary"><strong>运行范围说明</strong><p>适用于小数据与标准库代码，不安装额外包，不提供 input() 交互。独立来源、网络限制、可终止 Worker 用于本地运行隔离；尚不具备生产级内存配额与多租户沙箱。</p></div></aside></div>`;
  }

  function renderVersions(experiment) {
    const versions = experiment.versions;
    const left = versions.find(v => v.id === state.versionLeft) || versions.at(-2);
    const right = versions.find(v => v.id === state.versionRight) || versions.at(-1);
    return `<div class="versions-layout"><section class="panel version-list"><div class="panel-title-row"><h2>每次修改，都留一个理由。</h2><span>${versions.length} 个已保存版本</span></div>${[...versions].reverse().map(v => `<article><span class="version-chip">V${v.number}</span><div><h3>${esc(v.form.title || '未命名方案')}</h3><small>${dateLabel(v.at, true)}</small><p>${esc(v.form.changeReason || '初始版本')}</p><span class="small-muted">${v.changes.length} 项字段变化</span></div>${button('restore-version', '恢复为草稿', 'refresh', `data-id="${esc(v.id)}"`)}</article>`).join('') || '<div class="compact-empty">先保存一个方案版本，后续修改即可比较。</div>'}</section><section class="panel version-comparison"><h2>版本对比</h2><div class="version-selectors"><label>原版本<select id="version-left">${versions.map(v => `<option value="${esc(v.id)}" ${left?.id === v.id ? 'selected' : ''}>V${v.number}</option>`).join('')}</select></label><span>→</span><label>新版本<select id="version-right">${versions.map(v => `<option value="${esc(v.id)}" ${right?.id === v.id ? 'selected' : ''}>V${v.number}</option>`).join('')}</select></label></div>${left && right ? versionDiff(left.form, right.form).map(change => `<div class="version-change"><h3>${esc(change.label)}</h3><div class="diff-before"><span>之前</span><p>${esc(change.before)}</p></div><div class="diff-after"><span>之后</span><p>${esc(change.after)}</p></div></div>`).join('') || '<p class="small-muted">所选版本的方案字段没有差异。</p>' : '<p class="small-muted">至少保存两个版本后，可比较研究问题、变量、对照与指标等变化。</p>'}</section></div>`;
  }

  function renderGrowth() {
    const topics = [...new Set(state.records.map(r => r.topic).filter(Boolean))];
    if (state.topicFilter !== '全部主题' && !topics.includes(state.topicFilter)) state.topicFilter = '全部主题';
    const visible = state.records.filter(r => (state.recordFilter === 'all' || r.type === state.recordFilter) && (state.topicFilter === '全部主题' || r.topic === state.topicFilter));
    const selected = state.records.filter(r => r.include && (state.topicFilter === '全部主题' || r.topic === state.topicFilter));
    const changes = selected.filter(r => r.initial && r.revised && r.initial !== r.revised).length;
    const canGenerateReport = !busy && selected.length > 0;
    const reportEmptyHint = !selected.length
      ? `<p class="report-empty-hint">${state.records.length === 0 ? '先完成一次论文阅读、实验方案保存或写一条反思后再生成报告。' : '当前主题下暂无已勾选记录，请先勾选至少一条记录后再生成报告。'}</p>`
      : '';
    return header('NOTICE HOW YOUR THINKING CHANGES', '记录的，是认识如何改变。', '留住关键问题、判断依据和方案调整，让每一次反思都能回到原始过程。', button('new-record', '新增反思', 'plus') + button('export-workspace', '备份科研资料', 'download')) +
      infoBar('时间线只记录你实际保存的阅读、方案与运行操作。你可以修正、移除记录，并决定哪些内容纳入报告。') +
      `<div class="growth-toolbar"><div class="growth-filters">${[['all', '全部记录'], ['reading', '阅读思考'], ['experiment', '方案迭代'], ['code', '代码实验'], ['reflection', '自主反思']].map(([key, name]) => `<button data-r-action="record-filter" data-value="${key}" class="${state.recordFilter === key ? 'active' : ''}">${name}</button>`).join('')}</div><select id="growth-topic" aria-label="按研究主题筛选"><option>全部主题</option>${topics.map(t => `<option ${state.topicFilter === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select><button class="text-button" data-r-action="trash">回收站 (${state.trash.length})</button></div><div class="growth-layout"><section class="growth-timeline">${visible.length ? visible.map(r => `<article class="growth-card panel"><div class="growth-marker">${icon({ reading: 'book', experiment: 'flask', code: 'file', reflection: 'sprout' }[r.type] || 'sprout')}</div><div class="growth-card-top"><span class="growth-type">${esc({ reading: '阅读思考', experiment: '方案迭代', code: '代码实验', reflection: '自主反思' }[r.type] || '反思记录')}<span> / ${esc(r.topic || '未设置主题')}</span></span><time>${dateLabel(r.at, true)}</time></div><h2>${esc(r.title)}</h2>${r.initial ? `<div class="growth-thought"><span>最初理解 / 初始方案</span><p>${esc(r.initial)}</p></div>` : ''}${r.question ? `<div class="growth-question">${icon('sparkles')}<p>${esc(r.question)}</p></div>` : ''}${r.revised ? `<div class="growth-revised"><span>${r.initial && r.initial !== r.revised ? '修正认识 / 后续调整' : '当前记录'}</span><p>${esc(r.revised)}</p></div>` : ''}${r.evidence ? `<div class="growth-evidence"><strong>判断依据</strong><p>${esc(r.evidence)}</p></div>` : ''}${r.unresolved ? `<p class="growth-unresolved">待探索：${esc(r.unresolved)}</p>` : ''}<div class="growth-card-bottom"><label><input type="checkbox" data-record-include="${esc(r.id)}" ${r.include ? 'checked' : ''}>纳入反思报告</label><div><button class="text-button" data-r-action="source-record" data-id="${esc(r.id)}">查看原始依据 ↗</button><button class="text-button" data-r-action="edit-record" data-id="${esc(r.id)}">编辑</button><button class="icon-button" data-r-action="delete-record" data-id="${esc(r.id)}" aria-label="移入回收站">${icon('trash')}</button></div></div></article>`).join('') : `<div class="growth-empty panel">${icon('sprout')}<h2>成长，从一次真实思考开始。</h2><p>完成一次论文阅读、保存实验版本，或主动写下一条反思。这里不会用虚构记录填满时间线。</p>${button('go-reading', '开始一次阅读', 'arrow-right', '', true)}</div>`}</section><aside class="growth-report panel"><span class="panel-eyebrow">YOUR REFLECTION, WITH EVIDENCE</span><h2>把零散思考，整理成一段旅程。</h2><div class="report-stats"><div><strong>${selected.length}</strong><span>条已选记录</span></div><div><strong>${changes}</strong><span>条明确变化</span></div></div><p>报告按当前研究主题与勾选记录整理，不按次数推断能力，也不生成能力排名。</p>${button('generate-report', busy || '生成反思报告', 'sparkles', canGenerateReport ? '' : 'disabled title="先完成一次论文阅读或写一条反思后再生成报告"', true)}${reportEmptyHint}${state.report ? `${sourceLine(state.reportSource)}<div class="report-actions">${button('download-report', '下载报告', 'download')}${button('edit-report', state.reportEditing ? '预览报告' : '编辑文字', 'file')}</div>${state.reportStale ? '<div class="research-warning">记录或选择已更新，报告需要重新生成。</div>' : ''}${state.reportEditing ? `<textarea id="report-editor" class="report-editor" rows="24" aria-label="反思报告编辑器">${esc(state.report)}</textarea>` : `<div class="report-preview">${markdown(state.report)}</div>`}` : '<ol class="report-outline"><li>本阶段探索了什么</li><li>提出了哪些关键问题</li><li>哪些理解发生了变化</li><li>困难与解决过程</li><li>仍待探索的问题</li><li>下一阶段可以尝试什么</li></ol>'}</aside></div>`;
  }

  function safeUrl(value) {
    try { const u = new URL(value); return (u.protocol === 'https:' || u.protocol === 'http:') ? esc(u.href) : '#'; }
    catch { return '#'; }
  }

  const studio = createPaperStudio({
    state,
    session,
    docNow: documentById,
    bridge,
    save,
    rerender,
    addRecord,
    isHydrating: doc => Boolean(doc?.id && hydratingDocs.has(doc.id)),
    removeDocument
  });

  if (idbAvailable) {
    if (state.documents.some(d => d?.sections?.length && !d.storedInIdb)) save();
    hydratePapers();
  }

  function render(page, target) {
    if (!['reading', 'experiment', 'growth'].includes(page)) return false;
    target.classList.add('research-view');
    if (studio.render(page, target)) return true;
    target.innerHTML = page === 'reading' ? renderReader() : page === 'experiment' ? renderExperiment() : renderGrowth();
    if (page === 'reading') {
      const s = session();
      if (s.mode === 'self' && !s.selfHelp) {
        target.querySelector('.thinking-panel').innerHTML = `<div class="panel-title-row"><h2>${icon('book')}按自己的节奏阅读</h2></div><p class="small-muted">你可以先标注、记笔记、提出问题，不必完成引导问答。需要时再主动请求提示。</p><div class="hint-box"><strong>给自己留三个观察角度</strong><p>作者在解决什么具体问题？</p><p>哪一段证据支持了我的判断？</p><p>我还有什么疑问没有解决？</p></div><label class="research-field" for="reading-unresolved"><span>仍未解决的问题</span><textarea id="reading-unresolved" rows="5" maxlength="3000">${esc(s.unresolved)}</textarea></label><div class="button-row">${button('self-help', '请求阅读提示', 'sparkles')}${button('self-summary', '整理自主阅读小结', 'file')}${button('to-experiment', '转为实验想法', 'flask')}</div>${s.summary?.kind === 'self' ? `<div class="reading-summary"><h3>自主阅读小结</h3>${s.summary.understanding.map(a => `<p><strong>${esc(a.question)}</strong><br>${esc(a.answer)}</p>`).join('')}<p>待解决：${esc(s.summary.unresolved || '未填写')}</p>${button('finish-reading', '完成阅读并保存成长记录', 'check')}</div>` : ''}`;
      } else if (s.mode === 'self') target.querySelector('.thinking-panel').insertAdjacentHTML('afterbegin', `<div class="button-row">${button('hide-self-help', '收起阅读提示', 'book')}</div>`);
    }
    if (page === 'experiment' && experimentById().runtimeError) target.querySelector('.code-panel')?.insertAdjacentHTML('beforeend', `<div class="research-warning" role="alert">${esc(experimentById().runtimeError)}</div>`);
    if (page !== 'growth') target.insertAdjacentHTML('afterbegin', '<button type="button" class="outline-button" data-ps="modern">← 返回论文工作区</button>');
    target.querySelectorAll('[data-r-action]').forEach(b => {
      if (busy && ['analyze-reading', 'submit-answer', 'summary-reading', 'evaluate', 'search-related', 'generate-code', 'debug-code', 'generate-report', 'run-code'].includes(b.dataset.rAction)) b.disabled = true;
    });
    return true;
  }

  function saveVersion(experiment = experimentById(), quiet = false) {
    if (!experiment.form.question.trim() || !experiment.form.hypothesis.trim()) { toast('请先填写研究问题与研究假设。'); return null; }
    const previous = experiment.versions.at(-1);
    const changes = versionDiff(previous?.form, experiment.form);
    if (previous && changes.length && !experiment.form.changeReason.trim()) { toast('请填写这次修改的原因，再保存新版本。'); return null; }
    const version = saveExperimentVersion(experiment);
    if (!version) { if (!quiet) toast('方案字段尚未变化，无需创建重复版本。'); return previous; }
    addRecord({
      type: 'experiment',
      topic: experiment.form.topic || '未设置主题',
      title: `${experiment.form.title || '实验方案'} · V${version.number}`,
      initial: previous ? version.changes.map(c => `${c.label}：${c.before}`).join('\n') : '',
      question: experiment.form.question,
      revised: previous ? version.changes.map(c => `${c.label}：${c.after}`).join('\n') : `假设：${experiment.form.hypothesis}\n对照：${experiment.form.controls || '待补充'}`,
      evidence: experiment.form.changeReason || '首次保存的方案字段。',
      unresolved: !experiment.form.controls ? '需要补充公平对照。' : '',
      source: { page: 'experiment', expId: experiment.id, versionId: version.id, label: `实验方案 V${version.number}` }
    });
    experiment.form.changeReason = '';
    save();
    if (!quiet) toast(`已保存 V${version.number}，并记录到成长档案。`);
    return version;
  }

  function recordDialog(record) {
    const r = record || newGrowthRecord({ title: '', topic: documentById()?.topic || '' });
    const fields = [
      { key: 'title', label: '记录标题', required: true, type: 'input', max: 200, placeholder: '例如：读完《图神经网络》后对邻居信息聚合的重新认识' },
      { key: 'topic', label: '研究主题', required: false, type: 'input', max: 150, placeholder: '例如：图神经网络、大模型幻觉检测' },
      { key: 'initial', label: '最初理解', required: false, type: 'textarea', max: 6000, placeholder: '例如：原以为把邻居特征平均进来就一定能提高节点分类准确率' },
      { key: 'question', label: '关键追问', required: false, type: 'textarea', max: 6000, placeholder: '例如：如果相邻节点的标签并不相同，聚合邻居信息会不会反而引入噪声？' },
      { key: 'revised', label: '修正认识 / 当前记录', required: false, type: 'textarea', max: 6000, placeholder: '例如：邻居聚合依赖“同质图”假设，而且真实实验不能用测试集标签来构图' },
      { key: 'evidence', label: '判断依据', required: false, type: 'textarea', max: 6000, placeholder: '例如：示例表 1 只有 8 个合成节点且按真实标签连边，存在标签泄漏风险' },
      { key: 'unresolved', label: '仍未解决的问题', required: false, type: 'textarea', max: 6000, placeholder: '例如：在公开异质图数据集上，不泄漏标签时哪种聚合方式更稳健？' }
    ];
    showDialog(`<h2 id="dialog-title">${record ? '修正这条思考记录' : '写下一个真实的变化'}</h2>
      <p>${record?.source ? '编辑显示记录不会修改原始作答或版本，原始依据仍可追溯。' : '带 * 为必填；下方 5 个思考字段至少填写 1 项即可保存，其余选填，不必为了填满而编造结论。'}</p>
      <form id="record-form" novalidate data-record-id="${record ? esc(record.id) : ''}">
        ${fields.map(f => `<label class="research-field"><span>${f.label}${f.required ? '<b>*</b>' : '<small class="field-optional">（选填）</small>'}</span>${f.type === 'input'
          ? `<input name="${f.key}" maxlength="${f.max}" ${f.required ? 'required' : ''} value="${esc(r[f.key])}" placeholder="${esc(f.placeholder)}">`
          : `<textarea name="${f.key}" rows="3" maxlength="${f.max}" placeholder="${esc(f.placeholder)}">${esc(r[f.key])}</textarea>`
        }</label>`).join('')}
        <p id="record-form-error" class="form-inline-error" role="alert" hidden></p>
        <button class="primary-button" type="submit">保存反思记录</button>
      </form>`);
  }

  function sourceRecord(record) {
    const source = record.source;
    if (!source) {
      showDialog(`<h2 id="dialog-title">手动反思的原始记录</h2><p>这条记录由你主动填写，未绑定外部论文或模型结论。</p><div class="detail-callout"><p>${esc(record.evidence || '尚未填写判断依据。')}</p></div>`);
      return;
    }
    if (source.page === 'explore' && !source.docId) {
      showDialog(`<h2 id="dialog-title">原始依据：${esc(source.label)}</h2><div class="detail-callout"><p>${esc(record.question || record.revised || record.title)}</p><p>${esc(record.evidence || '来自「文献探索 · 方向导航」的阶段记录。')}</p></div><div class="dialog-actions">${button('go-explore-upload', '回到文献探索上传论文', 'arrow-right', '', true)}</div>`);
      return;
    }
    let raw = '';
    if (source.page === 'reading') {
      const d = state.documents.find(d => d.id === source.docId), s = d && session(d), q = s?.analysis?.questions?.find(q => q.id === source.questionId);
      const section = d?.sections.find(sec => sec.id === source.sectionId);
      const answer = q && s.answers[q.id];
      const note = [...(s?.notes || []), ...(s?.deletedNotes || [])].find(n => n.id === source.noteId);
      raw = `<h3>${esc(d?.title || '原文献')}</h3><p>${esc(section?.title || '')}</p><div class="detail-callout"><p>${esc(note?.quote || q?.anchor.quote || section?.text.slice(0, 500) || '该条记录来自保存的笔记或总结。')}</p></div>${note ? `<h3>保存时的笔记</h3><p>${esc(note.text)}</p>` : ''}${answer?.attempts?.map((a, i) => `<h3>第 ${i + 1} 次作答 · ${dateLabel(a.at, true)}</h3><p>${esc(a.text)}</p><p>${esc(a.feedback?.comment || '')}</p>`).join('') || ''}${q && answer?.hints ? `<h3>使用过的提示</h3>${q.hints.slice(0, answer.hints).map(h => `<p>${esc(h)}</p>`).join('')}` : ''}`;
      if (source.summarySnapshot) raw += `<h3>保存时的阅读小结</h3>${source.summarySnapshot.understanding.map(a => `<p><strong>${esc(a.question)}</strong><br>${esc(a.answer)}</p>`).join('')}<p>待解决：${esc(source.summarySnapshot.unresolved || '未填写')}</p>`;
    } else {
      const e = state.experiments.find(e => e.id === source.expId);
      const v = e?.versions.find(v => v.id === source.versionId), run = e?.runs.find(r => r.id === source.runId) || source.runSnapshot;
      raw = v ? Object.entries(v.form).map(([key, text]) => `<h3>${esc(fieldLabels[key] || key)}</h3><p>${esc(text)}</p>`).join('') : run ? `<h3>执行时的代码</h3><pre class="source-code">${esc(run.code)}</pre><h3>实际输出</h3><pre class="source-code">${esc(run.stdout || '无输出')}\n${esc(run.error || '')}</pre>` : '<p>原始方案的详细上下文可在实验分析中查看。</p>';
    }
    showDialog(`<h2 id="dialog-title">原始依据：${esc(source.label)}</h2>${raw}<div class="dialog-actions">${button('jump-source', '回到对应模块', 'arrow-right', `data-id="${esc(record.id)}"`, true)}</div>`);
  }

  function downloadFile(filename, text, type = 'text/markdown;charset=utf-8') {
    const url = URL.createObjectURL(new Blob([type.includes('json') ? text : '\uFEFF' + text], { type }));
    const link = document.createElement('a');
    link.href = url; link.download = filename; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    toast('文件已生成。');
  }

  async function initializeRunner() {
    if (runnerReady) return runnerReady;
    runnerReady = (async () => {
      const config = await (await fetch('/api/health')).json();
      const runnerTarget = new URL(config.runnerUrl || `http://127.0.0.1:${config.runnerPort}`, location.href);
      runnerOrigin = runnerTarget.origin;
      runnerFrame = document.createElement('iframe');
      runnerFrame.hidden = true;
      runnerFrame.title = 'Python 受限执行环境';
      runnerFrame.setAttribute('sandbox', 'allow-scripts allow-same-origin');
      const ready = new Promise((resolve, reject) => {
        const timeout = setTimeout(() => { window.removeEventListener('message', handler); reject(new Error('无法连接 Python 运行服务，请刷新页面或确认服务已启动。')); }, 6000);
        const handler = event => {
          if (event.origin === runnerOrigin && event.source === runnerFrame.contentWindow && event.data?.channel === 'qiyan-python' && event.data.type === 'ready') {
            clearTimeout(timeout); window.removeEventListener('message', handler); resolve();
          }
        };
        window.addEventListener('message', handler);
        runnerFrame.addEventListener('load', () => runnerFrame.contentWindow.postMessage({ channel: 'qiyan-python', type: 'hello' }, runnerOrigin), { once: true });
      });
      runnerFrame.src = runnerTarget.href;
      document.body.append(runnerFrame);
      await ready;
    })();
    try { await runnerReady; } catch (error) { runnerReady = null; runnerFrame?.remove(); throw error; }
  }

  async function runCode() {
    const e = experimentById();
    if (activeRun) { toast('已有代码正在运行，请先停止。'); return; }
    if (!e.code?.trim()) { toast('请先生成或填写 Python 代码。'); return; }
    e.runtimeError = '';
    const run = { id: uid('run'), expId: e.id, code: e.code, at: now(), status: '连接本地 Python 环境…' };
    activeRun = run; rerender();
    try {
      await initializeRunner();
      if (activeRun !== run) return;
      runnerFrame.contentWindow.postMessage({ channel: 'qiyan-python', type: 'run', runId: run.id, code: run.code }, runnerOrigin);
    } catch (error) { e.runtimeError = error.message; activeRun = null; toast(error.message); rerender(); }
  }

  window.addEventListener('message', event => {
    if (!runnerFrame || event.origin !== runnerOrigin || event.source !== runnerFrame.contentWindow || event.data?.channel !== 'qiyan-python' || event.data.runId !== activeRun?.id) return;
    const message = event.data;
    if (message.type === 'loading' || message.type === 'running') {
      activeRun.status = message.type === 'loading' ? '加载 Python 标准库与运行时…' : '代码执行中，可随时停止。';
      rerender();
    }
    if (message.type === 'done') {
      const run = { ...activeRun, stdout: String(message.stdout || '').slice(0, 20000), stderr: String(message.stderr || '').slice(0, 10000), error: String(message.error || '').slice(0, 10000), elapsed: Number.isFinite(message.elapsed) ? message.elapsed : null };
      const e = state.experiments.find(e => e.id === run.expId);
      activeRun = null;
      if (e) {
        e.runs.push(run);
        if (e.runs.length > 10) e.runs.shift();
        addRecord({
          type: 'code',
          title: `${e.form.title || '代码实验'} · ${run.error ? '运行失败 / 停止' : '运行成功'}`,
          topic: e.form.topic || '未设置主题',
          question: e.codePrompt || '这段小型代码的实际输出是什么？',
          revised: run.error ? '本次未成功完成，需要根据报错检查实现。' : '已获得本次输入与代码下的实际输出；不据此推断科研结论。',
          evidence: (run.error || run.stdout || '执行结束，没有标准输出。').slice(0, 1500),
          unresolved: run.error ? '需要修复代码后重新验证。' : '',
          source: { page: 'experiment', expId: e.id, runId: run.id, runSnapshot: { code: run.code, stdout: run.stdout, error: run.error }, label: `Python 运行快照 ${run.id}` }
        });
      }
      save(); rerender();
      toast(run.error ? '运行已结束，请查看错误信息。' : '执行完成，结果已记录。');
    }
  });

  const explorePasteForm = el('explore-paste-form');
  if (explorePasteForm) {
    explorePasteForm.noValidate = true;
    let pasteErrorEl = el('explore-paste-error');
    if (!pasteErrorEl) {
      pasteErrorEl = document.createElement('p');
      pasteErrorEl.id = 'explore-paste-error';
      pasteErrorEl.className = 'form-inline-error';
      pasteErrorEl.setAttribute('role', 'alert');
      pasteErrorEl.hidden = true;
      const btnRow = explorePasteForm.querySelector('.button-row');
      if (btnRow) btnRow.before(pasteErrorEl);
      else explorePasteForm.append(pasteErrorEl);
    }
    explorePasteForm.addEventListener('submit', event => {
      const titleInput = el('explore-paste-title');
      const textInput = el('explore-paste-text');
      const title = titleInput?.value.trim() || '';
      const text = textInput?.value.trim() || '';
      if (!title) {
        event.preventDefault();
        event.stopImmediatePropagation();
        pasteErrorEl.textContent = '请先填写论文标题，再提交导入。';
        pasteErrorEl.hidden = false;
        toast('请先填写论文标题。');
        titleInput?.focus();
        return;
      }
      if (text.length < 20) {
        event.preventDefault();
        event.stopImmediatePropagation();
        const msg = text.length === 0 ? '请先粘贴论文正文（至少 20 个字符），再提交导入。' : `当前正文仅 ${text.length} 个字符，请至少粘贴 20 个字符的论文正文。`;
        pasteErrorEl.textContent = msg;
        pasteErrorEl.hidden = false;
        toast(msg);
        textInput?.focus();
        return;
      }
      pasteErrorEl.hidden = true;
      pasteErrorEl.textContent = '';
    }, true);
    explorePasteForm.addEventListener('input', () => {
      if (pasteErrorEl && !pasteErrorEl.hidden) { pasteErrorEl.hidden = true; pasteErrorEl.textContent = ''; }
    });
  }

  document.addEventListener('input', event => {
    const target = event.target;
    if (target.dataset.expField) { const e = experimentById(); e.form[target.dataset.expField] = target.value; e.updatedAt = now(); delayedSave(); }
    if (target.dataset.relatedField) { const p = experimentById().related.find(p => p.id === target.dataset.relatedId); if (p) { p[target.dataset.relatedField] = target.value; delayedSave(); } }
    if (target.id === 'reading-note') { session().noteDraft = target.value; delayedSave(); }
    if (target.id === 'reading-answer') { const q = currentQuestion(); if (q) { session().answerDrafts[q.id] = target.value; delayedSave(); } }
    if (target.id === 'reading-unresolved') { const s = session(); s.unresolved = target.value; s.summary = null; s.finished = false; delayedSave(); }
    if (target.id === 'python-editor') { experimentById().code = target.value; delayedSave(); }
    if (target.id === 'code-prompt') { experimentById().codePrompt = target.value; delayedSave(); }
    if (target.id === 'related-query') { experimentById().relatedQuery = target.value; delayedSave(); }
    if (target.id === 'report-editor') { state.report = target.value; delayedSave(); }
    if (target.closest?.('#record-form')) {
      const errEl = el('record-form-error');
      if (errEl && !errEl.hidden) { errEl.hidden = true; errEl.textContent = ''; }
    }
  });

  document.addEventListener('change', event => {
    const target = event.target;
    if (target.id === 'reading-document') { state.activeDocId = target.value; noteSelection = ''; save(); rerender(); }
    if (target.id === 'experiment-select') { state.activeExpId = target.value; save(); rerender(); }
    if (target.id === 'code-task') { experimentById().codeTask = target.value; save(); }
    if (target.id === 'growth-topic') { state.topicFilter = target.value; state.reportStale = true; save(); rerender(); }
    if (target.id === 'version-left' || target.id === 'version-right') { state[target.id === 'version-left' ? 'versionLeft' : 'versionRight'] = target.value; save(); rerender(); }
    if (target.dataset.recordInclude) { const r = state.records.find(r => r.id === target.dataset.recordInclude); if (r) { r.include = target.checked; state.reportStale = true; save(); rerender(); } }
  });

  document.addEventListener('mouseup', () => {
    const selection = window.getSelection();
    const body = el('paper-body');
    if (body && selection?.anchorNode && body.contains(selection.anchorNode) && body.contains(selection.focusNode)) {
      const text = selection.toString().trim().slice(0, 1000);
      if (text) { noteSelection = text; if (el('quote-preview')) el('quote-preview').textContent = `选中：${text}`; }
    }
  });

  document.addEventListener('submit', event => {
    if (event.target.id === 'record-form') {
      event.preventDefault();
      const form = event.target;
      const errEl = el('record-form-error');
      const data = Object.fromEntries(new FormData(form));
      if (!String(data.title || '').trim()) {
        if (errEl) { errEl.textContent = '请先填写「记录标题」，再保存反思记录。'; errEl.hidden = false; errEl.scrollIntoView({ block: 'nearest' }); }
        form.elements.title?.focus();
        return;
      }
      if (![data.question, data.revised, data.initial, data.evidence, data.unresolved].some(s => String(s || '').trim())) {
        if (errEl) { errEl.textContent = '请至少在「最初理解」「关键追问」「修正认识」「判断依据」或「仍未解决的问题」中填写一项内容。'; errEl.hidden = false; errEl.scrollIntoView({ block: 'nearest' }); }
        form.elements.initial?.focus();
        return;
      }
      if (errEl) { errEl.hidden = true; errEl.textContent = ''; }
      const record = state.records.find(r => r.id === form.dataset.recordId);
      if (record) { Object.assign(record, data, { editedAt: now() }); state.reportStale = true; }
      else addRecord({ ...data, type: 'reflection' });
      save(); el('detail-dialog').close(); rerender(); toast('反思记录已保存。');
    }
  });

  document.addEventListener('click', event => {
    const b = event.target.closest('[data-r-action]');
    if (!b || b.disabled) return;
    const { rAction: action, id, value } = b.dataset;
    const d = documentById(), s = session(d), q = currentQuestion(d), e = experimentById();
    switch (action) {
      case 'import-dialog': studio.importForm(); break;
      case 'go-explore-upload':
        if (el('detail-dialog')?.open) el('detail-dialog').close();
        location.hash = '#explore';
        requestAnimationFrame(() => el('explore-upload-panel')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
        break;
      case 'sample-reading': {
        const sample = state.documents.find(doc => doc.kind === 'teaching');
        if (sample) state.activeDocId = sample.id;
        else { const doc = sampleDocument(); state.documents.unshift(doc); state.activeDocId = doc.id; }
        noteSelection = ''; save(); rerender(); break;
      }
      case 'mode': s.mode = value; save(); rerender(); break;
      case 'self-help': s.selfHelp = true; save(); rerender(); break;
      case 'hide-self-help': s.selfHelp = false; save(); rerender(); break;
      case 'self-summary': {
        if (!s.notes.length && !s.unresolved.trim()) { toast('先记录一条笔记或疑问，再整理小结。'); break; }
        s.summary = { kind: 'self', understanding: s.notes.map(n => ({ question: n.sectionTitle, answer: n.text || `原文摘录：${n.quote}`, hintsUsed: 0 })), unresolved: s.unresolved, next: '依据自己的疑问安排后续阅读与实验。' };
        save(); rerender(); break;
      }
      case 'section': case 'anchor': s.sectionId = id; noteSelection = ''; save(); rerender(); break;
      case 'prev-section': case 'next-section': {
        const index = d.sections.findIndex(sec => sec.id === s.sectionId), sec = d.sections[index + (action === 'next-section' ? 1 : -1)];
        if (sec) { s.sectionId = sec.id; noteSelection = ''; save(); rerender(); }
        break;
      }
      case 'question': s.currentQuestion = Number(b.dataset.index); save(); rerender(); break;
      case 'save-note': {
        const kind = el('note-kind').value, text = s.noteDraft.trim();
        if (!text && !noteSelection) { toast('请写下笔记，或选择一段原文。'); break; }
        const section = d.sections.find(sec => sec.id === s.sectionId);
        if (!section) { toast('请先导入正文。'); break; }
        const note = { id: uid('note'), kind, text, quote: noteSelection, sectionId: section.id, sectionTitle: section.title, at: now() };
        s.notes.unshift(note); s.noteDraft = ''; noteSelection = ''; s.summary = null; s.finished = false;
        addRecord({ type: 'reading', title: kind === 'question' ? '阅读中提出的一个问题' : '一条带定位的阅读标注', topic: d.topic || '未设置主题', question: kind === 'question' ? text : '', revised: kind !== 'question' ? text : '', evidence: note.quote ? `原文片段：${note.quote}\n位置：${section.title}` : `用户在 ${section.title} 保存的笔记。`, source: { page: 'reading', docId: d.id, sectionId: section.id, noteId: note.id, label: `${d.title} / ${section.title}` } });
        save(); rerender(); toast('标注已保存，也留下了一条可追溯记录。'); break;
      }
      case 'delete-note': {
        s.deletedNotes ||= [];
        const note = s.notes.find(n => n.id === id);
        if (note) s.deletedNotes.push(note);
        s.notes = s.notes.filter(n => n.id !== id);
        save(); rerender(); toast('笔记已从阅读区移除；已沉淀的成长记录可单独管理。'); break;
      }
      case 'note-anchor': { const note = s.notes.find(n => n.id === id); if (note) { s.sectionId = note.sectionId; noteSelection = note.quote; save(); rerender(); } break; }
      case 'analyze-reading': task('整理阅读问题…', async () => { s.analysis = await requestAI('reading.analyze', { title: d.title, sections: d.sections }); s.currentQuestion = 0; s.answers = {}; s.answerDrafts = {}; s.summary = null; s.finished = false; }); break;
      case 'submit-answer': {
        if (!q) break;
        const text = (s.answerDrafts[q.id] || '').trim();
        if (!text) { toast('请先写下你的理解。'); break; }
        task('整理反馈…', async () => {
          const feedback = await requestAI('reading.feedback', { answer: text, question: q.question, anchor: q.anchor });
          const a = s.answers[q.id] ||= { first: text, current: '', attempts: [], hints: 0 };
          a.first ||= text;
          const previous = a.current; a.current = text; a.feedback = feedback;
          a.attempts.push({ id: uid('answer'), at: now(), text, feedback, anchor: copy(q.anchor) });
          if (previous !== text) addRecord({
            type: 'reading', title: previous ? '追问之后，我修正了理解' : `阅读思考：${q.category}`, topic: d.topic || '未设置主题', initial: a.first, question: q.question, revised: previous ? text : '',
            evidence: `正文位置：${q.anchor.sectionTitle}\n片段：${q.anchor.quote}\n提示已使用 ${a.hints} 级；反馈来源：${ai.sourceLabel(feedback.aiSource)}，需回到原文核对。`, unresolved: s.unresolved,
            source: { page: 'reading', docId: d.id, questionId: q.id, sectionId: q.anchor.sectionId, attemptId: a.attempts.at(-1).id, label: `${d.title} / ${q.category}` }
          });
          s.summary = null;
        }); break;
      }
      case 'hint': {
        if (!q) { toast('请先生成引导问题。'); break; }
        const a = s.answers[q.id] ||= { first: '', current: '', hints: 0, attempts: [] };
        if (a.hints >= 3) { toast('已经展示全部三级提示，也可以主动查看解释。'); break; }
        a.hints++; save(); rerender(); break;
      }
      case 'explain': if (q) { const a = s.answers[q.id] ||= { first: '', current: '', hints: 0, attempts: [] }; a.showExplanation = !a.showExplanation; save(); rerender(); } break;
      case 'summary-reading': {
        if (!s.analysis?.questions || !Object.values(s.answers).some(a => a.current)) { toast('先完成至少一道问题的作答，再汇总阅读。'); break; }
        task('整理阅读小结…', async () => { s.summary = await requestAI('reading.summary', { answers: s.analysis.questions.map(q => ({ question: q.question, answer: s.answers[q.id]?.current || '', hintsUsed: s.answers[q.id]?.hints || 0 })), unresolved: s.unresolved }); }); break;
      }
      case 'finish-reading': {
        if (!s.summary) { toast('阅读内容已更新，请先重新整理阅读小结。'); break; }
        const summarySignature = JSON.stringify(s.summary);
        if (s.completedSignature === summarySignature) { toast('这份阅读总结已经保存，修改作答后可再次汇总。'); break; }
        s.finished = true; s.completedSignature = summarySignature;
        if (d.linkedPaperId) bridge.markRead(d.linkedPaperId);
        addRecord({ type: 'reading', topic: d.topic || '未设置主题', title: `完成阅读：${d.title}`, question: s.summary.understanding.map(a => a.question).join('\n'), revised: s.summary.understanding.map(a => a.answer).join('\n'), evidence: `基于 ${s.summary.understanding.length} 项已保存${s.summary.kind === 'self' ? '笔记' : '作答'}；使用提示 ${Object.values(s.answers).reduce((sum, a) => sum + a.hints, 0)} 级。`, unresolved: s.unresolved, source: { page: 'reading', docId: d.id, sectionId: s.sectionId, summarySnapshot: copy(s.summary), label: `${d.title} / 阅读总结` } });
        save(); rerender(); toast('阅读总结与成长记录已保存。'); break;
      }
      case 'reading-search': bridge.search(s.unresolved || d.topic || d.title); break;
      case 'to-experiment': {
        location.hash = '#experiment'; rerender(); break;
      }
      case 'go-reading': location.hash = '#reading'; break;
      case 'reader-export': {
        const text = `# ${d.title} · 阅读笔记\n\n来源：${d.source}\n\n${s.notes.map(n => `## ${n.sectionTitle}\n\n> ${n.quote}\n\n${n.text}\n`).join('\n')}\n## 引导作答\n\n${s.analysis?.questions?.map(q => `### ${q.question}\n\n原文：${q.anchor.quote}\n\n初始：${s.answers[q.id]?.first || '未作答'}\n\n当前：${s.answers[q.id]?.current || '未作答'}\n\n提示使用：${s.answers[q.id]?.hints || 0}/3`).join('\n\n') || '未生成引导问题。'}\n\n## 未解决的问题\n\n${s.unresolved || '未填写'}\n`;
        downloadFile('启研-阅读笔记.md', text); break;
      }
      case 'new-experiment': case 'demo-experiment': {
        const experiment = action === 'demo-experiment' ? demoExperiment() : newExperiment();
        experiment.form.topic ||= d.topic;
        state.experiments.push(experiment); state.activeExpId = experiment.id; state.exTab = 'design'; save(); rerender(); break;
      }
      case 'exp-tab': state.exTab = value; save(); rerender(); break;
      case 'design-tab': state.exTab = 'design'; save(); rerender(); break;
      case 'save-version': saveVersion(e); rerender(); break;
      case 'evaluate': {
        const version = saveVersion(e, true);
        if (!version) break;
        const inputSignature = signature(e), form = copy(e.form), related = copy(e.related);
        state.exTab = 'evaluation';
        task('整理五维评估…', async () => { e.assessment = { ...await requestAI('experiment.evaluate', { form, related }), at: now(), versionId: version.id, versionNumber: version.number, signature: inputSignature }; }); break;
      }
      case 'use-current-papers': {
        const papers = bridge.getPapers();
        if (!papers.length) { toast('先在文献探索中获取一份清单。'); break; }
        e.related = papers.slice(0, 10).map(p => ({ id: p.id, title: p.title, year: p.year, url: p.url, similarity: '', difference: '' }));
        e.relatedScope = `关联模块一当前清单：${bridge.getSearchDescription()}。仅关联元数据，需自行阅读全文比较。`;
        save(); rerender(); toast('相关文献已关联。'); break;
      }
      case 'search-related': {
        const query = (e.relatedQuery || e.form.topic || '').trim();
        if (!query) { toast('请输入相关工作检索关键词。'); break; }
        task('检索相关工作…', async () => {
          const connection = ai.getConnection?.();
          const searchUrl = `/api/search?${new URLSearchParams({ q: query, mode: 'live', count: '5' })}`;
          const response = await fetch(searchUrl, connection
            ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ connection }), signal: AbortSignal.timeout(55000) }
            : { signal: AbortSignal.timeout(55000) });
          const result = await response.json();
          if (!response.ok) throw new Error(result.error || '检索失败。');
          e.related = result.papers.map(p => ({ id: p.id, title: p.title, year: p.year, url: p.url, similarity: '', difference: '' }));
          e.relatedScope = `${result.provenance?.provider || '公开学术数据库'}${result.provenance?.cached ? '（缓存）' : ''}：${query}；候选 ${result.stats.candidates} 篇，关联 ${result.papers.length} 篇；获取时间 ${dateLabel(result.provenance.fetchedAt, true)}。`;
        }); break;
      }
      case 'remove-related': e.related = e.related.filter(p => p.id !== id); save(); rerender(); break;
      case 'research-from-experiment': bridge.search(e.form.topic || e.form.question); break;
      case 'restore-version': {
        const v = e.versions.find(v => v.id === id);
        if (v) { e.form = { ...copy(v.form), changeReason: `基于 V${v.number} 恢复为草稿，准备重新检查。` }; state.exTab = 'design'; save(); rerender(); toast('已恢复为草稿，历史版本完整保留。'); }
        break;
      }
      case 'export-experiment': downloadFile('启研-实验方案.md', `# ${e.form.title || '实验方案'}\n\n${Object.entries(e.form).map(([key, value]) => `## ${fieldLabels[key] || key}\n\n${value || '未填写'}`).join('\n\n')}\n\n## 评估（${e.assessment ? ai.sourceLabel(e.assessment.aiSource) : '尚未评估'}）\n\n${e.assessment ? e.assessment.dimensions.map(d => `### ${d.dimension}\n\n依据：${d.evidence}\n\n判断：${d.judgment}\n\n不确定性：${d.uncertainty}\n\n建议：${d.suggestion}`).join('\n\n') : '尚未评估'}\n\n## 相关工作范围\n\n${e.relatedScope || '未关联'}\n\n${e.related.map(p => `- [${p.title}](${p.url})`).join('\n')}`); break;
      case 'generate-code': task('准备 Python 代码…', async () => { const result = await requestAI('code.generate', { task: e.codeTask || 'graph', intent: e.codePrompt, form: e.form }); e.code = result.code; e.codeExplanation = result.explanation; e.codeSource = result.aiSource; e.debug = null; }); break;
      case 'run-code': runCode(); break;
      case 'stop-code': if (activeRun) { if (activeRun.status?.startsWith('连接') || !runnerFrame || !runnerOrigin) { activeRun = null; rerender(); toast('已取消运行。'); } else runnerFrame.contentWindow.postMessage({ channel: 'qiyan-python', type: 'stop' }, runnerOrigin); } break;
      case 'debug-code': if (!e.code) toast('请先填写代码。'); else task('分析常见报错…', async () => { e.debug = await requestAI('code.debug', { code: e.code, error: e.runs.at(-1)?.error || '', intent: e.codePrompt }); }); break;
      case 'apply-debug': if (e.debug?.changed) { e.code = e.debug.code; e.debug = null; save(); rerender(); toast('建议代码已应用，点击运行重新验证。'); } break;
      case 'download-code': if (e.code) downloadFile('qiyan-experiment.py', e.code, 'text/x-python;charset=utf-8'); else toast('暂无可下载代码。'); break;
      case 'run-detail': { const run = e.runs.find(r => r.id === id); if (run) showDialog(`<h2 id="dialog-title">运行时的代码与结果</h2><p>${dateLabel(run.at, true)} · 实际浏览器 Python 执行</p><pre class="source-code">${esc(run.code)}</pre><h3>输出</h3><pre class="source-code">${esc(run.stdout || '无输出')}\n${esc(run.error)}</pre>`); break; }
      case 'record-filter': state.recordFilter = value; save(); rerender(); break;
      case 'new-record': recordDialog(); break;
      case 'edit-record': { const record = state.records.find(r => r.id === id); if (record) recordDialog(record); break; }
      case 'source-record': { const record = state.records.find(r => r.id === id); if (record) sourceRecord(record); break; }
      case 'delete-record': { const record = state.records.find(r => r.id === id); if (record) { state.trash.unshift(record); state.records = state.records.filter(r => r.id !== id); state.reportStale = true; save(); rerender(); toast('已移入回收站，可随时恢复。'); } break; }
      case 'trash': showDialog(`<h2 id="dialog-title">成长记录回收站</h2><p>移除的记录不会进入新报告。恢复后可重新选择。</p>${state.trash.map(r => `<div class="trash-row"><span>${esc(r.title)}</span>${button('restore-record', '恢复', 'refresh', `data-id="${esc(r.id)}"`)}</div>`).join('') || '<p>回收站为空。</p>'}`); break;
      case 'restore-record': { const record = state.trash.find(r => r.id === id); if (record) { state.records.unshift(record); state.records.sort((a, b) => b.at.localeCompare(a.at)); state.trash = state.trash.filter(r => r.id !== id); state.reportStale = true; save(); el('detail-dialog').close(); rerender(); toast('记录已恢复。'); } break; }
      case 'jump-source': {
        const source = state.records.find(r => r.id === id)?.source;
        if (!source) break;
        if (source.docId) { state.activeDocId = source.docId; const doc = documentById(), s = session(doc); if (doc && source.sectionId) s.sectionId = source.sectionId; if (doc && source.questionId && s.analysis?.questions) s.currentQuestion = Math.max(0, s.analysis.questions.findIndex(q => q.id === source.questionId)); }
        studio.setLegacy(source.questionId ? 'reading' : '');
        el('detail-dialog').close(); save(); location.hash = `#${source.page || 'reading'}`; rerender(); break;
      }
      case 'generate-report': {
        const topic = state.topicFilter;
        const records = state.records.filter(record => record.include && (topic === '全部主题' || record.topic === topic));
        if (!records.length) {
          toast(state.records.length ? '当前主题下暂无已勾选记录，请先勾选至少一条记录后再生成报告。' : '先完成一次论文阅读或写一条反思后再生成报告。');
          break;
        }
        task('整理反思报告…', async () => {
          const result = await requestAI('growth.report', { records, topic });
          state.report = result.markdown; state.reportSource = result.aiSource; state.reportStale = false; state.reportEditing = false;
        }); break;
      }
      case 'edit-report': state.reportEditing = !state.reportEditing; save(); rerender(); break;
      case 'download-report': if (state.reportStale) toast('记录已修改，请先重新生成报告再下载。'); else downloadFile('启研-科研学习反思报告.md', state.report); break;
      case 'export-workspace': downloadFile('启研-科研资料备份.json', JSON.stringify({ version: '1.1.1', exportedAt: now(), research: state, literature: bridge.getLiteratureState() }, null, 2), 'application/json;charset=utf-8'); break;
    }
  });

  window.addEventListener('beforeunload', save);

  return {
    render,
    uploadPaperFile(file, options = {}) {
      return studio.ingestExternal({ file, topic: options.topic || '', statusEl: options.statusEl || null, navigateTo: '#reading' });
    },
    uploadPaperText(options = {}) {
      return studio.ingestExternal({ title: options.title || '', topic: options.topic || '', text: options.text || '', filename: options.filename || '粘贴正文', statusEl: options.statusEl || null, navigateTo: '#reading' });
    },
    fromDirection(direction, searchContext = null) {
      const topic = String(direction?.label || direction?.interest || direction?.query || bridge.getTopic() || '方向探索').trim().slice(0, 150);
      const question = String(direction?.question || '').trim();
      const query = String(direction?.query || '').trim();
      const interest = String(direction?.interest || '').trim();
      const details = [
        interest && `原始兴趣：${interest}`,
        query && `检索词：${query}`,
        searchContext?.papers?.length ? `已关联本次检索 ${searchContext.papers.length} 篇候选文献` : ''
      ].filter(Boolean).join('；');
      if (question || interest || topic) {
        addRecord({
          type: 'reflection',
          topic,
          title: `方向探索：${(question || topic).slice(0, 120)}`,
          initial: interest || topic,
          question,
          revised: question ? `明确初步研究问题：${question}` : `确定探索方向：${topic}`,
          evidence: details || '来自「文献探索 · 方向导航」阶段记录。',
          unresolved: question || '待结合目标论文原文核对研究空白与实验条件。',
          source: { page: 'explore', label: `方向探索 / ${topic}` }
        });
      }
      location.hash = '#explore';
      requestAnimationFrame(() => el('explore-upload-panel')?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
      toast('已保存到成长档案！请在下方导入该方向的目标论文，开启双语精读与实验分析。');
    },
    openPaper(paper) {
      studio.setLegacy('');
      const existing = state.documents.find(d => d.linkedPaperId === paper.id && (!paper.direction || d.direction?.question === paper.direction.question));
      if (existing) {
        state.activeDocId = existing.id;
      } else {
        const doc = {
          id: uid('document'),
          title: paper.title,
          topic: paper.direction?.label || paper.query || bridge.getTopic() || '',
          source: `${paper.provenance?.provider || '学术数据库'} 元数据 · ${paper.searchMode === 'snapshot' ? '离线示例论文集' : paper.searchMode === 'live' ? '实时检索' : '历史资料'} · ${paper.id} · 尚未导入正文`,
          kind: 'metadata',
          sections: [],
          linkedPaperId: paper.id,
          url: paper.url,
          pdfUrl: paper.pdfUrl || '',
          createdAt: now()
        };
        state.documents.push(doc);
        state.activeDocId = doc.id;
      }
      if (paper.direction) {
        const doc = documentById();
        doc.direction = paper.direction;
        const s = session(doc);
        if (!s.unresolved) s.unresolved = paper.direction.question;
      }
      save();
      if (el('detail-dialog')?.open) el('detail-dialog').close();
      location.hash = '#reading';
      rerender();
    },
    dashboard(target) {
      const currentDoc = documentById();
      const section = document.createElement('section');
      section.className = 'home-history research-dashboard';
      section.innerHTML = `<div class="panel-title-row"><h2>继续你的科研旅程</h2><span>四个模块已开放 · ${esc(ai.currentLabel())}</span></div><div class="research-dashboard-grid"><a href="#reading">${icon('book')}<strong>继续阅读</strong><span>${esc(currentDoc ? currentDoc.title : '导入论文或从文献探索打开')}</span></a><a href="#experiment">${icon('flask')}<strong>读懂论文实验</strong><span>${state.documents.filter(d => d.sections.length).length} 篇材料 · 查看实验解读与原文</span></a><a href="#growth">${icon('sprout')}<strong>回顾成长记录</strong><span>${state.records.length} 条实际记录 · 自己决定报告内容</span></a></div>`;
      target.append(section);
    }
  };
}
