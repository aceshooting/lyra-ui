import { expect, waitUntil } from '@open-wc/testing';
import { inNewPage } from '../../test/new-page.js';
import { hasNonDefaultLocaleAncestor } from './lyra-element-deferred-locale.js';
import { hasHydratedLitAncestor, loadWhileNeeded } from './lyra-element-chunk-fallback.js';
import { LyraElement } from './lyra-element.js';
import { defineElement, tag } from './prefix.js';

class ShadowedFormProbe extends LyraElement {
  override render() { return 'text'; }
}
defineElement('shadowed-form-probe', ShadowedFormProbe);

/** A form whose control shadows `name`. A walk that follows the control fails here, not by hanging. */
function shadowingForm(name: 'parentElement' | 'parentNode'): { form: HTMLFormElement; probe: ShadowedFormProbe } {
  const form = document.createElement('form');
  const field = document.createElement('input');
  field.name = name;
  Object.defineProperty(field, name, { get() { throw new Error(`walked into the ${name} control`); } });
  const probe = document.createElement(tag('shadowed-form-probe')) as ShadowedFormProbe;
  form.append(field, probe);
  return { form, probe };
}

const PROBE = `
  const { LyraElement } = await load('internal/lyra-element.ts');
  const { registerLyraLocale } = await load('internal/localization.ts');
  const { setLyraLocale } = await load('internal/localization-runtime.ts');
  const upgraded = [];
  class Probe extends LyraElement {
    static properties = { heading: {} };
    static defaultStrings = { close: 'Close' };
    render() { return this.localize('close'); }
    upgradeDeferredLocaleSubscription(active) {
      upgraded.push(this.id);
      super.upgradeDeferredLocaleSubscription(active);
    }
  }
  customElements.define('locale-probe', Probe);
  const create = (id) => Object.assign(document.createElement('locale-probe'), { id });
  const text = (element) => element.shadowRoot.textContent.trim();
`;

describe('default-English locale fast path', () => {
  it('walks past a form whose control is named parentElement', () => {
    const { form, probe } = shadowingForm('parentElement');
    document.body.append(form);
    try {
      expect(hasNonDefaultLocaleAncestor(probe)).to.equal(false);
      form.setAttribute('lang', 'de');
      expect(hasNonDefaultLocaleAncestor(probe)).to.equal(true);
    } finally {
      form.remove();
    }
  });

  it('checks for a hydrated ancestor past a form whose control is named parentNode', () => {
    const { form, probe } = shadowingForm('parentNode');
    expect(hasHydratedLitAncestor(probe)).to.equal(false);
    // The element's own copy of the walk runs for a write before the first update of a server render.
    probe.attachShadow({ mode: 'open' });
    probe.locale = 'de';
    Object.assign(form, { _$litPart$: {} });
    expect(hasHydratedLitAncestor(probe)).to.equal(true);
  });

  it('observes nothing for elements in a shadow tree or a page in regional English', async () => {
    for (const lang of ['en', 'en-GB', 'de']) {
      const result = await inNewPage<unknown[]>(`
        document.documentElement.lang = '${lang}';
        ${PROBE}
        const outer = document.createElement('div');
        document.body.append(outer);
        const inner = create('inner');
        outer.attachShadow({ mode: 'open' }).append(inner);
        const probe = create('light');
        document.body.append(probe);
        await settle(inner);
        const observer = performance.getEntriesByType('resource')
          .some((entry) => entry.name.includes('internal/inherited-context-observer'));
        registerLyraLocale('de', { close: 'Schliessen' });
        outer.lang = probe.lang = 'de';
        // The first change of a page loads the observer, which takes a while on a busy machine.
        const giveUp = performance.now() + 5000;
        while (![inner, probe].every((element) => text(element) === 'Schliessen') && performance.now() < giveUp) await settle(inner);
        return [observer, text(inner), text(probe)];
      `);
      expect(result, lang).to.deep.equal([lang === 'de', 'Schliessen', 'Schliessen']);
    }
  });

  it('interpolates a text label without loading the observer and follows a later catalog', async () => {
    const result = await inNewPage<unknown[]>(`
      await load('components/lr-result-field.ts');
      const { registerLyraLocale } = await load('internal/localization.ts');
      const field = document.createElement('lr-result-field');
      field.label = 'Status';
      document.body.append(field);
      await settle(field);
      const label = () => field.shadowRoot.querySelector('[part="label"]').textContent;
      const before = label();
      const observer = performance.getEntriesByType('resource')
        .some((entry) => entry.name.includes('internal/inherited-context-observer'));
      registerLyraLocale('en', { resultFieldLabel: '[{label}]' });
      await settle(field);
      return [before, observer, label()];
    `);
    expect(result).to.deep.equal(['Status:', false, '[Status]']);
  });

  it('skips effectiveDirection on direction-agnostic lr-select placement and skips inherited-context-observer on default lr-combobox open', async () => {
    const result = await inNewPage<{
      selectDirectionReadsDefault: number;
      selectDirectionReadsDirectional: number;
    }>(`
      await load('components/lr-select.ts');
      const { LyraElement } = await load('internal/lyra-element.ts');

      const dirDesc = Object.getOwnPropertyDescriptor(LyraElement.prototype, 'effectiveDirection');
      let dirReads = 0;
      const select = document.createElement('lr-select');
      select.label = 'Choices';
      for (let i = 0; i < 10; i += 1) {
        const opt = document.createElement('lr-option');
        opt.value = 'v' + i;
        opt.textContent = 'Item ' + i;
        select.append(opt);
      }
      Object.defineProperty(select, 'effectiveDirection', {
        configurable: true,
        get() {
          dirReads += 1;
          return dirDesc.get.call(this);
        },
      });
      document.body.append(select);
      await settle(select);
      dirReads = 0;
      select.open = true;
      await settle(select);
      const selectDirectionReadsDefault = dirReads;
      select.placement = 'bottom-start';
      await settle(select);
      const selectDirectionReadsDirectional = dirReads;
      return { selectDirectionReadsDefault, selectDirectionReadsDirectional };
    `);
    expect(result.selectDirectionReadsDefault, 'default bottom placement must not read effectiveDirection').to.equal(0);
    expect(result.selectDirectionReadsDirectional, 'directional placement must read effectiveDirection').to.be.greaterThan(0);

    // Separate fresh page for lr-combobox so select's directional test cannot pre-load the observer.
    const comboResult = await inNewPage<{
      observerOnOpen: boolean;
      observerAfterFilter: boolean;
      filteredRows: number;
    }>(`
      await load('components/lr-combobox.ts');
      const hasObserver = () => performance.getEntriesByType('resource')
        .some((entry) => entry.name.includes('internal/inherited-context-observer'));
      const combo = document.createElement('lr-combobox');
      combo.label = 'Choices';
      for (let i = 0; i < 10; i += 1) {
        const opt = document.createElement('lr-option');
        opt.value = 'v' + i;
        opt.textContent = 'Item ' + i;
        combo.append(opt);
      }
      document.body.append(combo);
      await settle(combo);
      combo.open = true;
      await settle(combo);
      const observerOnOpen = hasObserver();
      const input = combo.shadowRoot.querySelector('input');
      input.value = 'Item 7';
      input.dispatchEvent(new InputEvent('input', { data: '7', inputType: 'insertText', bubbles: true, composed: true }));
      await settle(combo);
      const filteredRows = combo.shadowRoot.querySelectorAll('[role="option"]').length;
      return { observerOnOpen, observerAfterFilter: hasObserver(), filteredRows };
    `);
    expect(comboResult.observerOnOpen, 'click-opening default English lr-combobox with empty query must not load inherited-context-observer').to.equal(false);
    expect(comboResult.filteredRows).to.equal(1);
    expect(comboResult.observerAfterFilter, 'filtering lr-combobox still engages locale observation').to.equal(true);
  });

  it('keeps numeric replacements sensitive to changes of the inherited locale', async () => {
    const result = await inNewPage<string[]>(`
      ${PROBE}
      document.documentElement.lang = 'en-GB';
      class NumberProbe extends LyraElement {
        static defaultStrings = { amount: 'Total {value}' };
        render() { return this.localize('amount', undefined, { value: 1.5 }); }
      }
      customElements.define('number-probe', NumberProbe);
      const probe = document.createElement('number-probe');
      document.body.append(probe);
      await settle(probe);
      const before = text(probe);
      document.documentElement.lang = 'de';
      const giveUp = performance.now() + 5000;
      while (text(probe) === before && performance.now() < giveUp) await settle(probe);
      return [before, text(probe)];
    `);
    expect(result).to.deep.equal(['Total 1.5', 'Total 1,5']);
  });

  it('follows English messages registered after English metadata', async () => {
    const result = await inNewPage<string[]>(`
      ${PROBE}
      registerLyraLocale('en', {}, { dir: 'ltr' });
      const mounted = create('mounted');
      document.body.append(mounted);
      await settle(mounted);
      const before = text(mounted);
      registerLyraLocale('en', { close: 'Dismiss' });
      await settle(mounted);
      const fresh = create('fresh');
      document.body.append(fresh);
      await settle(fresh);
      return [before, text(mounted), text(fresh)];
    `);
    expect(result).to.deep.equal(['Close', 'Dismiss', 'Dismiss']);
  });

  it('does not hold an element that was changed and removed in one task', async () => {
    const enrolled = await inNewPage<string[]>(`
      ${PROBE}
      const kept = create('kept');
      const removed = create('removed');
      document.body.append(kept, removed);
      await settle(removed);
      removed.heading = 'changed';
      removed.remove();
      await settle(removed);
      registerLyraLocale('fr', { close: 'Fermer' });
      return upgraded;
    `);
    expect(enrolled).to.deep.equal(['kept']);
  });

  it('looks at its ancestors once, not in every render', async () => {
    const result = await inNewPage<unknown[]>(`
      const outer = document.createElement('div');
      let looks = 0;
      const read = Element.prototype.getAttribute;
      Element.prototype.getAttribute = function (name) {
        if (this === outer && name === 'lang') looks++;
        return read.call(this, name);
      };
      ${PROBE}
      const probe = create('probe');
      outer.append(probe);
      document.body.append(outer);
      await settle(probe);
      const first = looks;
      for (const heading of ['a', 'b', 'c']) {
        probe.heading = heading;
        await settle(probe);
      }
      return [first > 0, looks - first];
    `, { production: true });
    expect(result).to.deep.equal([true, 0]);
  });

  for (const [title, before, after] of [
    ['language set before the first catalog', "outer.lang = 'fr';", "registerLyraLocale('fr', FR);"],
    ['language set after the first catalog', "registerLyraLocale('fr', FR);", "outer.lang = 'fr';"],
    ['move under another language before the first catalog', 'french.append(probe);', "registerLyraLocale('fr', FR);"],
  ] as const) {
    it(`an element that rendered again follows a ${title}`, async () => {
      const result = await inNewPage<unknown[]>(`
        ${PROBE}
        const FR = { close: 'Fermer' };
        const outer = document.createElement('div');
        const french = Object.assign(document.createElement('div'), { lang: 'fr' });
        document.body.append(outer, french);
        const probe = create('probe');
        outer.append(probe);
        await settle(probe);
        ${before}
        probe.heading = 'changed';
        await settle(probe);
        const between = text(probe);
        ${after}
        // The first change of a page loads the observer, which takes a while on a busy machine.
        const giveUp = performance.now() + 5000;
        while (text(probe) !== 'Fermer' && performance.now() < giveUp) await settle(probe);
        return [between, text(probe)];
      `, { production: true });
      expect(result).to.deep.equal(['Close', 'Fermer']);
    });
  }

  it('formats numbers and plurals for a language set after an element rendered plain text', async () => {
    const result = await inNewPage<string[]>(`
      ${PROBE}
      class Mixed extends LyraElement {
        static properties = { amount: {} };
        static defaultStrings = {
          close: 'Close', named: 'Close {name}', total: 'Total {value}', files: { one: '{count} file', other: '{count} files' },
        };
        render() {
          return this.amount === undefined ? this.localize('close') : [
            this.localize('named', undefined, { name: 'it' }),
            this.localize('total', undefined, { value: this.amount }),
            this.localize('files', undefined, { count: this.amount }),
          ].join('|');
        }
      }
      customElements.define('mixed-probe', Mixed);
      const outer = document.createElement('div');
      const probe = document.createElement('mixed-probe');
      outer.append(probe);
      document.body.append(outer);
      await settle(probe);
      const before = text(probe);
      outer.lang = 'de';
      probe.amount = 1.5;
      await settle(probe);
      return [before, text(probe)];
    `, { production: true });
    expect(result).to.deep.equal(['Close', 'Close it|Total 1,5|1,5 files']);
  });

  it('warns in development about a language without a catalog that was set between two renders', async () => {
    const result = await inNewPage<unknown[]>(`
      ${PROBE}
      const outer = document.createElement('div');
      const probe = create('probe');
      outer.append(probe);
      document.body.append(outer);
      await settle(probe);
      globalThis.litIssuedWarnings ??= new Set();
      const warnings = [];
      console.warn = (message) => warnings.push(String(message));
      outer.lang = 'fr';
      probe.heading = 'changed';
      await settle(probe);
      return [text(probe), warnings.filter((message) => message.includes('close') && message.includes('fr')).length];
    `);
    expect(result).to.deep.equal(['Close', 1]);
  });

  it('follows later locale changes after it was detached while a locale was registered', async () => {
    const texts = await inNewPage<string[]>(`
      ${PROBE}
      const idle = create('idle');
      const changed = create('changed');
      document.body.append(idle, changed);
      await settle(changed);
      idle.remove();
      changed.heading = 'changed';
      changed.remove();
      await settle(changed);
      registerLyraLocale('de', { close: 'Schliessen' });
      document.body.append(idle, changed);
      await settle(changed);
      const before = [text(idle), text(changed)];
      setLyraLocale('de');
      await settle(changed);
      return [...before, text(idle), text(changed)];
    `);
    expect(texts).to.deep.equal(['Close', 'Close', 'Schliessen', 'Schliessen']);
  });

  it('follows the locale of a shadow tree it moved into before any locale was registered', async () => {
    const texts = await inNewPage<string[]>(`
      ${PROBE}
      const probe = create('moved');
      document.body.append(probe);
      await settle(probe);
      const outer = document.createElement('div');
      outer.attachShadow({ mode: 'open' }).append(probe);
      document.body.append(outer);
      await settle(probe);
      registerLyraLocale('de', { close: 'Schliessen' });
      outer.lang = 'de';
      await settle(probe);
      return [text(probe)];
    `);
    expect(texts).to.deep.equal(['Schliessen']);
  });

  it('mounts guarded components without loading the observer on default English when no locale-formatted value is shown', async () => {
    const cases: Array<[string, string, unknown[]]> = [
      [
        'lr-select',
        `
        await load('components/lr-select.ts');
        await load('components/lr-option.ts');
        const { registerLyraLocale } = await load('internal/localization.ts');
        const el = document.createElement('lr-select');
        el.innerHTML = '<lr-option value="a">Alpha</lr-option><lr-option value="b">Beta</lr-option>';
        document.body.append(el);
        await settle(el);
        const observer = performance.getEntriesByType('resource')
          .some((entry) => entry.name.includes('internal/inherited-context-observer'));
        const trigger = () => el.shadowRoot.querySelector('[part="trigger"]');
        el.strings = { select: 'Pick one' };
        await settle(el);
        const withStrings = trigger().getAttribute('aria-label');
        el.strings = {};
        registerLyraLocale('de', { select: 'Auswaehlen' });
        document.documentElement.lang = 'de';
        const giveUp = performance.now() + 5000;
        while (trigger().getAttribute('aria-label') !== 'Auswaehlen' && performance.now() < giveUp) await settle(el);
        return [observer, withStrings, trigger().getAttribute('aria-label')];
        `,
        [false, 'Pick one', 'Auswaehlen'],
      ],
      [
        'lr-toast-item',
        `
        await load('components/lr-toast-item.ts');
        const { registerLyraLocale } = await load('internal/localization.ts');
        const el = document.createElement('lr-toast-item');
        el.textContent = 'Saved';
        document.body.append(el);
        await settle(el);
        const observer = performance.getEntriesByType('resource')
          .some((entry) => entry.name.includes('internal/inherited-context-observer'));
        const closeBtn = () => el.shadowRoot.querySelector('[part="close-button"]');
        el.strings = { closeWithContext: 'Dismiss {snippet}' };
        await settle(el);
        const withStrings = closeBtn().getAttribute('aria-label');
        el.strings = {};
        registerLyraLocale('de', { closeWithContext: 'Schliessen: {snippet}' });
        document.documentElement.lang = 'de';
        const giveUp = performance.now() + 5000;
        while (closeBtn().getAttribute('aria-label') !== 'Schliessen: Saved' && performance.now() < giveUp) await settle(el);
        return [observer, withStrings, closeBtn().getAttribute('aria-label')];
        `,
        [false, 'Dismiss Saved', 'Schliessen: Saved'],
      ],
      [
        'lr-pptx-viewer',
        `
        await load('components/lr-pptx-viewer.ts');
        const { registerLyraLocale } = await load('internal/localization.ts');
        const el = document.createElement('lr-pptx-viewer');
        document.body.append(el);
        await settle(el);
        const observer = performance.getEntriesByType('resource')
          .some((entry) => entry.name.includes('internal/inherited-context-observer'));
        const baseLabel = () => el.shadowRoot.querySelector('[part="base"]').getAttribute('aria-label');
        el.strings = { pptxViewerLabel: 'Deck' };
        await settle(el);
        const withStrings = baseLabel();
        el.strings = {};
        registerLyraLocale('de', { pptxViewerLabel: 'Praesentation' });
        document.documentElement.lang = 'de';
        const giveUp = performance.now() + 5000;
        while (baseLabel() !== 'Praesentation' && performance.now() < giveUp) await settle(el);
        return [observer, withStrings, baseLabel()];
        `,
        [false, 'Deck', 'Praesentation'],
      ],
      [
        'lr-entity-card (text-only properties)',
        `
        await load('components/lr-entity-card.ts');
        const { registerLyraLocale } = await load('internal/localization.ts');
        const el = document.createElement('lr-entity-card');
        el.entity = { id: 'e1', label: 'Node A', properties: { tag: 'core' } };
        document.body.append(el);
        await settle(el);
        const observer = performance.getEntriesByType('resource')
          .some((entry) => entry.name.includes('internal/inherited-context-observer'));
        const focusBtn = () => el.shadowRoot.querySelector('[part="focus-button"]').textContent.trim();
        el.strings = { focusInGraph: 'Locate' };
        await settle(el);
        const withStrings = focusBtn();
        el.strings = {};
        registerLyraLocale('de', { focusInGraph: 'Fokussieren' });
        document.documentElement.lang = 'de';
        const giveUp = performance.now() + 5000;
        while (focusBtn() !== 'Fokussieren' && performance.now() < giveUp) await settle(el);
        return [observer, withStrings, focusBtn()];
        `,
        [false, 'Locate', 'Fokussieren'],
      ],
      [
        'lr-key-value-input (empty)',
        `
        await load('components/lr-key-value-input.ts');
        const { registerLyraLocale } = await load('internal/localization.ts');
        const el = document.createElement('lr-key-value-input');
        document.body.append(el);
        await settle(el);
        const observer = performance.getEntriesByType('resource')
          .some((entry) => entry.name.includes('internal/inherited-context-observer'));
        const addBtn = () => el.shadowRoot.querySelector('[part="add-button"]').textContent.trim();
        el.strings = { keyValueInputAdd: 'New row' };
        await settle(el);
        const withStrings = addBtn();
        el.strings = {};
        registerLyraLocale('de', { keyValueInputAdd: 'Eintrag hinzufuegen' });
        document.documentElement.lang = 'de';
        const giveUp = performance.now() + 5000;
        while (addBtn() !== 'Eintrag hinzufuegen' && performance.now() < giveUp) await settle(el);
        return [observer, withStrings, addBtn()];
        `,
        [false, 'New row', 'Eintrag hinzufuegen'],
      ],
    ];
    for (const [name, script, expected] of cases) {
      const result = await inNewPage<unknown[]>(script);
      expect(result, name).to.deep.equal(expected);
    }
  });
});

describe('LyraElement when an on-demand chunk cannot be loaded', () => {
  it('asks for a failed chunk again while an element waits for it, and only then', async () => {
    let attempts = 0;
    let waiting = true;
    const received: string[] = [];
    const load = loadWhileNeeded(async () => {
      attempts += 1;
      if (attempts < 3) throw new Error('chunk unavailable');
      return 'chunk';
    }, () => waiting, (chunk) => received.push(chunk), 5);
    load();
    load();
    expect(attempts, 'one request at a time').to.equal(1);
    await waitUntil(() => received.length > 0, 'the timer repeats the request');
    load();
    expect([attempts, received]).to.deep.equal([3, ['chunk']]);

    attempts = 0;
    waiting = false;
    const idle = loadWhileNeeded(async () => { attempts += 1; throw new Error('chunk unavailable'); }, () => waiting, () => {}, 5);
    idle();
    // wait-reason: proves that no timer fires, so it must outlast the retry delay.
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(attempts, 'nothing waits, so nothing repeats').to.equal(1);
    idle();
    expect(attempts, 'the next use asks again').to.equal(2);

    waiting = true;
    idle();
    await waitUntil(() => attempts > 3, 'the timer runs while an element waits');
    waiting = false;
    const stopped = attempts;
    // wait-reason: proves that no timer fires, so it must outlast the retry delay.
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(attempts - stopped, 'it stops with the last waiting element').to.be.lessThan(2);
    const settled = attempts;
    // wait-reason: proves that no timer fires, so it must outlast the retry delay.
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(attempts).to.equal(settled);
  });

  it('replaces the server render and runs the queued seeds without the hydration chunk', async () => {
    const result = await inNewPage<Record<string, unknown>>(`
      await load('hydration.ts');
      ${PROBE}
      const seeds = [];
      class Served extends LyraElement {
        willUpdate() { this.seedFirstRenderState(() => seeds.push('update')); }
        connectedCallback() { super.connectedCallback(); this.seedFirstRenderState(() => seeds.push('connect')); }
        render() { return 'client'; }
      }
      customElements.define('served-probe', Served);
      const served = document.createElement('served-probe');
      served.attachShadow({ mode: 'open' }).innerHTML =
        '<style>:host { padding-top: 7px; }</style><!--lit-part--><b>server</b><!--/lit-part-->';
      document.body.append(served);
      await settle(served);
      return {
        seeds, text: served.shadowRoot.textContent.replace(/:host[^}]*}/, '').trim(),
        hydrating: served.hydratingServerShadow, padding: getComputedStyle(served).paddingTop,
      };
    `, { blocked: ['internal/lyra-element-hydration'] });
    expect(result).to.deep.equal({ seeds: ['connect', 'update'], text: 'client', hydrating: false, padding: '7px' });
  });

  it('replaces the server render when neither Lit nor the hydration chunk can hydrate it', async () => {
    const result = await inNewPage<Record<string, unknown>>(`
      ${PROBE}
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(':host { display: block; padding-top: 7px; }');
      class Served extends LyraElement {
        static styles = [LyraElement.styles, sheet];
        static properties = { word: {} };
        render() { return this.word ?? 'client'; }
      }
      customElements.define('served-probe', Served);
      const served = document.createElement('served-probe');
      served.attachShadow({ mode: 'open' }).innerHTML =
        '<style>:host { padding-top: 7px; }</style><!--lit-part--><b>server</b><!--/lit-part-->';
      document.body.append(served);
      await settle(served);
      const first = served.shadowRoot.textContent.trim();
      served.word = 'changed';
      await settle(served);
      return {
        first, later: served.shadowRoot.textContent.trim(), elements: served.shadowRoot.childElementCount,
        hydrating: served.hydratingServerShadow, padding: getComputedStyle(served).paddingTop,
      };
    `, { blocked: ['internal/lyra-element-hydration'] });
    expect(result).to.deep.equal({ first: 'client', later: 'changed', elements: 0, hydrating: false, padding: '7px' });
  });

  for (const blocked of [[], ['internal/lyra-cross-document-styles']]) {
    it(`styles an element at once in another document${blocked.length ? ', also without the chunk' : ''}`, async () => {
      const result = await inNewPage<unknown[]>(`
      ${PROBE}
        class Styled extends Probe { static styles = [LyraElement.styles, sheet()]; }
        function sheet() {
          const css = new CSSStyleSheet();
          css.replaceSync(':host { display: block; padding-top: 9px; }');
          return css;
        }
        customElements.define('styled-probe', Styled);
        const element = document.createElement('styled-probe');
        document.body.append(element);
        await settle(element);
        const frame = document.createElement('iframe');
        document.body.append(frame);
        const target = frame.contentDocument;
        target.body.append(element);
        const padding = () => target.defaultView.getComputedStyle(element).paddingTop;
        const first = padding();
        await settle(element);
        const copies = element.shadowRoot.adoptedStyleSheets
          .filter((entry) => [...entry.cssRules].some((rule) => rule.cssText.includes('9px'))).length;
        const fresh = target.adoptNode(document.createElement('styled-probe'));
        target.body.append(fresh);
        await settle(fresh);
        return [first, padding(), copies, target.defaultView.getComputedStyle(fresh).paddingTop];
      `, { blocked });
      expect(result).to.deep.equal(['9px', '9px', 1, '9px']);
    });
  }
});

it('does not keep the elements of a removed iframe', async () => {
  const enrolled = await inNewPage<string[]>(`
    const collected = new Set();
    const NativeWeakRef = WeakRef;
    globalThis.WeakRef = class extends NativeWeakRef {
      deref() {
        const target = super.deref();
        return [target, target?.ownerDocument, target?.root].some((kept) => collected.has(kept)) ? undefined : target;
      }
    };
    ${PROBE}
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const kept = create('kept');
    const framed = create('framed');
    const moved = create('moved');
    document.body.append(kept);
    frame.contentDocument.body.append(framed, moved);
    await settle(framed);
    document.body.append(moved);
    await settle(moved);
    collected.add(frame.contentDocument);
    frame.remove();
    registerLyraLocale('fr', { close: 'Fermer' });
    return upgraded;
  `);
  expect(enrolled).to.deep.equal(['kept', 'moved']);
});

it('updates an element moved out of a removed iframe after English messages were registered', async () => {
  const rendered = await inNewPage<string>(`
    ${PROBE}
    const frame = document.createElement('iframe');
    document.body.append(frame);
    const framed = create('framed');
    frame.contentDocument.body.append(framed);
    await settle(framed);
    frame.remove();
    registerLyraLocale('en', { close: 'Dismiss' });
    document.body.append(framed);
    await settle(framed);
    return text(framed);
  `);
  expect(rendered).to.equal('Dismiss');
});

it('serves the other elements when two fail on the first locale change', async () => {
  const result = await inNewPage<string[]>(`
    ${PROBE}
    const secondFailure = [];
    class Failing extends Probe {
      upgradeDeferredLocaleSubscription() { throw this.failure; }
    }
    customElements.define('failing-probe', Failing);
    const failing = [new Error('upgrade failure'), secondFailure].map(failure =>
      Object.assign(document.createElement('failing-probe'), { failure }));
    const other = create('other');
    document.body.append(...failing, other);
    await settle(other);
    let reported = 'nothing';
    try { registerLyraLocale('fr', { close: 'Fermer' }); } catch (error) {
      reported = [error.name, error.errors.length, error.errors[0].message, error.errors[1] === secondFailure].join();
    }
    setLyraLocale('fr');
    await settle(other);
    return [reported, text(other)];
  `);
  expect(result).to.deep.equal(['AggregateError,2,upgrade failure,true', 'Fermer']);
});
