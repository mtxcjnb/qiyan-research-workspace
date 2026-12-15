const VENDORS = [
  {
    id: 'deepseek',
    name: 'DeepSeek',
    fullName: 'DeepSeek · 深度求索',
    badge: '推荐 · 高性价比',
    tagline: '官方最新 DeepSeek V4 系列，默认关闭思考模式，响应快、中文科研理解出色',
    backendProvider: 'deepseek',
    baseURL: 'https://api.deepseek.com',
    defaultModel: 'deepseek-flash',
    models: [
      { id: 'deepseek-flash', label: 'deepseek-flash（推荐 · 高速高性价比）' },
      { id: 'deepseek-v4-pro', label: 'deepseek-v4-pro（旗舰深度能力）' }
    ],
    keyUrl: 'https://platform.deepseek.com/api_keys',
    keyBtnLabel: '前往 DeepSeek 获取 API Key',
    guide: '点击上方链接登录 DeepSeek 开放平台 → 点击「创建 API key」→ 复制生成的密钥（sk- 开头）并粘贴到下方输入框。默认关闭思考模式以加快响应并保证结构化输出稳定。',
    keyPlaceholder: '请粘贴 DeepSeek API Key（通常以 sk- 开头）'
  },
  {
    id: 'qwen',
    name: '通义千问',
    fullName: '通义千问 · 阿里云百炼',
    badge: '阿里云 · 新户有额度',
    tagline: '综合能力均衡，新用户开通百炼通常赠送免费调用额度',
    backendProvider: 'compatible',
    baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'qwen-plus',
    models: [
      { id: 'qwen-plus', label: 'qwen-plus（推荐）' },
      { id: 'qwen-turbo', label: 'qwen-turbo（高速经济）' },
      { id: 'qwen-max', label: 'qwen-max（旗舰能力）' }
    ],
    keyUrl: 'https://bailian.console.aliyun.com/',
    keyBtnLabel: '前往阿里云百炼获取 API Key',
    guide: '点击上方链接登录阿里云百炼控制台 → 进入「API-KEY 管理」→ 点击「创建 API-KEY」→ 立即复制（sk- 开头）并粘贴到下方。',
    keyPlaceholder: '请粘贴阿里云百炼 API Key（通常以 sk- 开头）'
  },
  {
    id: 'zhipu',
    name: '智谱 AI',
    fullName: '智谱 AI · GLM 大模型',
    badge: '含免费快速模型',
    tagline: 'glm-4-flash 免费且响应快，适合新手零门槛体验全流程',
    backendProvider: 'compatible',
    baseURL: 'https://open.bigmodel.cn/api/paas/v4',
    defaultModel: 'glm-4-flash',
    models: [
      { id: 'glm-4-flash', label: 'glm-4-flash（免费推荐）' },
      { id: 'glm-4-air', label: 'glm-4-air（均衡）' },
      { id: 'glm-4-plus', label: 'glm-4-plus（旗舰）' }
    ],
    keyUrl: 'https://open.bigmodel.cn/usercenter/proj-mgmt/apikeys',
    keyBtnLabel: '前往智谱开放平台获取 API Key',
    guide: '点击上方链接登录智谱 AI 开放平台 → 在「API 密钥」页点击「添加新的 API Key」→ 复制完整密钥并粘贴到下方。',
    keyPlaceholder: '请粘贴智谱 AI 的 API Key'
  },
  {
    id: 'kimi',
    name: 'Kimi',
    fullName: 'Kimi · 月之暗面',
    badge: '擅长长文精读',
    tagline: '长文本理解力出色，适合大篇幅论文精读与全文实验拆解',
    backendProvider: 'compatible',
    baseURL: 'https://api.moonshot.cn/v1',
    defaultModel: 'moonshot-v1-32k',
    models: [
      { id: 'moonshot-v1-32k', label: 'moonshot-v1-32k（长文推荐）' },
      { id: 'moonshot-v1-8k', label: 'moonshot-v1-8k（轻量）' }
    ],
    keyUrl: 'https://platform.moonshot.cn/console/api-keys',
    keyBtnLabel: '前往月之暗面获取 API Key',
    guide: '点击上方链接登录月之暗面开放平台 → 在「API Key 管理」页点击「新建」→ 复制密钥（sk- 开头）并粘贴到下方。',
    keyPlaceholder: '请粘贴 Kimi（月之暗面）API Key（以 sk- 开头）'
  }
];

const VENDOR_MAP = Object.fromEntries(VENDORS.map(v => [v.id, v]));
const EXTRA_MODES = {
  compatible: {
    id: 'compatible',
    name: '其他兼容 API',
    fullName: '其他 OpenAI 兼容服务',
    backendProvider: 'compatible',
    defaultModel: '',
    guide: '支持硅基流动（SiliconFlow）、火山方舟、OpenRouter 等任意支持 HTTPS 和 Chat Completions 的 OpenAI 兼容服务。',
    keyPlaceholder: '请粘贴所选服务商的 API Key'
  },
  mock: {
    id: 'mock',
    name: '演示模式',
    fullName: '本地演示模式（无需 Key）',
    backendProvider: 'mock',
    defaultModel: '',
    guide: '不填写 API Key 也可先体验流程，AI 功能将使用本地内置规则与示例模板。',
    keyPlaceholder: ''
  }
};

const ALL_PRESETS = { ...VENDOR_MAP, ...EXTRA_MODES };
const storageKey = 'qiyan-ai-profile-v2';
const legacyStorageKey = 'qiyan-ai-profile-v1';

const APP_MODULES = [
  { href: '#explore', icon: 'compass', title: '文献探索', desc: '多源检索 + AI 中英改写与语义重排' },
  { href: '#reading', icon: 'book', title: '阅读空间', desc: 'PDF 原页对照、双语翻译、图表译注与划词问答' },
  { href: '#experiment', icon: 'flask', title: '实验分析', desc: '8 维原文可核查实验拆解与论文问答' },
  { href: '#rebuttal', icon: 'message', title: 'Rebuttal 实战', desc: '审稿回复策略模板 + ICLR OpenReview 真实逆袭案例' },
  { href: '#growth', icon: 'sprout', title: '成长档案', desc: '沉淀研究轨迹，一键生成 AI 阶段反思报告' }
];

function inferPresetFromSource(source, rememberedPreset, rememberedModel) {
  if (!source || source.isDemo) return 'mock';
  if (source.provider === 'deepseek') return 'deepseek';
  if (rememberedPreset && ALL_PRESETS[rememberedPreset] && ALL_PRESETS[rememberedPreset].backendProvider === source.provider && (!rememberedModel || rememberedModel === source.model)) {
    return rememberedPreset;
  }
  const model = String(source.model || '').toLowerCase();
  if (model.startsWith('qwen')) return 'qwen';
  if (model.startsWith('glm')) return 'zhipu';
  if (model.startsWith('moonshot') || model.startsWith('kimi')) return 'kimi';
  return 'compatible';
}

export function createAISettings({ esc, icon, toast, onChange } = {}) {
  let pending = false;
  let refreshSettings;

  function readProfile() {
    let saved = {};
    try {
      saved = JSON.parse(localStorage.getItem(storageKey)) || JSON.parse(localStorage.getItem(legacyStorageKey)) || {};
    } catch { /* Start with defaults. */ }

    const savedDeepSeek = saved.models?.deepseek || saved.deepseekModel || '';
    const migratedDeepSeek = savedDeepSeek && !['deepseek-chat', 'deepseek-reasoner'].includes(savedDeepSeek)
      ? savedDeepSeek
      : 'deepseek-flash';

    return {
      preset: ALL_PRESETS[saved.preset] ? saved.preset : (saved.provider === 'compatible' ? 'compatible' : 'deepseek'),
      activePreset: ALL_PRESETS[saved.activePreset] ? saved.activePreset : '',
      activeModel: typeof saved.activeModel === 'string' ? saved.activeModel : '',
      models: {
        deepseek: migratedDeepSeek,
        qwen: saved.models?.qwen || 'qwen-plus',
        zhipu: saved.models?.zhipu || 'glm-4-flash',
        kimi: saved.models?.kimi || 'moonshot-v1-32k',
        compatible: saved.models?.compatible || (typeof saved.compatibleModel === 'string' ? saved.compatibleModel : '')
      },
      apiKeys: {
        deepseek: typeof saved.apiKeys?.deepseek === 'string' ? saved.apiKeys.deepseek : '',
        qwen: typeof saved.apiKeys?.qwen === 'string' ? saved.apiKeys.qwen : '',
        zhipu: typeof saved.apiKeys?.zhipu === 'string' ? saved.apiKeys.zhipu : '',
        kimi: typeof saved.apiKeys?.kimi === 'string' ? saved.apiKeys.kimi : '',
        compatible: typeof saved.apiKeys?.compatible === 'string' ? saved.apiKeys.compatible : ''
      },
      autoConnect: saved.autoConnect === true,
      baseURL: typeof saved.baseURL === 'string' ? saved.baseURL : '',
      thinking: saved.thinking === true
    };
  }

  let profile = readProfile();

  function persistProfile() {
    try { localStorage.setItem(storageKey, JSON.stringify(profile)); } catch { /* Settings remain available in memory. */ }
  }

  function buildSavedConnection(presetId) {
    const preset = ALL_PRESETS[presetId];
    if (!preset || preset.id === 'mock') return null;
    const apiKey = String(profile.apiKeys?.[preset.id] || '').trim();
    if (!apiKey) return null;
    const chosenModel = String(profile.models?.[preset.id] || preset.defaultModel || '').trim();
    if (!chosenModel) return null;
    const chosenBase = preset.id === 'compatible' ? String(profile.baseURL || '').trim() : preset.baseURL;
    if (preset.backendProvider === 'compatible' && !chosenBase) return null;
    return {
      provider: preset.backendProvider,
      ...(preset.backendProvider === 'compatible' ? { baseURL: chosenBase } : {}),
      ...(preset.backendProvider === 'deepseek' ? { thinking: Boolean(profile.thinking) } : {}),
      model: chosenModel,
      apiKey
    };
  }

  function activeFromLocalProfile() {
    if (!profile.autoConnect) return { provider: 'mock', isDemo: true };
    const targetPreset = profile.activePreset && profile.activePreset !== 'mock'
      ? profile.activePreset
      : (profile.preset !== 'mock' ? profile.preset : '');
    const connection = buildSavedConnection(targetPreset);
    if (!connection) return { provider: 'mock', isDemo: true };
    const model = profile.activeModel || connection.model;
    return {
      provider: connection.provider,
      model,
      isDemo: false,
      thinking: Boolean(connection.thinking),
      localStored: true
    };
  }

  let active = activeFromLocalProfile();

  function getConnection() {
    if (!active || active.isDemo || active.expired || !active.localStored) return null;
    const targetPreset = profile.activePreset && profile.activePreset !== 'mock'
      ? profile.activePreset
      : inferPresetFromSource(active, profile.activePreset, profile.activeModel);
    const connection = buildSavedConnection(targetPreset);
    if (!connection) return null;
    return {
      ...connection,
      model: active.model || connection.model,
      ...(connection.provider === 'deepseek' ? { thinking: Boolean(profile.thinking) } : {})
    };
  }

  function presetNameFor(source) {
    if (!source || source.isDemo) return '演示模式';
    const id = inferPresetFromSource(source, profile.activePreset, profile.activeModel);
    return ALL_PRESETS[id]?.name || '兼容 API';
  }

  function sourceLabel(source) {
    if (!source || source.isDemo) return '演示模式';
    return `${presetNameFor(source)} · ${source.model}`;
  }

  const currentLabel = () => (active.expired ? '模型连接已失效' : sourceLabel(active));
  const isDemo = () => active.isDemo;

  function updateHeader() {
    const status = document.getElementById('api-current');
    if (!status) return;
    const label = active.expired ? 'API · 需重连' : isDemo() ? '配置 API' : `已接入 · ${presetNameFor(active)}`;
    status.textContent = label;
    status.closest('a')?.setAttribute('title', `模型 API 配置：${currentLabel()}`);
  }

  function notifyChange() {
    updateHeader();
    refreshSettings?.();
    onChange?.();
  }

  async function post(path, payload, timeout) {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeout)
    });
    const body = await response.json();
    if (!response.ok) throw Object.assign(new Error(body.error || '模型请求未成功。'), { status: response.status });
    return body;
  }

  async function sync() {
    const localActive = activeFromLocalProfile();
    if (!localActive.isDemo) {
      const changed = active.provider !== localActive.provider || active.model !== localActive.model || Boolean(active.isDemo) !== Boolean(localActive.isDemo) || Boolean(active.expired);
      active = { ...localActive, localAvailable: Boolean(active.localAvailable) };
      try {
        const response = await fetch('/api/ai/session', { cache: 'no-store', signal: AbortSignal.timeout(5000) });
        if (response.ok && !pending) {
          const next = await response.json();
          if (Boolean(next.localAvailable) !== Boolean(active.localAvailable)) {
            active = { ...active, localAvailable: Boolean(next.localAvailable) };
          }
        }
      } catch { /* Browser-local API key works independently of server session state. */ }
      notifyChange();
      return changed;
    }

    const response = await fetch('/api/ai/session', { cache: 'no-store', signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error('无法读取模型连接状态。');
    const next = await response.json();
    if (pending) return false;
    const changed = active.provider !== next.provider || active.model !== next.model || active.expired !== next.expired || Boolean(active.isDemo) !== Boolean(next.isDemo);
    active = next;
    if (changed && !isDemo()) {
      const inferred = inferPresetFromSource(active, profile.activePreset, profile.activeModel);
      profile.preset = inferred;
      profile.activePreset = inferred;
      profile.activeModel = active.model;
      profile.models[inferred] = active.model;
    }
    notifyChange();
    return changed;
  }

  async function run(action, data) {
    const execute = async () => {
      const { provider, model } = active;
      const connection = getConnection();
      const body = await post('/api/ai', { action, data, provider, model, ...(connection ? { connection } : {}) }, 62000);
      if (body.provider !== provider || body.model !== model || body.isDemo !== (provider === 'mock') || !body.result) {
        throw new Error('模型响应来源与当前配置不一致。');
      }
      return { ...body.result, aiSource: { provider: body.provider, model: body.model, isDemo: body.isDemo } };
    };
    try {
      return await execute();
    } catch (error) {
      if (error.status === 409) {
        await sync();
        if (getConnection()) return await execute();
        if (active.expired) throw new Error('模型连接已失效，请到科研工作台重新启用已保存的 API Key，或切回演示模式。');
      }
      throw error;
    }
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', event => {
      if (event.key !== storageKey) return;
      profile = readProfile();
      active = { ...activeFromLocalProfile(), localAvailable: Boolean(active.localAvailable) };
      notifyChange();
    });
  }

  function render(target) {
    target.classList.add('research-view');
    const vendorCardsHtml = VENDORS.map(v => `
      <div class="vendor-card" data-vendor-card="${esc(v.id)}">
        <label class="vendor-select-area">
          <input type="radio" name="preset" value="${esc(v.id)}" ${profile.preset === v.id ? 'checked' : ''}>
          <div class="vendor-card-top">
            <span class="vendor-radio-dot" aria-hidden="true"></span>
            <strong>${esc(v.fullName)}</strong>
            <span class="vendor-badge">${esc(v.badge)}</span>
          </div>
          <p class="vendor-tagline">${esc(v.tagline)}</p>
          <div class="vendor-meta">默认模型：<code>${esc(v.defaultModel)}</code></div>
        </label>
        <div class="vendor-card-foot">
          <a class="vendor-link" href="${esc(v.keyUrl)}" target="_blank" rel="noopener noreferrer" data-jump-vendor="${esc(v.id)}">${esc(v.keyBtnLabel)} ${icon('external')}</a>
        </div>
      </div>`).join('');

    const moduleCardsHtml = APP_MODULES.map(m => `
      <a class="launch-card" href="${esc(m.href)}">
        <span class="launch-icon">${icon(m.icon)}</span>
        <div>
          <strong>${esc(m.title)}</strong>
          <small>${esc(m.desc)}</small>
        </div>
        <span class="launch-arrow" aria-hidden="true">${icon('arrow-right')}</span>
      </a>`).join('');

    target.innerHTML = `
      <div class="research-page-head api-workbench-head">
        <div>
          <div class="eyebrow">RESEARCH WORKBENCH · AI API CONFIGURATION</div>
          <h1>科研工作台 · 一键配置大模型 API</h1>
          <p>选择国内常用 AI 厂商获取 API Key，粘贴到下方并启用。<strong>配置完成后，文献探索、论文精读、实验分析与成长档案将自动接入你的模型，整个应用即可直接使用。</strong></p>
        </div>
        <div class="api-hero-status" id="api-hero-status"></div>
      </div>

      <div class="api-layout">
        <div class="api-main-col">
          <form id="api-form" autocomplete="off">
            <section class="panel api-step-panel">
              <div class="step-header">
                <span class="step-pill">第 1 步</span>
                <div>
                  <h2>选择国内常用 AI 厂商，点击链接直达官网获取 API Key</h2>
                  <p>点击卡片选中厂商，接口地址与推荐模型会自动填好；点下方链接可直接跳转到官网创建 API Key。</p>
                </div>
              </div>
              <fieldset class="vendor-fieldset">
                <legend class="sr-only">选择 AI 服务商</legend>
                <div class="vendor-grid">${vendorCardsHtml}</div>
                <div class="vendor-extra-row">
                  <label class="vendor-extra-card" data-vendor-card="compatible">
                    <input type="radio" name="preset" value="compatible" ${profile.preset === 'compatible' ? 'checked' : ''}>
                    <span class="vendor-radio-dot" aria-hidden="true"></span>
                    <div>
                      <strong>其他 OpenAI 兼容 API</strong>
                      <small>支持硅基流动、火山方舟、OpenRouter 等自定义 HTTPS 地址</small>
                    </div>
                  </label>
                  <label class="vendor-extra-card" data-vendor-card="mock">
                    <input type="radio" name="preset" value="mock" ${profile.preset === 'mock' ? 'checked' : ''}>
                    <span class="vendor-radio-dot" aria-hidden="true"></span>
                    <div>
                      <strong>暂不配置 · 本地演示模式</strong>
                      <small>无需 API Key，使用内置本地规则快速体验基础流程</small>
                    </div>
                  </label>
                </div>
              </fieldset>
            </section>

            <section class="panel api-step-panel api-config">
              <div class="step-header">
                <span class="step-pill">第 2 步</span>
                <div class="step-header-grow">
                  <h2 id="api-step2-title">粘贴 API Key 并启用</h2>
                  <p id="api-step2-guide"></p>
                </div>
                <a id="api-inline-key-link" class="outline-button api-inline-link" href="#" target="_blank" rel="noopener noreferrer" hidden>去官网获取 Key ${icon('external')}</a>
              </div>

              <fieldset id="api-credentials" hidden>
                <legend class="sr-only">填写 API Key 与模型参数</legend>
                <div class="research-field api-key-field">
                  <label for="api-key">API Key（复制官网密钥后粘贴到此处，将自动保存在当前浏览器）</label>
                  <div class="api-key-row">
                    <input id="api-key" type="password" maxlength="1024" autocomplete="new-password" spellcheck="false" placeholder="粘贴你自己的 API Key" aria-describedby="api-key-hint">
                    <button type="button" class="outline-button" id="api-key-toggle" aria-pressed="false">显示</button>
                    <button type="button" class="outline-button" id="api-key-clear" hidden>清除</button>
                  </div>
                  <small id="api-key-hint"></small>
                </div>

                <div class="research-field">
                  <label for="api-model">使用模型</label>
                  <div id="api-model-chips" class="model-chips" hidden></div>
                  <input id="api-model" type="text" maxlength="160" spellcheck="false" placeholder="例如：deepseek-flash" aria-describedby="api-model-hint">
                  <small id="api-model-hint"></small>
                </div>

                <div class="research-field api-thinking-field" id="api-thinking-wrap" hidden>
                  <label class="api-thinking-toggle" for="api-thinking">
                    <input id="api-thinking" type="checkbox" ${profile.thinking ? 'checked' : ''}>
                    <span>开启深度思考模式（Thinking Mode）</span>
                    <em id="api-thinking-badge">${profile.thinking ? '已开启' : '默认关闭'}</em>
                  </label>
                  <small>DeepSeek 官方模型默认开启思考模式；启研默认向接口传递 <code>thinking: {"type":"disabled"}</code> 以加快翻译/精读响应并保持 JSON 稳定，如需深度推理可手动勾选开启。</small>
                </div>

                <div class="research-field" id="api-base-wrap">
                  <label for="api-base">API 接口地址（Base URL）</label>
                  <input id="api-base" type="url" maxlength="500" placeholder="https://api.example.com/v1" spellcheck="false" aria-describedby="api-base-hint">
                  <small id="api-base-hint"></small>
                </div>
              </fieldset>

              <div class="button-row api-actions">
                <button type="submit" class="primary-button" id="api-submit">${icon('check')}<span></span></button>
                <button type="button" class="outline-button" id="api-disconnect">断开并切回演示</button>
              </div>
              <p id="api-message" class="api-message" aria-live="polite" hidden></p>
            </section>
          </form>

          <section class="panel api-launch-panel" id="api-launch-panel">
            <div class="step-header">
              <span class="step-pill">第 3 步</span>
              <div>
                <h2 id="api-launch-title">配置完成，直接开始使用启研</h2>
                <p id="api-launch-desc">启用 API 后，以下四个模块会自动使用你配置的大模型，无需再次填写。</p>
              </div>
            </div>
            <div class="launch-grid">${moduleCardsHtml}</div>
          </section>
        </div>

        <aside class="api-aside">
          <section class="panel api-state" id="api-state-card">
            <div class="eyebrow">当前连接状态</div>
            <h2 id="api-active-label"></h2>
            <p id="api-active-detail"></p>
            <div class="api-state-actions" id="api-state-actions" hidden>
              <a class="primary-button" href="#explore">开始探索文献 ${icon('arrow-right')}</a>
            </div>
          </section>

          <section class="panel api-help">
            <h2>${icon('info')}使用与安全须知</h2>
            <ul>
              <li><strong>一次配置，全站通用：</strong>启用后，文献探索的 AI 语义检索优化、选题引导、论文精读、实验分析与成长反思都会自动使用当前模型。</li>
              <li><strong>纯本地存储，不留存服务器：</strong>你的 API Key、上传的论文原件与所有研究记录均仅保存在当前浏览器的本地存储（localStorage / IndexedDB），<strong>不会保存在 Render 或应用服务器上</strong>；发起 AI 请求时仅通过 HTTPS 临时转发给所选模型服务商，服务休眠或重启也不影响复用。如在公共电脑使用，可点击输入框右侧「清除」删除本地密钥。</li>
              <li><strong>费用与隐私透明：</strong>点击「测试连接并启用」仅发送一条极短校验请求；启用后仅在你主动触发 AI 功能时向所选厂商发起请求。</li>
              <li><strong>不编造学术文献：</strong>文献底层来自 OpenAlex 与 arXiv 公开数据库，大模型仅辅助检索改写、重排与精读分析。</li>
            </ul>
          </section>
        </aside>
      </div>`;

    const find = selector => target.querySelector(selector);
    const form = find('#api-form');
    const base = find('#api-base');
    const baseWrap = find('#api-base-wrap');
    const model = find('#api-model');
    const modelChips = find('#api-model-chips');
    const thinkingWrap = find('#api-thinking-wrap');
    const thinkingInput = find('#api-thinking');
    const thinkingBadge = find('#api-thinking-badge');
    const key = find('#api-key');
    const keyToggle = find('#api-key-toggle');
    const keyClear = find('#api-key-clear');
    const keyHint = find('#api-key-hint');
    const submit = find('#api-submit');
    const disconnect = find('#api-disconnect');
    const message = find('#api-message');
    const inlineKeyLink = find('#api-inline-key-link');

    const hideKey = () => {
      key.type = 'password';
      keyToggle.textContent = '显示';
      keyToggle.setAttribute('aria-pressed', 'false');
    };
    const showMessage = (text, kind = '') => {
      message.textContent = text;
      message.dataset.kind = kind;
      message.hidden = !text;
    };
    const remember = () => persistProfile();
    const loadKeyForPreset = () => {
      const preset = currentPreset();
      key.value = preset.id === 'mock' ? '' : (profile.apiKeys[preset.id] || '');
    };

    const currentPreset = () => ALL_PRESETS[profile.preset] || VENDOR_MAP.deepseek;

    function updateStatus() {
      const ready = !isDemo() && !active.expired;
      const activePresetId = inferPresetFromSource(active, profile.activePreset, profile.activeModel);

      find('#api-active-label').textContent = currentLabel();
      find('#api-active-detail').textContent = active.expired
        ? '上一次连接已失效，请在左侧重新粘贴 API Key 并点击「测试连接并启用」。'
        : isDemo()
          ? '当前未配置真实 API Key，应用运行在内置本地演示模式。按左侧 2 步完成配置即可解锁全功能大模型能力。'
          : `已成功接入 ${ALL_PRESETS[activePresetId]?.fullName || presetNameFor(active)}，整个启研应用现在都可以直接使用。`;

      find('#api-state-card').classList.toggle('is-connected', ready);
      find('#api-state-actions').hidden = !ready;
      disconnect.hidden = isDemo() && !active.expired;

      const heroStatus = find('#api-hero-status');
      if (ready) {
        heroStatus.innerHTML = `<span class="hero-status-pill is-ready"><span class="status-dot"></span>已就绪 · ${esc(currentLabel())}</span><a class="primary-button" href="#explore">立即开始使用 ${icon('arrow-right')}</a>`;
      } else if (active.expired) {
        heroStatus.innerHTML = `<span class="hero-status-pill is-warn"><span class="status-dot"></span>连接已失效 · 请重新粘贴 Key</span>`;
      } else {
        heroStatus.innerHTML = `<span class="hero-status-pill"><span class="status-dot"></span>当前：演示模式（待配置 API Key）</span>`;
      }

      const launchPanel = find('#api-launch-panel');
      launchPanel.classList.toggle('is-ready', ready);
      find('#api-launch-title').textContent = ready
        ? `已接入 ${currentLabel()}，整个应用现在可直接使用`
        : '配置完成后，直接开始使用启研全模块';
      find('#api-launch-desc').textContent = ready
        ? '点击下方任意模块立即体验由大模型驱动的科研工作流：'
        : '也可以先点下方入口以演示模式预览，随时回到工作台粘贴 API Key 升级为真实大模型。';

      updateHeader();
    }

    function renderModelChips(preset) {
      if (!preset.models?.length) {
        modelChips.hidden = true;
        modelChips.replaceChildren();
        return;
      }
      modelChips.hidden = false;
      const activeVal = profile.models[preset.id] || preset.defaultModel;
      modelChips.innerHTML = preset.models.map(m =>
        `<button type="button" class="model-chip ${activeVal === m.id ? 'active' : ''}" data-pick-model="${esc(m.id)}">${esc(m.label)}</button>`
      ).join('');
    }

    function updateFields() {
      const preset = currentPreset();
      const isMock = preset.id === 'mock';
      const isCustom = preset.id === 'compatible';
      const isKnownVendor = Boolean(VENDOR_MAP[preset.id]);

      target.querySelectorAll('[data-vendor-card]').forEach(card => {
        const selected = card.dataset.vendorCard === preset.id;
        card.classList.toggle('is-selected', selected);
        const radio = card.querySelector('input[type="radio"]');
        if (radio) radio.checked = selected;
      });

      find('#api-step2-title').textContent = isMock
        ? '确认切回本地演示模式'
        : isCustom
          ? '填写兼容接口地址与 API Key'
          : `粘贴 ${preset.name} 的 API Key 并启用`;
      find('#api-step2-guide').textContent = preset.guide;

      if (isKnownVendor && preset.keyUrl) {
        inlineKeyLink.href = preset.keyUrl;
        inlineKeyLink.hidden = false;
      } else {
        inlineKeyLink.hidden = true;
      }

      const credentials = find('#api-credentials');
      credentials.hidden = isMock;
      credentials.disabled = isMock || pending;

      base.readOnly = isKnownVendor;
      base.required = isCustom;
      base.value = isKnownVendor ? preset.baseURL : profile.baseURL;
      baseWrap.classList.toggle('is-preset-url', isKnownVendor);
      find('#api-base-hint').textContent = isKnownVendor
        ? `已自动填充 ${preset.name} 官方 OpenAI 兼容地址，无需手动修改。`
        : '请输入公网 HTTPS Base URL 或完整的 /chat/completions 地址（例如 https://api.siliconflow.cn/v1）。';

      const activePresetId = !isDemo() && !active.expired ? inferPresetFromSource(active, profile.activePreset, profile.activeModel) : '';
      const hasSavedKey = !isMock && Boolean(profile.apiKeys[preset.id]);
      const canReuseSession = !isMock && preset.id === activePresetId;
      model.required = !isMock;
      key.required = !isMock && !canReuseSession;
      model.value = isMock ? '' : (profile.models[preset.id] ?? preset.defaultModel ?? '');
      model.placeholder = isKnownVendor ? `例如：${preset.defaultModel}` : '输入服务商提供的模型 ID（如 deepseek-ai/DeepSeek-V3）';
      find('#api-model-hint').textContent = isKnownVendor
        ? '已预填推荐模型，点击上方快捷标签可切换，也可手动输入该厂商支持的其他模型 ID。'
        : '请填写该服务商支持的模型 ID。';
      renderModelChips(preset);

      const showThinking = preset.id === 'deepseek';
      thinkingWrap.hidden = !showThinking;
      thinkingInput.checked = Boolean(profile.thinking);
      thinkingBadge.textContent = profile.thinking ? '已开启' : '默认关闭';

      key.placeholder = canReuseSession
        ? `${preset.name} 连接已启用；可直接切换模型，或粘贴新的 API Key 替换`
        : (preset.keyPlaceholder || '粘贴你自己的 API Key');
      keyClear.hidden = isMock || (!hasSavedKey && !key.value.trim());
      keyHint.textContent = isMock
        ? ''
        : hasSavedKey
          ? `已在此浏览器保存 ${preset.name} 的 API Key，下次打开会自动复用；如需删除请点「清除」。`
          : '启用成功后，API Key 将保存在当前浏览器，退出或刷新页面后自动复用。';

      find('.vendor-fieldset').disabled = pending;
      submit.disabled = disconnect.disabled = pending;
      submit.querySelector('span').textContent = pending
        ? '正在测试连接…'
        : isMock
          ? '启用本地演示模式'
          : `测试 ${preset.name} 连接并启用`;
    }

    async function switchToMock() {
      if (pending) return;
      pending = true;
      updateFields();
      try {
        try { await post('/api/ai/disconnect', {}, 10000); } catch { /* Local disconnect still succeeds even if server is unreachable. */ }
        active = { provider: 'mock', isDemo: true, localAvailable: Boolean(active.localAvailable) };
        profile.preset = 'mock';
        profile.activePreset = '';
        profile.activeModel = '';
        profile.autoConnect = false;
        key.value = '';
        hideKey();
        remember();
        notifyChange();
        showMessage('已切回本地演示模式。浏览器中已保存的 API Key 仍保留，切换到对应厂商即可一键重新启用。', 'success');
      } catch (error) {
        showMessage(error.message || '断开连接失败，请重试。', 'error');
      } finally {
        pending = false;
        if (form.isConnected) updateFields();
        else refreshSettings?.();
      }
    }

    form.addEventListener('change', event => {
      if (event.target.name !== 'preset') return;
      profile.preset = event.target.value;
      loadKeyForPreset();
      hideKey();
      showMessage('');
      updateFields();
      if (profile.preset !== 'mock' && !key.value) key.focus({ preventScroll: true });
    });

    // Clicking a vendor's official link also selects that vendor so returning to paste is instant.
    form.addEventListener('click', event => {
      const jump = event.target.closest('[data-jump-vendor]');
      if (jump) {
        const id = jump.dataset.jumpVendor;
        if (ALL_PRESETS[id] && profile.preset !== id) {
          profile.preset = id;
          loadKeyForPreset();
          hideKey();
          showMessage('');
          updateFields();
        }
        return;
      }
      const chip = event.target.closest('[data-pick-model]');
      if (chip) {
        const id = chip.dataset.pickModel;
        profile.models[profile.preset] = id;
        model.value = id;
        renderModelChips(currentPreset());
      }
    });

    base.addEventListener('input', () => {
      if (profile.preset === 'compatible') profile.baseURL = base.value;
    });
    thinkingInput.addEventListener('change', () => {
      profile.thinking = thinkingInput.checked;
      thinkingBadge.textContent = profile.thinking ? '已开启' : '默认关闭';
      remember();
    });
    model.addEventListener('input', () => {
      if (profile.preset !== 'mock') {
        profile.models[profile.preset] = model.value;
        renderModelChips(currentPreset());
      }
    });
    key.addEventListener('input', () => {
      const preset = currentPreset();
      keyClear.hidden = preset.id === 'mock' || (!profile.apiKeys[preset.id] && !key.value.trim());
    });
    keyToggle.addEventListener('click', () => {
      if (key.type === 'text') hideKey();
      else {
        key.type = 'text';
        keyToggle.textContent = '隐藏';
        keyToggle.setAttribute('aria-pressed', 'true');
      }
    });
    keyClear.addEventListener('click', () => {
      const preset = currentPreset();
      if (preset.id === 'mock') return;
      const wasActive = !isDemo() && active.localStored && inferPresetFromSource(active, profile.activePreset, profile.activeModel) === preset.id;
      profile.apiKeys[preset.id] = '';
      if (profile.activePreset === preset.id || wasActive) {
        profile.autoConnect = false;
        profile.activePreset = '';
        profile.activeModel = '';
      }
      if (wasActive) {
        active = { provider: 'mock', isDemo: true, localAvailable: Boolean(active.localAvailable) };
      }
      key.value = '';
      hideKey();
      remember();
      notifyChange();
      showMessage(
        wasActive
          ? `已清除浏览器中保存的 ${preset.name} 密钥，并切回本地演示模式。`
          : `已从当前浏览器清除 ${preset.name} 的保存密钥。`,
        'success'
      );
      key.focus();
    });
    disconnect.addEventListener('click', switchToMock);

    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (pending) return;
      const preset = currentPreset();
      if (preset.id === 'mock') {
        switchToMock();
        return;
      }
      const chosenModel = model.value.trim();
      const chosenBase = preset.id === 'compatible' ? base.value.trim() : preset.baseURL;
      const enteredKey = key.value.trim();
      const effectiveKey = enteredKey || String(profile.apiKeys[preset.id] || '').trim();
      const connection = {
        provider: preset.backendProvider,
        ...(preset.backendProvider === 'compatible' ? { baseURL: chosenBase } : {}),
        ...(preset.backendProvider === 'deepseek' ? { thinking: Boolean(profile.thinking) } : {}),
        model: chosenModel,
        ...(effectiveKey ? { apiKey: effectiveKey } : {})
      };
      if (!effectiveKey) {
        showMessage(`请先将 ${preset.name} 的 API Key 粘贴到上方输入框。`, 'error');
        key.focus();
        return;
      }
      pending = true;
      hideKey();
      updateFields();
      showMessage(`正在测试连接 ${preset.name}（${chosenModel}），请稍候…`);
      try {
        const result = await post('/api/ai/test', { connection, stateless: true }, 20000);
        if (result.provider !== connection.provider || result.isDemo !== false || result.model !== connection.model) {
          throw new Error('服务连接未通过验证。');
        }
        active = { ...result, localStored: true, localAvailable: Boolean(active.localAvailable) };
        profile.activePreset = preset.id;
        profile.activeModel = connection.model;
        profile.models[preset.id] = connection.model;
        profile.apiKeys[preset.id] = effectiveKey;
        if (preset.id === 'compatible') profile.baseURL = chosenBase;
        profile.autoConnect = true;
        remember();
        key.value = profile.apiKeys[preset.id] || '';
        notifyChange();
        showMessage(`配置成功！已接入 ${preset.name}（${connection.model}），API Key 仅保存在当前浏览器本地，不会存储在服务器上。`, 'success');
        toast(`已接入 ${preset.name}（${connection.model}）`);
        if (form.isConnected) {
          find('#api-launch-panel')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      } catch (error) {
        const detail = error.name === 'TimeoutError' ? '连接测试超时，请检查网络后重试。' : error.message;
        showMessage(`${detail} 当前生效的设置保持不变。`, 'error');
        if (!form.isConnected) toast(detail);
      } finally {
        pending = false;
        if (form.isConnected) updateFields();
        else refreshSettings?.();
      }
    });

    refreshSettings = () => {
      if (!form.isConnected) return;
      if (!key.value.trim()) loadKeyForPreset();
      updateStatus();
      updateFields();
    };
    loadKeyForPreset();
    updateFields();
    updateStatus();
  }

  async function useLocal() {
    active = await post('/api/ai/test', { connection: { provider: 'local' } }, 22000);
    const inferred = inferPresetFromSource(active, profile.activePreset, profile.activeModel);
    profile.preset = inferred;
    profile.activePreset = inferred;
    profile.activeModel = active.model;
    profile.models[inferred] = active.model;
    notifyChange();
  }

  return { render, run, sync, useLocal, getConnection, localAvailable: () => Boolean(active.localAvailable), updateHeader, isDemo, currentLabel, sourceLabel, isExpired: () => Boolean(active.expired) };
}
