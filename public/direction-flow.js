const key = 'qiyan-explore-tab-v1';

export function installDirections() {
  const get = id => document.getElementById(id);
  const directPane = get('direct-search-panel');
  const atlasPane = get('atlas-panel');
  const directBtn = get('direct-mode');
  const atlasBtn = get('atlas-mode');

  let activeTab = 'direct';
  try {
    const saved = localStorage.getItem(key);
    if (saved === 'direct' || saved === 'atlas') activeTab = saved;
  } catch { /* Default to direct tab. */ }

  function save() {
    try { localStorage.setItem(key, activeTab); } catch { /* Ignore storage quota errors. */ }
  }

  function updateMode() {
    if (directPane) directPane.hidden = activeTab !== 'direct';
    if (atlasPane) atlasPane.hidden = activeTab !== 'atlas';
    if (directBtn) {
      directBtn.setAttribute('aria-selected', String(activeTab === 'direct'));
      directBtn.setAttribute('aria-pressed', String(activeTab === 'direct'));
    }
    if (atlasBtn) {
      atlasBtn.setAttribute('aria-selected', String(activeTab === 'atlas'));
      atlasBtn.setAttribute('aria-pressed', String(activeTab === 'atlas'));
    }
  }

  function setTab(tab, focus = false) {
    const next = tab === 'atlas' ? 'atlas' : 'direct';
    if (activeTab !== next) {
      activeTab = next;
      save();
    }
    updateMode();
    if (focus) {
      const target = next === 'atlas' ? get('atlas-interest') : get('query-input');
      target?.focus();
    }
  }

  function mode(showAtlas, focus = false) {
    setTab(showAtlas ? 'atlas' : 'direct', focus);
  }

  if (directBtn) directBtn.onclick = () => setTab('direct', true);
  if (atlasBtn) atlasBtn.onclick = () => setTab('atlas', true);

  updateMode();

  return {
    mode,
    setTab,
    submit: () => {},
    resume: () => setTab('direct'),
    refreshInterest: () => {},
    get guided() { return false; },
    get tab() { return activeTab; },
    scope: () => null
  };
}
