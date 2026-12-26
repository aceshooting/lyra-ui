import { expect, fixture } from '@open-wc/testing';
import { html as litHtml, LitElement, type PropertyValues } from 'lit';
import { property } from 'lit/decorators.js';
import {
  literalSetConverter,
  normalizedOptionalProperty,
  optionalLiteralSetConverter,
  repairReflectedAttribute,
} from './converters.js';
import { installDeprecatedAliases } from './deprecated-aliases.js';
import { LyraElement } from './lyra-element.js';
import { horizontalOrientationConverter, type LyraOrientation } from './shared-unions.js';
import {
  optionalSizeConverter,
  requiredSizeConverter,
  sizeConverter,
  variantConverter,
  type LyraSize,
  type LyraVariant,
} from './variants.js';

let sequence = 0;
const nextTag = (prefix: string): string => `lr-norm-reflected-${prefix}-${++sequence}`;

type DemoMode = 'alpha' | 'beta';

const omitDefaultModeConverter = Object.freeze({
  fromAttribute(value: string | null): DemoMode {
    return value === 'beta' ? 'beta' : 'alpha';
  },
  toAttribute(value: DemoMode): string | null {
    return value === 'beta' ? 'beta' : null;
  },
  normalize(value: unknown): DemoMode {
    return value === 'beta' ? 'beta' : 'alpha';
  },
  normalizeReflected(host: Element, attribute: string, value: unknown): DemoMode {
    const normalized: DemoMode = value === 'beta' ? 'beta' : 'alpha';
    repairReflectedAttribute(host, attribute, normalized === 'beta' ? 'beta' : undefined);
    return normalized;
  },
});

const trimmingVariantConverter = Object.freeze({
  fromAttribute(value: string | null): LyraVariant {
    const cleaned = typeof value === 'string' ? value.trim().toLowerCase() : '';
    return variantConverter('neutral').normalize(cleaned);
  },
  toAttribute(value: LyraVariant): string {
    return variantConverter('neutral').normalize(value);
  },
  normalize(value: unknown): LyraVariant {
    const cleaned = typeof value === 'string' ? value.trim().toLowerCase() : '';
    return variantConverter('neutral').normalize(cleaned);
  },
  normalizeReflected(host: Element, attribute: string, value: unknown): LyraVariant {
    const normalized = this.normalize(value);
    repairReflectedAttribute(host, attribute, normalized);
    return normalized;
  },
});

/** Converter that exposes only `normalizeReflected()` (no standalone `normalize()`). */
const reflectedOnlyConverter = Object.freeze({
  fromAttribute(value: string | null): DemoMode {
    return value === 'beta' ? 'beta' : 'alpha';
  },
  toAttribute(value: DemoMode): string {
    return value === 'beta' ? 'beta' : 'alpha';
  },
  normalizeReflected(host: Element, attribute: string, value: unknown): DemoMode {
    const normalized: DemoMode = value === 'beta' ? 'beta' : 'alpha';
    repairReflectedAttribute(host, attribute, normalized);
    return normalized;
  },
});

const TAB_CONVERTER = literalSetConverter(['overview', 'details'] as const, 'overview');
const OPTIONAL_ALIGN_CONVERTER = optionalLiteralSetConverter(['start', 'end'] as const);
const ATTENTION_CONVERTER = literalSetConverter(['none', 'pulse', 'bounce'] as const, 'none');

class PlainReflectedProbe extends LyraElement {
  @property({ reflect: true, converter: requiredSizeConverter }) size: LyraSize = 'm';
  @property({ reflect: true, converter: variantConverter('neutral') }) variant: LyraVariant = 'neutral';
  @property({ reflect: true, converter: horizontalOrientationConverter })
  orientation: LyraOrientation = 'horizontal';
  @property({ reflect: true, attribute: 'active-tab', converter: TAB_CONVERTER })
  activeTab: 'overview' | 'details' = 'overview';
  @property({ reflect: true, attribute: 'opt-size', converter: optionalSizeConverter })
  optSize?: LyraSize;
  @property({ reflect: true, converter: omitDefaultModeConverter })
  omitMode: DemoMode = 'alpha';
  @property({ reflect: true, useDefault: true, converter: ATTENTION_CONVERTER })
  attention: 'none' | 'pulse' | 'bounce' = 'none';
  @property({ reflect: true, attribute: 'trim-variant', converter: trimmingVariantConverter })
  trimVariant: LyraVariant = 'neutral';
  @property({ reflect: true, attribute: 'reflected-only', converter: reflectedOnlyConverter })
  reflectedOnly: DemoMode = 'alpha';

  updates = 0;
  lastChanged = new Map<PropertyKey, unknown>();

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    this.lastChanged = new Map(changed);
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.updates += 1;
  }

  override render() {
    return litHtml`<span>${this.size}:${this.variant}:${this.orientation}:${this.activeTab}</span>`;
  }
}

const PLAIN_TAG = nextTag('plain');
customElements.define(PLAIN_TAG, PlainReflectedProbe);

describe('LyraElement automatic normalizeReflected() on finalized reactive properties', () => {
  it('normalizes direct JS writes synchronously, reflects canonical attributes, and skips no-op updates', async () => {
    const el = await fixture<PlainReflectedProbe>(`<${PLAIN_TAG}></${PLAIN_TAG}>`);
    expect(el.size).to.equal('m');
    expect(el.getAttribute('size')).to.equal('m');
    expect(el.variant).to.equal('neutral');
    expect(el.getAttribute('variant')).to.equal('neutral');
    expect(el.orientation).to.equal('horizontal');
    expect(el.getAttribute('orientation')).to.equal('horizontal');
    expect(el.activeTab).to.equal('overview');
    expect(el.getAttribute('active-tab')).to.equal('overview');
    expect(el.optSize).to.equal(undefined);
    expect(el.hasAttribute('opt-size')).to.equal(false);
    expect(el.omitMode).to.equal('alpha');
    expect(el.hasAttribute('omitmode')).to.equal(false);
    expect(el.attention).to.equal('none');
    expect(el.hasAttribute('attention')).to.equal(false);

    const baselineUpdates = el.updates;

    // Invalid writes that normalize to the current values do not schedule an update.
    el.size = 'HUGE' as never;
    el.variant = '  DANGER  ' as never;
    el.orientation = '' as never;
    el.activeTab = 'unknown' as never;
    el.optSize = 'HUGE' as never;
    el.omitMode = 'invalid' as never;
    el.reflectedOnly = 'bogus' as never;
    expect(el.size).to.equal('m');
    expect(el.variant).to.equal('neutral');
    expect(el.orientation).to.equal('horizontal');
    expect(el.activeTab).to.equal('overview');
    expect(el.optSize).to.equal(undefined);
    expect(el.omitMode).to.equal('alpha');
    expect(el.reflectedOnly).to.equal('alpha');
    expect(el.isUpdatePending).to.equal(false);
    expect(el.updates).to.equal(baselineUpdates);

    // Valid JS writes update synchronously and reflect on update.
    el.size = 'l';
    el.variant = 'danger';
    el.orientation = 'vertical';
    el.activeTab = 'details';
    el.optSize = 's';
    el.omitMode = 'beta';
    el.trimVariant = '  DANGER  ' as never;
    expect(el.size).to.equal('l');
    expect(el.variant).to.equal('danger');
    expect(el.orientation).to.equal('vertical');
    expect(el.activeTab).to.equal('details');
    expect(el.optSize).to.equal('s');
    expect(el.omitMode).to.equal('beta');
    expect(el.trimVariant).to.equal('danger');
    await el.updateComplete;
    expect(el.updates).to.equal(baselineUpdates + 1);
    expect(el.getAttribute('size')).to.equal('l');
    expect(el.getAttribute('variant')).to.equal('danger');
    expect(el.getAttribute('orientation')).to.equal('vertical');
    expect(el.getAttribute('active-tab')).to.equal('details');
    expect(el.getAttribute('opt-size')).to.equal('s');
    expect(el.getAttribute('omitmode')).to.equal('beta');
    expect(el.getAttribute('trim-variant')).to.equal('danger');

    // Invalid writes when current values are non-default normalize synchronously and repair DOM attributes.
    el.size = 'HUGE' as never;
    el.variant = 'BOGUS' as never;
    el.orientation = '   ' as never;
    el.activeTab = '' as never;
    el.optSize = 'HUGE' as never;
    el.omitMode = 'BOGUS' as never;
    expect(el.size).to.equal('m');
    expect(el.getAttribute('size')).to.equal('m');
    expect(el.variant).to.equal('neutral');
    expect(el.getAttribute('variant')).to.equal('neutral');
    expect(el.orientation).to.equal('horizontal');
    expect(el.getAttribute('orientation')).to.equal('horizontal');
    expect(el.activeTab).to.equal('overview');
    expect(el.getAttribute('active-tab')).to.equal('overview');
    expect(el.optSize).to.equal(undefined);
    expect(el.hasAttribute('opt-size')).to.equal(false);
    expect(el.omitMode).to.equal('alpha');
    expect(el.hasAttribute('omitmode')).to.equal(false);
    await el.updateComplete;
    expect(el.updates).to.equal(baselineUpdates + 2);
    expect(el.lastChanged.get('size')).to.equal('l');
    expect(el.lastChanged.get('variant')).to.equal('danger');
    expect(el.lastChanged.get('orientation')).to.equal('vertical');
    expect(el.lastChanged.get('optSize')).to.equal('s');
    expect(el.lastChanged.get('omitMode')).to.equal('beta');
  });

  it('repairs invalid HTML attributes and handles removeAttribute without infinite loops', async () => {
    const el = await fixture<PlainReflectedProbe>(
      `<${PLAIN_TAG} size="HUGE" variant="BOGUS" opt-size="HUGE" active-tab="nope" trim-variant="  SUCCESS  "></${PLAIN_TAG}>`,
    );
    expect(el.size).to.equal('m');
    expect(el.getAttribute('size')).to.equal('m');
    expect(el.variant).to.equal('neutral');
    expect(el.getAttribute('variant')).to.equal('neutral');
    expect(el.optSize).to.equal(undefined);
    expect(el.hasAttribute('opt-size')).to.equal(false);
    expect(el.activeTab).to.equal('overview');
    expect(el.getAttribute('active-tab')).to.equal('overview');
    expect(el.trimVariant).to.equal('success');
    expect(el.getAttribute('trim-variant')).to.equal('success');

    // Subsequent setAttribute with valid and invalid values stays synchronized.
    el.setAttribute('size', 'xl');
    expect(el.size).to.equal('xl');
    expect(el.getAttribute('size')).to.equal('xl');
    await el.updateComplete;

    el.setAttribute('size', 'NOT_A_SIZE');
    expect(el.size).to.equal('m');
    expect(el.getAttribute('size')).to.equal('m');
    await el.updateComplete;

    el.setAttribute('opt-size', 'xs');
    expect(el.optSize).to.equal('xs');
    expect(el.getAttribute('opt-size')).to.equal('xs');
    el.setAttribute('opt-size', 'INVALID');
    expect(el.optSize).to.equal(undefined);
    expect(el.hasAttribute('opt-size')).to.equal(false);

    // removeAttribute restores fallback without re-creating the attribute.
    el.setAttribute('attention', 'pulse');
    expect(el.attention).to.equal('pulse');
    el.removeAttribute('attention');
    expect(el.attention).to.equal('none');
    expect(el.hasAttribute('attention')).to.equal(false);
    await el.updateComplete;
    expect(el.hasAttribute('attention')).to.equal(false);
  });

  it('normalizes pre-upgrade JS property assignments and preserves/repairs pre-upgrade attributes', async () => {
    const upgradeTag = nextTag('upgrade');
    class UpgradeProbe extends LyraElement {
      @property({ reflect: true, converter: requiredSizeConverter }) size: LyraSize = 'm';
      @property({ reflect: true, attribute: 'opt-size', converter: optionalSizeConverter }) optSize?: LyraSize;
      @property({ reflect: true, attribute: 'reflected-only', converter: reflectedOnlyConverter })
      reflectedOnly: DemoMode = 'alpha';
    }

    const jsInvalid = document.createElement(upgradeTag) as UpgradeProbe;
    jsInvalid.size = 'HUGE' as never;
    jsInvalid.optSize = 'HUGE' as never;

    const jsValid = document.createElement(upgradeTag) as UpgradeProbe;
    jsValid.size = 'xl';
    jsValid.optSize = 's';

    const attrValid = document.createElement(upgradeTag) as UpgradeProbe;
    attrValid.setAttribute('size', 'l');
    attrValid.setAttribute('opt-size', 'xs');
    attrValid.setAttribute('reflected-only', 'beta');

    const attrInvalid = document.createElement(upgradeTag) as UpgradeProbe;
    attrInvalid.setAttribute('size', 'HUGE');
    attrInvalid.setAttribute('opt-size', 'HUGE');
    attrInvalid.setAttribute('reflected-only', 'bogus');

    const detachedValid = document.createElement(upgradeTag) as UpgradeProbe;
    detachedValid.setAttribute('size', 's');

    document.body.append(jsInvalid, jsValid, attrValid, attrInvalid);
    try {
      customElements.define(upgradeTag, UpgradeProbe);
      customElements.upgrade(detachedValid);

      // Synchronously after upgrade, authored attributes are preserved or repaired immediately.
      expect(attrValid.size).to.equal('l');
      expect(attrValid.getAttribute('size')).to.equal('l');
      expect(attrValid.optSize).to.equal('xs');
      expect(attrValid.getAttribute('opt-size')).to.equal('xs');
      expect(attrValid.reflectedOnly).to.equal('beta');
      expect(attrValid.getAttribute('reflected-only')).to.equal('beta');

      expect(attrInvalid.size).to.equal('m');
      expect(attrInvalid.getAttribute('size')).to.equal('m');
      expect(attrInvalid.optSize).to.equal(undefined);
      expect(attrInvalid.hasAttribute('opt-size')).to.equal(false);
      expect(attrInvalid.reflectedOnly).to.equal('alpha');
      expect(attrInvalid.getAttribute('reflected-only')).to.equal('alpha');

      expect(detachedValid.size).to.equal('s');
      expect(detachedValid.getAttribute('size')).to.equal('s');

      // Detached element still normalizes and repairs subsequent JS writes synchronously.
      detachedValid.size = 'BOGUS' as never;
      expect(detachedValid.size).to.equal('m');
      expect(detachedValid.getAttribute('size')).to.equal('m');

      await Promise.all([
        jsInvalid.updateComplete,
        jsValid.updateComplete,
        attrValid.updateComplete,
        attrInvalid.updateComplete,
      ]);

      expect(jsInvalid.size).to.equal('m');
      expect(jsInvalid.getAttribute('size')).to.equal('m');
      expect(jsInvalid.optSize).to.equal(undefined);
      expect(jsInvalid.hasAttribute('opt-size')).to.equal(false);
      expect(Object.hasOwn(jsInvalid, 'size')).to.equal(false);

      expect(jsValid.size).to.equal('xl');
      expect(jsValid.getAttribute('size')).to.equal('xl');
      expect(jsValid.optSize).to.equal('s');
      expect(jsValid.getAttribute('opt-size')).to.equal('s');
    } finally {
      jsInvalid.remove();
      jsValid.remove();
      attrValid.remove();
      attrInvalid.remove();
    }
  });

  it('normalizes properties declared via static properties', async () => {
    const staticTag = nextTag('static-props');
    class StaticPropsProbe extends LyraElement {
      static override properties = {
        size: { reflect: true, converter: sizeConverter('s') },
        align: { reflect: true, converter: OPTIONAL_ALIGN_CONVERTER },
      };

      declare size: LyraSize;
      declare align: 'start' | 'end' | undefined;

      constructor() {
        super();
        this.size = 's';
      }
    }
    customElements.define(staticTag, StaticPropsProbe);

    const el = await fixture<StaticPropsProbe>(`<${staticTag}></${staticTag}>`);
    expect(el.size).to.equal('s');
    expect(el.getAttribute('size')).to.equal('s');

    el.size = 'l';
    el.align = 'end';
    await el.updateComplete;
    expect(el.getAttribute('size')).to.equal('l');
    expect(el.getAttribute('align')).to.equal('end');

    el.size = 'HUGE' as never;
    el.align = 'center' as never;
    expect(el.size).to.equal('s');
    expect(el.getAttribute('size')).to.equal('s');
    expect(el.align).to.equal(undefined);
    expect(el.hasAttribute('align')).to.equal(false);
  });

  it('handles inheritance, subclass converter overrides, custom accessors, noAccessor, and deprecated aliases cleanly', async () => {
    const baseTag = nextTag('base');
    const inheritTag = nextTag('inherit');
    const overrideConvTag = nextTag('override-conv');
    const customAccessorTag = nextTag('custom-accessor');
    const lockedSubTag = nextTag('locked-sub');
    const aliasTag = nextTag('alias');

    class BaseProbe extends LyraElement {
      @property({ reflect: true, converter: requiredSizeConverter }) size: LyraSize = 'm';
    }
    class InheritProbe extends BaseProbe {}
    class OverrideConverterProbe extends BaseProbe {
      @property({ reflect: true, converter: sizeConverter('s') }) override size: LyraSize = 's';
    }

    const customSetCalls: unknown[] = [];
    const customNoAccessorCalls: unknown[] = [];
    class CustomAccessorProbe extends LyraElement {
      private _variant: LyraVariant | 'custom' = 'neutral';
      private _manual: DemoMode = 'alpha';

      // Decorated getter/setter (Lit marks `wrapped: true`) keeps full control over its wider input set.
      @property({ reflect: true, converter: variantConverter('neutral') })
      get variant(): LyraVariant | 'custom' {
        return this._variant;
      }
      set variant(next: LyraVariant | 'custom') {
        customSetCalls.push(next);
        const old = this._variant;
        this._variant = next === 'custom' ? 'custom' : variantConverter('neutral').normalizeReflected(this, 'variant', next);
        if (old !== this._variant) this.requestUpdate('variant', old);
      }

      // `noAccessor: true` with custom setter is never wrapped.
      @property({ reflect: true, converter: reflectedOnlyConverter, noAccessor: true })
      get manual(): DemoMode {
        return this._manual;
      }
      set manual(next: DemoMode) {
        customNoAccessorCalls.push(next);
        const old = this._manual;
        this._manual = next;
        if (old !== this._manual) this.requestUpdate('manual', old);
      }

      // Existing `@normalizedOptionalProperty` + `noAccessor: true` continues working without double-wrapping.
      @property({ reflect: true, converter: optionalSizeConverter, noAccessor: true })
      @normalizedOptionalProperty('opt', optionalSizeConverter)
      opt?: LyraSize;
    }

    // Undecorated `override get/set` on a subclass (e.g. locked input `type`) is left untouched.
    const lockedCalls: unknown[] = [];
    class LockedSubclassProbe extends BaseProbe {}
    Object.defineProperty(LockedSubclassProbe.prototype, 'size', {
      configurable: true,
      get(): LyraSize {
        return 'l';
      },
      set(next: LyraSize) {
        lockedCalls.push(next);
      },
    });

    installDeprecatedAliases();
    class AliasProbe extends LyraElement {
      protected static override deprecatedAliases = { oldSize: 'size' };
      @property({ reflect: true, converter: requiredSizeConverter }) size: LyraSize = 'm';
      @property({ reflect: true, attribute: 'old-size', converter: requiredSizeConverter })
      oldSize: LyraSize = 'm';
    }

    customElements.define(baseTag, BaseProbe);
    customElements.define(inheritTag, InheritProbe);
    customElements.define(overrideConvTag, OverrideConverterProbe);
    customElements.define(customAccessorTag, CustomAccessorProbe);
    customElements.define(lockedSubTag, LockedSubclassProbe);
    customElements.define(aliasTag, AliasProbe);

    const inherited = await fixture<InheritProbe>(`<${inheritTag}></${inheritTag}>`);
    expect(Object.hasOwn(InheritProbe.prototype, 'size')).to.equal(false);
    inherited.size = 'l';
    await inherited.updateComplete;
    inherited.size = 'BOGUS' as never;
    expect(inherited.size).to.equal('m');
    expect(inherited.getAttribute('size')).to.equal('m');

    const overridden = await fixture<OverrideConverterProbe>(`<${overrideConvTag}></${overrideConvTag}>`);
    expect(overridden.size).to.equal('s');
    overridden.size = 'xl';
    await overridden.updateComplete;
    overridden.size = 'BOGUS' as never;
    expect(overridden.size).to.equal('s');
    expect(overridden.getAttribute('size')).to.equal('s');

    const custom = await fixture<CustomAccessorProbe>(`<${customAccessorTag}></${customAccessorTag}>`);
    custom.variant = 'custom';
    expect(custom.variant).to.equal('custom');
    expect(customSetCalls).to.deep.equal(['custom']);
    custom.manual = 'beta';
    expect(custom.manual).to.equal('beta');
    expect(customNoAccessorCalls).to.deep.equal(['beta']);
    custom.opt = 'l';
    await custom.updateComplete;
    expect(custom.getAttribute('opt')).to.equal('l');
    custom.opt = 'HUGE' as never;
    expect(custom.opt).to.equal(undefined);
    expect(custom.hasAttribute('opt')).to.equal(false);

    const locked = await fixture<LockedSubclassProbe>(`<${lockedSubTag}></${lockedSubTag}>`);
    lockedCalls.length = 0;
    locked.size = 'HUGE' as never;
    expect(locked.size).to.equal('l');
    expect(lockedCalls).to.deep.equal(['HUGE']);

    // Canonical writes to a class with deprecated aliases sync cleanly without firing a deprecation warning.
    const aliased = await fixture<AliasProbe>(`<${aliasTag}></${aliasTag}>`);
    aliased.size = 'l';
    await aliased.updateComplete;
    expect(aliased.size).to.equal('l');
    expect(aliased.oldSize).to.equal('l');
    expect(aliased.getAttribute('size')).to.equal('l');
    aliased.size = 'HUGE' as never;
    expect(aliased.size).to.equal('m');
    expect(aliased.oldSize).to.equal('m');
    expect(aliased.getAttribute('size')).to.equal('m');
  });

  it('never overrides deprecated ReactiveElement property hooks or triggers Lit deprecation warnings', () => {
    expect(Object.hasOwn(LyraElement, 'getPropertyDescriptor')).to.equal(false);
    expect(Object.hasOwn(LyraElement, 'createProperty')).to.equal(false);
    expect(Object.getPrototypeOf(LyraElement) === LitElement).to.equal(true);
    const issued = [
      ...((globalThis as { litIssuedWarnings?: Set<string> }).litIssuedWarnings ?? []),
    ];
    expect(issued.filter((warning) => warning.includes('no-override-get-property-descriptor'))).to.deep.equal([]);
    expect(issued.filter((warning) => warning.includes('no-override-create-property'))).to.deep.equal([]);
  });

  it('skips attribute-less, symbol-keyed, and setterless properties and wraps inherited descriptors cleanly', async () => {
    const attrFalseTag = nextTag('attr-false');
    const symProp = Symbol('symProp');
    class AttrLessAndSymbolProbe extends LyraElement {
      static override properties = {
        noAttr: { reflect: true, attribute: false, converter: requiredSizeConverter },
        [symProp]: { reflect: true, converter: requiredSizeConverter },
      };
      declare noAttr: LyraSize;
      declare [symProp]: LyraSize;
    }
    customElements.define(attrFalseTag, AttrLessAndSymbolProbe);
    const attrLess = await fixture<AttrLessAndSymbolProbe>(`<${attrFalseTag}></${attrFalseTag}>`);
    attrLess.noAttr = 'l';
    attrLess[symProp] = 's';
    expect(attrLess.noAttr).to.equal('l');
    expect(attrLess[symProp]).to.equal('s');

    const baseWrappedTag = nextTag('base-wrap');
    class BaseWrapped extends LyraElement {
      @property({ reflect: true, converter: requiredSizeConverter }) size: LyraSize = 'm';
    }
    customElements.define(baseWrappedTag, BaseWrapped);

    const subRewrapTag = nextTag('sub-rewrap');
    class SubRewrap extends BaseWrapped {
      static override elementProperties = new Map(BaseWrapped.elementProperties);
    }
    SubRewrap.elementProperties.set('size', { reflect: true, converter: sizeConverter('s') });
    customElements.define(subRewrapTag, SubRewrap);
    const rewrapped = await fixture<SubRewrap>(`<${subRewrapTag}></${subRewrapTag}>`);
    rewrapped.size = 'BOGUS' as never;
    expect(rewrapped.size).to.equal('s');
    expect(rewrapped.getAttribute('size')).to.equal('s');

    const baseUnwrappedTag = nextTag('base-unwrap');
    class BaseUnwrapped extends LyraElement {
      @property({ reflect: false }) size: LyraSize = 'm';
    }
    customElements.define(baseUnwrappedTag, BaseUnwrapped);

    const subWrapTag = nextTag('sub-wrap');
    class SubWrap extends BaseUnwrapped {
      static override elementProperties = new Map(BaseUnwrapped.elementProperties);
    }
    SubWrap.elementProperties.set('size', { reflect: true, converter: requiredSizeConverter });
    customElements.define(subWrapTag, SubWrap);
    const wrapped = await fixture<SubWrap>(`<${subWrapTag}></${subWrapTag}>`);
    wrapped.setAttribute('size', 'l');
    wrapped.size = 'BOGUS' as never;
    expect(wrapped.size).to.equal('m');
    expect(wrapped.getAttribute('size')).to.equal('m');

    const baseReadonlyTag = nextTag('base-ro');
    class BaseReadonly extends LyraElement {
      get ro(): LyraSize {
        return 'm';
      }
    }
    customElements.define(baseReadonlyTag, BaseReadonly);

    const subReadonlyTag = nextTag('sub-ro');
    class SubReadonly extends BaseReadonly {
      static override elementProperties = new Map<PropertyKey, Record<string, unknown>>([
        ['ro', { reflect: true, converter: requiredSizeConverter }],
      ]);
    }
    customElements.define(subReadonlyTag, SubReadonly);
    const roEl = await fixture<SubReadonly>(`<${subReadonlyTag}></${subReadonlyTag}>`);
    expect(roEl.ro).to.equal('m');
  });
});
