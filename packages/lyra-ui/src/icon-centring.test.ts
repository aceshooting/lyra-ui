import { expect, fixture, fixtureCleanup, nextFrame } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import { setViewport } from '@web/test-runner-commands';
import { expectDevWarning } from '../test/expected-dev-warnings.js';

// Library-wide icon centring: every story of every component that renders an icon-only control
// is mounted, and each visible icon-only button found in any shadow root must hold its glyph on
// its own centre. The glyphs themselves are centred in their viewBox (check:icon-centring), so
// the box's centring is what this measures. Text-glyph controls and stories that cannot mount in
// a bare page are skipped, as are stress stories; the coverage floor below keeps the sweep from
// passing vacuously. Story diagnostics (sampling notices, capped-data warnings) are captured while
// the stories mount: their subject is the story's data, not the glyph geometry measured here.

expectDevWarning('lyra-data-grid-missing-accessible-name');
expectDevWarning('lyra-tree-missing-accessible-name');

type StoryModule = Record<string, unknown> & { default?: { args?: Record<string, unknown>; render?: StoryRender } };
type StoryRender = (args: Record<string, unknown>, context: unknown) => unknown;

// The data-grid, table and file-input stories import Storybook-only sheets and preview helpers, so
// their controls are covered by their own suites rather than this sweep.
const storyModules: ReadonlyArray<() => Promise<object>> = [
  () => import('./components/agent-tools/artifact-panel/artifact-panel.stories.js'),
  () => import('./components/agent-tools/prompt-studio/prompt-studio.stories.js'),
  () => import('./components/agent-tools/trace-tree/trace-tree.stories.js'),
  () => import('./components/agent-tools/tool-result-dialog/tool-result-dialog.stories.js'),
  () => import('./components/agent-tools/tool-select-dialog/tool-select-dialog.stories.js'),
  () => import('./components/conversation/chat-composer/chat-composer.stories.js'),
  () => import('./components/conversation/chat-viewport/chat-viewport.stories.js'),
  () => import('./components/conversation/push-to-talk/push-to-talk.stories.js'),
  () => import('./components/conversation/thread-list/thread-list.stories.js'),
  () => import('./components/conversation/voice-picker/voice-picker.stories.js'),
  () => import('./components/conversation/conversation-item/conversation-item.stories.js'),
  () => import('./components/conversation/generation-metrics/generation-metrics.stories.js'),
  () => import('./components/conversation/message-feedback/message-feedback.stories.js'),
  () => import('./components/conversation/branch-picker/branch-picker.stories.js'),
  () => import('./components/conversation/chat-message/chat-message.stories.js'),
  () => import('./components/conversation/code-block/code-block-core.stories.js'),
  () => import('./components/conversation/code-block/code-block.stories.js'),
  () => import('./components/data/tree/tree-item.stories.js'),
  () => import('./components/data/tree/tree.stories.js'),
  () => import('./components/data/flow-controls/flow-controls.stories.js'),
  () => import('./components/data/pagination/pagination.stories.js'),
  () => import('./components/data/graph-query-builder/graph-query-builder.stories.js'),
  () => import('./components/forms/combobox/combobox.stories.js'),
  () => import('./components/forms/combobox/option.stories.js'),
  () => import('./components/forms/date-picker/date-input.stories.js'),
  () => import('./components/forms/date-picker/date-picker.stories.js'),
  () => import('./components/forms/emoji-picker/emoji-picker.stories.js'),
  () => import('./components/forms/input/input.stories.js'),
  () => import('./components/forms/input/native-time-input.stories.js'),
  () => import('./components/forms/input/number-input.stories.js'),
  () => import('./components/forms/input/time-input.stories.js'),
  () => import('./components/forms/period-picker/period-picker.stories.js'),
  () => import('./components/forms/select/select.stories.js'),
  () => import('./components/forms/token-input/token-input.stories.js'),
  () => import('./components/forms/color-picker/color-picker.stories.js'),
  () => import('./components/forms/button/button.stories.js'),
  () => import('./components/forms/icon-button/icon-button.stories.js'),
  () => import('./components/forms/checkbox/checkbox.stories.js'),
  () => import('./components/layout/app-rail/app-rail-item.stories.js'),
  () => import('./components/layout/app-rail/app-rail.stories.js'),
  () => import('./components/layout/carousel/carousel-item.stories.js'),
  () => import('./components/layout/carousel/carousel.stories.js'),
  () => import('./components/layout/command-palette/command-palette.stories.js'),
  () => import('./components/layout/page/page.stories.js'),
  () => import('./components/layout/scroller/scroller.stories.js'),
  () => import('./components/layout/tab-group/tab-group.stories.js'),
  () => import('./components/layout/tab-group/tab-panel.stories.js'),
  () => import('./components/layout/tab-group/tab.stories.js'),
  () => import('./components/layout/widget/widget.stories.js'),
  () => import('./components/layout/menu/dropdown-item.stories.js'),
  () => import('./components/layout/menu/menu-item.stories.js'),
  () => import('./components/layout/menu/menu-label.stories.js'),
  () => import('./components/layout/menu/menu.stories.js'),
  () => import('./components/layout/dock-panel/dock-panel.stories.js'),
  () => import('./components/layout/details/accordion-item.stories.js'),
  () => import('./components/layout/details/accordion.stories.js'),
  () => import('./components/layout/details/details.stories.js'),
  () => import('./components/overlays/alert/alert.stories.js'),
  () => import('./components/overlays/badge/badge.stories.js'),
  () => import('./components/overlays/badge/tag.stories.js'),
  () => import('./components/overlays/chip/chip-group.stories.js'),
  () => import('./components/overlays/chip/chip.stories.js'),
  () => import('./components/overlays/dialog/dialog.stories.js'),
  () => import('./components/overlays/toast/toast-item.stories.js'),
  () => import('./components/overlays/toast/toast.stories.js'),
  () => import('./components/media/attachment-chip/attachment-chip.stories.js'),
  () => import('./components/media/lightbox/lightbox-item.stories.js'),
  () => import('./components/media/lightbox/lightbox.stories.js'),
  () => import('./components/media/media-card/media-card.stories.js'),
  () => import('./components/media/sequence-playback/sequence-playback.stories.js'),
  () => import('./components/media/zoomable-frame/zoomable-frame.stories.js'),
  () => import('./components/media/pan-zoom/pan-zoom.stories.js'),
  () => import('./components/media/image-viewer/image-viewer.stories.js'),
  () => import('./components/media/animated-image/animated-image.stories.js'),
  () => import('./components/retrieval/neighbor-list/neighbor-list.stories.js'),
  () => import('./components/utility/poll-status/poll-status.stories.js'),
  () => import('./components/utility/random-content/random-content.stories.js'),
  () => import('./components/utility/copy-button/copy-button.stories.js'),
  () => import('./components/utility/json-viewer/json-viewer.stories.js'),
  () => import('./components/viewers/xml-viewer/xml-viewer.stories.js'),
];

/** Largest offset, in CSS pixels, between a glyph's centre and its button's centre. */
const TOLERANCE = 0.5;
/** Stories that exist to load large or live data. */
const STRESS = /stress|large|huge|million|thousand|perf|benchmark|scale|10k|many/i;

function* shadowRoots(root: Document | ShadowRoot | Element): Generator<ShadowRoot> {
  for (const element of root.querySelectorAll('*')) {
    if (element.shadowRoot) {
      yield element.shadowRoot;
      yield* shadowRoots(element.shadowRoot);
    }
  }
}

function visible(element: Element): boolean {
  const rect = element.getBoundingClientRect();
  if (rect.width < 1 || rect.height < 1) return false;
  const style = getComputedStyle(element);
  return style.visibility !== 'hidden' && style.display !== 'none' && Number(style.opacity) > 0;
}

/** The one rendered glyph of an icon-only control, or null when the control shows text too. */
function soleGlyph(button: HTMLElement): Element | null {
  const glyphs: Element[] = [];
  const visit = (node: Node): void => {
    if (node instanceof HTMLSlotElement) {
      const assigned = node.assignedNodes({ flatten: true });
      (assigned.length ? assigned : [...node.childNodes]).forEach(visit);
      return;
    }
    if (node.nodeType === Node.TEXT_NODE) {
      const parent = node.parentElement;
      if (node.textContent!.trim() && parent && visible(parent) && !parent.closest('[aria-hidden="true"]')) glyphs.push(parent);
      return;
    }
    if (!(node instanceof Element)) return;
    if (node instanceof SVGSVGElement || node.localName.endsWith('-icon')) {
      if (visible(node)) glyphs.push(node);
      return;
    }
    // Visually hidden labels and tooltips are not glyphs.
    const style = getComputedStyle(node);
    if (style.position === 'absolute' || style.position === 'fixed' || style.display === 'none') return;
    node.childNodes.forEach(visit);
  };
  button.childNodes.forEach(visit);
  const [glyph] = glyphs;
  return glyphs.length === 1 && glyph && (glyph instanceof SVGSVGElement || glyph.localName.endsWith('-icon')) ? glyph : null;
}

/** Whether an author-set translation (an optical nudge token) moves the glyph on purpose: the
 *  `translate` property, or, for an RTL-mirrored glyph, a translation inside its `scaleX(-1)`
 *  `transform` (so the offset stays logical). A pure mirror carries no translation, and an
 *  unmirrored `transform` translation is still measured. */
function opticallyNudged(glyph: Element, button: Element): boolean {
  for (let node: Element | null = glyph; node && node !== button; node = node.parentElement ?? (node.parentNode as ShadowRoot | null)?.host ?? null) {
    const { translate, transform } = getComputedStyle(node);
    if (translate && translate !== 'none' && !/^0px(?: 0px)?$/.test(translate)) return true;
    if (transform && transform !== 'none') {
      const matrix = new DOMMatrixReadOnly(transform);
      if (matrix.a < 0 && (matrix.m41 !== 0 || matrix.m42 !== 0)) return true;
    }
  }
  return false;
}

interface Measured { readonly control: string; readonly dx: number; readonly dy: number }

function measure(host: Element, story: string): Measured[] {
  const results: Measured[] = [];
  for (const root of shadowRoots(host)) {
    for (const button of root.querySelectorAll<HTMLElement>('button[part], [role="button"][part]')) {
      if (!visible(button)) continue;
      const glyph = soleGlyph(button);
      if (!glyph) continue;
      if (opticallyNudged(glyph, button)) continue;
      const b = button.getBoundingClientRect();
      if (b.width > 96 || b.height > 96) continue;
      const g = glyph.getBoundingClientRect();
      results.push({
        control: `${(root.host as Element).localName} [part="${button.getAttribute('part')}"] in ${story}`,
        dx: Math.abs(g.left + g.width / 2 - (b.left + b.width / 2)),
        dy: Math.abs(g.top + g.height / 2 - (b.top + b.height / 2)),
      });
    }
  }
  return results;
}

describe('icon centring across the library', () => {
  before(async () => setViewport({ width: 1280, height: 900 }));

  it('holds every icon-only control glyph on its button centre', async function () {
    this.timeout(240_000);
    const measured: Measured[] = [];
    const console_ = { warn: console.warn, error: console.error, info: console.info, log: console.log };
    const quiet = () => undefined;
    Object.assign(console, { warn: quiet, error: quiet, info: quiet, log: quiet });
    // A story's own asynchronous failure (an unsupported demo binding, a missing sample asset) is
    // not this sweep's subject either; it only means that story contributes nothing.
    const swallow = (event: Event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    const onerror = window.onerror;
    window.onerror = () => true;
    window.addEventListener('error', swallow, true);
    window.addEventListener('unhandledrejection', swallow, true);
    try {
    for (const load of storyModules) {
      let module: StoryModule;
      try {
        module = (await load()) as StoryModule;
      } catch {
        continue;
      }
      const meta = module.default ?? {};
      for (const [name, story] of Object.entries(module)) {
        if (name === 'default' || !story || typeof story !== 'object' || STRESS.test(name)) continue;
        const { render, args } = story as { render?: StoryRender; args?: Record<string, unknown> };
        const renderer = render ?? meta.render;
        if (!renderer) continue;
        let template: unknown;
        try {
          template = renderer({ ...meta.args, ...args }, { args: { ...meta.args, ...args }, id: name, name });
        } catch {
          continue;
        }
        if (!template || typeof template !== 'object') continue;
        try {
          const host = await fixture<HTMLElement>(template as TemplateResult);
          for (let frame = 0; frame < 3; frame += 1) await nextFrame();
          measured.push(...measure(host.parentElement ?? host, `${String((meta as { title?: string }).title ?? '')}/${name}`));
        } catch {
          // A story that cannot mount in a bare page contributes nothing.
        } finally {
          fixtureCleanup();
        }
      }
    }
    } finally {
      Object.assign(console, console_);
      window.onerror = onerror;
      window.removeEventListener('error', swallow, true);
      window.removeEventListener('unhandledrejection', swallow, true);
    }
    const offCentre = measured
      .filter(({ dx, dy }) => dx > TOLERANCE || dy > TOLERANCE)
      .map(({ control, dx, dy }) => `${control}: (${dx.toFixed(2)}, ${dy.toFixed(2)})`);
    expect(offCentre, offCentre.join('\n')).to.deep.equal([]);
    const tags = new Set(measured.map(({ control }) => control.split(' ')[0]));
    expect(tags.size, [...tags].sort().join(', ')).to.be.at.least(40);
  });
});
