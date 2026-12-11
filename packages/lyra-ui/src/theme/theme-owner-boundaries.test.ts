import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../components/lr-button.js';
import { applyLyraStyleScope, createLyraThemeBootstrap } from './theme.js';

async function installTheme(target: HTMLElement | ShadowRoot): Promise<void> {
  const stylesheet = target.ownerDocument.createElement('link');
  stylesheet.rel = 'stylesheet';
  stylesheet.href = new URL('../theme.css', import.meta.url).href;
  const loaded = new Promise<void>((resolve, reject) => {
    stylesheet.addEventListener('load', () => resolve(), { once: true });
    stylesheet.addEventListener('error', () => reject(new Error('Theme stylesheet did not load')), { once: true });
  });
  target.append(stylesheet);
  await loaded;
}

async function themedFrame(): Promise<HTMLIFrameElement> {
  const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Themed content"></iframe>`);
  await installTheme(frame.contentDocument!.head);
  return frame;
}

it('restores a real frame script’s mode from its own script key while leaving host-owned axes intact', async () => {
  const frame = await themedFrame();
  const owner = frame.contentDocument!;
  const view = frame.contentWindow!;
  const root = owner.documentElement;
  const key = 'theme-owner-boundary-frame';
  const fallbackKey = 'theme-owner-boundary-fallback';
  const saved = new Map([key, fallbackKey].map((name) => [name, localStorage.getItem(name)]));
  const topMode = document.documentElement.getAttribute('data-lr-mode');
  const topTheme = document.documentElement.getAttribute('data-lr-theme');
  root.setAttribute('data-lr-mode', 'light');
  root.setAttribute('data-lr-density', 'compact');
  root.setAttribute('data-lr-look', 'lyra');
  const probe = document.createElement('lr-button');
  probe.textContent = 'Save';
  owner.body.append(owner.adoptNode(probe));
  await probe.updateComplete;
  const surface = () => view.getComputedStyle(probe).getPropertyValue('--lr-color-surface').trim();
  const before = surface();
  expect(before).not.to.equal('');

  try {
    localStorage.setItem(key, JSON.stringify({ version: 2, mode: 'dark', look: 'material', density: 'touch' }));
    localStorage.setItem(fallbackKey, JSON.stringify({ version: 2, mode: 'light', look: 'lyra' }));
    const script = owner.createElement('script');
    script.setAttribute('data-lr-theme-storage-key', key);
    script.setAttribute('data-lr-theme-restore', 'mode');
    script.textContent = createLyraThemeBootstrap({ storageKey: fallbackKey });
    owner.head.append(script);

    expect(root.getAttribute('data-lr-mode')).to.equal('dark');
    expect(root.getAttribute('data-lr-density')).to.equal('compact');
    expect(root.getAttribute('data-lr-look')).to.equal('lyra');
    await waitUntil(() => Boolean(surface()) && surface() !== before, 'restored mode reaches the framed control');
    expect(document.documentElement.getAttribute('data-lr-mode')).to.equal(topMode);
    expect(document.documentElement.getAttribute('data-lr-theme')).to.equal(topTheme);
    expect(JSON.parse(localStorage.getItem(key)!).mode).to.equal('dark');
  } finally {
    for (const [name, previous] of saved) {
      if (previous === null) localStorage.removeItem(name);
      else localStorage.setItem(name, previous);
    }
  }
});

it('restores a live framed shadow scope without overwriting an author’s newer token write', async () => {
  const frame = await themedFrame();
  const owner = frame.contentDocument!;
  const view = frame.contentWindow!;
  owner.documentElement.setAttribute('data-lr-mode', 'light');

  const shell = owner.createElement('div');
  owner.body.append(shell);
  const shadow = shell.attachShadow({ mode: 'open' });
  await installTheme(shadow);
  const scope = shadow.appendChild(owner.createElement('section'));
  scope.setAttribute('data-lr-mode', 'light');
  scope.style.setProperty('--lr-theme-radius', '7px', 'important');
  const probe = document.createElement('lr-button');
  const neighbor = document.createElement('lr-button');
  scope.append(owner.adoptNode(probe));
  owner.body.append(owner.adoptNode(neighbor));
  await Promise.all([probe.updateComplete, neighbor.updateComplete]);

  const surface = (element: Element) => view.getComputedStyle(element).getPropertyValue('--lr-color-surface').trim();
  const initial = surface(probe);
  const neighboring = surface(neighbor);
  expect(initial).not.to.equal('');
  applyLyraStyleScope(scope, {
    mode: 'dark',
    overrides: { '--lr-theme-radius': '12px', '--lr-theme-color-surface-default': '#331122' },
  });
  await waitUntil(() => surface(probe) === '#331122', 'scoped surface override reaches the framed control');
  expect(view.getComputedStyle(probe).getPropertyValue('--lr-theme-radius').trim()).to.equal('12px');
  expect(surface(neighbor)).to.equal(neighboring);

  applyLyraStyleScope(scope, { mode: 'dark', overrides: { '--lr-theme-radius': '12px' } });
  await waitUntil(() => surface(probe) !== '#331122' && surface(probe) !== initial,
    'removing the scoped surface restores the dark profile without dropping the mode');
  expect(view.getComputedStyle(probe).getPropertyValue('--lr-theme-radius').trim()).to.equal('12px');
  scope.style.setProperty('--lr-theme-radius', '15px', 'important');
  applyLyraStyleScope(scope, null);
  await waitUntil(() => surface(probe) === initial, 'release restores inherited mode');
  expect(scope.getAttribute('data-lr-mode')).to.equal('light');
  expect(view.getComputedStyle(probe).getPropertyValue('--lr-theme-radius').trim()).to.equal('15px');
  expect(scope.style.getPropertyPriority('--lr-theme-radius')).to.equal('important');
  expect(surface(neighbor)).to.equal(neighboring);
});
