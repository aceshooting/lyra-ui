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

  const sheets = new Map();
  const loader = {
    failed: '',
    pending: '',
    ensure(look) {
      if (!['material', 'data', 'terminal', 'high-contrast'].includes(look)) return undefined;
      const href = new URL(`${look}.css`, directory).href;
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
          } else if (loader.failed === look) {
            loader.failed = '';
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

  const restore = (script.getAttribute('data-lr-theme-restore') ?? 'all').split(/\s+/);
  if (!restore.includes('all') && !restore.includes('look') &&
      restore.some(axis => ['surface', 'density', 'mode', 'accent'].includes(axis))) return;
  if (script.hasAttribute('data-lr-look-runtime')) return;
  const look = root.getAttribute('data-lr-look');
  const pending = loader.ensure(look);
  if (!pending) return;
  if (document.body) return;
  loader.pending = look;
  const value = root.style.getPropertyValue('display');
  const priority = root.style.getPropertyPriority('display');
  root.style.setProperty('display', 'none', 'important');
  void pending.then(loaded => {
    loader.pending = '';
    if (!loaded && root.getAttribute('data-lr-look') === look) {
      loader.failed = look;
      root.setAttribute('data-lr-look', 'shadcn');
    }
    if (root.style.getPropertyValue('display') === 'none' &&
        root.style.getPropertyPriority('display') === 'important') {
      if (value) root.style.setProperty('display', value, priority);
      else root.style.removeProperty('display');
    }
  });
})();
