import { outcomeOf, prepareDefaultElement, runInBatches, type Outcome } from '../test/element-contracts.js';
import { expectDeprecatedUsage } from '../test/expected-deprecations.js';
import { expect, waitUntil } from '@open-wc/testing';
import { nextFrame } from '../test/frames.js';
import './all.js';
import './components/media/flag/flag-peer.js';
import { LyraElement } from './internal/lyra-element.js';
import { ROOT_BARREL_OPTIONAL_PEER_TAGS, ROOT_BARREL_TAGS } from './internal/root-registration-allowlist.js';
import { expectDevWarning } from '../test/expected-dev-warnings.js';

expectDevWarning('lyra-data-grid-missing-accessible-name');
expectDevWarning('lyra-tree-missing-accessible-name');

interface Removal {
  title: string;
  name: string;
  property: string;
  attribute: string;
  optionalCopy: boolean;
}

async function exercise({ name, property, attribute, optionalCopy }: Removal, signal: AbortSignal): Promise<void> {
  const element = document.createElement(name) as LyraElement;
  prepareDefaultElement(name, element);
  // An explicit locale exercises override removal; an empty locale already means inherit.
  const initial = property === 'locale' ? 'en' : optionalCopy ? `Authored ${property}` : Reflect.get(element, property) as string;
  const remove = () => element.remove();
  signal.addEventListener('abort', remove, { once: true });
  try {
    document.body.append(element);
    await element.updateComplete;
    signal.throwIfAborted();
    element.setAttribute(attribute, initial);
    await element.updateComplete;
    await waitUntil(() => !element.isUpdatePending, 'authored attributes must settle');
    signal.throwIfAborted();
    const authoredValue: unknown = Reflect.get(element, property);
    const authoredAttribute = element.getAttribute(attribute);
    element.removeAttribute(attribute);
    await element.updateComplete;
    await waitUntil(() => !element.isUpdatePending, 'attribute removal must settle');
    // Deferred loads must observe the removed attribute before it is restored.
    await nextFrame();
    await element.updateComplete;
    signal.throwIfAborted();
    expect(element.isConnected).to.equal(true);
    expect(element.isUpdatePending).to.equal(false);
    if (optionalCopy) expect(Reflect.get(element, property), 'removal clears the authored copy override').not.to.equal(initial);
    element.setAttribute(attribute, initial);
    await element.updateComplete;
    await waitUntil(() => !element.isUpdatePending, 'restoring the authored attribute must settle');
    signal.throwIfAborted();
    expect(Reflect.get(element, property), 'restored public value').to.equal(authoredValue);
    expect(element.getAttribute(attribute), 'restored attribute normalization').to.equal(authoredAttribute);
  } finally {
    signal.removeEventListener('abort', remove);
    remove();
  }
}

describe('removing authored text attributes from connected components', () => {
  // One attribute per tag in each round keeps instances of the same component sequential.
  const rounds: Removal[][] = [];
  const outcomes = new Map<Removal, Outcome<void>>();
  before(async function () {
    this.timeout(120_000);
    for (const round of rounds) {
      for (const [test, result] of await runInBatches(round, exercise)) outcomes.set(test, result);
    }
  });

  for (const name of ROOT_BARREL_TAGS) {
    const constructor = customElements.get(name) as typeof LyraElement;
    const defaults = document.createElement(name);
    let index = 0;
    for (const [property, declaration] of constructor.elementProperties) {
      if (typeof property !== 'string' || declaration.attribute === false || declaration.state ||
        declaration.type && declaration.type !== String) continue;
      const defaultValue: unknown = Reflect.get(defaults, property);
      const optionalCopy = defaultValue == null &&
        /(?:^label$|Label$|^heading$|Heading$|^placeholder$|Placeholder$|^description$|Description$|^message$|Message$|^title$|Title$|^errorText$|^hint$)/.test(property);
      if (typeof defaultValue !== 'string' && !optionalCopy) continue;
      const attribute = typeof declaration.attribute === 'string' ? declaration.attribute : property.toLowerCase();
      const title = `${name}.${attribute} can be removed and restored after rendering`;
      // Every public property is exercised, the deprecated ones included, so their warning is expected here.
      expectDeprecatedUsage(name, 'property', property);
      const test = { title, name, property, attribute, optionalCopy };
      (rounds[index++] ??= []).push(test);
      let reported = false;
      it(title, async () => {
        // A Mocha retry must mount a fresh fixture, independent of the first batch.
        const results = reported ? await runInBatches([test], exercise) : outcomes;
        reported = true;
        outcomeOf(results, test);
      });
    }
  }
});

/** Properties that do not read their default once their attribute is removed. */
const NOT_RESTORED = new Set([
  // Typed `string | null`: `null` is a documented value of the property.
  'lr-av-player.mimeType', 'lr-avatar.label', 'lr-commit-card.message', 'lr-confirm-bar.approveDisabledReason',
  'lr-document-preview.mimeType', 'lr-markdown.linkTarget', 'lr-markdown-core.linkTarget', 'lr-media-card.mimeType',
  'lr-message-actions.feedbackCommentHint', 'lr-message-actions.feedbackErrorText', 'lr-message-feedback.commentHint',
  'lr-message-feedback.errorText', 'lr-message-parts.linkTarget', 'lr-model-select.errorText', 'lr-model-select.hint',
  'lr-model-select.label', 'lr-sparkline.data', 'lr-streaming-text.linkTarget', 'lr-streaming-text-core.linkTarget',
  'lr-voice-picker.errorText', 'lr-voice-picker.hint', 'lr-voice-picker.label',
  // Unset is a state of its own: the calendar mode then uses its own spacing.
  'lr-heatmap.cellGapX', 'lr-heatmap.cellGapY', 'lr-heatmap.cellRadius',
  // Typed `number | 'any' | undefined`: without a step the native field uses its own.
  'lr-number-input.step',
  // The year of `viewDate`, which keeps the date it has.
  'lr-calendar.year',
  // The `id` and `tabindex` of the element itself.
  'lr-page.fragmentTabIndex', 'lr-page.fragmentTargetId',
]);

describe('a removed attribute gives the property its default', () => {
  const seen = new Set<string>();
  for (const name of [...ROOT_BARREL_TAGS, ...ROOT_BARREL_OPTIONAL_PEER_TAGS]) {
    it(name, () => {
      const { elementProperties } = customElements.get(name) as typeof LyraElement;
      const element = document.createElement(name);
      const wrong: string[] = [];
      for (const [property, { attribute: declared, state }] of elementProperties) {
        if (typeof property !== 'string' || declared === false || state) continue;
        expectDeprecatedUsage(name, 'property', property);
        const initial: unknown = Reflect.get(element, property);
        // An unset property has no default that a removed attribute could restore.
        if (initial == null) continue;
        const attribute = typeof declared === 'string' ? declared : property.toLowerCase();
        element.setAttribute(attribute, '2');
        element.removeAttribute(attribute);
        const value: unknown = Reflect.get(element, property);
        if (JSON.stringify(value) === JSON.stringify(initial)) continue;
        const key = `${name}.${property}`;
        seen.add(key);
        if (!NOT_RESTORED.has(key)) wrong.push(`${key}: ${String(value)} instead of ${String(initial)}`);
      }
      expect(wrong).to.deep.equal([]);
    });
  }

  it('lists no exception that is not needed any more', () => {
    expect([...NOT_RESTORED].filter((key) => !seen.has(key))).to.deep.equal([]);
  });
});
