import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-toggle-group.js';
import '../../lr-toggle.js';
import type { LyraToggleGroup } from './toggle-group.class.js';
import type { LyraToggle } from '../toggle/toggle.class.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';

const settle = async (group: LyraToggleGroup): Promise<void> => {
  // The group reconciles toggle attribute changes from a mutation observer.
  await new Promise((resolve) => setTimeout(resolve, 0));
  await group.updateComplete;
};

describe('<lr-toggle-group> value held for toggles that lack values', () => {
  // Valueless toggles are the subject here, so the ambiguous-value development warning is expected.
  beforeEach(() => expectDevWarning('lyra-toggle-group-ambiguous-values'));
  for (const mode of ['multiple', 'single'] as const) {
    it(`${mode}: applies a value assigned before the toggles carry it, once they do`, async () => {
      const group = await fixture<LyraToggleGroup>(html`<lr-toggle-group label="Format" selection-mode=${mode}>
        <lr-toggle>Bold</lr-toggle><lr-toggle>Italic</lr-toggle>
      </lr-toggle-group>`);
      group.value = ['italic'];
      expect([...group.value]).to.deep.equal([]);
      const toggles = [...group.querySelectorAll<LyraToggle>('lr-toggle')];
      toggles[0]!.setAttribute('value', 'bold');
      toggles[1]!.setAttribute('value', 'italic');
      await settle(group);
      expect(toggles.map((toggle) => toggle.pressed)).to.deep.equal([false, true]);
      expect([...group.value]).to.deep.equal(['italic']);
    });
  }

  for (const mode of ['multiple', 'single'] as const) {
    it(`${mode}: applies a held value once the toggles receive their values as properties`, async () => {
      const group = await fixture<LyraToggleGroup>(html`<lr-toggle-group label="Format" selection-mode=${mode}>
        <lr-toggle>Bold</lr-toggle><lr-toggle>Italic</lr-toggle>
      </lr-toggle-group>`);
      group.value = ['italic'];
      const toggles = [...group.querySelectorAll<LyraToggle>('lr-toggle')];
      // A framework property binding writes `value` without an attribute the group could observe.
      toggles[0]!.value = 'bold';
      toggles[1]!.value = 'italic';
      await settle(group);
      expect(toggles.map((toggle) => toggle.pressed)).to.deep.equal([false, true]);
      expect([...group.value]).to.deep.equal(['italic']);
      expect(toggles.every((toggle) => !toggle.hasAttribute('value'))).to.equal(true);
    });
  }

  it('a press before the values arrive drops the held value', async () => {
    const group = await fixture<LyraToggleGroup>(html`<lr-toggle-group label="Format">
      <lr-toggle>Bold</lr-toggle><lr-toggle>Italic</lr-toggle>
    </lr-toggle-group>`);
    group.value = ['italic'];
    const toggles = [...group.querySelectorAll<LyraToggle>('lr-toggle')];
    toggles[0]!.pressed = true;
    toggles[0]!.setAttribute('value', 'bold');
    toggles[1]!.setAttribute('value', 'italic');
    await settle(group);
    expect(toggles.map((toggle) => toggle.pressed)).to.deep.equal([true, false]);
  });

  it('unset: a value naming existing toggles applies at once and is not re-applied later', async () => {
    const group = await fixture<LyraToggleGroup>(html`<lr-toggle-group label="Format">
      <lr-toggle value="bold">Bold</lr-toggle><lr-toggle value="italic">Italic</lr-toggle>
    </lr-toggle-group>`);
    group.value = ['bold'];
    const toggles = [...group.querySelectorAll<LyraToggle>('lr-toggle')];
    expect(toggles.map((toggle) => toggle.pressed)).to.deep.equal([true, false]);
    toggles[1]!.setAttribute('value', 'underline');
    toggles[0]!.pressed = false;
    await settle(group);
    expect(toggles.map((toggle) => toggle.pressed)).to.deep.equal([false, false]);
  });
});
