import { expect, fixture, html } from '@open-wc/testing';
import { shadowFocusTarget } from '../../../internal/active-element.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { captureDeprecationWarnings, expectDeprecatedUsage } from '../../../../test/expected-deprecations.js';
import type { LyraTransferItem, LyraTransferList } from './transfer-list.class.js';
import '../../lr-transfer-list.js';

// `showCounts` is the deprecated inverse of `withoutCounts`.
expectDeprecatedUsage('lr-transfer-list', 'property', 'showCounts');

const SAMPLE_ITEMS: readonly LyraTransferItem[] = [
  { value: 'viewer', label: 'Viewer', description: 'Read-only access', group: 'Core' },
  { value: 'editor', label: 'Editor', description: 'Edit documents', group: 'Core' },
  { value: 'admin', label: 'Admin', description: 'Full control', group: 'Operations' },
  { value: 'legacy', label: 'Legacy', description: 'Deprecated', group: 'Operations', disabled: true },
];

describe('<lr-transfer-list>', () => {
  it('shares one state between without-counts and the deprecated show-counts, and the last write wins', async () => {
    const counts = (el: LyraTransferList) => el.shadowRoot!.querySelectorAll('[part="pane-count"]').length;
    const el = await fixture<LyraTransferList>(html`<lr-transfer-list label="Roles" .items=${SAMPLE_ITEMS}></lr-transfer-list>`);
    expect(el.withoutCounts).to.equal(false);
    expect(el.showCounts).to.equal(true);
    expect(counts(el), 'unset default').to.equal(2);
    expect(el.hasAttribute('without-counts') || el.hasAttribute('show-counts'), 'unset reflects nothing').to.equal(false);

    for (const [attribute, value] of [['without-counts', ''], ['show-counts', 'false']] as const) {
      const authored = await fixture<LyraTransferList>(html`<lr-transfer-list label="Roles" .items=${SAMPLE_ITEMS}></lr-transfer-list>`);
      authored.setAttribute(attribute, value);
      await authored.updateComplete;
      expect(authored.withoutCounts, attribute).to.equal(true);
      expect(authored.showCounts, attribute).to.equal(false);
      expect(counts(authored), attribute).to.equal(0);
      authored.removeAttribute(attribute);
      await authored.updateComplete;
      expect(counts(authored), `${attribute} removed`).to.equal(2);
    }

    el.showCounts = false;
    await el.updateComplete;
    expect(el.withoutCounts).to.equal(true);
    expect(counts(el)).to.equal(0);
    el.withoutCounts = false;
    await el.updateComplete;
    expect(el.showCounts).to.equal(true);
    expect(el.hasAttribute('show-counts'), 'stale show-counts cleared').to.equal(false);
    expect(counts(el)).to.equal(2);

    const both = await fixture<LyraTransferList>(html`<lr-transfer-list label="Roles" show-counts="false" without-counts .items=${SAMPLE_ITEMS}></lr-transfer-list>`);
    expect(counts(both)).to.equal(0);
    both.showCounts = true;
    await both.updateComplete;
    expect(both.withoutCounts).to.equal(false);
    expect(counts(both)).to.equal(2);
  });

  it('warns for show-counts and never for without-counts', async () => {
    const usage = [{ tag: 'lr-transfer-list', kind: 'property', name: 'showCounts' }] as const;
    expect(await captureDeprecationWarnings(usage, async () => {
      const el = await fixture<LyraTransferList>(html`<lr-transfer-list without-counts></lr-transfer-list>`);
      el.withoutCounts = false;
      await el.updateComplete;
    })).to.have.length(0);
    expect(await captureDeprecationWarnings(usage, async () => {
      await fixture<LyraTransferList>(html`<lr-transfer-list show-counts="false"></lr-transfer-list>`);
    })).to.have.length(1);
  });

  it('supports canonical reorderable without legacy reflection and keeps deprecated allow-reorder working', async () => {
    const ALLOW_REORDER = { tag: 'lr-transfer-list', kind: 'property', name: 'allowReorder' } as const;
    const cleanWarnings = await captureDeprecationWarnings([ALLOW_REORDER], async () => {
      const el = await fixture<LyraTransferList>(html`<lr-transfer-list reorderable .items=${SAMPLE_ITEMS}></lr-transfer-list>`);
      expect([el.reorderable, el.allowReorder]).to.deep.equal([true, true]);
      expect(el.hasAttribute('reorderable')).to.equal(true);
      expect(el.hasAttribute('allow-reorder')).to.equal(false);
      expect(el.shadowRoot!.querySelectorAll('[part~="reorder-button"]').length).to.equal(2);
      el.reorderable = false;
      await el.updateComplete;
      expect([el.hasAttribute('reorderable'), el.hasAttribute('allow-reorder')]).to.deep.equal([false, false]);
    });
    expect(cleanWarnings).to.have.length(0);

    const aliasWarnings = await captureDeprecationWarnings([ALLOW_REORDER], async () => {
      const el = await fixture<LyraTransferList>(html`<lr-transfer-list allow-reorder .items=${SAMPLE_ITEMS}></lr-transfer-list>`);
      expect([el.reorderable, el.allowReorder]).to.deep.equal([true, true]);
      expect(el.shadowRoot!.querySelectorAll('[part~="reorder-button"]').length).to.equal(2);
      el.allowReorder = false;
      await el.updateComplete;
      expect(el.reorderable).to.equal(false);
    });
    expect(aliasWarnings.map((warning) => warning.key)).to.deep.equal(['lyra-deprecated:lr-transfer-list:property:allowReorder']);
  });

  it('keeps cross-realm iframe focus, blur, and select-all checkbox attributes safe', async () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    try {
      const frameDoc = iframe.contentDocument!;
      const el = document.createElement('lr-transfer-list') as LyraTransferList;
      el.searchable = true;
      el.items = SAMPLE_ITEMS;
      el.value = ['viewer'];
      const outside = frameDoc.createElement('button');
      outside.type = 'button';
      outside.textContent = 'Outside';
      frameDoc.body.append(frameDoc.adoptNode(el), outside);
      await el.updateComplete;

      const selectAll = el.shadowRoot!.querySelector<HTMLInputElement>('[part~="available-pane"] [part="select-all-checkbox"]')!;
      expect(selectAll.checked).to.equal(false);
      expect(selectAll.getAttribute('checked')).to.equal(null);

      let hostFocus = 0;
      let hostBlur = 0;
      el.addEventListener('focus', () => { hostFocus += 1; });
      el.addEventListener('blur', () => { hostBlur += 1; });

      const availList = el.shadowRoot!.querySelector<HTMLElement>('[part~="available-list"]')!;
      const selList = el.shadowRoot!.querySelector<HTMLElement>('[part~="selected-list"]')!;
      const availSearch = el.shadowRoot!.querySelector<HTMLInputElement>('[part~="available-pane"] [part="search-input"]')!;

      availList.focus();
      expect(hostFocus).to.equal(1);
      expect(hostBlur).to.equal(0);

      // Internal focus moves across iframe elements suppress spurious host blur/focus.
      selList.focus();
      availSearch.focus();
      expect(hostFocus).to.equal(1);
      expect(hostBlur).to.equal(0);

      // Search input input-events inside an iframe do not prematurely mark control interacted.
      availSearch.value = 'ed';
      availSearch.dispatchEvent(new frameDoc.defaultView!.Event('input', { bubbles: true, composed: true }));
      await el.updateComplete;
      expect(el.matches(':state(user-invalid)')).to.equal(false);

      // Host blur() works on cross-realm HTMLElements.
      el.blur();
      expect(shadowFocusTarget(el) === null).to.equal(true);
      expect(hostBlur).to.equal(1);

      // Focus repair after pane empties works with cross-realm elements.
      availList.focus();
      el.value = ['viewer', 'editor', 'admin', 'legacy'];
      await el.updateComplete;
      expect(shadowFocusTarget(el) === selList).to.equal(true);
    } finally {
      iframe.remove();
    }
  });

  it('renders accessible populated, grouped, searchable, empty, and custom-slot states', async () => {
    const el = await fixture<LyraTransferList>(html`
      <lr-transfer-list
        label="Assigned roles"
        hint="Pick one or more roles"
        available-label="Available roles"
        selected-label="Chosen roles"
        searchable
        reorderable
        .items=${SAMPLE_ITEMS}
        .value=${['editor', 'admin']}
      ></lr-transfer-list>
    `);

    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const availList = el.shadowRoot!.querySelector<HTMLElement>('[part~="available-list"]')!;
    const selList = el.shadowRoot!.querySelector<HTMLElement>('[part~="selected-list"]')!;
    const titles = [...el.shadowRoot!.querySelectorAll('[part="pane-title"]')].map(
      (node) => node.textContent?.trim(),
    );
    const counts = [...el.shadowRoot!.querySelectorAll('[part="pane-count"]')].map(
      (node) => node.textContent?.trim(),
    );

    expect(base.getAttribute('role')).to.equal('group');
    expect(availList.getAttribute('role')).to.equal('listbox');
    expect(selList.getAttribute('role')).to.equal('listbox');
    expect(availList.getAttribute('aria-multiselectable')).to.equal('true');
    expect(titles).to.deep.equal(['Available roles', 'Chosen roles']);
    expect(counts).to.deep.equal(['2', '2']);
    expect(el.shadowRoot!.querySelectorAll('[part="group"]').length).to.equal(4);
    expect(el.shadowRoot!.querySelectorAll('[part="search-input"]').length).to.equal(2);
    expect(el.shadowRoot!.querySelectorAll('[part~="reorder-button"]').length).to.equal(2);
    await expect(el).to.be.accessible();

    // Ungrouped, without-counts, custom slots, hidden label, start label placement
    const slotted = await fixture<LyraTransferList>(html`
      <lr-transfer-list
        aria-label="Custom aria label"
        without-counts
        label-display="hidden"
        label-placement="start"
        .items=${[
          { value: 'a', label: 'Alpha' },
          { value: 'b', label: 'Beta' },
        ]}
      >
        <span slot="label">Slotted label</span>
        <span slot="hint">Slotted hint</span>
        <span slot="error">Slotted error</span>
      </lr-transfer-list>
    `);
    expect(slotted.withoutCounts).to.equal(true);
    expect(slotted.shadowRoot!.querySelectorAll('[part="pane-count"]').length).to.equal(0);
    expect(slotted.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-label')).to.equal(
      'Custom aria label',
    );
    expect(slotted.shadowRoot!.querySelector<HTMLElement>('[part="error"]')?.hidden).to.equal(false);
    expect(slotted.shadowRoot!.querySelector<HTMLElement>('[part="hint"]')?.hidden).to.equal(false);
    await expect(slotted).to.be.accessible();

    // Empty default state with no label uses localized default group aria-label
    const empty = await fixture<LyraTransferList>(html`<lr-transfer-list></lr-transfer-list>`);
    expect(empty.searchable).to.equal(false);
    expect(empty.withoutCounts).to.equal(false);
    expect(empty.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-label')).to.equal(
      'Transfer list',
    );
    expect(empty.shadowRoot!.querySelectorAll('[part="empty"]').length).to.equal(2);
    await expect(empty).to.be.accessible();
  });

  it('handles removeAttribute() safely on every string attribute and repairs invalid closed-set attrs', async () => {
    const el = await fixture<LyraTransferList>(html`
      <lr-transfer-list
        label="Roles"
        hint="Helpful hint"
        error-text="Something went wrong"
        available-label="Source"
        selected-label="Target"
        label-display="hidden"
        label-placement="start"
        .items=${SAMPLE_ITEMS}
      ></lr-transfer-list>
    `);

    for (const attr of ['label', 'hint', 'error-text', 'available-label', 'selected-label']) {
      el.removeAttribute(attr);
    }
    await el.updateComplete;

    const titles = [...el.shadowRoot!.querySelectorAll('[part="pane-title"]')].map(
      (node) => node.textContent?.trim(),
    );
    expect(titles).to.deep.equal(['Available', 'Selected']);
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part~="form-control-label"]')?.hidden).to.equal(true);
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="hint"]')?.hidden).to.equal(true);
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="error"]')?.hidden).to.equal(true);

    // Invalid reflected closed-set attributes normalize & repair
    el.setAttribute('label-display', 'bogus');
    el.setAttribute('label-placement', 'bogus');
    await el.updateComplete;
    expect(el.labelDisplay).to.equal('visible');
    expect(el.getAttribute('label-display')).to.equal('visible');
    expect(el.labelPlacement).to.equal('top');
    expect(el.getAttribute('label-placement')).to.equal('top');

    // Same-value assignment is a clean no-op
    el.labelDisplay = 'visible';
    el.labelPlacement = 'top';
    el.readonly = false;
    await el.updateComplete;
    expect(el.labelDisplay).to.equal('visible');
    expect(el.labelPlacement).to.equal('top');
  });

  it('submits multi-entry FormData, syncs name/value/defaultValue, and validates required & customError', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <lr-transfer-list
          name="roles"
          value="editor, viewer"
          required
          label="Roles"
          .items=${SAMPLE_ITEMS}
        ></lr-transfer-list>
      </form>
    `);
    const el = form.querySelector<LyraTransferList>('lr-transfer-list')!;

    expect(el.value).to.deep.equal(['editor', 'viewer']);
    expect(el.defaultValue).to.deep.equal(['editor', 'viewer']);
    expect(new FormData(form).getAll('roles')).to.deep.equal(['editor', 'viewer']);
    expect(el.checkValidity()).to.equal(true);

    // Synchronous name update rebuilds FormData immediately
    el.name = 'assigned';
    expect(new FormData(form).getAll('assigned')).to.deep.equal(['editor', 'viewer']);
    expect(new FormData(form).getAll('roles')).to.deep.equal([]);

    // Empty name omits FormData entries
    el.name = '';
    expect([...new FormData(form).entries()].length).to.equal(0);

    el.name = 'roles';
    el.value = [];
    expect(new FormData(form).getAll('roles')).to.deep.equal([]);
    expect(el.checkValidity()).to.equal(false);
    expect(el.validity.valueMissing).to.equal(true);
    expect(el.validationMessage).to.equal('Select at least one option.');

    // Cancelable lr-invalid event on reportValidity()
    let invalidFired = false;
    el.addEventListener('lr-invalid', (event) => {
      invalidFired = true;
      event.preventDefault();
    });
    expect(el.reportValidity()).to.equal(false);
    expect(invalidFired).to.equal(true);

    // Custom validity survives form.reset() while live value restores defaultValue and search/checks clear
    el.searchable = true;
    await el.updateComplete;
    const availSearch = el.shadowRoot!.querySelector<HTMLInputElement>('[part~="available-pane"] [part="search-input"]')!;
    availSearch.value = 'adm';
    availSearch.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await el.updateComplete;

    el.setCustomValidity('Server rejected role assignment');
    expect(el.validity.customError).to.equal(true);
    expect(el.validationMessage).to.equal('Server rejected role assignment');

    form.reset();
    await el.updateComplete;
    expect(el.value).to.deep.equal(['editor', 'viewer']);
    expect(el.validity.customError).to.equal(true);
    expect(el.validationMessage).to.equal('Server rejected role assignment');
    expect(availSearch.value).to.equal('');

    // resetValidity() clears customError
    el.resetValidity();
    expect(el.validity.valid).to.equal(true);

    // defaultValue null removes value attribute; value null empties live value
    el.defaultValue = null;
    expect(el.hasAttribute('value')).to.equal(false);
    expect(el.defaultValue).to.deep.equal([]);
    el.value = null;
    expect(el.value).to.deep.equal([]);

    // formStateRestoreCallback restores valid FormData and fails closed on invalid states
    const restoredState = new FormData();
    restoredState.append('roles', 'admin');
    restoredState.append('roles', 'viewer');
    el.formStateRestoreCallback(restoredState, 'restore');
    expect(el.value).to.deep.equal(['admin', 'viewer']);

    el.formStateRestoreCallback('invalid-string-state', 'restore');
    expect(el.value).to.deep.equal([]);
    el.formStateRestoreCallback(null, 'autocomplete');
    expect(el.value).to.deep.equal([]);
  });

  it('enforces disabled, same-task <fieldset disabled>, readonly, focus/blur/click, and external aria-describedby', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <span id="ext-desc">External field description</span>
        <fieldset>
          <lr-transfer-list
            label="Permissions"
            hint="Local hint"
            aria-describedby="ext-desc"
            searchable
            reorderable
            required
            .items=${SAMPLE_ITEMS}
            .value=${['viewer']}
          ></lr-transfer-list>
        </fieldset>
        <button id="outside" type="button">Outside</button>
      </div>
    `);
    const fieldset = wrapper.querySelector<HTMLFieldSetElement>('fieldset')!;
    const el = wrapper.querySelector<LyraTransferList>('lr-transfer-list')!;
    const outside = wrapper.querySelector<HTMLButtonElement>('#outside')!;

    // Focus/blur relay only when crossing the host boundary
    let focusCount = 0;
    let blurCount = 0;
    el.addEventListener('focus', () => {
      focusCount += 1;
    });
    el.addEventListener('blur', () => {
      blurCount += 1;
    });

    el.focus();
    const availList = el.shadowRoot!.querySelector<HTMLElement>('[part~="available-list"]')!;
    const selList = el.shadowRoot!.querySelector<HTMLElement>('[part~="selected-list"]')!;
    expect(shadowFocusTarget(el) === availList).to.equal(true);
    expect(focusCount).to.equal(1);

    // Moving focus between internal elements does NOT emit duplicate blur/focus on host
    selList.focus();
    expect(focusCount).to.equal(1);
    expect(blurCount).to.equal(0);

    // Leaving host emits blur
    outside.focus();
    expect(blurCount).to.equal(1);

    // el.click() focuses primary target; el.blur() blurs internal target (and is a no-op when unfocused)
    el.click();
    expect(shadowFocusTarget(el) === availList).to.equal(true);
    el.blur();
    expect(shadowFocusTarget(el) === null).to.equal(true);
    el.blur();
    expect(shadowFocusTarget(el) === null).to.equal(true);

    // Seed a search query so the search-clear button is rendered before same-task fieldset disable
    const searchInput = el.shadowRoot!.querySelector<HTMLInputElement>('[part~="available-pane"] [part="search-input"]')!;
    searchInput.value = 'a';
    searchInput.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    const liveClearBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="search-clear"]')!;

    // Same-task <fieldset disabled>: before Lit renders, focus/click/item/search/clear/actions are blocked!
    fieldset.disabled = true;
    el.focus();
    expect(shadowFocusTarget(el) === null).to.equal(true);
    el.click();
    expect(shadowFocusTarget(el) === null).to.equal(true);

    const firstAvailItem = el.shadowRoot!.querySelector<HTMLElement>('[part~="available-list"] [part="item"]')!;
    firstAvailItem.click();
    firstAvailItem.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, composed: true }));
    availList.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    const moveAllBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="move-all-right"]')!;
    moveAllBtn.click();
    const selectAll = el.shadowRoot!.querySelector<HTMLInputElement>('[part~="available-pane"] [part="select-all-checkbox"]')!;
    selectAll.dispatchEvent(new Event('change', { bubbles: true }));
    searchInput.value = 'blocked';
    searchInput.dispatchEvent(new Event('input', { bubbles: true }));
    liveClearBtn.click();
    // Synthetic focus while disabled is suppressed
    availList.dispatchEvent(new FocusEvent('focus', { bubbles: false }));
    expect(el.value).to.deep.equal(['viewer']);

    // Rendered disabled state sets aria-disabled="true" and tabindex="-1" on listboxes
    await el.updateComplete;
    expect(availList.getAttribute('aria-disabled')).to.equal('true');
    expect(availList.getAttribute('tabindex')).to.equal('-1');

    // Re-enable fieldset and clear search query
    fieldset.disabled = false;
    await el.updateComplete;
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="search-clear"]')!.click();
    await el.updateComplete;
    el.readonly = true;
    await el.updateComplete;
    expect(el.willValidate === false || el.checkValidity()).to.equal(true);

    firstAvailItem.click();
    firstAvailItem.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    availList.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    availList.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(el.value).to.deep.equal(['viewer']);

    // Searching still works while readonly (read-only browsing)
    searchInput.value = 'Admin';
    searchInput.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part~="available-list"] [part="item"]').length).to.equal(1);

    // Search clear button works while readonly
    const clearBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="search-clear"]')!;
    clearBtn.click();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part~="available-list"] [part="item"]').length).to.equal(3);

    // Readonly cleared -> focus fallback when available pane is empty targets selected list, then fallback button
    el.readonly = false;
    el.value = ['viewer', 'editor', 'admin', 'legacy'];
    await el.updateComplete;
    el.focus();
    expect(shadowFocusTarget(el) === selList).to.equal(true);

    // When both panes are empty, focus falls back to search input / enabled button
    el.items = [];
    el.value = [];
    await el.updateComplete;
    el.focus();
    const availSearchAfter = el.shadowRoot!.querySelector<HTMLInputElement>('[part~="available-pane"] [part="search-input"]')!;
    expect(shadowFocusTarget(el) === availSearchAfter).to.equal(true);

    // When searchable is false and both panes are empty, focus gracefully finds no enabled target
    el.searchable = false;
    await el.updateComplete;
    el.blur();
    el.focus();
    expect(shadowFocusTarget(el) === null).to.equal(true);
  });

  it('supports deferred focus before first render, disconnect/reconnect, and document adoption', async () => {
    const el = document.createElement('lr-transfer-list') as LyraTransferList;
    el.items = SAMPLE_ITEMS;
    // Focus called before mount defers until rendered
    el.focus();
    document.body.append(el);
    await el.updateComplete;
    await new Promise((resolve) => requestAnimationFrame(resolve));
    el.remove();
    document.body.append(el);
    await el.updateComplete;

    const otherDoc = document.implementation.createHTMLDocument('adopted');
    otherDoc.adoptNode(el);
    otherDoc.body.append(el);
    await el.updateComplete;
    expect(el.ownerDocument === otherDoc).to.equal(true);
    el.remove();
  });

  it('applies .strings overrides across every localized key and proposed transfer-list key', async () => {
    const el = await fixture<LyraTransferList>(html`
      <lr-transfer-list
        required
        searchable
        reorderable
        .items=${[
          { value: 'a', label: 'Alpha' },
          { value: 'b', label: 'Beta' },
        ]}
        .value=${['a', 'b']}
        .strings=${{
          checkboxGroupRequired: 'Custom required message',
          clear: 'Custom clear',
          moveUp: 'Custom up',
          moveDown: 'Custom down',
          noData: 'Custom empty',
          noMatches: 'Custom no matches',
          reorderItemMoved: 'Custom pos {index}/{total}',
          transferListLabel: 'Custom group',
          transferListAvailable: 'Custom source',
          transferListSelected: 'Custom target',
          transferListSearchAvailable: 'Filter source',
          transferListSearchSelected: 'Filter target',
          transferListSearchPlaceholder: 'Type to filter…',
          transferListSelectAllAvailable: 'All source',
          transferListSelectAllSelected: 'All target',
          transferListActions: 'Custom actions',
          transferListMoveSelected: 'Send to {target}',
          transferListMoveAll: 'Send all to {target}',
          transferListReorderActions: 'Custom reorder',
          transferListMoved: {
            one: 'Shifted 1 -> {target} {unknown}',
            other: 'Shifted {count} -> {target}',
          },
          transferListReordered: 'Shuffled {count}',
          transferListCountSelected: '{selected} of {total}',
        }}
      ></lr-transfer-list>
    `);

    expect(el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-label')).to.equal('Custom group');
    const titles = [...el.shadowRoot!.querySelectorAll('[part="pane-title"]')].map((n) => n.textContent?.trim());
    expect(titles).to.deep.equal(['Custom source', 'Custom target']);
    expect(el.shadowRoot!.querySelector('[part~="available-pane"] [part="empty"]')?.textContent?.trim()).to.equal(
      'Custom empty',
    );
    expect(el.shadowRoot!.querySelector('[part~="move-up"]')?.getAttribute('aria-label')).to.equal('Custom up');
    expect(el.shadowRoot!.querySelector('[part~="move-down"]')?.getAttribute('aria-label')).to.equal('Custom down');
    expect(el.shadowRoot!.querySelector('[part~="move-selected-right"]')?.getAttribute('aria-label')).to.equal(
      'Send to Custom target',
    );
    expect(el.shadowRoot!.querySelector('[part~="move-all-left"]')?.getAttribute('aria-label')).to.equal(
      'Send all to Custom source',
    );
    expect(el.shadowRoot!.querySelector('[part="actions"]')?.getAttribute('aria-label')).to.equal('Custom actions');
    expect(el.shadowRoot!.querySelector('[part="reorder-actions"]')?.getAttribute('aria-label')).to.equal(
      'Custom reorder',
    );

    // Search noMatches + clear override
    const selSearch = el.shadowRoot!.querySelector<HTMLInputElement>('[part~="selected-pane"] [part="search-input"]')!;
    expect(selSearch.placeholder).to.equal('Type to filter…');
    expect(selSearch.getAttribute('aria-label')).to.equal('Filter target');
    selSearch.value = 'zzz-no-hit';
    selSearch.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part~="selected-pane"] [part="empty"]')?.textContent?.trim()).to.equal(
      'Custom no matches',
    );
    expect(el.shadowRoot!.querySelector('[part="search-clear"]')?.getAttribute('aria-label')).to.equal(
      'Custom clear',
    );
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="search-clear"]')!.click();
    await el.updateComplete;

    // Select one item in selected pane -> count + reorderItemMoved announcement
    const selItems = el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="selected-list"] [part="item"]');
    selItems[1]!.click();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part~="selected-pane"] [part="pane-count"]')?.textContent?.trim()).to.equal(
      '1 of 2',
    );
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="move-up"]')!.click();
    await el.updateComplete;
    expect(sinkTexts().some((text) => text.includes('Custom pos 1/2'))).to.equal(true);

    // Move one item left -> transferListMovedOne announcement
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="move-selected-left"]')!.click();
    await el.updateComplete;
    expect(sinkTexts().some((text) => text.includes('Shifted 1 -> Custom source {unknown}'))).to.equal(true);

    // Move remaining -> empty required validation message uses checkboxGroupRequired override
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="move-all-left"]')!.click();
    await el.updateComplete;
    expect(el.checkValidity()).to.equal(false);
    expect(el.validationMessage).to.equal('Custom required message');
  });

  it('guards against hostile inputs (revoked proxy, throwing getters, sparse 1e7, cyclic, __proto__) and freezes outputs', async () => {
    const el = await fixture<LyraTransferList>(html`<lr-transfer-list label="Hostile"></lr-transfer-list>`);

    // 1. Revoked Proxy
    const { proxy: revokedArray, revoke: revokeArr } = Proxy.revocable<LyraTransferItem[]>([], {});
    revokeArr();
    el.items = revokedArray;
    expect(el.items).to.deep.equal([]);

    const { proxy: revokedItem, revoke: revokeItem } = Proxy.revocable<LyraTransferItem>(
      { value: 'p', label: 'Proxy' },
      {},
    );
    revokeItem();

    // 2. Throwing getter item
    const throwingItem = {} as LyraTransferItem;
    Object.defineProperty(throwingItem, 'value', {
      enumerable: true,
      get() {
        throw new Error('boom');
      },
    });
    Object.defineProperty(throwingItem, 'label', {
      enumerable: true,
      get() {
        throw new Error('boom');
      },
    });

    // 3. Cyclic object & prototype-pollution keys
    const cyclic: Record<string, unknown> = { value: '__proto__', label: 'Proto Role' };
    cyclic['self'] = cyclic;

    const protoPayload = JSON.parse('{"__proto__":{"polluted":true},"value":"constructor","label":"Ctor"}');

    el.items = [
      revokedItem,
      throwingItem,
      null as unknown as LyraTransferItem,
      { value: '', label: 'Missing value' },
      { value: 'missing-label', label: '' },
      cyclic as unknown as LyraTransferItem,
      protoPayload as LyraTransferItem,
      { value: '__proto__', label: 'Duplicate ignored' },
      { value: 'toString', label: 'ToString Role' },
    ];
    await el.updateComplete;

    expect(Object.isFrozen(el.items)).to.equal(true);
    expect(el.items.map((item) => item.value)).to.deep.equal(['__proto__', 'constructor', 'toString']);
    expect(({} as { polluted?: boolean }).polluted).to.equal(undefined);

    // 4. Sparse Array(1e7) completes immediately without hanging
    const sparse = new Array<LyraTransferItem>(1e7);
    sparse[0] = { value: 'first', label: 'First' };
    sparse[9999999] = { value: 'far', label: 'Far' };
    const start = performance.now();
    el.items = sparse;
    const elapsed = performance.now() - start;
    expect(elapsed < 1000).to.equal(true);
    expect(el.items.map((item) => item.value)).to.deep.equal(['first']);

    // 5. Non-array inputs fail closed
    el.items = 42 as unknown as LyraTransferItem[];
    expect(el.items).to.deep.equal([]);
    el.items = null as unknown as LyraTransferItem[];
    expect(el.items).to.deep.equal([]);

    // 6. Hostile value arrays (sparse, revoked proxy, throwing getter, duplicates, non-strings)
    const { proxy: revokedValues, revoke: revokeVals } = Proxy.revocable<string[]>(['a'], {});
    revokeVals();
    el.value = revokedValues;
    expect(el.value).to.deep.equal([]);

    const sparseValues = new Array<string>(1e7);
    sparseValues[0] = 'x';
    sparseValues[1] = 'x';
    sparseValues[2] = '';
    sparseValues[3] = 123 as unknown as string;
    Object.defineProperty(sparseValues, '4', {
      enumerable: true,
      get() {
        throw new Error('boom');
      },
    });
    el.value = sparseValues;
    expect(Object.isFrozen(el.value)).to.equal(true);
    expect(el.value).to.deep.equal(['x']);

    // 7. Frozen event details on transfer
    el.items = [
      { value: 'a', label: 'Alpha' },
      { value: 'b', label: 'Beta' },
    ];
    el.value = [];
    await el.updateComplete;

    let transferDetailFrozen = false;
    let movedFrozen = false;
    let valueFrozen = false;
    el.addEventListener('lr-transfer', (event) => {
      transferDetailFrozen = Object.isFrozen(event.detail);
      movedFrozen = Object.isFrozen(event.detail.moved);
      valueFrozen = Object.isFrozen(event.detail.value);
    });
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="move-all-right"]')!.click();
    await el.updateComplete;
    expect(transferDetailFrozen).to.equal(true);
    expect(movedFrozen).to.equal(true);
    expect(valueFrozen).to.equal(true);
  });
});

describe('<lr-transfer-list> deferred focus and space toggling', () => {
  it('forwards focus() requested before the first render and unchecks with a second Space', async () => {
    const el = document.createElement('lr-transfer-list') as LyraTransferList;
    el.label = 'Roles';
    el.items = SAMPLE_ITEMS;
    document.body.append(el);
    try {
      el.focus();
      await el.updateComplete;
      const list = el.shadowRoot!.querySelector<HTMLElement>('[part~="available-list"]')!;
      const press = async (key: string): Promise<void> => {
        list.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
        await el.updateComplete;
      };
      const checked = (): number => el.shadowRoot!.querySelectorAll('[aria-selected="true"]').length;
      await press(' ');
      expect(checked()).to.equal(1);
      await press(' ');
      expect(checked()).to.equal(0);
    } finally {
      el.remove();
    }
  });

  it('exposes static validators, accessibleLabel, required/invalid ARIA on listboxes, external aria-describedby forwarding, and search-input height', async () => {
    const wrap = await fixture<HTMLDivElement>(html`
      <div>
        <span id="ext-desc">External help</span>
        <lr-transfer-list
          label="Roles"
          required
          searchable
          aria-describedby="ext-desc"
          .items=${SAMPLE_ITEMS}
        ></lr-transfer-list>
      </div>
    `);
    const el = wrap.querySelector<LyraTransferList>('lr-transfer-list')!;
    await el.updateComplete;

    const ctor = el.constructor as typeof LyraTransferList;
    expect(ctor.validators.length).to.be.greaterThan(0);

    // accessibleLabel property updates group aria-label directly.
    el.accessibleLabel = 'Assigned roles';
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    expect(base.getAttribute('aria-label')).to.equal('Assigned roles');

    // Both listboxes expose aria-required, aria-invalid, and descriptions (including external aria-describedby).
    const availList = el.shadowRoot!.querySelector<HTMLElement>('[part~="available-list"]')!;
    const selList = el.shadowRoot!.querySelector<HTMLElement>('[part~="selected-list"]')!;
    expect(availList.getAttribute('aria-required')).to.equal('true');
    expect(selList.getAttribute('aria-required')).to.equal('true');
    expect(availList.getAttribute('aria-invalid')).to.equal('false');

    const descSpan = el.shadowRoot!.querySelector<HTMLElement>('#transfer-list-required')!;
    expect(descSpan !== null).to.equal(true);
    expect(descSpan.textContent?.trim()).to.equal(el.validationMessage);
    const refs = (availList as { ariaDescribedByElements?: readonly Element[] | null })
      .ariaDescribedByElements;
    if (Array.isArray(refs) && refs.length > 0) {
      expect(refs.some((n) => n.id === 'ext-desc')).to.equal(true);
      expect(refs.some((n) => n.id === 'transfer-list-required')).to.equal(true);
    } else {
      expect(availList.getAttribute('aria-describedby')).to.include('transfer-list-required');
    }

    // Matching errorText deduplicates required cue and flips aria-invalid to true.
    el.errorText = el.validationMessage;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('#transfer-list-required') === null).to.equal(true);
    expect(availList.getAttribute('aria-invalid')).to.equal('true');
    expect(selList.getAttribute('aria-invalid')).to.equal('true');

    // Search input honors form-control height floor (>= 36px).
    const searchInput = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!;
    expect(searchInput.getBoundingClientRect().height).to.be.at.least(36);
  });

  it('isolates pane count ratios left-to-right under RTL', async () => {
    const el = await fixture<LyraTransferList>(html`
      <lr-transfer-list
        dir="rtl"
        label="الأدوار"
        .items=${SAMPLE_ITEMS}
        .value=${['viewer']}
      ></lr-transfer-list>
    `);
    await el.updateComplete;

    const firstAvail = el.shadowRoot!.querySelector<HTMLElement>('[part~="available-list"] [part="item"]')!;
    firstAvail.click();
    await el.updateComplete;

    const counts = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="pane-count"]')];
    expect(counts.length).to.equal(2);
    for (const countEl of counts) {
      const style = getComputedStyle(countEl);
      expect(style.direction).to.equal('ltr');
      expect(style.unicodeBidi).to.equal('isolate');
    }
  });
});
