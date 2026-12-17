const LEGACY_VENDOR_URLS = {
  qwen: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  zhipu: 'https://open.bigmodel.cn/api/paas/v4',
  kimi: 'https://api.moonshot.cn/v1'
};

const VENDORS = [
  {
    id: 'deepseek',
    name: 'DeepSeek',
    fullName: 'DeepSeek 官方接口',
    badge: '默认推荐',
    tagline: '直连 api.deepseek.com，默认关闭思考模式以保持翻译与结构化输出稳定。',
    backendProvider: 'deepseek',
    baseURL: 'https://api.deepseek.com',
    defaultModel: 'deepseek-flash',
    models: [
      { id: 'deepseek-flash', label: 'deepseek-flash' },
      { id: 'deepseek-v4-pro', label: 'deepseek-v4-pro' },
      { id: 'deepseek-chat', label: 'deepseek-chat' }
    ],
    keyUrl: 'https://platform.deepseek.com/api_keys',
    keyBtnLabel: '前往 DeepSeek 获取 Key',
    guide: '在 DeepSeek 开放平台创建 API Key 并粘贴到下方。接口地址已预填，模型 ID 可直接点选或手填。',
    keyPlaceholder: 'sk-...'
  },
  {
    id: 'compatible',
    name: 'OpenAI 兼容接口',
    fullName: 'OpenAI 兼容接口（自配）',
    badge: '通用接入',
    tagline: '手动填写任意 OpenAI Chat Completions 兼容服务的 Base URL、Key 和模型 ID。',
    backendProvider: 'compatible',
    baseURL: '',
    defaultModel: '',
    models: [],
    keyUrl: '',
    keyBtnLabel: '',
    guide: '填写服务商提供的 Base URL（如 https://api.openai.com/v1 或中转 / 本地 Ollama 地址）、API Key 与模型 ID。本机运行时支持代理与自定义端口。',
    keyPlaceholder: '粘贴服务商提供的 API Key'
  }
];

const VENDOR_MAP = Object.fromEntries(VENDORS.map(v => [v.id, v]));
const EXTRA_MODES = {
  mock: {
    id: 'mock',
    name: '演示模式',
    fullName: '本地演示模式',
    backendProvider: 'mock',
    defaultModel: '',
    guide: '不填写 API Key，使用本地内置规则运行基础流程。',
    keyPlaceholder: ''
  }
};

const ALL_PRESETS = { ...VENDOR_MAP, ...EXTRA_MODES };
const storageKey = 'qiyan-ai-profile-v2';
const legacyStorageKey = 'qiyan-ai-profile-v1';

const APP_MODULES = [
  { href: '#explore', icon: 'compass', title: '文献探索', desc: '多源文献检索与学科全景图' },
  { href: '#reading', icon: 'book', title: '阅读空间', desc: 'PDF 原页对照、正文与图注翻译、全文问答' },
  { href: '#experiment', icon: 'flask', title: '实验分析', desc: '按 8 个维度提炼带原文定位的实验要点' },
  { href: '#rebuttal', icon: 'message', title: 'Rebuttal 实战', desc: '审稿回复策略、模板与 ICLR 公开案例' },
  { href: '#growth', icon: 'sprout', title: '成长档案', desc: '记录阅读与实验变化并导出阶段总结' }
];

function inferPresetFromSource(source, rememberedPreset) {
  if (!source || source.isDemo) return 'mock';
  if (source.provider === 'deepseek') return 'deepseek';
  if (rememberedPreset && ALL_PRESETS[rememberedPreset] && ALL_PRESETS[rememberedPreset].backendProvider === source.provider) {
    return rememberedPreset;
  }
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

    const legacyPreset = ['qwen', 'zhipu', 'kimi'].includes(saved.preset) ? saved.preset : '';
    const legacyActive = ['qwen', 'zhipu', 'kimi'].includes(saved.activePreset) ? saved.activePreset : '';
    const migratedFrom = legacyActive || legacyPreset;

    const savedDeepSeek = saved.models?.deepseek || saved.deepseekModel || '';
    const migratedDeepSeek = savedDeepSeek && !['deepseek-reasoner'].includes(savedDeepSeek)
      ? savedDeepSeek
      : 'deepseek-flash';

    const compatibleKey = typeof saved.apiKeys?.compatible === 'string' && saved.apiKeys.compatible
      ? saved.apiKeys.compatible
      : (migratedFrom && typeof saved.apiKeys?.[migratedFrom] === 'string' ? saved.apiKeys[migratedFrom] : '');
    const compatibleModel = saved.models?.compatible || saved.compatibleModel
      || (migratedFrom ? saved.models?.[migratedFrom] || '' : '');
    const compatibleBase = typeof saved.baseURL === 'string' && saved.baseURL
      ? saved.baseURL
      : (migratedFrom ? LEGACY_VENDOR_URLS[migratedFrom] || '' : '');

    return {
      preset: ALL_PRESETS[saved.preset] ? saved.preset : (legacyPreset || saved.provider === 'compatible' ? 'compatible' : 'deepseek'),
      activePreset: ALL_PRESETS[saved.activePreset] ? saved.activePreset : (legacyActive ? 'compatible' : ''),
      activeModel: typeof saved.activeModel === 'string' ? saved.activeModel : '',
      models: {
        deepseek: migratedDeepSeek,
        compatible: compatibleModel
      },
      apiKeys: {
        deepseek: typeof saved.apiKeys?.deepseek === 'string' ? saved.apiKeys.deepseek : '',
        compatible: compatibleKey
      },
      autoConnect: saved.autoConnect === true,
      baseURL: compatibleBase,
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
      : inferPresetFromSource(active, profile.activePreset);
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
    const id = inferPresetFromSource(source, profile.activePreset);
    return ALL_PRESETS[id]?.name || '兼容接口';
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
    const label = active.expired ? 'API · 需重连' : isDemo() ? '配置 API' : `已连接 · ${presetNameFor(active)}`;
    status.textContent = label;
    status.closest('a')?.setAttribute('title', `模型 API 设置：${currentLabel()}`);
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
      const inferred = inferPresetFromSource(active, profile.activePreset);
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
        if (active.expired) throw new Error('模型连接已失效，请重新启用已保存的 API Key，或切回演示模式。');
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
          <div class="vendor-meta">${v.defaultModel ? `默认模型：<code>${esc(v.defaultModel)}</code>` : '支持自定义 Base URL、Key 与模型 ID'}</div>
        </label>
        ${v.keyUrl ? `<div class="vendor-card-foot">
          <a class="vendor-link" href="${esc(v.keyUrl)}" target="_blank" rel="noopener noreferrer" data-jump-vendor="${esc(v.id)}">${esc(v.keyBtnLabel)} ${icon('external')}</a>
        </div>` : ''}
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
          <h1>模型 API 设置</h1>
          <p>支持 DeepSeek 官方接口或自定义 OpenAI 兼容接口。配置保存在当前浏览器中，各模块自动复用。</p>
        </div>
        <div class="api-hero-status" id="api-hero-status"></div>
      </div>

      <div class="api-layout">
        <div class="api-main-col">
          <form id="api-form" autocomplete="off">
            <section class="panel api-step-panel">
              <div class="step-header">
                <span class="step-pill">1</span>
                <div>
                  <h2>选择接口方式</h2>
                  <p>推荐使用 DeepSeek；如果使用其他厂商、中转站或本地部署服务，选择 OpenAI 兼容接口自行填写。</p>
                </div>
              </div>
              <fieldset class="vendor-fieldset">
                <legend class="sr-only">选择接口方式</legend>
                <div class="vendor-grid">${vendorCardsHtml}</div>
                <div class="vendor-extra-row">
                  <label class="vendor-extra-card" data-vendor-card="mock">
                    <input type="radio" name="preset" value="mock" ${profile.preset === 'mock' ? 'checked' : ''}>
                    <span class="vendor-radio-dot" aria-hidden="true"></span>
                    <div>
                      <strong>本地演示模式（无需 Key）</strong>
                      <small>暂不接入模型，使用内置规则浏览基础功能</small>
                    </div>
                  </label>
                </div>
              </fieldset>
            </section>

            <section class="panel api-step-panel api-config">
              <div class="step-header">
                <span class="step-pill">2</span>
                <div class="step-header-grow">
                  <h2 id="api-step2-title">填写参数并测试连接</h2>
                  <p id="api-step2-guide"></p>
                </div>
                <a id="api-inline-key-link" class="outline-button api-inline-link" href="#" target="_blank" rel="noopener noreferrer" hidden>获取 Key ${icon('external')}</a>
              </div>

              <fieldset id="api-credentials" hidden>
                <legend class="sr-only">填写 API 参数</legend>

                <div class="research-field" id="api-base-wrap">
                  <label for="api-base">接口地址（Base URL）</label>
                  <input id="api-base" type="url" maxlength="500" placeholder="https://api.openai.com/v1" spellcheck="false" aria-describedby="api-base-hint">
                  <small id="api-base-hint"></small>
                </div>

                <div class="research-field api-key-field">
                  <label for="api-key">API Key（仅保存在当前浏览器）</label>
                  <div class="api-key-row">
                    <input id="api-key" type="password" maxlength="1024" autocomplete="new-password" spellcheck="false" placeholder="粘贴 API Key" aria-describedby="api-key-hint">
                    <button type="button" class="outline-button" id="api-key-toggle" aria-pressed="false">显示</button>
                    <button type="button" class="outline-button" id="api-key-clear" hidden>清除</button>
                  </div>
                  <small id="api-key-hint"></small>
                </div>

                <div class="research-field">
                  <label for="api-model">模型 ID</label>
                  <div id="api-model-chips" class="model-chips" hidden></div>
                  <input id="api-model" type="text" maxlength="160" spellcheck="false" placeholder="例如：deepseek-flash" aria-describedby="api-model-hint">
                  <small id="api-model-hint"></small>
                </div>

                <div class="research-field api-thinking-field" id="api-thinking-wrap" hidden>
                  <label class="api-thinking-toggle" for="api-thinking">
                    <input id="api-thinking" type="checkbox" ${profile.thinking ? 'checked' : ''}>
                    <span>开启思考模式（Thinking Mode）</span>
                    <em id="api-thinking-badge">${profile.thinking ? '已开启' : '默认关闭'}</em>
                  </label>
                  <small>默认传 <code>thinking: {"type":"disabled"}</code>，响应更快、JSON 输出更稳；需要深度推理时可开启。</small>
                </div>
              </fieldset>

              <div class="button-row api-actions">
                <button type="submit" class="primary-button" id="api-submit">${icon('check')}<span></span></button>
                <button type="button" class="outline-button" id="api-disconnect">切回演示模式</button>
              </div>
              <p id="api-message" class="api-message" aria-live="polite" hidden></p>
            </section>
          </form>

          <section class="panel api-launch-panel" id="api-launch-panel">
            <div class="step-header">
              <span class="step-pill">3</span>
              <div>
                <h2 id="api-launch-title">功能入口</h2>
                <p id="api-launch-desc">配置完成后，以下模块会自动调用当前选定的模型。</p>
              </div>
            </div>
            <div class="launch-grid">${moduleCardsHtml}</div>
          </section>
        </div>

        <aside class="api-aside">
          <section class="panel api-state" id="api-state-card">
            <div class="eyebrow">连接状态</div>
            <h2 id="api-active-label"></h2>
            <p id="api-active-detail"></p>
            <div class="api-state-actions" id="api-state-actions" hidden>
              <a class="primary-button" href="#explore">去文献探索 ${icon('arrow-right')}</a>
            </div>
          </section>

          <section class="panel api-help">
            <h2>${icon('info')}配置说明</h2>
            <ul>
              <li><strong>兼容格式</strong>：支持标准 OpenAI <code>/v1/chat/completions</code> 接口（只需填到 <code>/v1</code> 或完整路径均可）。</li>
              <li><strong>本地与代理</strong>：本机启动时支持系统 <code>HTTP_PROXY</code> / <code>HTTPS_PROXY</code>、代理 TUN 及本地端口（如 Ollama <code>http://127.0.0.1:11434/v1</code>）。</li>
              <li><strong>密钥保存</strong>：API Key 只存在当前浏览器的 localStorage 中；在公共电脑使用后可点「清除」。</li>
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
      const activePresetId = inferPresetFromSource(active, profile.activePreset);

      find('#api-active-label').textContent = currentLabel();
      find('#api-active-detail').textContent = active.expired
        ? '连接已失效，请重新粘贴 API Key 并测试启用。'
        : isDemo()
          ? '当前使用本地演示模式，填写 API Key 后可使用完整翻译与问答能力。'
          : `当前已连接 ${ALL_PRESETS[activePresetId]?.fullName || presetNameFor(active)}。`;

      find('#api-state-card').classList.toggle('is-connected', ready);
      find('#api-state-actions').hidden = !ready;
      disconnect.hidden = isDemo() && !active.expired;

      const heroStatus = find('#api-hero-status');
      if (ready) {
        heroStatus.innerHTML = `<span class="hero-status-pill is-ready"><span class="status-dot"></span>${esc(currentLabel())}</span><a class="primary-button" href="#explore">去文献探索 ${icon('arrow-right')}</a>`;
      } else if (active.expired) {
        heroStatus.innerHTML = `<span class="hero-status-pill is-warn"><span class="status-dot"></span>连接已失效</span>`;
      } else {
        heroStatus.innerHTML = `<span class="hero-status-pill"><span class="status-dot"></span>演示模式</span>`;
      }

      const launchPanel = find('#api-launch-panel');
      launchPanel.classList.toggle('is-ready', ready);
      find('#api-launch-title').textContent = ready
        ? `已连接 ${currentLabel()}`
        : '功能入口';
      find('#api-launch-desc').textContent = ready
        ? '各模块将自动使用当前配置的模型。'
        : '不配置 Key 也可以先打开各模块查看基础功能。';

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
      const isFixedBase = preset.id === 'deepseek';

      target.querySelectorAll('[data-vendor-card]').forEach(card => {
        const selected = card.dataset.vendorCard === preset.id;
        card.classList.toggle('is-selected', selected);
        const radio = card.querySelector('input[type="radio"]');
        if (radio) radio.checked = selected;
      });

      find('#api-step2-title').textContent = isMock
        ? '切换到本地演示模式'
        : isCustom
          ? '填写 OpenAI 兼容接口参数'
          : '填写 DeepSeek API Key';
      find('#api-step2-guide').textContent = preset.guide;

      if (preset.keyUrl) {
        inlineKeyLink.href = preset.keyUrl;
        inlineKeyLink.hidden = false;
      } else {
        inlineKeyLink.hidden = true;
      }

      const credentials = find('#api-credentials');
      credentials.hidden = isMock;
      credentials.disabled = isMock || pending;

      base.readOnly = isFixedBase;
      base.required = isCustom;
      base.value = isFixedBase ? preset.baseURL : profile.baseURL;
      baseWrap.classList.toggle('is-preset-url', isFixedBase);
      find('#api-base-hint').textContent = isFixedBase
        ? 'DeepSeek 官方地址，无需修改。'
        : '例如 https://api.openai.com/v1、https://openrouter.ai/api/v1 或本地 http://127.0.0.1:11434/v1。';

      const activePresetId = !isDemo() && !active.expired ? inferPresetFromSource(active, profile.activePreset) : '';
      const hasSavedKey = !isMock && Boolean(profile.apiKeys[preset.id]);
      const canReuseSession = !isMock && preset.id === activePresetId;
      model.required = !isMock;
      key.required = !isMock && !canReuseSession;
      model.value = isMock ? '' : (profile.models[preset.id] ?? preset.defaultModel ?? '');
      model.placeholder = isFixedBase ? `例如：${preset.defaultModel}` : '例如：gpt-4o-mini、claude-sonnet-4-5、qwen-plus';
      find('#api-model-hint').textContent = isFixedBase
        ? '可点选常用模型，或手动输入其他 DeepSeek 模型 ID。'
        : '填写该接口实际支持的模型 ID。';
      renderModelChips(preset);

      const showThinking = preset.id === 'deepseek';
      thinkingWrap.hidden = !showThinking;
      thinkingInput.checked = Boolean(profile.thinking);
      thinkingBadge.textContent = profile.thinking ? '已开启' : '默认关闭';

      key.placeholder = canReuseSession
        ? '已保存，可直接切换模型或输入新 Key 替换'
        : (preset.keyPlaceholder || '粘贴 API Key');
      keyClear.hidden = isMock || (!hasSavedKey && !key.value.trim());
      keyHint.textContent = isMock
        ? ''
        : hasSavedKey
          ? '已保存在当前浏览器，刷新后自动复用。'
          : '测试通过后自动保存在当前浏览器。';

      find('.vendor-fieldset').disabled = pending;
      submit.disabled = disconnect.disabled = pending;
      submit.querySelector('span').textContent = pending
        ? '正在测试连接…'
        : isMock
          ? '切换为演示模式'
          : '测试连接并启用';
    }

    async function switchToMock() {
      if (pending) return;
      pending = true;
      updateFields();
      try {
        try { await post('/api/ai/disconnect', {}, 10000); } catch { /* Local disconnect still succeeds. */ }
        active = { provider: 'mock', isDemo: true, localAvailable: Boolean(active.localAvailable) };
        profile.preset = 'mock';
        profile.activePreset = '';
        profile.activeModel = '';
        profile.autoConnect = false;
        key.value = '';
        hideKey();
        remember();
        notifyChange();
        showMessage('已切回本地演示模式，已保存的 API Key 仍保留在浏览器中。', 'success');
      } catch (error) {
        showMessage(error.message || '切换失败，请重试。', 'error');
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
      if (profile.preset === 'compatible' && !base.value) base.focus({ preventScroll: true });
      else if (profile.preset !== 'mock' && !key.value) key.focus({ preventScroll: true });
    });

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
      const wasActive = !isDemo() && active.localStored && inferPresetFromSource(active, profile.activePreset) === preset.id;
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
      showMessage(wasActive ? '已清除密钥并切回演示模式。' : '已清除当前浏览器中保存的密钥。', 'success');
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
      if (preset.id === 'compatible' && !chosenBase) {
        showMessage('请填写兼容接口的 Base URL。', 'error');
        base.focus();
        return;
      }
      if (!effectiveKey) {
        showMessage('请填写 API Key。', 'error');
        key.focus();
        return;
      }
      if (!chosenModel) {
        showMessage('请填写模型 ID。', 'error');
        model.focus();
        return;
      }
      const connection = {
        provider: preset.backendProvider,
        ...(preset.backendProvider === 'compatible' ? { baseURL: chosenBase } : {}),
        ...(preset.backendProvider === 'deepseek' ? { thinking: Boolean(profile.thinking) } : {}),
        model: chosenModel,
        apiKey: effectiveKey
      };
      pending = true;
      hideKey();
      updateFields();
      showMessage(`正在测试连接 ${chosenModel}…`);
      try {
        const result = await post('/api/ai/test', { connection, stateless: true }, 24000);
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
        showMessage(`已连接 ${preset.name}（${connection.model}）。`, 'success');
        toast(`已连接 ${connection.model}`);
      } catch (error) {
        const detail = error.name === 'TimeoutError' ? '连接测试超时，请检查网络或代理设置。' : error.message;
        showMessage(`${detail} 当前设置未变更。`, 'error');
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
    active = await post('/api/ai/test', { connection: { provider: 'local' } }, 24000);
    const inferred = inferPresetFromSource(active, profile.activePreset);
    profile.preset = inferred;
    profile.activePreset = inferred;
    profile.activeModel = active.model;
    profile.models[inferred] = active.model;
    notifyChange();
  }

  return { render, run, sync, useLocal, getConnection, localAvailable: () => Boolean(active.localAvailable), updateHeader, isDemo, currentLabel, sourceLabel, isExpired: () => Boolean(active.expired) };
}
