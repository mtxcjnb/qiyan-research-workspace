(() => {
  const themes = {
    green: { name: '青翠绿', color: '#08796b' },
    purple: { name: '鸢尾紫', color: '#6650bd' },
    blue: { name: '晴空蓝', color: '#245dc1' }
  };
  const key = 'qiyan-theme-v1';
  function apply(value) {
    const selected = Object.hasOwn(themes, value) ? value : 'green';
    document.documentElement.dataset.theme = selected;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', themes[selected].color);
    document.querySelectorAll('[data-theme-choice]').forEach(button => {
      const active = button.dataset.themeChoice === selected;
      button.setAttribute('aria-pressed', String(active));
      button.querySelector('.theme-check').textContent = active ? '✓' : '';
    });
    const label = document.getElementById('theme-current');
    if (label) label.textContent = themes[selected].name;
    return selected;
  }
  try { apply(localStorage.getItem(key)); } catch { apply('green'); }
  document.addEventListener('DOMContentLoaded', () => {
    apply(document.documentElement.dataset.theme);
    const toggle = document.getElementById('theme-toggle');
    const panel = document.getElementById('theme-picker');
    function close() {
      panel.hidden = true;
      toggle.setAttribute('aria-expanded', 'false');
    }
    toggle.addEventListener('click', () => {
      panel.hidden = !panel.hidden;
      toggle.setAttribute('aria-expanded', String(!panel.hidden));
    });
    panel.addEventListener('click', event => {
      const button = event.target.closest('[data-theme-choice]');
      if (!button) return;
      const selected = apply(button.dataset.themeChoice);
      try { localStorage.setItem(key, selected); } catch {}
      document.getElementById('theme-announcement').textContent = `已切换为${themes[selected].name}`;
    });
    document.addEventListener('click', event => {
      if (!event.target.closest('.theme-control')) close();
    });
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !panel.hidden) { close(); toggle.focus(); }
    });
    window.addEventListener('storage', event => { if (event.key === key) apply(event.newValue); });
  });
})();
