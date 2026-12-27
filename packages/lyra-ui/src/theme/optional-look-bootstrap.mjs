// Classic script. Run immediately after the theme bootstrap and before the document body.
(() => {
  const script = document.currentScript;
  const base = script?.getAttribute('data-lr-look-styles-base');
  if (!base || !document.head) return;
  const root = document.documentElement;
  let directory;
  try {
    directory = new URL(base, document.baseURI);
    if (!['http:', 'https:'].includes(directory.protocol) || !directory.pathname.endsWith('/')) return;
  } catch { return; }
  // A build can publish content-hashed sheets: a JSON map from sheet key to URL replaces the
  // directory, and a key absent from the map has no sheet.
  let files;
  try {
    const parsed = JSON.parse(script.getAttribute('data-lr-optional-sheet-files') ?? 'null');
    if (parsed && typeof parsed === 'object') files = parsed;
  } catch { /* An invalid map keeps the directory. */ }
  function sheetHref(key) {
    if (!files) return new URL(`${key}.css`, directory).href;
    const file = Object.hasOwn(files, key) ? files[key] : undefined;
    if (typeof file !== 'string') return;
    try {
      const url = new URL(file, document.baseURI);
      return ['http:', 'https:'].includes(url.protocol) ? url.href : undefined;
    } catch { return; }
  }

  const axes = (script.getAttribute('data-lr-optional-sheets') ?? '').split(/\s+/).filter(Boolean);
  const oldLooks = !axes.length || script.hasAttribute('data-lr-optional-looks');
  function sheetKey(field, value) {
    if (field === 'look' && (oldLooks || axes.includes('look')) && ['material', 'data', 'terminal', 'high-contrast'].includes(value)) return value;
    if (!axes.includes(field)) return;
    if (field === 'look' && value === 'shadcn') return value;
    if (field === 'surface' && value === 'glass') return value;
    if (field === 'density' && ['compact', 'touch'].includes(value)) return 'density';
    if (field === 'accent' && value && !['custom', 'none'].includes(value)) return 'accents';
  }
  const sheets = new Map();
  const failedFields = new Map();
  const loader = {
    failed: '',
    pending: '',
    failedFields,
    ensure(value) { return this.ensureField('look', value); },
    ensureField(field, value) {
      const key = sheetKey(field, value);
      if (!key) return undefined;
      const href = sheetHref(key);
      if (!href) return undefined;
      const previous = sheets.get(href);
      if (previous) return previous;
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = href;
      const pending = new Promise(resolve => {
        const finish = (loaded) => {
          clearTimeout(timeout);
          link.onload = link.onerror = null;
          if (!loaded) {
            link.remove();
            sheets.delete(href);
          } else {
            if (sheetKey(field, failedFields.get(field)) === key) failedFields.delete(field);
            if (field === 'look' && loader.failed === value) loader.failed = '';
          }
          resolve(loaded);
        };
        const timeout = setTimeout(() => finish(false), 5000);
        link.onload = () => finish(true);
        link.onerror = () => finish(false);
        document.head.append(link);
      });
      sheets.set(href, pending);
      return pending;
    },
  };
  const key = Symbol.for('@aceshooting/lyra-ui.optional-look-loader.v1');
  if (document[key]) return;
  document[key] = loader;

  const knownRestore = ['all', 'look', 'surface', 'density', 'mode', 'accent', 'contrast', 'motion', 'shape', 'elevation', 'typography', 'chartPalette'];
  const parsedRestore = (script.getAttribute('data-lr-theme-restore') ?? '').trim().split(/\s+/).filter(token => knownRestore.includes(token));
  const restore = parsedRestore.length ? parsedRestore : ['all'];
  const fallback = { look: axes.includes('look') ? 'lyra' : 'shadcn', surface: 'solid', density: 'comfortable', accent: 'none' };
  const jobs = [];
  const clearOwnedSurface = () => {
    const own = root[Symbol.for('@aceshooting/lyra-ui.style-ownership.v1')];
    const props = own && own.properties instanceof Map ? own.properties : undefined;
    if (!props) return;
    for (const name of [
      '--_lr-surface-enabled', '--_lr-surface-content', '--_lr-surface-isolation',
      '--_lr-surface-root-filter', '--_lr-surface-child-filter', '--_lr-surface-child-opacity',
      '--_lr-glass-blocker', '--_lr-glass-parent-opacity', '--_lr-next-glass-opacity',
    ]) {
      const old = props.get(name);
      if (!old) continue;
      if (root.style.getPropertyValue(name) === old.written && !root.style.getPropertyPriority(name)) {
        if (old.before) root.style.setProperty(name, old.before, old.priority);
        else root.style.removeProperty(name);
      }
      props.delete(name);
    }
  };
  for (const [field, safeValue] of Object.entries(fallback)) {
    if (!restore.includes('all') && !restore.includes(field)) continue;
    if (field === 'look' && script.hasAttribute('data-lr-look-runtime')) continue;
    const attribute = `data-lr-${field}`;
    const value = root.getAttribute(attribute);
    const pending = loader.ensureField(field, value);
    if (!pending) continue;
    if (field === 'look') loader.pending = value;
    jobs.push(pending.then(loaded => {
      if (field === 'look') loader.pending = '';
      if (!loaded && root.getAttribute(attribute) === value) {
        failedFields.set(field, value);
        if (field === 'look') loader.failed = value;
        root.setAttribute(attribute, safeValue);
        if (field === 'surface') clearOwnedSurface();
        try { window.dispatchEvent(Object.defineProperty(new CustomEvent('lr-style-fallback', { detail: { axis: field, requested: value, applied: field === 'accent' ? null : safeValue } }), Symbol.for('lyra-ui.event'), { value: true })); } catch { /* A failed notification never blocks the fallback. */ }
      } else if (loaded && field === 'surface' && getComputedStyle(root).getPropertyValue('--_lr-style-resolver').trim() === '1') {
        clearOwnedSurface();
      }
    }));
  }
  loader.lookFallback = fallback.look;
  if (!jobs.length || document.body) return;
  const value = root.style.getPropertyValue('display');
  const priority = root.style.getPropertyPriority('display');
  root.style.setProperty('display', 'none', 'important');
  void Promise.all(jobs).then(() => {
    if (root.style.getPropertyValue('display') === 'none' &&
        root.style.getPropertyPriority('display') === 'important') {
      if (value) root.style.setProperty('display', value, priority);
      else root.style.removeProperty('display');
    }
  });
})();
