import { mountAdBanner } from './ads.js';

export const BOTTOM_AD_STORAGE_KEY = 'hydrogenstation:ad-bottom:expanded:v1';

export function mountBottomAd({ shell, config, preview = false, win = window, doc = document } = {}) {
  if (!shell) return { setExpanded() {}, destroy() {} };
  const button = shell.querySelector('.ad-bottom-toggle');
  const panel = shell.querySelector('.ad-bottom-panel');
  let expanded = true;
  let resizeObserver;
  const syncSpace = () => {
    const height = shell.hidden ? 0 : Math.ceil(shell.getBoundingClientRect().height);
    doc.body.style.setProperty('--h2-ad-space', `${height}px`);
  };
  const controller = mountAdBanner({
    host: panel,
    config,
    preview,
    win,
    doc,
    onStateChange(state) {
      if (state === 'unfilled') shell.hidden = true;
      syncSpace();
    }
  });
  if (!controller.enabled) {
    shell.hidden = true;
    syncSpace();
    return { setExpanded() {}, destroy() {} };
  }
  try {
    const stored = win.sessionStorage.getItem(BOTTOM_AD_STORAGE_KEY);
    if (stored !== null) expanded = stored === 'true';
  } catch {}
  // A full bottom placement leaves no room for map controls on short phones.
  // A rotation must not overwrite the user's normal session preference.
  const compact = win.matchMedia?.('(max-width: 1000px) and (max-height: 500px) and (orientation: landscape)');
  let normalExpanded = expanded;
  function layoutChanged() {
    expanded = compact?.matches ? false : normalExpanded;
    sync();
  }
  compact?.addEventListener?.('change', layoutChanged);
  shell.hidden = false;
  function sync() {
    panel.hidden = !expanded;
    button.textContent = expanded ? '광고 접기' : '광고 펼치기';
    button.setAttribute('aria-expanded', String(expanded));
    controller.update(expanded);
    syncSpace();
  }
  function setExpanded(value) {
    expanded = Boolean(value);
    if (!compact?.matches) {
      normalExpanded = expanded;
      try { win.sessionStorage.setItem(BOTTOM_AD_STORAGE_KEY, String(expanded)); } catch {}
    }
    sync();
  }
  const toggle = () => setExpanded(!expanded);
  button.addEventListener('click', toggle);
  resizeObserver = win.ResizeObserver ? new win.ResizeObserver(syncSpace) : null;
  resizeObserver?.observe(shell);
  layoutChanged();
  return {
    setExpanded,
    destroy() {
      compact?.removeEventListener?.('change', layoutChanged);
      resizeObserver?.disconnect();
      button.removeEventListener('click', toggle);
      doc.body.style.setProperty('--h2-ad-space', '0px');
    }
  };
}
