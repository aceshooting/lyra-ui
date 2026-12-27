import { toRgba } from '../../../../test/color-contrast.js';
import { resolvedInShadow } from '../../../../test/shadow-style.js';
import { layoutPassDone } from '../../../../test/layout-pass.js';
import { sendKeys } from '@web/test-runner-commands';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { captureDeprecationWarnings } from '../../../../test/expected-deprecations.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { collectionTruncationWarningKey } from '../../../internal/collection-snapshot.js';
import { fixture, expect, oneEvent, html, waitUntil } from '@open-wc/testing';
import '../../lr-tool-select-dialog.js';
import '../../lr-dialog.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraToolSelectDialog, ToolSelectDialogTool, ToolSelectionChangeDetail } from '../../lr-tool-select-dialog.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../../test/wtr-mouse.js';
import { ToolSelectDialogTestShadowInput, TOOLS, checkboxFor, clickCheckbox, categoryHeadingName } from '../../../../test/tool-select-dialog-fixtures.js';

// These locale-formatting fixtures intentionally retain English messages.
expectLocaleFallback('ar-EG', [
  'selectTools',
  'searchToolsPlaceholder',
  'toolSelectSummary',
  'useDefaultTools',
  'toolCount',
  'otherCategory',
]);

expectLocaleFallback('tr', [
  'selectTools',
  'searchToolsPlaceholder',
  'toolSelectSummary',
  'useDefaultTools',
  'otherCategory',
  'toolCount',
  'clear',
  'viewerSearchMatchCount',
]);

it('provides rendered hover feedback for the native search input', async () => {
  const el = await fixture<LyraToolSelectDialog>(html`
    <lr-tool-select-dialog data-lr-theme-scope open style="--lr-color-brand: rgb(1, 2, 3)"></lr-tool-select-dialog>
  `);
  const input = el.shadowRoot!.querySelector('[part="search-input"]') as HTMLInputElement;
  const rect = input.getBoundingClientRect();
  try {
    await sendMouse({
      type: 'move',
      position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
    });
    await waitUntil(() => getComputedStyle(input).borderTopColor === 'rgb(1, 2, 3)');
    expect(getComputedStyle(input).borderTopColor).to.equal('rgb(1, 2, 3)');
  } finally {
    await resetMouse();
  }
});

it('lets each body hover-outline longhand be retinted independently and keeps them unchanged while pressed', async () => {
  const el = await fixture<LyraToolSelectDialog>(html`
    <lr-tool-select-dialog
      open
      style="
        --lr-tool-select-dialog-body-hover-outline-width: 3px;
        --lr-tool-select-dialog-body-hover-outline-style: dashed;
        --lr-tool-select-dialog-body-hover-outline-color: rgb(12, 34, 56);
        --lr-tool-select-dialog-body-hover-outline-offset: -2px;
      "
    ></lr-tool-select-dialog>
  `);
  const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
  try {
    await hoverUntilMatched(body, 'the tool-select-dialog body never registered :hover');
    await waitUntil(
      () => getComputedStyle(body).outlineColor === 'rgb(12, 34, 56)',
      'the scoped body hover outline color never rendered',
    );
    const hovered = getComputedStyle(body);
    expect(hovered.outlineWidth).to.equal('3px');
    expect(hovered.outlineStyle).to.equal('dashed');
    expect(hovered.outlineColor).to.equal('rgb(12, 34, 56)');
    expect(hovered.outlineOffset).to.equal('-2px');

    await sendMouse({ type: 'down' });
    // The press must keep the outline: give it two frames to change before asserting it did not.
    await settlePointer();
    const pressed = getComputedStyle(body);
    expect(pressed.outlineWidth).to.equal('3px');
    expect(pressed.outlineStyle).to.equal('dashed');
    expect(pressed.outlineColor).to.equal('rgb(12, 34, 56)');
    expect(pressed.outlineOffset).to.equal('-2px');
  } finally {
    await resetMouse();
  }
});

it('keeps the pre-hook body hover outline when each scoped property is unset', async () => {
  const el = await fixture<LyraToolSelectDialog>(html`
    <lr-tool-select-dialog open data-lr-surface="solid"></lr-tool-select-dialog>
  `);
  const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;

  const expectedWidth = resolvedInShadow(
    el,
    'outline-width: var(--lr-border-width-thin)',
    'outline-width',
  );
  const expectedColor = resolvedInShadow(
    el,
    'outline-color: var(--lr-color-border)',
    'outline-color',
  );
  const expectedOffset = resolvedInShadow(
    el,
    'outline-offset: calc(-1 * var(--lr-border-width-thin))',
    'outline-offset',
  );

  try {
    await hoverUntilMatched(body, 'the tool-select-dialog body never registered :hover');
    await waitUntil(
      () => getComputedStyle(body).outlineStyle === 'solid',
      'the body hover outline never rendered',
    );
    const hovered = getComputedStyle(body);
    expect(hovered.outlineWidth).to.equal(expectedWidth);
    expect(hovered.outlineStyle).to.equal('solid');
    expect(toRgba(hovered.outlineColor)).to.deep.equal(toRgba(expectedColor));
    expect(hovered.outlineOffset).to.equal(expectedOffset);
  } finally {
    await resetMouse();
  }
});

customElements.define('tool-select-dialog-test-shadow-input', ToolSelectDialogTestShadowInput);

it('formats visible and announced category counts with the effective locale', async () => {
  const el = (await fixture(
    html`<lr-tool-select-dialog lang="ar-EG" .tools=${TOOLS} open></lr-tool-select-dialog>`,
  )) as LyraToolSelectDialog;
  const heading = el.shadowRoot!.querySelector('[part="category-heading"]')!;
  const formatted = new Intl.NumberFormat('ar-EG').format(2);
  expect(heading.querySelector('[part="category-count"]')!.textContent).to.equal(formatted);
  expect(heading.querySelector('.sr-only')!.textContent).to.include(formatted);
});

it('renders closed by default, deferring panel mount until first open and dropping role/aria-modal on close', async () => {
  const el = (await fixture(html`<lr-tool-select-dialog .tools=${TOOLS}></lr-tool-select-dialog>`)) as LyraToolSelectDialog;
  expect(el.open).to.be.false;
  expect(el.hasAttribute('open')).to.be.false;
  expect(el.shadowRoot!.querySelector('[part="panel"]') === null).to.be.true;
  expect(el.shadowRoot!.querySelector('lr-switch') === null).to.be.true;
  expect(el.shadowRoot!.querySelector('lr-checkbox') === null).to.be.true;

  el.open = true;
  await el.updateComplete;
  el.open = false;
  await el.updateComplete;

  const panel = el.shadowRoot!.querySelector('[part="panel"]') as HTMLElement;
  expect(panel.hasAttribute('role')).to.be.false;
  expect(panel.hasAttribute('aria-modal')).to.be.false;
});

it('forwards native editing properties to the search input', async () => {
  const el = (await fixture(
    html`<lr-tool-select-dialog
      open
      autocomplete="off"
      .spellcheck=${false}
      autocapitalize="none"
      autocorrect="off"
      inputmode="search"
      enterkeyhint="search"
    ></lr-tool-select-dialog>`,
  )) as LyraToolSelectDialog;
  const search = el.shadowRoot!.querySelector('[part="search-input"]') as HTMLInputElement;
  expect(search.getAttribute('autocomplete')).to.equal('off');
  expect(search.spellcheck).to.be.false;
  expect(search.getAttribute('autocapitalize')).to.equal('none');
  expect(search.getAttribute('autocorrect')).to.equal('off');
  expect(search.getAttribute('inputmode')).to.equal('search');
  expect(search.getAttribute('enterkeyhint')).to.equal('search');
});

it('reads autocorrect as a boolean and keeps unset apart from on', async () => {
  const el = await fixture<LyraToolSelectDialog>(html`<lr-tool-select-dialog open></lr-tool-select-dialog>`);
  const native = async (): Promise<string | null> => {
    await el.updateComplete;
    return el.shadowRoot!.querySelector('[part="search-input"]')!.getAttribute('autocorrect');
  };
  expect([el.autocorrect, await native()]).to.deep.equal([true, null]);
  el.autocorrect = true;
  expect([el.autocorrect, await native()]).to.deep.equal([true, 'on']);
  el.autocorrect = false;
  expect([el.autocorrect, await native()]).to.deep.equal([false, 'off']);
  el.autocorrect = null;
  expect([el.autocorrect, await native()]).to.deep.equal([true, null]);
  el.setAttribute('autocorrect', 'off');
  expect([el.autocorrect, await native()]).to.deep.equal([false, 'off']);
  el.removeAttribute('autocorrect');
  expect([el.autocorrect, await native()]).to.deep.equal([true, null]);
});

it('keeps the deprecated autoCorrect string in step with autocorrect and warns once', async () => {
  const el = await fixture<LyraToolSelectDialog>(html`<lr-tool-select-dialog open autocorrect="off"></lr-tool-select-dialog>`);
  const search = el.shadowRoot!.querySelector('[part="search-input"]')!;
  const warnings = await captureDeprecationWarnings(
    [{ tag: 'lr-tool-select-dialog', kind: 'property', name: 'autoCorrect' }],
    async () => {
      expect(el.autoCorrect).to.equal('off');
      el.autocorrect = true;
      expect(el.autoCorrect).to.equal('on');
      el.autoCorrect = 'off';
      await el.updateComplete;
      expect([el.autocorrect, search.getAttribute('autocorrect')]).to.deep.equal([false, 'off']);
      el.autoCorrect = '';
      await el.updateComplete;
      expect([el.autocorrect, search.getAttribute('autocorrect')]).to.deep.equal([true, null]);
      el.autoCorrect = 'off';
      el.autocorrect = true;
      await el.updateComplete;
      expect([el.autoCorrect, search.getAttribute('autocorrect')], 'the later write wins').to.deep.equal(['on', 'on']);
    },
  );
  expect(warnings.map((warning) => warning.key)).to.deep.equal([
    'lyra-deprecated:lr-tool-select-dialog:property:autoCorrect',
  ]);
});

it('shows a clear button once the search query has text, and clears it on click', async () => {
  const el = (await fixture(
    html`<lr-tool-select-dialog open .tools=${TOOLS}></lr-tool-select-dialog>`,
  )) as LyraToolSelectDialog;
  const search = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!;
  expect(el.shadowRoot!.querySelector('[part="search-clear"]') === null).to.be.true;

  search.value = 'python';
  search.dispatchEvent(new Event('input'));
  await el.updateComplete;
  const clear = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="search-clear"]');
  expect(clear).to.not.equal(null);
  expect(clear!.getAttribute('aria-label')).to.equal('Clear');

  clear!.click();
  await el.updateComplete;
  // `query` is private; the rendered input value is the observable contract.
  expect(search.value).to.equal('');
  expect(el.shadowRoot!.querySelector('[part="search-clear"]') === null).to.be.true;
});

it('parses a literal spellcheck="false" HTML attribute as false, not the presence-based Boolean default', async () => {
  // Deliberately a plain attribute string (not a `.spellcheck=${false}` property binding) --
  // Lit's default `type: Boolean` converter is presence-based, so without a dedicated converter
  // any non-empty attribute string (including the literal "false") would coerce to `true`.
  const el = (await fixture(
    html`<lr-tool-select-dialog open spellcheck="false"></lr-tool-select-dialog>`,
  )) as LyraToolSelectDialog;
  expect(el.spellcheck).to.be.false;
  const search = el.shadowRoot!.querySelector('[part="search-input"]') as HTMLInputElement;
  expect(search.spellcheck).to.be.false;
});

it('reflects open as an attribute and sets dialog semantics once open', async () => {
  const el = (await fixture(html`<lr-tool-select-dialog></lr-tool-select-dialog>`)) as LyraToolSelectDialog;
  el.open = true;
  await el.updateComplete;

  expect(el.hasAttribute('open')).to.be.true;
  const panel = el.shadowRoot!.querySelector('[part="panel"]') as HTMLElement;
  expect(panel.getAttribute('role')).to.equal('dialog');
  expect(panel.getAttribute('aria-modal')).to.equal('true');
  expect(panel.getAttribute('aria-labelledby')).to.equal(el.shadowRoot!.querySelector('[part="title"]')!.id);
});

it('forwards authored host aria-label changes to the dialog panel', async () => {
  const el = (await fixture(
    html`<lr-tool-select-dialog open></lr-tool-select-dialog>`,
  )) as LyraToolSelectDialog;
  const panel = el.shadowRoot!.querySelector('[part="panel"]')!;

  el.setAttribute('aria-label', 'Custom tool picker name');
  await el.updateComplete;
  expect(el.getAttribute('aria-label')).to.equal('Custom tool picker name');
  expect(panel.getAttribute('aria-label')).to.equal('Custom tool picker name');
  expect(panel.hasAttribute('aria-labelledby')).to.equal(false);

  el.setAttribute('aria-label', 'Changed tool picker name');
  await el.updateComplete;
  expect(el.getAttribute('aria-label')).to.equal('Changed tool picker name');
  expect(panel.getAttribute('aria-label')).to.equal('Changed tool picker name');
  expect(panel.hasAttribute('aria-labelledby')).to.equal(false);

  el.setAttribute('aria-label', '');
  await el.updateComplete;
  expect(el.getAttribute('aria-label')).to.equal('');
  expect(panel.hasAttribute('aria-label')).to.equal(false);
  expect(panel.getAttribute('aria-labelledby')).to.equal(el.shadowRoot!.querySelector('[part="title"]')!.id);

  el.removeAttribute('aria-label');
  await el.updateComplete;
  expect(el.hasAttribute('aria-label')).to.equal(false);
  expect(panel.hasAttribute('aria-label')).to.equal(false);
  expect(panel.getAttribute('aria-labelledby')).to.equal(el.shadowRoot!.querySelector('[part="title"]')!.id);
});

it('uses a direct accessibleLabel to name the dialog panel without reflecting a host aria-label', async () => {
  const el = document.createElement('lr-tool-select-dialog') as LyraToolSelectDialog;
  el.open = true;
  el.accessibleLabel = 'Choose the active agent tools';
  document.body.append(el);
  try {
    await el.updateComplete;
    const panel = el.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!;

    expect(el.hasAttribute('aria-label')).to.equal(false);
    expect(panel.getAttribute('aria-label')).to.equal('Choose the active agent tools');
    expect(panel.hasAttribute('aria-labelledby')).to.equal(false);
    await expect(el).to.be.accessible();

    el.accessibleLabel = null;
    await el.updateComplete;
    expect(panel.hasAttribute('aria-label')).to.equal(false);
    expect(panel.getAttribute('aria-labelledby')).to.equal(el.shadowRoot!.querySelector('[part="title"]')!.id);

    el.accessibleLabel = 'Changed after connection';
    await el.updateComplete;
    expect(el.hasAttribute('aria-label')).to.equal(false);
    expect(panel.getAttribute('aria-label')).to.equal('Changed after connection');
    expect(panel.hasAttribute('aria-labelledby')).to.equal(false);
  } finally {
    el.open = false;
    await el.updateComplete;
    el.remove();
  }
});

it('renders the default label and a live "Tools enabled: N of M" subtitle', async () => {
  const el = (await fixture(
    html`<lr-tool-select-dialog open .tools=${TOOLS} .selectedToolIds=${['web_search', 'run_python']}></lr-tool-select-dialog>`,
  )) as LyraToolSelectDialog;
  expect(el.shadowRoot!.querySelector('[part="title"]')!.textContent).to.equal('Select tools');
  expect(el.shadowRoot!.querySelector('[part="subtitle"]')!.textContent).to.equal('Tools enabled: 2 of 5');
});

it('treats supplied heading and search labels literally, including former English defaults and empty strings', async () => {
  const el = (await fixture(html`
    <lr-tool-select-dialog
      open
      label="Select tools"
      search-placeholder="Search tools…"
      .strings=${{
        selectTools: 'Werkzeuge auswählen',
        searchToolsPlaceholder: 'Werkzeuge suchen…',
      }}
    ></lr-tool-select-dialog>
  `)) as LyraToolSelectDialog;
  const title = (): string => el.shadowRoot!.querySelector('[part="title"]')!.textContent ?? '';
  const search = (): HTMLInputElement => el.shadowRoot!.querySelector('[part="search-input"]') as HTMLInputElement;

  expect(title()).to.equal('Select tools');
  expect(search().placeholder).to.equal('Search tools…');

  el.label = '';
  el.searchPlaceholder = '';
  await el.updateComplete;
  expect(title()).to.equal('');
  expect(search().placeholder).to.equal('');

  el.label = undefined;
  el.searchPlaceholder = undefined;
  await el.updateComplete;
  expect(title()).to.equal('Werkzeuge auswählen');
  expect(search().placeholder).to.equal('Werkzeuge suchen…');
});

it('keeps an empty search placeholder visually empty while retaining a localized accessible name', async () => {
  const el = await fixture<LyraToolSelectDialog>(html`
    <lr-tool-select-dialog
      open
      search-placeholder=""
      .strings=${{ searchToolsPlaceholder: 'Filter available tools' }}
      .tools=${TOOLS}
    ></lr-tool-select-dialog>
  `);
  const search = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!;

  expect(search.placeholder).to.equal('');
  expect(search.getAttribute('aria-label')).to.equal('Filter available tools');
  await expect(el).to.be.accessible();
});

it('restores the localized dialog heading and accessible name when its label attribute is removed', async () => {
  const el = await fixture<LyraToolSelectDialog>(html`
    <lr-tool-select-dialog open label="Choose integrations"></lr-tool-select-dialog>
  `);
  const title = el.shadowRoot!.querySelector<HTMLElement>('[part="title"]')!;
  const panel = el.shadowRoot!.querySelector('[part="panel"]')!;
  expect(title.textContent).to.equal('Choose integrations');
  el.removeAttribute('label');
  await el.updateComplete;
  expect(title.textContent).to.equal('Select tools');
  expect(title.hidden).to.equal(false);
  expect(panel.getAttribute('aria-labelledby')).to.equal(title.id);
  el.strings = { selectTools: 'Werkzeuge auswählen' };
  await el.updateComplete;
  expect(title.textContent).to.equal('Werkzeuge auswählen');
  el.setAttribute('label', '');
  await el.updateComplete;
  expect(title.hidden).to.equal(true);
  expect(panel.getAttribute('aria-label')).to.equal('Werkzeuge auswählen');
  el.setAttribute('label', 'Choose integrations');
  await el.updateComplete;
  expect(title.textContent).to.equal('Choose integrations');
  expect(title.hidden).to.equal(false);
  expect(panel.getAttribute('aria-labelledby')).to.equal(title.id);
  expect(panel.hasAttribute('aria-label')).to.equal(false);
});

it('renders icon hints as decorative literal text while keeping the tool keyboard selectable', async () => {
  const icon = '<svg>tool</svg>';
  const el = await fixture<LyraToolSelectDialog>(html`
    <lr-tool-select-dialog open .tools=${[{ id: 'search', name: 'Search documents', icon }]}>
      <div slot="footer"></div>
    </lr-tool-select-dialog>
  `);
  const glyph = el.shadowRoot!.querySelector('[part="tool-icon"]')!;
  expect(glyph.textContent).to.equal(icon);
  expect(glyph.getAttribute('aria-hidden')).to.equal('true');
  expect(glyph.querySelectorAll('svg').length).to.equal(0);
  const checkbox = checkboxFor(el, 'search');
  await checkbox.updateComplete;
  await waitUntil(() => !el.shadowRoot!.querySelector<HTMLElement>('[part="footer"]')!.hidden);
  await focusByKeyboard(checkbox, el.querySelector<HTMLElement>('[slot="footer"]')!);
  const change = oneEvent<CustomEvent<ToolSelectionChangeDetail>>(el, 'lr-change');
  await sendKeys({ press: 'Space' });
  expect((await change).detail.selectedToolIds).to.deep.equal(['search']);
  await el.updateComplete;
  expect(checkbox.checked).to.equal(true);
  await expect(el).to.be.accessible();
});

it('hides the subtitle entirely when no tools are supplied', async () => {
  const el = (await fixture(
    html`<lr-tool-select-dialog open .tools=${[]}></lr-tool-select-dialog>`,
  )) as LyraToolSelectDialog;
  expect(el.shadowRoot!.querySelector('[part="subtitle"]')!.hasAttribute('hidden')).to.be.true;
});

it('groups tools by category in first-seen order, with an uncategorized "Other" bucket last', async () => {
  const el = (await fixture(
    html`<lr-tool-select-dialog open .tools=${TOOLS}></lr-tool-select-dialog>`,
  )) as LyraToolSelectDialog;
  const headings = [...el.shadowRoot!.querySelectorAll('[part="category-heading"]')].map(categoryHeadingName);
  expect(headings).to.deep.equal(['Research', 'Code execution', 'Other']);
});

it('keeps a caller category literally named "Other" separate from the uncategorized bucket', async () => {
  const el = (await fixture(html`
    <lr-tool-select-dialog
      open
      .strings=${{ otherCategory: 'Uncategorized' }}
      .tools=${[
        { id: 'explicit-other', name: 'Explicit other', category: 'Other' },
        { id: 'research', name: 'Research tool', category: 'Research' },
        { id: 'uncategorized', name: 'No category' },
      ]}
    ></lr-tool-select-dialog>
  `)) as LyraToolSelectDialog;
  const headings = [...el.shadowRoot!.querySelectorAll('[part="category-heading"]')].map(categoryHeadingName);
  const groups = [...el.shadowRoot!.querySelectorAll('[part="category"]')];

  expect(headings).to.deep.equal(['Other', 'Research', 'Uncategorized']);
  expect(groups).to.have.length(3);
  expect(groups[0]!.querySelector('[value="explicit-other"]')).to.exist;
  expect(groups[2]!.querySelector('[value="uncategorized"]')).to.exist;
});

it('shows the tool count next to each category heading', async () => {
  const el = (await fixture(
    html`<lr-tool-select-dialog open .tools=${TOOLS}></lr-tool-select-dialog>`,
  )) as LyraToolSelectDialog;
  const count = el.shadowRoot!.querySelector('[part="category-heading"] [part="category-count"]');
  expect(count!.textContent).to.equal('2');
});

it('hides the visual category count from assistive tech and pairs it with a full-sentence sr-only announcement', async () => {
  const el = (await fixture(
    html`<lr-tool-select-dialog open .tools=${TOOLS}></lr-tool-select-dialog>`,
  )) as LyraToolSelectDialog;
  const heading = [...el.shadowRoot!.querySelectorAll('[part="category-heading"]')].find((h) =>
    categoryHeadingName(h) === 'Research',
  )!;
  const count = heading.querySelector('[part="category-count"]')!;
  expect(count.getAttribute('aria-hidden')).to.equal('true');
  expect(heading.querySelector('.sr-only')!.textContent).to.equal('2 tools');
});

it('uses the singular "tool" in the sr-only announcement for a single-tool category', async () => {
  const el = (await fixture(
    html`<lr-tool-select-dialog
      open
      .tools=${[{ id: 'solo', name: 'Solo tool', category: 'Solo' }]}
    ></lr-tool-select-dialog>`,
  )) as LyraToolSelectDialog;
  const heading = el.shadowRoot!.querySelector('[part="category-heading"]')!;
  expect(heading.querySelector('.sr-only')!.textContent).to.equal('1 tool');
});

it('contains unbroken public label, category, and tool content inside a 320px dialog', async () => {
  const long = `ToolIdentifier${'WithoutNaturalBreaks'.repeat(40)}`;
  const el = (await fixture(html`
    <lr-tool-select-dialog
      open
      style="inset-inline-end: auto; inline-size: 320px; block-size: 480px;"
      .label=${long}
      .tools=${[
        {
          id: 'long-tool',
          name: long,
          description: long,
          category: long,
          disabled: true,
          disabledReason: long,
        },
      ]}
    ></lr-tool-select-dialog>
  `)) as LyraToolSelectDialog;

  const assertContained = () => {
    const panel = el.shadowRoot!.querySelector('[part="panel"]') as HTMLElement;
    const title = el.shadowRoot!.querySelector('[part="title"]') as HTMLElement;
    const body = el.shadowRoot!.querySelector('[part="body"]') as HTMLElement;
    const category = el.shadowRoot!.querySelector('[part="category"]') as HTMLElement;
    const heading = el.shadowRoot!.querySelector('[part="category-heading"]') as HTMLElement;
    const checkbox = checkboxFor(el, 'long-tool');
    const row = checkbox.closest('[part="tool-row"]') as HTMLElement;
    const disabledReason = row.querySelector('[part="tool-disabled-reason"]') as HTMLElement;
    const count = heading.querySelector('[part="category-count"]') as HTMLElement;
    const base = checkbox.shadowRoot!.querySelector('[part~="base"]') as HTMLElement;

    expect(Math.ceil(el.getBoundingClientRect().width)).to.be.at.most(320);
    const checkboxRow = checkbox.shadowRoot!.querySelector('[part~="row"]') as HTMLElement;
    expect(
      Math.abs(checkboxRow.getBoundingClientRect().width - checkbox.getBoundingClientRect().width),
      'the row, not the control owner, takes the full width',
    ).to.be.at.most(1);
    expect(base.getBoundingClientRect().width, 'the owner keeps its control-box width').to.be.lessThan(
      checkbox.getBoundingClientRect().width / 2,
    );
    for (const part of [panel, title, body, category, heading, row, checkbox, disabledReason]) {
      expect(
        part.scrollWidth,
        `${part.getAttribute('part') ?? part.localName} must not create horizontal overflow`,
      ).to.be.at.most(Math.ceil(part.clientWidth) + 1);
    }
    const panelRect = panel.getBoundingClientRect();
    const bodyRect = body.getBoundingClientRect();
    const headingRect = heading.getBoundingClientRect();
    const countRect = count.getBoundingClientRect();
    expect(count.textContent).to.equal('1');
    expect(countRect.width).to.be.greaterThan(0);
    expect(countRect.left).to.be.at.least(headingRect.left - 1);
    expect(countRect.right).to.be.at.most(headingRect.right + 1);
    for (const rect of [checkbox.getBoundingClientRect(), base.getBoundingClientRect()]) {
      expect(rect.left).to.be.at.least(panelRect.left - 1);
      expect(rect.right).to.be.at.most(panelRect.right + 1);
      expect(rect.left).to.be.at.least(bodyRect.left - 1);
      expect(rect.right).to.be.at.most(bodyRect.right + 1);
    }
  };

  assertContained();
  el.dir = 'rtl';
  await el.updateComplete;
  assertContained();
});

it('shows a disabled row with its disabledReason as supporting text, and a disabled checkbox', async () => {
  const el = (await fixture(
    html`<lr-tool-select-dialog open .tools=${TOOLS}></lr-tool-select-dialog>`,
  )) as LyraToolSelectDialog;
  const checkbox = checkboxFor(el, 'run_shell');
  expect(checkbox.disabled).to.be.true;
  const row = checkbox.closest('[part="tool-row"]') as HTMLElement;
  expect(row.hasAttribute('data-disabled')).to.be.true;
  expect(row.querySelector('[part="tool-disabled-reason"]')!.textContent).to.equal('Requires admin approval.');
});

it('does not render a disabled-reason paragraph for an enabled row', async () => {
  const el = (await fixture(
    html`<lr-tool-select-dialog open .tools=${TOOLS}></lr-tool-select-dialog>`,
  )) as LyraToolSelectDialog;
  const row = checkboxFor(el, 'web_search').closest('[part="tool-row"]') as HTMLElement;
  expect((row.querySelector('[part="tool-disabled-reason"]')) == null).to.be.true;
});

it('keeps the tool name as the checkbox name and bridges description/reason as supporting text', async () => {
  const el = (await fixture(
    html`<lr-tool-select-dialog open .tools=${[{
      id: 'run_shell',
      name: 'Run shell command',
      description: 'Execute a shell command.',
      disabled: true,
      disabledReason: 'Requires admin approval.',
    }]}></lr-tool-select-dialog>`,
  )) as LyraToolSelectDialog;
  const checkbox = checkboxFor(el, 'run_shell');
  await checkbox.updateComplete;
  const owner = checkbox.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
  const label = checkbox.shadowRoot!.querySelector<HTMLElement>('[part="label"]')!;
  const hint = checkbox.shadowRoot!.querySelector<HTMLElement>('[part~="hint"]')!;
  const assignedText = (container: HTMLElement) => [...container.querySelectorAll('slot')]
    .flatMap((slot) => slot.assignedNodes({ flatten: true }))
    .map((node) => node.textContent ?? '')
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

  expect(owner.getAttribute('aria-labelledby')).to.equal(label.id);
  const describedByElements = Reflect.get(owner, 'ariaDescribedByElements') as unknown;
  if (Array.isArray(describedByElements)) {
    expect(describedByElements).to.include(hint);
  } else {
    expect(owner.getAttribute('aria-describedby')).to.equal(hint.id);
  }
  expect(assignedText(label)).to.equal('Run shell command');
  expect(assignedText(hint)).to.equal(
    'Execute a shell command. Requires admin approval.',
  );
});

it('is accessible while closed', async () => {
  const el = (await fixture(html`<lr-tool-select-dialog .tools=${TOOLS}></lr-tool-select-dialog>`)) as LyraToolSelectDialog;
  await expect(el).to.be.accessible();
});

it('is accessible while open with grouped, disabled, and use-defaults-locked tools', async () => {
  const el = (await fixture(
    html`<lr-tool-select-dialog
      open
      .tools=${TOOLS}
      .selectedToolIds=${['web_search', 'run_python']}
    ></lr-tool-select-dialog>`,
  )) as LyraToolSelectDialog;
  await el.updateComplete;
  await expect(el).to.be.accessible();

  el.useDefaults = true;
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

it("renders the search-input's placeholder with the live quiet color at full opacity", async () => {
  const el = (await fixture(html`
    <lr-tool-select-dialog
      open
      data-lr-surface="solid"
      data-lr-theme-scope
      style="--lr-theme-color-text-quiet: rgb(1, 2, 3)"
      .tools=${TOOLS}
    ></lr-tool-select-dialog>
  `)) as LyraToolSelectDialog;
  const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!;
  const placeholder = getComputedStyle(input, '::placeholder');
  expect(toRgba(placeholder.color)).to.deep.equal([1, 2, 3, 255]);
  expect(placeholder.opacity).to.equal('1');
});

it('renders the native search field without native cancel/decoration chrome, replaced by the rendered clear button', async () => {
  const el = (await fixture(html`<lr-tool-select-dialog open .tools=${TOOLS}></lr-tool-select-dialog>`)) as LyraToolSelectDialog;
  const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!;
  expect(input.type).to.equal('search');
  expect(getComputedStyle(input).appearance).to.equal('textfield');
  input.value = 'python';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await el.updateComplete;
  // The region where the browser's native cancel button would have rendered now hosts this
  // component's own [part="search-clear"] replacement -- clicking there clears the query,
  // proving the suppressed native chrome has a real, clickable substitute rather than nothing.
  const clear = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="search-clear"]')!;
  const bounds = clear.getBoundingClientRect();
  try {
    await sendMouse({
      type: 'click',
      position: [Math.floor(bounds.left + bounds.width / 2), Math.floor(bounds.top + bounds.height / 2)],
    });
    expect(input.value).to.equal('');
    expect((el as unknown as { query: string }).query).to.equal('');
  } finally {
    await resetMouse();
  }
});

it('uses locale-aware case folding for the built-in search', async () => {
  const el = (await fixture(html`
    <lr-tool-select-dialog
      lang="tr"
      open
      .tools=${[{ id: 'one', name: 'İstanbul' }]}
    ></lr-tool-select-dialog>
  `)) as LyraToolSelectDialog;
  const input = el.shadowRoot!.querySelector('[part="search-input"]') as HTMLInputElement;
  input.value = 'istanbul';
  input.dispatchEvent(new Event('input'));
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="tool-row"]')).to.have.lengthOf(1);
});

it('ignores programmatic child toggles while a tool is logically disabled', async () => {
  const tool: ToolSelectDialogTool = { id: 'locked', name: 'Locked', disabled: true };
  const el = (await fixture(
    html`<lr-tool-select-dialog open .tools=${[tool]}></lr-tool-select-dialog>`,
  )) as LyraToolSelectDialog;
  const request = new CustomEvent('lr-change-request', {
    detail: { checked: true },
    bubbles: true,
    composed: true,
    cancelable: true,
  });
  el.shadowRoot!.querySelector('lr-checkbox')!.dispatchEvent(request);
  expect(request.defaultPrevented, 'a logically disabled row refuses the toggle').to.be.true;
  expect(el.selectedToolIds).to.deep.equal([]);
});

it('counts only unique known selected ids in the summary', async () => {
  const el = (await fixture(html`
    <lr-tool-select-dialog
      open
      .tools=${[
        { id: 'one', name: 'One' },
        { id: 'two', name: 'Two' },
      ]}
      .selectedToolIds=${['one', 'one', 'missing']}
    ></lr-tool-select-dialog>
  `)) as LyraToolSelectDialog;
  expect(el.shadowRoot!.querySelector('[part="subtitle"]')!.textContent!.trim()).to.equal('Tools enabled: 1 of 2');
});

it('uses the first tool for a duplicate id across grouping, rendering, counting, and selection events', async () => {
  const el = await fixture<LyraToolSelectDialog>(html`
    <lr-tool-select-dialog
      open
      .tools=${[
        { id: 'same', name: 'First definition', category: 'First category' },
        { id: 'same', name: 'Second definition', category: 'Second category' },
      ]}
      .selectedToolIds=${['same', 'same']}
    ></lr-tool-select-dialog>
  `);

  expect(el.shadowRoot!.querySelectorAll('[part="tool-row"]')).to.have.length(1);
  expect(el.shadowRoot!.querySelector('[part="tool-name"]')!.textContent!.trim()).to.equal('First definition');
  expect(el.shadowRoot!.querySelectorAll('[part="category"]')).to.have.length(1);
  expect(el.shadowRoot!.querySelector('[part="subtitle"]')!.textContent!.trim()).to.equal('Tools enabled: 1 of 1');

  const pending = oneEvent(el, 'lr-change');
  const defaults = el.shadowRoot!.querySelector('lr-switch')!;
  defaults.dispatchEvent(new CustomEvent('lr-change-request', {
    detail: { checked: true },
    bubbles: true,
    composed: true,
    cancelable: true,
  }));
  expect((await pending).detail.selectedToolIds).to.deep.equal(['same']);
});

it('omits blank tool and selected identities before grouping, counting, and events', async () => {
  const el = await fixture<LyraToolSelectDialog>(html`
    <lr-tool-select-dialog
      open
      .tools=${[
        { id: '', name: 'Empty' },
        { id: '   ', name: 'Blank' },
        { id: 'kept', name: 'Kept' },
      ]}
      .selectedToolIds=${['', '   ', 'kept']}
    ></lr-tool-select-dialog>
  `);

  expect(el.shadowRoot!.querySelectorAll('[part="tool-row"]')).to.have.length(1);
  expect(el.shadowRoot!.querySelector('[part="tool-name"]')!.textContent!.trim()).to.equal('Kept');
  expect(el.shadowRoot!.querySelector('[part="subtitle"]')!.textContent!.trim()).to.equal('Tools enabled: 1 of 1');

  const pending = oneEvent(el, 'lr-change');
  el.shadowRoot!.querySelector('lr-switch')!.dispatchEvent(new CustomEvent('lr-change-request', {
    detail: { checked: true },
    bubbles: true,
    composed: true,
    cancelable: true,
  }));
  expect((await pending).detail.selectedToolIds).to.deep.equal(['kept']);
});

it('drops malformed tool identities while retaining a valid neighboring tool', async () => {
  const el = await fixture<LyraToolSelectDialog>(html`
    <lr-tool-select-dialog
      open
      .tools=${[
        null,
        { name: 'Missing id' },
        { id: 42, name: 'Numeric id' },
        { id: 'kept', name: 'Kept' },
      ] as unknown as ToolSelectDialogTool[]}
    ></lr-tool-select-dialog>
  `);

  expect(el.shadowRoot!.querySelectorAll('[part="tool-row"]')).to.have.length(1);
  expect(el.shadowRoot!.querySelector('[part="tool-name"]')!.textContent!.trim()).to.equal('Kept');
});

it('admits only descriptor-safe fully valid tool rows and lets a later valid duplicate win', async () => {
  expectDevWarning(collectionTruncationWarningKey('lr-tool-select-dialog', 'tools'));
  let accessorReads = 0;
  const accessorTool = { id: 'accessor' } as Record<string, unknown>;
  Object.defineProperty(accessorTool, 'name', {
    configurable: true,
    enumerable: true,
    get() {
      accessorReads += 1;
      return 'Must not be read';
    },
  });
  const revoked = Proxy.revocable({ id: 'revoked', name: 'Revoked' }, {});
  revoked.revoke();
  const nullPrototypeTool = Object.assign(Object.create(null) as Record<string, unknown>, {
    id: 'null-prototype',
    name: 'Null prototype tool',
  });
  const inheritedTool = Object.create({ id: 'inherited', name: 'Inherited tool' });
  class CustomTool {
    id = 'custom-prototype';
    name = 'Custom prototype tool';
  }

  const el = await fixture<LyraToolSelectDialog>(html`
    <lr-tool-select-dialog
      open
      .tools=${[
        null,
        17,
        { id: 42, name: 'Numeric identity' },
        { name: 'Missing identity' },
        { id: 'same' },
        { id: 'same', name: 'Later valid duplicate' },
        { id: 'invalid-disabled', name: 'Invalid disabled', disabled: 'true' },
        { id: 'invalid-description', name: 'Invalid description', description: 42 },
        accessorTool,
        revoked.proxy,
        inheritedTool,
        new CustomTool(),
        nullPrototypeTool,
        { id: 'later', name: 'Later selectable sibling' },
      ] as unknown as ToolSelectDialogTool[]}
    ></lr-tool-select-dialog>
  `);

  const names = Array.from(
    el.shadowRoot!.querySelectorAll<HTMLElement>('[part="tool-name"]'),
    (node) => node.textContent?.trim() ?? '',
  );
  expect(names).to.deep.equal([
    'Later valid duplicate',
    'Null prototype tool',
    'Later selectable sibling',
  ]);
  expect(accessorReads).to.equal(0);
});

it('rejects a custom prototype that spoofs the Object constructor', async () => {
  const spoofedPrototype = Object.create(null) as Record<string, unknown>;
  Object.defineProperty(spoofedPrototype, 'constructor', {
    configurable: true,
    enumerable: true,
    value: Object,
  });
  const spoofedTool = Object.create(spoofedPrototype) as Record<string, unknown>;
  Object.defineProperties(spoofedTool, {
    id: { configurable: true, enumerable: true, value: 'spoofed' },
    name: { configurable: true, enumerable: true, value: 'Spoofed tool' },
  });

  const el = await fixture<LyraToolSelectDialog>(html`<lr-tool-select-dialog open></lr-tool-select-dialog>`);
  // The public collection boundary correctly snapshots custom-prototype rows into ordinary data
  // records. Exercise this schema validator directly as a defense-in-depth boundary too: a
  // subclass or internal producer can still provide a pre-owned collection without that outer
  // snapshot step.
  Object.defineProperty(el, 'tools', {
    configurable: true,
    value: [spoofedTool, { id: 'kept', name: 'Kept neighboring tool' }],
  });
  el.requestUpdate('tools');
  await el.updateComplete;

  const names = Array.from(
    el.shadowRoot!.querySelectorAll<HTMLElement>('[part="tool-name"]'),
    (node) => node.textContent?.trim() ?? '',
  );
  expect(names).to.deep.equal(['Kept neighboring tool']);
});

it('rejects a forged custom constructor that mimics Object', async () => {
  function CustomRecord(): void {}
  Object.setPrototypeOf(CustomRecord.prototype, null);
  Object.defineProperty(CustomRecord, 'name', {
    configurable: true,
    value: 'Object',
  });
  const forgedTool = Object.create(CustomRecord.prototype) as Record<string, unknown>;
  Object.defineProperties(forgedTool, {
    id: { configurable: true, enumerable: true, value: 'forged' },
    name: { configurable: true, enumerable: true, value: 'Forged tool' },
  });

  const el = await fixture<LyraToolSelectDialog>(html`<lr-tool-select-dialog open></lr-tool-select-dialog>`);
  // As above, exercise the component's inner schema boundary without the public collection
  // snapshot normalizing this hostile prototype into an ordinary record first.
  Object.defineProperty(el, 'tools', {
    configurable: true,
    value: [forgedTool, { id: 'kept', name: 'Kept neighboring tool' }],
  });
  el.requestUpdate('tools');
  await el.updateComplete;

  const names = Array.from(
    el.shadowRoot!.querySelectorAll<HTMLElement>('[part="tool-name"]'),
    (node) => node.textContent?.trim() ?? '',
  );
  expect(names).to.deep.equal(['Kept neighboring tool']);
});

it('admits a cross-realm plain tool record through the descriptor-safe schema guard', async () => {
  const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
  const foreignWindow = frame.contentWindow as Window & typeof globalThis;
  const foreignTool = foreignWindow.JSON.parse('{"id":"foreign","name":"Foreign tool"}') as ToolSelectDialogTool;
  const nullPrototypeTool = Object.assign(Object.create(null) as Record<string, unknown>, {
    id: 'null-prototype',
    name: 'Null prototype tool',
  });
  const el = await fixture<LyraToolSelectDialog>(html`<lr-tool-select-dialog open></lr-tool-select-dialog>`);

  // Bypass the outer owned snapshot so the foreign realm's actual Object constructor reaches
  // this component-private guard. Normal public assignment intentionally normalizes it first.
  Object.defineProperty(el, 'tools', {
    configurable: true,
    value: [foreignTool, nullPrototypeTool],
  });
  el.requestUpdate('tools');
  await el.updateComplete;

  const names = Array.from(
    el.shadowRoot!.querySelectorAll<HTMLElement>('[part="tool-name"]'),
    (node) => node.textContent?.trim() ?? '',
  );
  expect(names).to.deep.equal(['Foreign tool', 'Null prototype tool']);
});

it('requires runtime arrays and retains independently valid selected identities absent from tools', async () => {
  const el = await fixture<LyraToolSelectDialog>(html`
    <lr-tool-select-dialog
      open
      .tools=${{ id: 'not-an-array', name: 'Not an array' } as unknown as ToolSelectDialogTool[]}
      .selectedToolIds=${'not-an-array' as unknown as readonly string[]}
    ></lr-tool-select-dialog>
  `);
  expect(el.shadowRoot!.querySelectorAll('[part="tool-row"]')).to.have.length(0);

  el.tools = [{ id: 'known', name: 'Known tool' }];
  el.selectedToolIds = ['outside', 'known', 'outside', '', '   '];
  await el.updateComplete;
  expect(checkboxFor(el, 'known').checked).to.equal(true);
  expect(el.shadowRoot!.querySelector('[part="subtitle"]')!.textContent!.trim()).to.equal('Tools enabled: 1 of 1');

  const proposed = oneEvent(el, 'lr-change');
  el.shadowRoot!.querySelector('lr-switch')!.dispatchEvent(new CustomEvent('lr-change-request', {
    detail: { checked: true },
    bubbles: true,
    composed: true,
    cancelable: true,
  }));
  expect((await proposed).detail.selectedToolIds).to.deep.equal(['outside', 'known']);
});

it('bounds a newly checked tool selection before its immutable change detail is emitted', async () => {
  const independentlyRetainedIds = Array.from(
    { length: 9_999 },
    (_, index) => `outside-${index}`,
  );
  const el = await fixture<LyraToolSelectDialog>(html`
    <lr-tool-select-dialog
      open
      .tools=${[
        { id: 'already-known', name: 'Already known tool' },
        { id: 'new-known', name: 'New known tool' },
      ]}
      .selectedToolIds=${[...independentlyRetainedIds, 'already-known']}
    ></lr-tool-select-dialog>
  `);

  const proposed = oneEvent(el, 'lr-change');
  checkboxFor(el, 'new-known').dispatchEvent(new CustomEvent('lr-change-request', {
    detail: { checked: true },
    bubbles: true,
    composed: true,
    cancelable: true,
  }));
  const event = await proposed;

  expect(event.detail).not.to.equal(null);
  expect(event.detail.selectedToolIds).to.have.length(10_000);
  expect(event.detail.selectedToolIds.slice(0, -1)).to.deep.equal(independentlyRetainedIds);
  expect(event.detail.selectedToolIds.at(-1)).to.equal('new-known');
  expect(event.detail.selectedToolIds).not.to.include('already-known');

  await el.updateComplete;
  expect(el.selectedToolIds).to.deep.equal(event.detail.selectedToolIds);
});

it('preserves sequential accepted tool toggles in the same update turn', async () => {
  const el = await fixture<LyraToolSelectDialog>(html`
    <lr-tool-select-dialog
      open
      .tools=${[
        { id: 'first', name: 'First tool' },
        { id: 'second', name: 'Second tool' },
      ]}
    ></lr-tool-select-dialog>
  `);

  for (const id of ['first', 'second']) {
    checkboxFor(el, id).dispatchEvent(new CustomEvent('lr-change-request', {
      detail: { checked: true },
      bubbles: true,
      composed: true,
      cancelable: true,
    }));
  }

  await el.updateComplete;
  expect(el.selectedToolIds).to.deep.equal(['first', 'second']);
});

it('merges an external selection write with a synchronous later tool toggle', async () => {
  const el = await fixture<LyraToolSelectDialog>(html`
    <lr-tool-select-dialog
      open
      .tools=${[
        { id: 'first', name: 'First tool' },
        { id: 'second', name: 'Second tool' },
      ]}
    ></lr-tool-select-dialog>
  `);

  // The external controlled write queues Lit's update. A user toggle can arrive before that
  // queue flushes, so it must derive from the newly written selection rather than the prior
  // render's cache.
  el.selectedToolIds = ['first'];
  checkboxFor(el, 'second').dispatchEvent(new CustomEvent('lr-change-request', {
    detail: { checked: true },
    bubbles: true,
    composed: true,
    cancelable: true,
  }));

  await el.updateComplete;
  expect(el.selectedToolIds).to.deep.equal(['first', 'second']);
});

it('contains per-row custom-filter failures while retaining a later selectable sibling', async () => {
  const calls: string[] = [];
  const el = await fixture<LyraToolSelectDialog>(html`
    <lr-tool-select-dialog
      open
      .tools=${[
        { id: 'throws', name: 'Throwing row' },
        { id: 'later', name: 'Later selectable sibling' },
      ]}
    ></lr-tool-select-dialog>
  `);
  el.filter = (tool) => {
    calls.push(tool.id);
    if (tool.id === 'throws') throw new Error('filter failure');
    return true;
  };
  const input = el.shadowRoot!.querySelector('[part="search-input"]') as HTMLInputElement;
  input.value = 'any query';
  input.dispatchEvent(new Event('input'));
  await el.updateComplete;

  expect(calls).to.deep.equal(['throws', 'later']);
  expect(el.shadowRoot!.querySelectorAll('[part="tool-row"]')).to.have.length(1);
  expect(checkboxFor(el, 'later').checked).to.equal(false);
  const proposed = oneEvent(el, 'lr-change');
  clickCheckbox(checkboxFor(el, 'later'));
  expect((await proposed).detail.selectedToolIds).to.deep.equal(['later']);
});

it('bounds a large catalog while reserving selected identities and a keyboard-reachable continuation', async () => {
  const tools: ToolSelectDialogTool[] = Array.from({ length: 201 }, (_, index) => ({
    id: `tool-${index}`,
    name: `Tool ${index}`,
  }));
  const el = (await fixture(
    html`<lr-tool-select-dialog
      open
      .tools=${tools}
      .selectedToolIds=${['tool-200']}
      .strings=${{
        toolSelectLimit: 'Only {count} tools are currently mounted.',
        loadMore: 'Show the next tools',
      }}
    ></lr-tool-select-dialog>`,
  )) as LyraToolSelectDialog;
  expect(el.shadowRoot!.querySelectorAll('[part="tool-row"]').length).to.equal(200);
  expect(el.shadowRoot!.querySelector('[part="limit"]')!.textContent).to.include(
    'Only 200 tools are currently mounted.',
  );
  expect(el.shadowRoot!.querySelectorAll('lr-checkbox[value="tool-200"]')).to.have.length(1);
  expect(checkboxFor(el, 'tool-200').checked).to.be.true;
  expect(el.shadowRoot!.querySelectorAll('lr-checkbox[value="tool-199"]')).to.have.length(0);
  const loadMore = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="load-more"]')!;
  expect(loadMore.textContent!.trim()).to.equal('Show the next tools');

  // The body becomes a scroll stop just before the dialog's first paint.
  await layoutPassDone();
  loadMore.focus();
  loadMore.click();
  await el.updateComplete;

  expect(el.shadowRoot!.querySelectorAll('[part="tool-row"]').length).to.equal(201);
  expect(el.shadowRoot!.querySelectorAll('[part="load-more"]').length).to.equal(0);
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('body');
  expect(checkboxFor(el, 'tool-200').checked).to.be.true;
});

it('lets search reach a matching tool beyond the initial projection without mounting the full catalog', async () => {
  const tools: ToolSelectDialogTool[] = Array.from({ length: 1_000 }, (_, index) => ({
    id: `tool-${index}`,
    name: `Tool ${index}`,
  }));
  const el = (await fixture(html`
    <lr-tool-select-dialog
      open
      .tools=${tools}
      .strings=${{ toolSelectLimit: 'Only {count} tools are currently mounted.', loadMore: 'Load more' }}
    ></lr-tool-select-dialog>
  `)) as LyraToolSelectDialog;
  const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!;

  input.value = 'Tool 999';
  input.dispatchEvent(new Event('input'));
  await el.updateComplete;

  expect(el.shadowRoot!.querySelectorAll('[part="tool-row"]').length).to.equal(1);
  expect(checkboxFor(el, 'tool-999').value).to.equal('tool-999');
  expect(el.shadowRoot!.querySelectorAll('[part="limit"]').length).to.equal(0);
});

it('orders the tool selection request before a noncancelable accepted notification', async () => {
  const el = await fixture<LyraToolSelectDialog>(html`
    <lr-tool-select-dialog open .tools=${TOOLS}></lr-tool-select-dialog>
  `);
  const seen: string[] = [];
  el.addEventListener('lr-change-request', (event) => {
    seen.push('request');
    expect(event.cancelable).to.equal(true);
    expect(el.selectedToolIds).to.deep.equal([]);
    const detail = (event as CustomEvent<ToolSelectionChangeDetail>).detail;
    expect(Object.isFrozen(detail.selectedToolIds)).to.equal(true);
    expect(detail.selectedToolIds).to.deep.equal(['web_search']);
  });
  el.addEventListener('lr-change', (event) => {
    seen.push('change');
    expect(event.cancelable).to.equal(false);
    expect(el.selectedToolIds).to.deep.equal(['web_search']);
    event.preventDefault();
    expect(event.defaultPrevented).to.equal(false);
  });
  clickCheckbox(checkboxFor(el, 'web_search'));
  expect(seen).to.deep.equal(['request', 'change']);
});

it('preserves host tool state written during a request and refuses recursive toggles', async () => {
  const el = await fixture<LyraToolSelectDialog>(html`
    <lr-tool-select-dialog open .tools=${TOOLS}></lr-tool-select-dialog>
  `);
  let requests = 0;
  let changes = 0;
  el.addEventListener('lr-change-request', () => {
    requests++;
    if (requests === 1) clickCheckbox(checkboxFor(el, 'run_python'));
    el.selectedToolIds = ['host-tool'];
  });
  el.addEventListener('lr-change', () => changes++);
  clickCheckbox(checkboxFor(el, 'web_search'));
  expect(requests).to.equal(1);
  expect(changes).to.equal(0);
  expect(el.selectedToolIds).to.deep.equal(['host-tool']);
});

for (const nativeContext of [false, true]) {
  it(`names the rendered dialog owner with host, property, and heading precedence (${nativeContext ? 'native' : 'ordinary'})`, async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div>
      <dialog><button>Open</button></dialog>
      <lr-tool-select-dialog aria-label="Authored dialog name"></lr-tool-select-dialog>
    </div>`);
    const native = wrapper.querySelector('dialog')!;
    const el = wrapper.querySelector('lr-tool-select-dialog') as LyraToolSelectDialog;
    try {
      if (nativeContext) native.showModal();
      el.accessibleLabel = 'Programmatic dialog name';
      el.show();
      await el.updateComplete;
      const owner = el.shadowRoot!.querySelector('[role="dialog"]')!;
      expect(owner.getAttribute('aria-label')).to.equal('Authored dialog name');
      expect(owner.hasAttribute('aria-labelledby')).to.equal(false);
      el.setAttribute('aria-label', 'Updated host name');
      await el.updateComplete;
      expect(owner.getAttribute('aria-label')).to.equal('Updated host name');
      el.removeAttribute('aria-label');
      el.accessibleLabel = 'Programmatic dialog name';
      await el.updateComplete;
      expect(owner.getAttribute('aria-label')).to.equal('Programmatic dialog name');
      el.accessibleLabel = '';
      await el.updateComplete;
      expect(owner.hasAttribute('aria-label')).to.equal(false);
      const headingId = owner.getAttribute('aria-labelledby');
      expect(typeof headingId).to.equal('string');
      expect(el.shadowRoot!.getElementById(headingId!)!.textContent!.trim().length).to.be.greaterThan(0);
    } finally {
      el.close();
      await el.updateComplete;
      native.close();
    }
  });
}

it('keeps an unchecked reserved row, its checkbox node and focus in place', async () => {
  const many = Array.from({ length: 300 }, (_, index) => ({ id: `t${index}`, name: `Tool ${index}` }));
  const el = await fixture<LyraToolSelectDialog>(html`
    <lr-tool-select-dialog open .tools=${many} .selectedToolIds=${['t250']}></lr-tool-select-dialog>
  `);
  el.addEventListener('lr-change', (event) => {
    el.selectedToolIds = event.detail.selectedToolIds;
  });
  const reserved = checkboxFor(el, 't250');
  expect(reserved.checked).to.equal(true);
  clickCheckbox(reserved);
  await el.updateComplete;
  await reserved.updateComplete;
  expect(reserved.isConnected, 'the edited row stays mounted').to.equal(true);
  expect(reserved.getAttribute('value')).to.equal('t250');
  expect(reserved.checked).to.equal(false);
  expect(checkboxFor(el, 't250') === reserved).to.equal(true);
  expect(el.shadowRoot!.querySelectorAll('[part="tool-row"]').length).to.equal(200);
});

it('keeps rows loaded with Load more when an equivalent filter callback is re-assigned', async function () {
  this.timeout(30000); // Budget for a heavily loaded multi-browser host; the asserted bounds are unchanged.
  const many = Array.from({ length: 450 }, (_, index) => ({ id: `t${index}`, name: `Tool ${index}` }));
  const el = await fixture<LyraToolSelectDialog>(html`
    <lr-tool-select-dialog open .tools=${many}></lr-tool-select-dialog>
  `);
  el.filter = (tool, query) => tool.name.toLowerCase().includes(query);
  const search = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!;
  search.value = 'tool';
  search.dispatchEvent(new Event('input', { bubbles: true }));
  await el.updateComplete;
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="load-more"]')!.click();
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="tool-row"]').length).to.equal(400);
  el.filter = (tool, query) => tool.name.toLowerCase().includes(query);
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="tool-row"]').length).to.equal(400);
});

it('names a dialog whose visible heading is blank with the localized default', async () => {
  const el = await fixture<LyraToolSelectDialog>(html`<lr-tool-select-dialog open label="" .tools=${TOOLS}></lr-tool-select-dialog>`);
  const panel = el.shadowRoot!.querySelector('[part="panel"]')!;
  expect(el.shadowRoot!.querySelector('[part="title"]')!.textContent).to.equal('');
  expect(panel.getAttribute('aria-label')).to.equal('Select tools');
  expect(panel.hasAttribute('aria-labelledby')).to.equal(false);
  await expect(el).to.be.accessible();
});

it('joins the top layer above an already open lr-dialog instead of opening beneath it', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <lr-dialog open label="Settings"><p>Settings body</p></lr-dialog>
    <lr-tool-select-dialog .tools=${TOOLS}></lr-tool-select-dialog>
  </div>`);
  const settings = wrapper.querySelector('lr-dialog') as HTMLElement & { updateComplete: Promise<unknown> };
  await settings.updateComplete;
  const el = wrapper.querySelector('lr-tool-select-dialog') as HTMLElement & { open: boolean; updateComplete: Promise<unknown> };
  el.open = true;
  await el.updateComplete;
  // A later top-layer entry paints above earlier ones (hit testing skips the inert dialog below).
  expect(settings.matches(':popover-open')).to.equal(true);
  expect(el.matches(':popover-open'), 'the newer modal joins the top layer above the open dialog').to.equal(true);
  el.open = false;
  await el.updateComplete;
  expect(el.matches(':popover-open'), 'closing leaves the top layer').to.equal(false);
});

it('closes coherently when its native carrier is closed outside the component', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <dialog><button>Open tools</button></dialog>
    <lr-tool-select-dialog .tools=${TOOLS}></lr-tool-select-dialog>
  </div>`);
  const native = wrapper.querySelector('dialog')!;
  const el = wrapper.querySelector<LyraToolSelectDialog>('lr-tool-select-dialog')!;
  try {
    native.showModal();
    el.show();
    await el.updateComplete;
    const carrier = el.shadowRoot!.querySelector('dialog')!;
    expect(carrier.open).to.equal(true);
    const closed = oneEvent(el, 'lr-close');
    carrier.close();
    expect((await closed).detail).to.deep.equal({ reason: 'api' });
    await el.updateComplete;
    expect(el.open).to.equal(false);
    expect(native.open).to.equal(true);
    el.show();
    await el.updateComplete;
    expect(el.open).to.equal(true);
    expect(el.shadowRoot!.querySelector('dialog')!.open).to.equal(true);
  } finally { el.close(); await el.updateComplete; native.close(); }
});

it('mounts the polite live region before typing, coalesces search edits, and skips whitespace-only re-announcements', async () => {
  const el = await fixture<LyraToolSelectDialog>(html`<lr-tool-select-dialog open .tools=${TOOLS}></lr-tool-select-dialog>`);
  expect(document.querySelector('[data-lr-live-region="polite"]') !== null).to.equal(true);
  const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!;
  const before = sinkTexts('polite').length;
  const spoken = (): string[] => sinkTexts('polite').slice(before);

  input.value = '   ';
  input.dispatchEvent(new Event('input'));
  await el.updateComplete;
  // wait-reason: asserting a whitespace-only edit from empty never announces; must outlast the 500ms announcer throttle
  await new Promise((resolve) => setTimeout(resolve, 600));
  expect(spoken()).to.deep.equal([]);

  input.value = 'p';
  input.dispatchEvent(new Event('input'));
  await el.updateComplete;
  input.value = 'python';
  input.dispatchEvent(new Event('input'));
  await el.updateComplete;
  await waitUntil(() => spoken().length > 0, 'the coalesced search count is announced');
  expect(spoken()).to.deep.equal(['1 match']);

  input.value = '  python   ';
  input.dispatchEvent(new Event('input'));
  await el.updateComplete;
  // wait-reason: asserting whitespace-only edits do not re-announce; must outlast the 500ms announcer throttle
  await new Promise((resolve) => setTimeout(resolve, 600));
  expect(spoken()).to.deep.equal(['1 match']);
});

it('resets search query and batch limit on same-turn close/reopen while preserving original opener focus return', async () => {
  const many: ToolSelectDialogTool[] = Array.from({ length: 250 }, (_, index) => ({
    id: `tool-${index}`,
    name: `Tool ${index}`,
  }));
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <button type="button" id="opener">Open tools</button>
      <lr-tool-select-dialog .tools=${many}></lr-tool-select-dialog>
    </div>
  `);
  const opener = wrapper.querySelector<HTMLButtonElement>('#opener')!;
  const el = wrapper.querySelector<LyraToolSelectDialog>('lr-tool-select-dialog')!;
  opener.focus();
  expect(document.activeElement === opener).to.equal(true);

  el.show();
  await el.updateComplete;
  const search = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!;
  expect(el.shadowRoot!.activeElement === search).to.equal(true);

  search.value = 'Tool';
  search.dispatchEvent(new Event('input'));
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="tool-row"]').length).to.equal(200);

  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="load-more"]')!.click();
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="tool-row"]').length).to.equal(250);

  el.addEventListener('lr-close', () => {
    el.show();
  }, { once: true });

  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  await el.updateComplete;
  expect(el.open).to.equal(true);
  expect(search.value).to.equal('');
  expect(el.shadowRoot!.querySelectorAll('[part="tool-row"]').length).to.equal(200);
  expect(el.shadowRoot!.querySelector('[part="load-more"]') !== null).to.equal(true);

  opener.hidden = true;
  el.addEventListener('lr-close', () => {
    requestAnimationFrame(() => {
      opener.hidden = false;
    });
  }, { once: true });

  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  await el.updateComplete;
  expect(el.open).to.equal(false);
  await waitUntil(
    () => !opener.hidden && document.activeElement === opener,
    'deferred focus did not return to the original opener after same-turn reopen',
  );
  expect(document.activeElement === opener).to.equal(true);
});
