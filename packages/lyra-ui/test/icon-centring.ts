import { expect, fixture, fixtureCleanup, nextFrame } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import { setViewport } from '@web/test-runner-commands';
import { expectDevWarning } from './expected-dev-warnings.js';

// Library-wide icon centring: every story of every component that renders an icon-only control
// is mounted, and each visible icon-only button found in any shadow root must hold its glyph on
// its own centre. The glyphs themselves are centred in their viewBox (check:icon-centring), so
// the box's centring is what this measures. Text-glyph controls and stories that cannot mount in
// a bare page are skipped, as are stress stories; each file's coverage floor keeps its sweep from
// passing vacuously. Story diagnostics (sampling notices, capped-data warnings) are captured while
// the stories mount: their subject is the story's data, not the glyph geometry measured here.
// The sweep is spread over several `src/icon-centring-*.test.ts` files, so none nears the runner's
// time limit for one file and they run side by side.

expectDevWarning('lyra-data-grid-missing-accessible-name');
expectDevWarning('lyra-tree-missing-accessible-name');

type StoryModule = Record<string, unknown> & { default?: { args?: Record<string, unknown>; render?: StoryRender } };
type StoryRender = (args: Record<string, unknown>, context: unknown) => unknown;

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

/** Declare the sweep over `storyModules`; at least `minimumTags` different elements must hold a measured control. */
export function sweepIconCentring(group: string, minimumTags: number, storyModules: ReadonlyArray<() => Promise<object>>): void {
  describe(`icon centring in ${group}`, () => {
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
      expect(tags.size, [...tags].sort().join(', ')).to.be.at.least(minimumTags);
    });
  });
}
