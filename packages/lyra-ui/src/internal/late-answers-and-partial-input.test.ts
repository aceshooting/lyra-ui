import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import type { ReactiveController, ReactiveControllerHost } from 'lit';
import '../components/lr-checkbox.js';
import '../components/lr-model-select.js';
import type { LyraCheckbox } from '../components/forms/checkbox/checkbox.class.js';
import type { LyraModelSelect } from '../components/conversation/model-select/model-select.class.js';
import type { LyraIndexedView } from '../data-sources.js';
import { deferredPlaceSession, settlePopupTransition } from './anchored-overlay-runtime.js';
import { SlottedAnnouncementController } from './announcement-text.js';
import { acquireAnnouncementSink } from './announcer.js';
import { ApprovalRequestController } from './approval-request-controller.js';
import { collectionSupport, snapshotPublicCollection } from './collection-snapshot.js';
import { warnUnknownAttributes } from './dev-mode-attribute-warning.development.js';
import { isComposedSubtreeAvailable } from './focus-navigation.js';
import { collectComposedFocusTargets } from './focus-traversal.js';
import { LyraElement } from './lyra-element.js';
import { animateRegistered } from './registered-animation.js';
import { SourceWindowController } from './source-window-controller.js';
import { ThemeWatcher } from './theme-watcher.js';
import { externalDocumentHref } from './viewer-links.js';
import { setVirtualListCompositionProfile, VirtualListCompositionController } from './virtual-list-composition.js';
import { parseXml } from './zip-part-reader.js';
import { captureConsoleWarnings } from '../../test/expected-dev-warnings.js';
import { prefersReducedMotion } from './motion.js';
import { observeReducedMotion } from './motion-observer.js';
import { activateOverlay } from './overlay-manager.js';
import { PngSnapshotController } from './png-snapshot.js';
import { GlassScrollLayer } from './glass-scroll-layer.js';
import { makeHost } from '../../test/theme-watcher-fixtures.js';

class PartialRowsBase extends LyraElement {
  protected static override readonly collectionSupport = collectionSupport;
  static override properties = { rows: { attribute: false }, labels: { attribute: false } };
  protected static override readonly ownedCollectionProperties = ['rows', 'labels'];
  received: unknown;
  get rows(): readonly string[] { return ['fixed']; }
  set labels(value: readonly string[]) { this.received = value; }
}
class AnnouncedHost extends LyraElement {
  readonly announced: string[] = [];
  readonly controller = new SlottedAnnouncementController(this, {
    feeds: top => (top as Element).slot !== 'aside',
    text: controller => { controller.resetRoots(); return [...this.children].filter(child => child.slot !== 'aside').map(child => controller.collect(child)).join(' ').trim(); },
    announce: text => { this.announced.push(text); },
  });
  override render() { return html`<slot></slot><slot name="aside"></slot>`; }
}
class ForwardingHost extends LyraElement {
  override render() {
    return html`<lr-late-announced><p>Saved <slot></slot></p><p slot="aside"><slot name="note"></slot></p></lr-late-announced>`;
  }
}
customElements.define('lr-late-announced', AnnouncedHost);
customElements.define('lr-late-forwarding', ForwardingHost);

function controllerHost(): HTMLElement & ReactiveControllerHost {
  const controllers = new Set<ReactiveController>();
  return Object.assign(document.createElement('div'), {
    addController: (controller: ReactiveController) => { controllers.add(controller); },
    removeController: (controller: ReactiveController) => { controllers.delete(controller); },
    requestUpdate: () => {}, updateComplete: Promise.resolve(true),
  });
}

describe('late answers and partial input', () => {
  it('offers no focus on an image-map area outside a map', async () => {
    const host = await fixture<HTMLElement>(html`<div><area href="#a" tabindex="0"><button>Go</button></div>`);
    const found = collectComposedFocusTargets(host).elements.map(target => target.localName);
    expect(found).to.deep.equal(['button']);
  });

  it('judges elements without their own box by the nearest ancestor that has one', async () => {
    const host = await fixture<HTMLElement>(html`<div>
      <div id="shown" style="display:contents"></div>
      <div style="display:contents"><div style="display:contents"><div id="deep" style="display:contents"></div></div></div>
      <details><summary>More</summary><div style="display:contents"><div id="folded" style="display:contents"></div></div></details>
      <div id="shadow"><div id="unslotted" style="display:contents"></div></div>
    </div>`);
    host.querySelector('#shadow')!.attachShadow({ mode: 'open' });
    const available = (id: string, options = {}): boolean => isComposedSubtreeAvailable(host.querySelector(`#${id}`)!, options);
    expect([available('shown'), available('deep'), available('folded'), available('unslotted')]).to.deep.equal([true, true, false, false]);
    expect(available('deep', { maxDepth: 1 }), 'a depth limit answers unavailable').to.equal(false);
  });

  it('keeps document links without a usable address passive', () => {
    for (const [raw, base, expected] of [
      ['page.html', undefined, undefined],
      ['page.html', 'https://example.test/docs/', 'https://example.test/docs/page.html'],
      ['https://user:password@example.com/', undefined, undefined],
      ['mailto:a@example.test', undefined, undefined],
      [null, undefined, undefined],
    ] as const) expect(externalDocumentHref(raw, base), String(raw)).to.equal(expected);
  });

  it('applies a row limit that was set before the list exists', () => {
    const host = {};
    setVirtualListCompositionProfile(host, { maxRows: 10 });
    expect(new VirtualListCompositionController(host, () => {}).profile?.maxRows).to.equal(10);
    expect(new VirtualListCompositionController({}, () => {}).profile).to.equal(undefined);
  });

  it('treats an XML part the page may not parse as missing', () => {
    // A page that enforces Trusted Types rejects plain strings here.
    const parser = { parseFromString() { throw new TypeError('This document requires TrustedHTML'); } } as DOMParser;
    expect(parseXml(new TextEncoder().encode('<a/>'), parser) === null).to.equal(true);
    expect(parseXml(new TextEncoder().encode('<a/>'), new DOMParser())?.documentElement.localName).to.equal('a');
  });

  it('copies data for a page whose Blob is a partial stand-in', () => {
    const view = { Blob: class {} } as unknown as Window;
    const source = [{ id: 'a' }];
    const copy = snapshotPublicCollection(source, view) as readonly { id: string }[];
    expect(copy).to.deep.equal([{ id: 'a' }]);
    expect(copy[0] === source[0]).to.equal(false);
  });

  it('leaves a read-only collection alone and copies one that can only be written', async () => {
    // Lit itself warns about a property that can only be written.
    const warnings = await captureConsoleWarnings(() => { customElements.define('lr-late-partial-rows', PartialRowsBase); });
    expect(warnings.length).to.equal(1);
    const host = await fixture<PartialRowsBase>(document.createElement('lr-late-partial-rows'));
    expect(host.rows).to.deep.equal(['fixed']);
    const labels = ['a'];
    host.labels = labels;
    expect(host.received).to.deep.equal(['a']);
    expect(host.received === labels).to.equal(false);
  });

  it('warns about an unknown attribute on a class that hides its constructor', async () => {
    const warnings = await captureConsoleWarnings(() => {
      for (const [name, descriptor] of [
        ['lr-late-hidden-a', { get: () => { throw new Error('private'); } }],
        ['lr-late-hidden-b', { value: null }],
      ] as const) {
        class Hidden extends HTMLElement { static observedAttributes = ['label']; }
        customElements.define(name, Hidden);
        const host = document.createElement(name);
        Object.defineProperty(Hidden.prototype, 'constructor', { configurable: true, ...descriptor });
        host.setAttribute('abel', '');
        warnUnknownAttributes(host);
      }
    });
    expect(warnings.length).to.equal(2);
    for (const [index, name] of ['lr-late-hidden-a', 'lr-late-hidden-b'].entries())
      expect(String(warnings[index])).to.contain(name).and.contain('abel');
  });

  it('announces forwarded content only for the part that feeds the announcement', async () => {
    const outer = await fixture<ForwardingHost>(document.createElement('lr-late-forwarding'));
    const host = outer.shadowRoot!.querySelector<AnnouncedHost>('lr-late-announced')!;
    await waitUntil(() => host.controller.armed);
    const note = document.createElement('i');
    note.slot = 'note';
    note.textContent = 'aside';
    outer.append(note);
    await nextFrame();
    expect(host.announced, 'an aside stays silent').to.deep.equal([]);
    outer.append('twice');
    await waitUntil(() => host.announced.length > 0);
    expect(host.announced.at(-1)).to.match(/^Saved\s+twice$/);
  });

  it('keeps only the latest messages when many producers announce at once', () => {
    const doc = document.implementation.createHTMLDocument('burst');
    const sinks = Array.from({ length: 6 }, () => acquireAnnouncementSink('polite', { document: doc }));
    sinks.forEach((sink, producer) => { for (let index = 0; index < 32; index += 1) sink.announce(`message ${producer}-${index}`); });
    const text = doc.documentElement.textContent ?? '';
    const shown = text.match(/message \d-\d+?(?=message|$)/g) ?? [];
    expect(shown.length).to.be.greaterThan(0).and.at.most(128);
    expect(text).to.contain('message 5-31');
    expect(text).not.to.contain('message 0-0');
    for (const sink of sinks) sink.release();
  });

  it('settles a deferred approval for a host without a further condition', async () => {
    const decided: string[] = [];
    let pending: 'approve' | 'deny' | null = null;
    const approval = new ApprovalRequestController<'approve' | 'deny'>(controllerHost(), {
      tag: 'late-approval', pending: () => pending, setPending: value => { pending = value; },
      onDecide: (action, sync) => { decided.push(`${action}:${sync}`); },
    });
    approval.request('approve', waitUntilDone => {
      const event = new CustomEvent('request', { cancelable: true });
      waitUntilDone(Promise.resolve());
      return event;
    });
    await waitUntil(() => decided.length > 0);
    expect(decided).to.deep.equal(['approve:false']);
  });

  it('settles a popup transition that names no popup', async () => {
    let settled = 0;
    await settlePopupTransition({ host: controllerHost(), isCurrent: () => true, onSettled: () => { settled += 1; } });
    expect(settled).to.equal(1);
  });

  it('places a retained popup in the top layer', async () => {
    const box = await fixture<HTMLElement>(html`<div><button>Anchor</button><div style="position:fixed">Popup</div></div>`);
    const popup = box.querySelector('div')!;
    let placed = 0;
    const session = deferredPlaceSession(box.querySelector('button')!, popup, { topLayer: true, strategy: 'fixed', onPlaced: () => { placed += 1; } });
    try {
      await waitUntil(() => placed > 0);
      expect(popup.matches(':popover-open')).to.equal(true);
      expect(getComputedStyle(popup).visibility).to.equal('visible');
    } finally { session(); }
  });

  it('plays the plain fallback when an engine rejects the timing', async () => {
    const target = await fixture<HTMLElement>(html`<div>Panel</div>`);
    const native = target.animate.bind(target);
    const timings: unknown[] = [];
    target.animate = (keyframes, options) => {
      timings.push(options);
      if (timings.length === 1) throw new TypeError('Unsupported easing');
      return native(keyframes, options);
    };
    const animation = animateRegistered(target, target, 'late.show', 'ltr', { keyframes: [{ opacity: 0 }, { opacity: 1 }], durationProperties: [] });
    expect(timings.length).to.equal(2);
    expect((animation?.effect as KeyframeEffect).getKeyframes()).to.have.length(2);
    animation?.cancel();
  });

  it('shows the label of a checkbox only while it holds text', async () => {
    const el = await fixture<LyraCheckbox>(html`<lr-checkbox> </lr-checkbox>`);
    const label = el.shadowRoot!.querySelector<HTMLElement>('[part~="label"]')!;
    const words = [...el.childNodes].find((node) => node.nodeType === Node.TEXT_NODE) as Text;
    expect(label.hidden).to.equal(true);
    words.data = 'I agree to the terms';
    await waitUntil(() => !label.hidden && label.getBoundingClientRect().width > 0, 'label shown');
    words.data = '';
    await waitUntil(() => label.hidden, 'label hidden again');
  });

  it('stops following the styles of a component that no longer surrounds its host', async () => {
    const outer = document.createElement('div');
    const root = outer.attachShadow({ mode: 'open' });
    const middle = document.createElement('div');
    const inside = middle.attachShadow({ mode: 'open' });
    inside.innerHTML = '<style>:host { --lr-late: 1 }</style><slot></slot>';
    const slot = document.createElement('slot');
    middle.append(slot);
    root.append(middle);
    document.body.append(outer);
    const watched = await makeHost();
    outer.append(watched.host);
    let changes = 0;
    new ThemeWatcher(watched.host, () => { changes += 1; });
    watched.connect();
    const sheet = inside.querySelector('style')!.sheet!;
    try {
      sheet.insertRule(':host { --lr-late: 2 }', 1);
      await waitUntil(() => changes > 0, 'styles around the slot count');
      middle.replaceWith(slot);
      root.append(middle);
      await nextFrame();
      await nextFrame();
      changes = 0;
      sheet.insertRule(':host { --lr-late: 3 }', 2);
      await nextFrame();
      expect(changes).to.equal(0);
    } finally {
      watched.disconnect();
      outer.remove();
    }
  });

  describe('sources that change while they answer', () => {
    type Row = { key: string };
    const replacement: LyraIndexedView<Row> = { count: 1, itemAt: () => ({ key: 'new' }) };
    for (const step of ['value', 'key'] as const) {
      it(`drops a page when reading its ${step} replaces the source`, async () => {
        const host = controllerHost();
        document.body.append(host);
        const owner = {};
        let replaced = false;
        const replace = (): void => { if (!replaced) { replaced = true; bind(replacement); } };
        const control = new SourceWindowController<Row>(host, {
          pageSize: 1, maxRows: 3, maxPages: 3, maxConcurrent: 1, onChange: () => {},
          normalize: value => value as Row,
          keyOf: value => { if (step === 'key') replace(); return value.key; },
        });
        const bind = (view: LyraIndexedView<Row>): void => control.bind({ owner, revision: 1, epoch: 0, locale: 'en', view });
        try {
          bind({ count: 1, read: async () => step === 'value'
            ? Object.defineProperty([undefined], 0, { enumerable: true, get: () => { replace(); return { key: 'old' }; } }) as unknown as Row[]
            : [{ key: 'old' }] });
          expect(await control.ensure(0)).to.equal(false);
          const slot = control.source.itemAt(0);
          expect(slot.state === 'ready' ? slot.value.key : slot.state).to.equal('new');
          expect(control.source.indexOfKey!('old')).to.equal(-1);
        } finally { host.remove(); }
      });
    }
  });

  it('moves the model list both ways and starts on no disabled choice', async () => {
    const catalog = Array.from({ length: 60 }, (_, index) => ({ id: `model-${index}`, label: `Model ${index}`, disabled: index === 5 }));
    const el = await fixture<LyraModelSelect>(html`<lr-model-select .catalog=${catalog} value="model-5"></lr-model-select>`);
    el.open = true;
    await el.updateComplete;
    const list = el.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;
    const active = (): HTMLElement | null => list.querySelector('[data-active]');
    expect(active()?.getAttribute('aria-disabled') ?? 'none').not.to.equal('true');
    const control = el.shadowRoot!.querySelector<HTMLElement>('[role="combobox"]')!;
    const press = async (key: string): Promise<void> => {
      control.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true }));
      await el.updateComplete;
    };
    const visible = (): boolean => {
      const box = list.getBoundingClientRect(), row = active()!.getBoundingClientRect();
      return row.top >= box.top - 2 && row.bottom <= box.bottom + 2;
    };
    for (const [key, text] of [['End', 'Model 59'], ['Home', 'Model 0'], ['ArrowDown', 'Model 1']] as const) {
      await press(key);
      await waitUntil(() => active()?.textContent?.includes(text) && visible(), `${key} shows ${text}`);
    }
  });

  it('stops a motion watcher that another watcher releases during the same change', async () => {
    const scope = await fixture<HTMLElement>(html`<section><i></i><i></i></section>`);
    const seen: string[] = [];
    const releases: (() => void)[] = [];
    for (const [index, element] of [...scope.children].entries()) {
      releases.push(observeReducedMotion(element, () => { seen.push(String(index)); releases[1 - index]!(); }));
    }
    scope.setAttribute('data-lr-motion', scope.matches('[data-lr-motion="reduce"]') || prefersReducedMotion(scope) ? 'system' : 'reduce');
    await waitUntil(() => seen.length > 0);
    await nextFrame();
    expect(seen).to.have.length(1);
    for (const release of releases) release();
  });

  it('asks for dimensions when a chart has no size to export', async () => {
    const host = await fixture<HTMLElement>(html`<div></div>`);
    let message = '';
    try {
      await new PngSnapshotController().capture(host, {}, { ready: async () => ({}), allocation: () => undefined, draw: () => 'data:' });
    } catch (error) { message = `${(error as Error).name}: ${(error as Error).message}`; }
    expect(message).to.match(/^InvalidStateError: Supply dimensions/);
  });

  it('leaves a surface without a backdrop layer as it is', async () => {
    const host = Object.assign(await fixture<HTMLElement>(html`<div></div>`), {
      addController: () => {}, removeController: () => {}, requestUpdate: () => {}, updateComplete: Promise.resolve(true),
    });
    host.attachShadow({ mode: 'open' }).innerHTML = '<div class="panel" style="overflow: auto; block-size: 20px"><p style="block-size: 90px"></p></div>';
    const glass = new GlassScrollLayer(host, '.panel');
    const panel = host.shadowRoot!.querySelector<HTMLElement>('.panel')!;
    const markup = panel.outerHTML, listeners: string[] = [];
    panel.addEventListener = (type: string) => { listeners.push(type); };
    glass.hostUpdated();
    await nextFrame();
    await nextFrame();
    panel.scrollTop = 20;
    await nextFrame();
    expect([panel.outerHTML, listeners]).to.deep.equal([markup, []]);
    glass.hostDisconnected();
  });

  it('keeps a control usable where the browser cannot tell whether it validates', async () => {
    const native = Object.getOwnPropertyDescriptor(ElementInternals.prototype, 'willValidate')!;
    const states: boolean[] = [];
    try {
      for (const descriptor of [undefined, { configurable: true, get: () => 'unknown' }]) {
        if (descriptor) Object.defineProperty(ElementInternals.prototype, 'willValidate', descriptor);
        else delete (ElementInternals.prototype as { willValidate?: boolean }).willValidate;
        const el = await fixture<LyraCheckbox>(html`<lr-checkbox required>Accept</lr-checkbox>`);
        states.push(el.checkValidity());
        el.checked = true;
        await el.updateComplete;
        states.push(el.checkValidity());
      }
    } finally { Object.defineProperty(ElementInternals.prototype, 'willValidate', native); }
    expect(states).to.deep.equal([false, true, false, true]);
  });

  it('keeps the page behind a modal inert when a sibling moves to another slot', async () => {
    const page = await fixture<HTMLElement>(html`<div><section id="side"></section><div id="host"><div id="panel"><button>Close</button></div></div></div>`);
    const host = page.querySelector<HTMLElement>('#host')!, side = page.querySelector<HTMLElement>('#side')!;
    const overlay = activateOverlay({ host, panel: () => page.querySelector<HTMLElement>('#panel'), modal: true, onEscape: () => {} } as never);
    try {
      await waitUntil(() => side.inert);
      side.slot = 'aside';
      await nextFrame();
      expect(side.inert).to.equal(true);
    } finally { overlay.deactivate({ restoreFocus: false }); }
    await waitUntil(() => !side.inert);
  });
});
