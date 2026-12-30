import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { twoFrames } from '../../../../test/frames.js';
import { formatPlainInteger, resolveIntlLocale } from '../../../internal/intl-cache.js';
import '../../lr-combobox.js';
import '../../lr-option.js';
import '../../lr-select.js';
import type { LyraCombobox } from '../combobox/combobox.class.js';
import type { LyraSelect } from './select.class.js';

function optionsMarkup(count: number): string {
  return Array.from({ length: count }, (_, index) => `<lr-option value="v${index}">Item ${index}</lr-option>`).join('');
}

async function mountPicker<T extends LyraSelect | LyraCombobox>(
  tag: 'lr-select' | 'lr-combobox',
  count: number,
  attrs = '',
): Promise<T> {
  const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
  wrapper.innerHTML = `<${tag} label="Pick" ${attrs}>${optionsMarkup(count)}</${tag}>`;
  const field = wrapper.querySelector<T>(tag)!;
  await field.updateComplete;
  await twoFrames();
  return field;
}

const TRACKED_HOST_PROPERTIES = new Set([
  '--lr-positioning-strategy',
  '--_lr-positioning-strategy-default',
  '--lr-overlay-stack-base',
]);

function spyHostOverlayStyleReads(host: HTMLElement, listbox: HTMLElement): {
  readonly counts: { postUnhide: number; postStackIndex: number };
  restore(): void;
} {
  const counts = { postUnhide: 0, postStackIndex: 0 };
  const originalComputed = window.getComputedStyle;
  const originalGetPropertyValue = CSSStyleDeclaration.prototype.getPropertyValue;
  const ownerByStyle = new WeakMap<CSSStyleDeclaration, Element>();
  window.getComputedStyle = function (this: Window, element: Element, pseudo?: string | null) {
    const style = originalComputed.call(window, element, pseudo);
    ownerByStyle.set(style, element);
    return style;
  } as typeof window.getComputedStyle;
  CSSStyleDeclaration.prototype.getPropertyValue = function (this: CSSStyleDeclaration, name: string) {
    if (ownerByStyle.get(this) === host && TRACKED_HOST_PROPERTIES.has(name)) {
      if (!listbox.hidden) counts.postUnhide += 1;
      if (host.style.getPropertyValue('--lr-overlay-stack-index') !== '') counts.postStackIndex += 1;
    }
    return originalGetPropertyValue.call(this, name);
  };
  return {
    counts,
    restore: () => {
      window.getComputedStyle = originalComputed;
      CSSStyleDeclaration.prototype.getPropertyValue = originalGetPropertyValue;
    },
  };
}

describe('picker open style-read, solid-surface glass, and cold-number formatting invariants', () => {
  it('avoids host positioning-strategy and stack-base reads after unhiding the listbox or writing stack index on lr-select open', async () => {
    const select = await mountPicker<LyraSelect>('lr-select', 20);
    const listbox = select.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;

    // Warm up one open/close cycle so lazy positioning and context modules are already loaded.
    await select.show();
    await select.hide();
    await twoFrames();

    const spy = spyHostOverlayStyleReads(select, listbox);
    try {
      const shown = select.show();
      await select.updateComplete;
      await waitUntil(() => listbox.hasAttribute('data-positioned'), 'select listbox positioned');
      await shown;
    } finally {
      spy.restore();
    }

    expect(spy.counts.postUnhide, 'no host strategy/stack-base read after listbox unhides').to.equal(0);
    expect(spy.counts.postStackIndex, 'no host strategy/stack-base read after --lr-overlay-stack-index write').to.equal(0);

    // Cascading --lr-positioning-strategy still applies when pre-read before render.
    await select.hide();
    select.style.setProperty('--lr-positioning-strategy', 'fixed');
    await select.show();
    await waitUntil(() => listbox.hasAttribute('data-positioned'));
    expect(listbox.style.position).to.equal('fixed');
    await select.hide();
  });

  it('avoids host positioning-strategy and stack-base reads after unhiding the listbox or writing stack index on lr-combobox open', async () => {
    const combobox = await mountPicker<LyraCombobox>('lr-combobox', 20);
    const listbox = combobox.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;

    await combobox.show();
    await combobox.hide();
    await twoFrames();

    const spy = spyHostOverlayStyleReads(combobox, listbox);
    try {
      const shown = combobox.show();
      await combobox.updateComplete;
      await waitUntil(() => listbox.hasAttribute('data-positioned'), 'combobox listbox positioned');
      await shown;
    } finally {
      spy.restore();
    }

    expect(spy.counts.postUnhide, 'no host strategy/stack-base read after listbox unhides').to.equal(0);
    expect(spy.counts.postStackIndex, 'no host strategy/stack-base read after --lr-overlay-stack-index write').to.equal(0);

    // Cascading --lr-positioning-strategy still overrides combobox default fixed strategy.
    await combobox.hide();
    combobox.style.setProperty('--lr-positioning-strategy', 'absolute');
    await combobox.show();
    await waitUntil(() => listbox.hasAttribute('data-positioned'));
    expect(listbox.style.position).to.equal('absolute');
    await combobox.hide();
  });

  it('formats large English overflow counts without cold Intl.NumberFormat construction', async () => {
    const combobox = await mountPicker<LyraCombobox>('lr-combobox', 1200, 'lang="en-AU" max-render="5"');
    const select = await mountPicker<LyraSelect>('lr-select', 10, 'lang="en-CA"');

    const NativeNumberFormat = Intl.NumberFormat;
    let ctorCalls = 0;
    const TrackedNumberFormat = new Proxy(NativeNumberFormat, {
      construct(target, args, newTarget) {
        ctorCalls += 1;
        return Reflect.construct(target, args, newTarget);
      },
      apply(target, thisArg, args) {
        ctorCalls += 1;
        return Reflect.apply(target, thisArg, args);
      },
    });
    Intl.NumberFormat = TrackedNumberFormat;
    try {
      await combobox.show();
      await combobox.updateComplete;
      const overflow = combobox.shadowRoot!.querySelector('[part="option-overflow"]');
      expect(overflow?.textContent ?? '').to.include('1,195');

      const formatted = (select as unknown as { formatLocaleNumber(value: number): string }).formatLocaleNumber(9800);
      expect(formatted).to.equal('9,800');
      expect(formatPlainInteger('en-NZ', 1_234_567)).to.equal('1,234,567');
      expect(ctorCalls, 'cold English grouped integers bypass Intl.NumberFormat').to.equal(0);
    } finally {
      Intl.NumberFormat = NativeNumberFormat;
    }
  });

  it('matches Intl.NumberFormat across verified fast locales, regional fallbacks, and edge values', () => {
    const fastGroupedLocales = [
      '', 'auto', 'und', 'en', 'en-US', 'en-GB', 'en-AU', 'en-CA',
      'en-NZ', 'en-IE', 'en-SG', 'en-HK', 'en-PH', 'en-001',
    ];
    const fallbackLocales = [
      'en-IN', 'en-ZA', 'en-DE', 'de-DE', 'fr-FR', 'es-ES', 'pl-PL',
      'ar-EG', 'fa', 'ja', 'en-US-u-nu-arab',
    ];
    const values = [0, 1, 9, 42, 999, 1000, 9800, 10000, 100000, 1234567, Number.MAX_SAFE_INTEGER, -1, -0, 1.5, NaN, Infinity];
    for (const locale of [...fastGroupedLocales, ...fallbackLocales]) {
      const expectedFormat = new Intl.NumberFormat(resolveIntlLocale(locale));
      for (const value of values) {
        expect(formatPlainInteger(locale, value), `${locale} (${String(value)})`).to.equal(expectedFormat.format(value));
      }
    }
  });

  it('skips redundant solid-surface GlassScrollLayer measurements on subsequent open listbox renders while still switching to glass', async () => {
    const select = await mountPicker<LyraSelect>('lr-select', 10);
    select.style.setProperty('--_lr-surface-enabled', '0');
    const listbox = select.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;

    await select.show();
    await waitUntil(() => listbox.hasAttribute('data-positioned'));
    for (let index = 0; index < 3; index += 1) await nextFrame();

    let surfaceReads = 0;
    const original = window.getComputedStyle;
    window.getComputedStyle = function (this: Window, element: Element, pseudo?: string | null) {
      if (element === listbox) surfaceReads += 1;
      return original.call(window, element, pseudo);
    } as typeof window.getComputedStyle;

    try {
      for (let index = 0; index < 4; index += 1) {
        select.requestUpdate();
        await select.updateComplete;
        await nextFrame();
      }
    } finally {
      window.getComputedStyle = original;
    }

    expect(surfaceReads, 'solid listbox does not re-measure glass layer on every host render').to.equal(0);

    // Switching from solid to glass still measures and populates the glass layer viewport variables.
    select.style.removeProperty('--_lr-surface-enabled');
    window.dispatchEvent(new CustomEvent('lr-style-change'));
    const layer = listbox.querySelector<HTMLElement>('.glass-scroll-layer')!;
    await waitUntil(() => parseFloat(layer.style.getPropertyValue('--_lr-glass-viewport-width')) > 0, 'switched to glass');
    await select.hide();
  });
});
