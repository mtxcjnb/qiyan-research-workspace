const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const precisionPointer = window.matchMedia('(hover: hover) and (pointer: fine)');

export function revealPage(view) {
  if (!view || reducedMotion.matches) return;
  const sections = Array.from(view.children)
    .filter(element => !element.hidden && element.childElementCount > 0)
    .slice(0, 6);

  sections.forEach((section, index) => {
    section.style.setProperty('--arrival-delay', `${index * 48}ms`);
    section.classList.add('arriving');
    const finish = event => {
      if (event.target !== section || event.animationName !== 'rise-into-place') return;
      section.classList.remove('arriving');
      section.style.removeProperty('--arrival-delay');
      section.removeEventListener('animationend', finish);
      section.removeEventListener('animationcancel', finish);
    };
    section.addEventListener('animationend', finish);
    section.addEventListener('animationcancel', finish);
  });
}

function showRipple(event) {
  if (reducedMotion.matches || event.button > 0) return;
  const control = event.target.closest('button:enabled:not(.idea-map), a.primary-button, a.outline-button');
  if (!control || control.getAttribute('aria-disabled') === 'true') return;
  const rect = control.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  const keyboard = event.detail === 0 && event.type === 'click';
  const x = keyboard ? rect.width / 2 : event.clientX - rect.left;
  const y = keyboard ? rect.height / 2 : event.clientY - rect.top;
  const diameter = 2 * Math.hypot(Math.max(x, rect.width - x), Math.max(y, rect.height - y));
  const style = getComputedStyle(control);
  const overlay = document.createElement('span');
  overlay.className = 'press-overlay';
  overlay.setAttribute('aria-hidden', 'true');
  Object.assign(overlay.style, {
    left: `${rect.left}px`, top: `${rect.top}px`,
    width: `${rect.width}px`, height: `${rect.height}px`,
    borderRadius: style.borderRadius, color: style.color
  });
  const wave = document.createElement('span');
  wave.className = 'press-wave';
  Object.assign(wave.style, {
    left: `${x}px`, top: `${y}px`, width: `${diameter}px`, height: `${diameter}px`
  });
  overlay.append(wave);
  (control.closest('dialog[open]') ?? document.body).append(overlay);
  const cleanup = () => overlay.remove();
  wave.addEventListener('animationend', cleanup, { once: true });
  window.setTimeout(cleanup, 660);
}

function enableMagnet(button) {
  if (!button) return;
  const region = button.closest('.search-input-wrap');
  let frame = 0;
  let pointerX = 0;
  let pointerY = 0;
  let offsetX = 0;
  let offsetY = 0;
  function reset() {
    cancelAnimationFrame(frame);
    frame = 0;
    offsetX = offsetY = 0;
    button.style.removeProperty('--pull-x');
    button.style.removeProperty('--pull-y');
  }
  function position() {
    frame = 0;
    if (reducedMotion.matches || !precisionPointer.matches || button.disabled) return reset();
    const rect = button.getBoundingClientRect();
    const dx = pointerX - rect.left - rect.width / 2;
    const dy = pointerY - rect.top - rect.height / 2;
    if (Math.abs(dx) > rect.width / 2 + 12 || Math.abs(dy) > rect.height / 2 + 12) return reset();
    offsetX = Math.max(-3, Math.min(3, dx * .09));
    offsetY = Math.max(-2, Math.min(2, dy * .09));
    button.style.setProperty('--pull-x', `${offsetX}px`);
    button.style.setProperty('--pull-y', `${offsetY}px`);
  }
  region.addEventListener('pointermove', event => {
    if (event.pointerType !== 'mouse' || reducedMotion.matches || !precisionPointer.matches) return;
    pointerX = event.clientX;
    pointerY = event.clientY;
    if (!frame) frame = requestAnimationFrame(position);
  }, { passive: true });
  region.addEventListener('pointerleave', reset);
  region.addEventListener('pointercancel', reset);
  reducedMotion.addEventListener('change', reset);
  precisionPointer.addEventListener('change', reset);
}

function enableIdeaMap(map) {
  if (!map) return;
  const signals = map.querySelectorAll('.idea-signals path');
  const nodes = map.querySelectorAll('.idea-nodes circle');
  let pulses = [];
  let highlightTimer;

  function center() {
    map.style.removeProperty('--map-x');
    map.style.removeProperty('--map-y');
  }
  function clearPulse() {
    pulses.forEach(pulse => pulse.cancel());
    pulses = [];
    clearTimeout(highlightTimer);
    map.classList.remove('lit');
  }
  map.addEventListener('pointermove', event => {
    if (event.pointerType === 'touch' || reducedMotion.matches) return;
    const bounds = map.getBoundingClientRect();
    map.style.setProperty('--map-x', `${((event.clientX - bounds.left) / bounds.width - .5) * 16}px`);
    map.style.setProperty('--map-y', `${((event.clientY - bounds.top) / bounds.height - .5) * 12}px`);
  }, { passive: true });
  map.addEventListener('pointerleave', center);
  map.addEventListener('pointercancel', center);
  map.addEventListener('click', () => {
    clearPulse();
    map.classList.add('lit');
    highlightTimer = setTimeout(() => map.classList.remove('lit'), 960);
    if (reducedMotion.matches) return;
    signals.forEach((signal, index) => {
      const delay = index * 42;
      pulses.push(signal.animate([
        { strokeDashoffset: 12, opacity: 0 },
        { opacity: 1, offset: .18 },
        { opacity: 1, offset: .85 },
        { strokeDashoffset: -100, opacity: 0 }
      ], { duration: 560, delay, easing: 'cubic-bezier(.32,.05,.36,1)' }));
      pulses.push(nodes[index].animate([
        { transform: 'scale(1)' },
        { transform: 'scale(1.4)', offset: .33 },
        { transform: 'scale(1)' }
      ], { duration: 340, delay: 400 + delay, easing: 'cubic-bezier(.2,.8,.3,1)' }));
    });
  });
  reducedMotion.addEventListener('change', () => {
    center();
    clearPulse();
  });
}

export function installInteractions() {
  document.addEventListener('pointerdown', showRipple, { passive: true, capture: true });
  document.addEventListener('click', event => {
    if (event.detail === 0) showRipple(event);
  }, true);
  const clearRipples = () => document.querySelectorAll('.press-overlay').forEach(overlay => overlay.remove());
  window.addEventListener('scroll', clearRipples, { passive: true, capture: true });
  window.addEventListener('resize', clearRipples);
  window.addEventListener('hashchange', clearRipples);
  reducedMotion.addEventListener('change', clearRipples);
  enableMagnet(document.getElementById('search-submit'));
  enableIdeaMap(document.querySelector('.idea-map'));
}
