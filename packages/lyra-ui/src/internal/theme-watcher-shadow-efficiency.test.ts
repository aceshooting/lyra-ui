import { aTimeout, expect } from '@open-wc/testing';
import { invalidateLyraTheme, ThemeWatcher } from './theme-watcher.js';
import { activeDisconnects, makeHost } from '../../test/theme-watcher-fixtures.js';

afterEach(() => {
  for (const disconnect of [...activeDisconnects]) disconnect();
  activeDisconnects.clear();
});

describe('ThemeWatcher shadow-root mutation efficiency', () => {
  it('skips slot and removed-subtree style-carrier scans during shadow-root content swaps while still detecting dynamic styles', async () => {
    const { host, connect, disconnect } = await makeHost();
    const root = host.attachShadow({ mode: 'open' });
    const content = root.appendChild(document.createElement('div'));
    let calls = 0;
    new ThemeWatcher(host, () => { calls += 1; });

    const originalQS = Element.prototype.querySelector;
    let slotQueries = 0;
    let styleLinkQueries = 0;
    Element.prototype.querySelector = function (this: Element, selector: string): Element | null {
      if (selector === 'slot') slotQueries += 1;
      else if (selector === 'style, link') styleLinkQueries += 1;
      return originalQS.call(this, selector);
    };

    const buildBatch = (prefix: string): DocumentFragment => {
      const fragment = document.createDocumentFragment();
      for (let index = 0; index < 20; index += 1) {
        const block = document.createElement('div');
        const child = document.createElement('span');
        child.textContent = `${prefix}-${index}`;
        block.append(child);
        fragment.append(block);
      }
      return fragment;
    };

    try {
      connect();
      content.append(buildBatch('first'));
      await aTimeout(0);
      slotQueries = 0;
      styleLinkQueries = 0;

      // Full content swap: 20 nested elements removed and 20 nested elements added.
      content.replaceChildren(buildBatch('second'));
      await aTimeout(0);
      expect(calls).to.equal(0);
      expect(slotQueries, 'a host shadow root without ancestry must not scan removed subtrees for slots').to.equal(0);
      expect(styleLinkQueries, 'multiple deep additions into one target collapse to a single carrier check').to.be.at.most(1);

      // Appending a single wrapper containing a <style> must still notify.
      const wrapper = document.createElement('div');
      const style = document.createElement('style');
      style.textContent = ':host { --lr-theme-dynamic: 1; }';
      wrapper.append(style);
      content.append(wrapper);
      await aTimeout(0);
      expect(calls).to.equal(1);

      // Removing that wrapper must also notify (and refresh carrier presence back to false).
      wrapper.remove();
      await aTimeout(0);
      expect(calls).to.equal(2);

      // Appending multiple deep elements directly under the shadow root exercises ShadowRoot target check.
      const directA = document.createElement('div');
      directA.append(document.createElement('span'));
      const directB = document.createElement('div');
      directB.append(document.createElement('span'));
      root.append(directA, directB);
      await aTimeout(0);
      expect(calls).to.equal(2);
      directA.remove();
      directB.remove();

      // Appending multiple deep elements where one carries a nested <style> must still notify.
      const multi = buildBatch('third');
      const styled = document.createElement('section');
      const nestedStyle = document.createElement('style');
      nestedStyle.textContent = ':host { --lr-theme-dynamic: 2; }';
      styled.append(nestedStyle);
      multi.append(styled);
      content.replaceChildren(multi);
      await aTimeout(0);
      expect(calls).to.equal(3);

      // While a carrier is already present in the shadow root, adding another nested <style> notifies.
      const extraWrapper = document.createElement('div');
      const extraStyle = document.createElement('style');
      extraStyle.textContent = ':host { --lr-theme-dynamic: 3; }';
      extraWrapper.append(extraStyle);
      content.append(extraWrapper);
      await aTimeout(0);
      expect(calls).to.equal(4);

      // Clearing the styled content notifies and returns the root to the carrier-free fast path.
      content.replaceChildren(buildBatch('fourth'));
      await aTimeout(0);
      expect(calls).to.equal(5);

      slotQueries = 0;
      styleLinkQueries = 0;
      content.replaceChildren(buildBatch('fifth'));
      await aTimeout(0);
      expect(calls).to.equal(5);
      expect(slotQueries).to.equal(0);
      expect(styleLinkQueries).to.be.at.most(1);
    } finally {
      Element.prototype.querySelector = originalQS;
      disconnect();
    }
  });

  it('still notifies when a shadow-root style element is removed in the same turn as an unrelated document media change', async () => {
    const { host, connect, disconnect } = await makeHost();
    const root = host.attachShadow({ mode: 'open' });
    const shadowStyle = document.createElement('style');
    shadowStyle.textContent = ':host { --lr-theme-shadow-only: 1; }';
    root.append(shadowStyle);

    const unrelatedSheet = new CSSStyleSheet();

    let calls = 0;
    new ThemeWatcher(host, () => { calls += 1; });

    try {
      connect();
      await aTimeout(0);
      calls = 0;

      // Remove the shadow <style> and synchronously trigger mediaListChanged() via an unrelated
      // detached CSSStyleSheet before the MutationObserver microtask processes the removal.
      shadowStyle.remove();
      unrelatedSheet.media.mediaText = '(min-width: 9871px)';

      await aTimeout(0);
      expect(calls, 'shadow-root <style> removal must not be dropped by a mid-task stylesheet scan').to.equal(1);
    } finally {
      disconnect();
    }
  });

  it('preserves pre-first-update callbacks for reactive hosts that read theme before first update', async () => {
    const { host, connect, disconnect } = await makeHost();
    const reactiveHost = host as typeof host & { hasUpdated?: boolean; isUpdatePending?: boolean };
    reactiveHost.hasUpdated = false;
    reactiveHost.isUpdatePending = true;

    let calls = 0;
    new ThemeWatcher(host, () => { calls += 1; });
    const originalSheets = document.adoptedStyleSheets;
    const sheet = new CSSStyleSheet();
    try {
      document.adoptedStyleSheets = [...originalSheets, sheet];
      connect();
      sheet.replaceSync(':root { --lr-theme-pre-update-probe: 1; }');
      await aTimeout(0);
      expect(calls, 'ThemeWatcher must continue notifying hosts before their first update completes').to.equal(1);
    } finally {
      disconnect();
      document.adoptedStyleSheets = originalSheets;
    }
  });

  it('notifies a nested watcher when a shadow style is added right before observer reconfiguration and removed later', async () => {
    const { host, connect, disconnect } = await makeHost();
    const inner = await makeHost();
    const root = host.attachShadow({ mode: 'open' });
    root.append(inner.host);
    new ThemeWatcher(host, () => undefined);

    let innerCalls = 0;
    new ThemeWatcher(inner.host, () => { innerCalls += 1; });
    try {
      connect();
      await aTimeout(0);

      // Append a <style> and synchronously connect a watcher inside the same shadow root so
      // `ancestry` flips false -> true and reconfigures the shared observer before delivery.
      const style = document.createElement('style');
      style.textContent = ':host, div { --lr-theme-reconfig-probe: 1; }';
      root.append(style);
      inner.connect();
      await aTimeout(0);

      innerCalls = 0;
      style.remove();
      await aTimeout(0);
      expect(innerCalls, 'removing the style after observer reconfiguration must notify the nested watcher').to.equal(1);
    } finally {
      inner.disconnect();
      disconnect();
    }
  });

  it('still notifies when a deep styled wrapper is appended with a sibling and removed in a microtask after a queued read', async () => {
    const { host, connect, disconnect } = await makeHost();
    const root = host.attachShadow({ mode: 'open' });
    let calls = 0;
    let lastToken = '';
    new ThemeWatcher(host, () => {
      calls += 1;
      lastToken = getComputedStyle(host).getPropertyValue('--lr-theme-transient-probe').trim();
    });

    try {
      connect();
      await aTimeout(0);
      calls = 0;
      lastToken = '';

      const styled = document.createElement('div');
      const style = document.createElement('style');
      style.textContent = ':host { --lr-theme-transient-probe: 1; }';
      styled.append(style);
      const other = document.createElement('div');
      other.append(document.createElement('span'));

      invalidateLyraTheme(host);
      queueMicrotask(() => styled.remove());
      root.append(styled, other);

      await aTimeout(0);
      expect(calls, 'watcher must run again after the transient styled wrapper is removed').to.be.greaterThan(1);
      expect(lastToken).to.equal('');
    } finally {
      disconnect();
    }
  });
});
