import { expect, fixture } from '@open-wc/testing';
import { property } from 'lit/decorators.js';
import { LyraElement, registerDeprecatedAliasSupport } from './lyra-element.js';
import { trueDefaultBooleanConverter } from './converters.js';
import {
  installDeprecatedAliases,
  type LyraAliasMapping,
  type LyraDeprecatedAliases,
} from '../utilities/deprecated-aliases.js';
import { tag } from './prefix.js';
import { captureDeprecationWarnings } from '../../test/expected-deprecations.js';

const invertAlias: LyraAliasMapping = (value) => !value;

class AliasDemo extends LyraElement {
  static { installDeprecatedAliases(); }
  protected static override deprecatedAliases: LyraDeprecatedAliases = {
    closable: ['withoutCloseButton', invertAlias, invertAlias],
    legend: 'withLegend',
    showLegend: 'withLegend',
    railWidthPx: 'railWidth',
  };

  @property({ type: Boolean, reflect: true, attribute: 'without-close-button' })
  withoutCloseButton = false;

  /** @deprecated */
  @property({ type: Boolean, converter: trueDefaultBooleanConverter, reflect: true })
  closable = true;

  @property({ type: Boolean, reflect: true, attribute: 'with-legend' })
  withLegend = false;

  /** @deprecated */
  @property({ type: Boolean, reflect: true })
  legend = false;

  /** @deprecated */
  @property({ type: Boolean, attribute: 'show-legend' })
  showLegend = false;

  @property({ attribute: 'rail-width' }) railWidth?: string;

  /** @deprecated */
  @property({ attribute: 'rail-width-px' }) railWidthPx?: string;
}
const aliasTag = tag('alias-demo');
customElements.define(aliasTag, AliasDemo);

class AliasChild extends AliasDemo {
  protected static override deprecatedAliases: LyraDeprecatedAliases = { compact: ['size', (v) => (v ? 's' : 'm'), (v) => v === 's'] };

  @property({ reflect: true }) size = 'm';

  /** @deprecated */
  @property({ type: Boolean }) compact = false;
}
const childTag = tag('alias-child');
customElements.define(childTag, AliasChild);

class AliasOverride extends AliasDemo {
  protected static override deprecatedAliases: LyraDeprecatedAliases = {
    legend: ['mode', (value) => (value ? 'legend' : 'plain'), (mode) => mode === 'legend'],
  };

  @property({ reflect: true }) mode = 'plain';
}
const overrideTag = tag('alias-override');
customElements.define(overrideTag, AliasOverride);

class AliasCleared extends AliasDemo {
  // An explicitly cleared table: the runtime must treat it as empty and keep walking the ancestry.
  protected static override deprecatedAliases = undefined as unknown as LyraDeprecatedAliases;
}
class AliasLeaf extends AliasCleared {
  protected static override deprecatedAliases: LyraDeprecatedAliases = { compact: ['size', (v) => (v ? 's' : 'm'), (v) => v === 's'] };

  @property({ reflect: true }) size = 'm';

  /** @deprecated */
  @property({ type: Boolean }) compact = false;
}
const leafTag = tag('alias-leaf');
customElements.define(leafTag, AliasLeaf);

class AliasFree extends LyraElement {
  @property() label = '';
}
const freeTag = tag('alias-free');
customElements.define(freeTag, AliasFree);

class MappedAliasDemo extends LyraElement {
  static { installDeprecatedAliases(); }
  protected static override deprecatedAliases: LyraDeprecatedAliases = {
    shown: 'isVisible',
    concealed: ['isVisible', invertAlias, invertAlias],
  };
  @property({ attribute: false }) isVisible = false;
  @property({ type: Boolean }) shown = false;
  @property({ type: Boolean }) concealed = true;
}
const mappedTag = tag('mapped-alias-demo');
customElements.define(mappedTag, MappedAliasDemo);

class AliasFirstDemo extends LyraElement {
  static { installDeprecatedAliases(); }
  protected static override deprecatedAliases: LyraDeprecatedAliases = {
    showHandle: ['withoutHandle', invertAlias, invertAlias],
  };
  /** @deprecated */
  @property({ type: Boolean, attribute: 'show-handle', converter: trueDefaultBooleanConverter })
  showHandle = true;
  @property({ type: Boolean, attribute: 'without-handle', reflect: true })
  withoutHandle = false;
}
const aliasFirstTag = tag('alias-first-demo');
customElements.define(aliasFirstTag, AliasFirstDemo);

class InheritedDefaultBase extends LyraElement {
  @property({ type: Boolean, attribute: 'without-spin', reflect: true })
  withoutSpin = false;
}
class InheritedDefaultChild extends InheritedDefaultBase {
  static { installDeprecatedAliases(); }
  protected static override deprecatedAliases: LyraDeprecatedAliases = {
    withoutSpin: ['withNativeSpin', invertAlias, invertAlias],
  };
  @property({ type: Boolean, attribute: 'with-native-spin', reflect: true })
  withNativeSpin = false;
  /** @deprecated */
  @property({ type: Boolean, attribute: 'without-spin', converter: trueDefaultBooleanConverter, reflect: false })
  override withoutSpin = true;
}
const inheritedDefaultTag = tag('alias-inherited-default-demo');
customElements.define(inheritedDefaultTag, InheritedDefaultChild);

const mount = <T extends HTMLElement>(markup: string): Promise<T> => fixture<T>(markup);

describe('deprecated alias sync', () => {
  it('synchronizes differently mapped sibling aliases and names a property-only replacement', async () => {
    const el = await mount<MappedAliasDemo>(`<${mappedTag}></${mappedTag}>`);
    const warnings = await captureDeprecationWarnings([
      { tag: mappedTag, kind: 'property', name: 'shown' },
      { tag: mappedTag, kind: 'property', name: 'concealed' },
    ], async () => {
      el.shown = true;
      await el.updateComplete;
      expect([el.shown, el.isVisible, el.concealed]).to.deep.equal([true, true, false]);
      el.concealed = true;
      await el.updateComplete;
      expect([el.shown, el.isVisible, el.concealed]).to.deep.equal([false, false, true]);
    });
    expect(warnings.length).to.equal(2);
    expect(warnings.every(warning => warning.message.includes('isVisible'))).to.equal(true);
    const canonicalWarnings = await captureDeprecationWarnings([], async () => {
      el.isVisible = true;
      await el.updateComplete;
    });
    expect(canonicalWarnings.length).to.equal(0);
    expect([el.shown, el.isVisible, el.concealed]).to.deep.equal([true, true, false]);
    expect(el.hasAttribute('isvisible')).to.equal(false);
  });

  it('initializes both sides without warning', async () => {
    const warnings = await captureDeprecationWarnings([], () => mount(`<${aliasTag}></${aliasTag}>`));
    expect(warnings.length).to.equal(0);
  });

  it('maps an inverted alias attribute onto the canonical property and warns once', async () => {
    let el!: AliasDemo;
    const warnings = await captureDeprecationWarnings(
      [{ tag: aliasTag, kind: 'property', name: 'closable' }],
      async () => {
        el = await mount<AliasDemo>(`<${aliasTag} closable="false"></${aliasTag}>`);
      },
    );
    expect(el.withoutCloseButton).to.equal(true);
    expect(el.hasAttribute('without-close-button')).to.equal(true);
    expect(warnings.map((w) => w.key)).to.deep.equal([`lyra-deprecated:${aliasTag}:property:closable`]);
  });

  it('keeps the alias reflecting the canonical state', async () => {
    const el = await mount<AliasDemo>(`<${aliasTag}></${aliasTag}>`);
    el.withoutCloseButton = true;
    await el.updateComplete;
    expect(el.closable).to.equal(false);
    expect(el.getAttribute('closable')).to.equal('false');
    el.withoutCloseButton = false;
    await el.updateComplete;
    expect(el.closable).to.equal(true);
    expect(el.hasAttribute('closable')).to.equal(false);
  });

  it('lets the last write win in either direction after the first render', async () => {
    const el = await mount<AliasDemo>(`<${aliasTag} with-legend></${aliasTag}>`);
    expect(el.legend).to.equal(true);
    await captureDeprecationWarnings([{ tag: aliasTag, kind: 'property', name: 'legend' }], async () => {
      el.removeAttribute('legend');
      await el.updateComplete;
    });
    expect(el.withLegend).to.equal(false);
    el.setAttribute('with-legend', '');
    await el.updateComplete;
    expect(el.legend).to.equal(true);
    expect(el.showLegend).to.equal(true);
  });

  it('syncs every alias of one canonical property', async () => {
    const el = await mount<AliasDemo>(`<${aliasTag}></${aliasTag}>`);
    await captureDeprecationWarnings([{ tag: aliasTag, kind: 'property', name: 'showLegend' }], async () => {
      el.showLegend = true;
      await el.updateComplete;
    });
    expect(el.withLegend).to.equal(true);
    expect(el.legend).to.equal(true);
  });

  it('adds a subclass table to the inherited one and applies value mappings', async () => {
    let el!: AliasChild;
    await captureDeprecationWarnings([{ tag: childTag, kind: 'property', name: 'closable' }], async () => {
      el = await mount<AliasChild>(`<${childTag} closable="false"></${childTag}>`);
    });
    expect(el.withoutCloseButton).to.equal(true);
    const warnings = await captureDeprecationWarnings(
      [{ tag: childTag, kind: 'property', name: 'compact' }],
      async () => {
        el.compact = true;
        await el.updateComplete;
      },
    );
    expect(el.size).to.equal('s');
    expect(warnings.length).to.equal(1);
    el.size = 'l';
    await el.updateComplete;
    expect(el.compact).to.equal(false);
  });

  it('warns for an authored alias attribute whose default is undefined', async () => {
    let el!: AliasDemo;
    const warnings = await captureDeprecationWarnings(
      [{ tag: aliasTag, kind: 'property', name: 'railWidthPx' }],
      async () => {
        el = await mount<AliasDemo>(`<${aliasTag} rail-width-px="200"></${aliasTag}>`);
      },
    );
    expect(el.railWidth).to.equal('200');
    expect(warnings.length).to.equal(1);
  });

  it('never warns for canonical writes', async () => {
    const el = await mount<AliasDemo>(`<${aliasTag}></${aliasTag}>`);
    const warnings = await captureDeprecationWarnings([], async () => {
      el.withoutCloseButton = true;
      el.withLegend = true;
      await el.updateComplete;
    });
    expect(warnings.length).to.equal(0);
  });

  it('lets a subclass table redefine an alias its ancestor also declares', async () => {
    let el!: AliasOverride;
    await captureDeprecationWarnings([{ tag: overrideTag, kind: 'property', name: 'legend' }], async () => {
      el = await mount<AliasOverride>(`<${overrideTag}></${overrideTag}>`);
      el.legend = true;
      await el.updateComplete;
    });
    expect(el.mode, 'the redefined alias drives the subclass partner').to.equal('legend');
    expect(el.withLegend, 'the ancestor mapping for the same alias is superseded').to.equal(false);
    el.mode = 'plain';
    await el.updateComplete;
    expect(el.legend).to.equal(false);
    await captureDeprecationWarnings([{ tag: overrideTag, kind: 'property', name: 'showLegend' }], async () => {
      el.showLegend = true;
      await el.updateComplete;
    });
    expect(el.withLegend, 'aliases the subclass does not redefine still follow the ancestor').to.equal(true);
  });

  it('keeps inherited aliases across an ancestor whose own table was cleared', async () => {
    let el!: AliasLeaf;
    await captureDeprecationWarnings([{ tag: leafTag, kind: 'property', name: 'closable' }], async () => {
      el = await mount<AliasLeaf>(`<${leafTag} closable="false"></${leafTag}>`);
    });
    expect(el.withoutCloseButton).to.equal(true);
    await captureDeprecationWarnings([{ tag: leafTag, kind: 'property', name: 'compact' }], async () => {
      el.compact = true;
      await el.updateComplete;
    });
    expect(el.size).to.equal('s');
  });

  it('ignores attribute changes on a class that declares no aliases', async () => {
    let el!: AliasFree;
    const warnings = await captureDeprecationWarnings([], async () => {
      el = await mount<AliasFree>(`<${freeTag}></${freeTag}>`);
      el.setAttribute('label', 'named');
      await el.updateComplete;
    });
    expect(el.label).to.equal('named');
    expect(warnings.length).to.equal(0);
  });

  it('warns for authored default-valued alias attributes while reflection stays silent', async () => {
    let el!: AliasFirstDemo;
    const warnings = await captureDeprecationWarnings(
      [{ tag: aliasFirstTag, kind: 'property', name: 'showHandle' }],
      async () => {
        el = await mount<AliasFirstDemo>(`<${aliasFirstTag} show-handle></${aliasFirstTag}>`);
      },
    );
    expect(el.showHandle).to.equal(true);
    expect(el.withoutHandle).to.equal(false);
    expect(warnings.map((w) => w.key)).to.deep.equal([`lyra-deprecated:${aliasFirstTag}:property:showHandle`]);

    const defaultAttrWarnings = await captureDeprecationWarnings(
      [{ tag: aliasTag, kind: 'property', name: 'closable' }],
      async () => {
        const authored = await mount<AliasDemo>(`<${aliasTag} closable="true"></${aliasTag}>`);
        expect(authored.closable).to.equal(true);
        expect(authored.withoutCloseButton).to.equal(false);
      },
    );
    expect(defaultAttrWarnings.map((w) => w.key)).to.deep.equal([`lyra-deprecated:${aliasTag}:property:closable`]);

    // Reflecting canonical changes onto a reflected deprecated alias must stay silent.
    const reflectWarnings = await captureDeprecationWarnings(
      [{ tag: aliasTag, kind: 'property', name: 'closable' }, { tag: aliasTag, kind: 'property', name: 'legend' }],
      async () => {
        const clean = await mount<AliasDemo>(`<${aliasTag}></${aliasTag}>`);
        clean.withoutCloseButton = true;
        clean.withLegend = true;
        await clean.updateComplete;
        expect(clean.getAttribute('closable')).to.equal('false');
        expect(clean.hasAttribute('legend')).to.equal(true);
      },
    );
    expect(reflectWarnings.length).to.equal(0);
  });

  it('initializes an alias declared before its canonical partner without warning', async () => {
    const warnings = await captureDeprecationWarnings(
      [{ tag: aliasFirstTag, kind: 'property', name: 'showHandle' }],
      async () => {
        const el = await mount<AliasFirstDemo>(`<${aliasFirstTag}></${aliasFirstTag}>`);
        expect([el.showHandle, el.withoutHandle]).to.deep.equal([true, false]);
        expect(el.hasAttribute('show-handle')).to.equal(false);
        el.withoutHandle = true;
        await el.updateComplete;
        expect([el.showHandle, el.hasAttribute('without-handle'), el.hasAttribute('show-handle')]).to.deep.equal([
          false,
          true,
          false,
        ]);
      },
    );
    expect(warnings.length).to.equal(0);
  });

  it('warns for pre-update property writes to undefined-default aliases (connected and detached)', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    try {
      const connectedWarnings = await captureDeprecationWarnings(
        [{ tag: aliasTag, kind: 'property', name: 'railWidthPx' }],
        async () => {
          const el = document.createElement(aliasTag) as AliasDemo;
          host.append(el);
          expect(el.hasUpdated).to.equal(false);
          el.railWidthPx = '240';
          expect(el.railWidth).to.equal('240');
          await el.updateComplete;
        },
      );
      expect(connectedWarnings.map((w) => w.key)).to.deep.equal([`lyra-deprecated:${aliasTag}:property:railWidthPx`]);

      const detachedWarnings = await captureDeprecationWarnings(
        [{ tag: aliasTag, kind: 'property', name: 'railWidthPx' }],
        async () => {
          const el = document.createElement(aliasTag) as AliasDemo;
          el.railWidthPx = '320';
          expect(el.railWidth).to.equal('320');
          host.append(el);
          await el.updateComplete;
        },
      );
      expect(detachedWarnings.map((w) => w.key)).to.deep.equal([`lyra-deprecated:${aliasTag}:property:railWidthPx`]);
    } finally {
      host.remove();
    }
  });

  it('initializes a subclass that flips a superclass default into a deprecated inverse alias without warning or stamping', async () => {
    const usage = [{ tag: inheritedDefaultTag, kind: 'property', name: 'withoutSpin' }] as const;
    const initWarnings = await captureDeprecationWarnings(usage, async () => {
      const el = await mount<InheritedDefaultChild>(`<${inheritedDefaultTag}></${inheritedDefaultTag}>`);
      expect([el.withNativeSpin, el.withoutSpin]).to.deep.equal([false, true]);
      expect([el.hasAttribute('with-native-spin'), el.hasAttribute('without-spin')]).to.deep.equal([false, false]);
      el.withNativeSpin = true;
      await el.updateComplete;
      expect([el.withoutSpin, el.hasAttribute('with-native-spin'), el.hasAttribute('without-spin')]).to.deep.equal([
        false,
        true,
        false,
      ]);
    });
    expect(initWarnings.length).to.equal(0);

    const legacyWarnings = await captureDeprecationWarnings(usage, async () => {
      const el = await mount<InheritedDefaultChild>(`<${inheritedDefaultTag} without-spin="false"></${inheritedDefaultTag}>`);
      expect([el.withNativeSpin, el.withoutSpin, el.hasAttribute('with-native-spin')]).to.deep.equal([true, false, true]);
    });
    expect(legacyWarnings.map((w) => w.key)).to.deep.equal([`lyra-deprecated:${inheritedDefaultTag}:property:withoutSpin`]);
  });

  it('skips deprecated-alias hooks completely for classes without deprecatedAliases and for bare requestUpdate()', async () => {
    const syncNames: Array<PropertyKey | undefined> = [];
    let attrCalls = 0;
    let constructCalls = 0;
    registerDeprecatedAliasSupport(
      (_host, name) => { syncNames.push(name); },
      () => { attrCalls += 1; },
      () => { constructCalls += 1; },
    );
    try {
      const free = document.createElement(freeTag) as AliasFree;
      document.body.append(free);
      free.label = 'updated';
      free.setAttribute('label', 'attr-updated');
      free.requestUpdate();
      await free.updateComplete;
      free.remove();

      expect(syncNames.length, 'no sync hook calls for a class without deprecatedAliases').to.equal(0);
      expect(attrCalls, 'no attribute hook calls for a class without deprecatedAliases').to.equal(0);
      expect(constructCalls, 'no construct hook calls for a class without deprecatedAliases').to.equal(0);

      // A class WITH deprecatedAliases still receives string property syncs, attribute hooks, and construct hooks,
      // while bare requestUpdate() (undefined property name) skips the sync hook.
      const aliased = document.createElement(aliasTag) as AliasDemo;
      document.body.append(aliased);
      aliased.requestUpdate();
      aliased.withLegend = true;
      aliased.setAttribute('legend', '');
      await aliased.updateComplete;
      aliased.remove();

      expect(syncNames.every((name) => typeof name === 'string')).to.equal(true);
      expect(syncNames).to.include('withLegend');
      expect(attrCalls).to.be.greaterThan(0);
      expect(constructCalls).to.be.greaterThan(0);
    } finally {
      installDeprecatedAliases();
    }
  });
});
