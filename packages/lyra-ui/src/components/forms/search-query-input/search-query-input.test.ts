import { expect, fixture, html, oneEvent } from '@open-wc/testing';
import { enterForcedColors, setForcedColors, setReducedMotion } from '../../../../test/wtr-media.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import {
  parseSearchQuery,
  serializeSearchQuery,
  type LyraSearchFacet,
  type LyraSearchQueryInput,
  type LyraSearchQueryToken,
} from './search-query-input.class.js';
import '../../lr-search-query-input.js';

const SAMPLE_FACETS: readonly LyraSearchFacet[] = [
  {
    key: 'status',
    label: 'Status',
    description: 'Issue status',
    operators: [':', '!='],
    options: [
      { value: 'open', label: 'Open', description: 'Currently active' },
      { value: 'closed', label: 'Closed', description: 'Resolved' },
    ],
  },
  {
    key: 'level',
    label: 'Level',
    description: 'Log severity',
    negated: true,
    options: [
      { value: 'debug', label: 'Debug' },
      { value: 'error', label: 'Error' },
    ],
  },
  {
    key: 'latency',
    label: 'Latency',
    operators: [':', '>', '>=', '<', '<='],
    options: [{ value: '250', label: '250ms' }],
  },
];

describe('<lr-search-query-input>', () => {
  it('renders default empty state with accessible combobox semantics', async () => {
    const el = await fixture<LyraSearchQueryInput>(html`
      <lr-search-query-input label="Search issues"></lr-search-query-input>
    `);
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    const listbox = el.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;
    const label = el.shadowRoot!.querySelector<HTMLLabelElement>('[part="form-control-label"]')!;

    expect(input.getAttribute('role')).to.equal('combobox');
    expect(input.getAttribute('aria-autocomplete')).to.equal('list');
    expect(input.getAttribute('aria-expanded')).to.equal('false');
    expect(input.getAttribute('aria-controls')).to.equal(listbox.id);
    expect(input.getAttribute('aria-invalid')).to.equal('false');
    expect(input.getAttribute('aria-required')).to.equal('false');
    expect(label.textContent?.trim()).to.equal('Search issues');
    expect(el.value).to.equal('');
    expect(el.tokens).to.deep.equal([]);
    await expect(el).to.be.accessible();
  });

  it('synchronizes value and tokens bidirectionally and renders facet chips', async () => {
    const el = await fixture<LyraSearchQueryInput>(html`
      <lr-search-query-input
        label="Query"
        .facets=${SAMPLE_FACETS}
        value='status:open -level:debug latency:>=250 author:"Ada Lovelace" timeout'
      ></lr-search-query-input>
    `);
    await el.updateComplete;

    expect(el.value).to.equal(
      'status:open -level:debug latency:>=250 author:"Ada Lovelace" timeout',
    );
    expect(el.tokens.length).to.equal(5);
    expect(el.tokens[0]).to.deep.include({
      kind: 'facet',
      key: 'status',
      operator: ':',
      value: 'open',
      negated: false,
    });
    expect(el.tokens[1]).to.deep.include({
      kind: 'facet',
      key: 'level',
      negated: true,
      value: 'debug',
    });
    expect(el.tokens[2]).to.deep.include({
      kind: 'facet',
      key: 'latency',
      operator: '>=',
      value: '250',
    });
    expect(el.tokens[3]).to.deep.include({
      kind: 'facet',
      key: 'author',
      value: 'Ada Lovelace',
    });
    expect(el.tokens[4]).to.deep.include({ kind: 'text', value: 'timeout' });

    const chips = el.shadowRoot!.querySelectorAll('[part="token"]');
    expect(chips.length).to.equal(4);
    expect(chips[1]!.hasAttribute('data-negated')).to.equal(true);
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    expect(input.value).to.equal('timeout');
    await expect(el).to.be.accessible();

    // Setting tokens serializes synchronously to value
    el.tokens = [
      { kind: 'facet', key: 'status', operator: '!=', value: 'closed', negated: false, raw: '' },
      { kind: 'text', value: 'hello world', raw: '' },
    ];
    await el.updateComplete;
    expect(el.value).to.equal('status:!=closed "hello world"');
    expect(el.tokens.length).to.equal(2);
    expect(el.shadowRoot!.querySelectorAll('[part="token"]').length).to.equal(1);
    expect(input.value).to.equal('"hello world"');

    // Setting value to null clears everything
    el.value = null as unknown as string;
    await el.updateComplete;
    expect(el.value).to.equal('');
    expect(el.tokens).to.deep.equal([]);
    expect(el.shadowRoot!.querySelectorAll('[part="token"]').length).to.equal(0);
  });

  it('participates in FormData, constraint validation, custom validity, and form.reset()', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <lr-search-query-input
          name="search"
          label="Log filter"
          required
          value="status:open"
        ></lr-search-query-input>
      </form>
    `);
    const el = form.querySelector<LyraSearchQueryInput>('lr-search-query-input')!;
    await el.updateComplete;

    expect(new FormData(form).get('search')).to.equal('status:open');
    expect(el.checkValidity()).to.equal(true);
    expect(el.getForm() === form).to.equal(true);

    // Clearing live value triggers valueMissing on required control
    el.value = '';
    expect(new FormData(form).get('search')).to.equal('');
    expect(el.checkValidity()).to.equal(false);
    expect(el.validity.valueMissing).to.equal(true);

    // reportValidity marks interacted and surfaces aria-invalid
    let invalidEventCount = 0;
    el.addEventListener('lr-invalid', (event) => {
      invalidEventCount += 1;
      event.preventDefault();
    });
    expect(el.reportValidity()).to.equal(false);
    expect(invalidEventCount).to.equal(1);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="input"]')!.getAttribute('aria-invalid')).to.equal(
      'true',
    );

    // Custom validity survives form.reset(), while defaultValue is restored
    el.setCustomValidity('Unsupported operator');
    expect(el.checkValidity()).to.equal(false);
    expect(el.validity.customError).to.equal(true);
    expect(el.validationMessage).to.equal('Unsupported operator');

    form.reset();
    await el.updateComplete;
    expect(el.value).to.equal('status:open');
    expect(el.tokens.length).to.equal(1);
    expect(el.validity.customError).to.equal(true);
    expect(el.validationMessage).to.equal('Unsupported operator');

    el.resetValidity();
    expect(el.checkValidity()).to.equal(true);

    // Session state restore callback
    el.formStateRestoreCallback('level:error latency:>100', 'restore');
    await el.updateComplete;
    expect(el.value).to.equal('level:error latency:>100');
    expect(el.tokens.length).to.equal(2);
  });

  it('enforces synchronous disabled and same-task <fieldset disabled> contracts', async () => {
    const form = await fixture<HTMLFormElement>(html`
      <form>
        <fieldset>
          <lr-search-query-input
            name="q"
            label="Filter"
            required
            with-clear
            .facets=${SAMPLE_FACETS}
            value="status:open"
          ></lr-search-query-input>
        </fieldset>
      </form>
    `);
    const fieldset = form.querySelector('fieldset')!;
    const el = form.querySelector<LyraSearchQueryInput>('lr-search-query-input')!;
    await el.updateComplete;

    // Enabled focus/click/blur forwarding works
    el.focus();
    expect(el.shadowRoot!.activeElement?.id).to.equal('search-query-input');
    el.blur();

    // Same-task fieldset.disabled blocks focus() and click() synchronously
    fieldset.disabled = true;
    el.focus();
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
    el.click();
    expect(el.shadowRoot!.activeElement === null).to.equal(true);

    await el.updateComplete;
    expect(el.effectiveDisabled).to.equal(true);
    expect(el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!.disabled).to.equal(
      true,
    );
    expect(
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part="token-remove"]')!.disabled,
    ).to.equal(true);
    expect(
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part="submit-button"]')!.disabled,
    ).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="clear-button"]') === null).to.equal(true);

    // Re-enabling fieldset restores interactivity
    fieldset.disabled = false;
    await el.updateComplete;
    expect(el.effectiveDisabled).to.equal(false);
    el.click();
    expect(el.shadowRoot!.activeElement?.id).to.equal('search-query-input');

    // Direct disabled property closes an open popup and bars validation
    el.disabled = true;
    await el.updateComplete;
    expect(el.checkValidity()).to.equal(true);
    el.disabled = false;
    await el.updateComplete;
  });

  it('supports label/hint/error chrome, slots, aria-label precedence, and .strings overrides', async () => {
    const el = await fixture<LyraSearchQueryInput>(html`
      <lr-search-query-input
        placeholder="Find events"
        hint="Use key:value syntax"
        error-text="Invalid syntax"
        with-clear
        .facets=${SAMPLE_FACETS}
        value="status:open"
      >
        <span slot="start">Filter</span>
        <span slot="end">⌘K</span>
      </lr-search-query-input>
    `);
    await el.updateComplete;

    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    const hint = el.shadowRoot!.querySelector<HTMLElement>('[part="hint"]')!;
    const error = el.shadowRoot!.querySelector<HTMLElement>('[part="error"]')!;
    const startWrap = el.shadowRoot!.querySelector<HTMLElement>('[part="start"]')!;
    const endWrap = el.shadowRoot!.querySelector<HTMLElement>('[part="end"]')!;

    expect(hint.hidden).to.equal(false);
    expect(error.hidden).to.equal(false);
    expect(startWrap.hidden).to.equal(false);
    expect(endWrap.hidden).to.equal(false);
    expect(input.getAttribute('aria-describedby')).to.include(error.id);
    expect(input.getAttribute('aria-describedby')).to.include(hint.id);
    expect(input.getAttribute('aria-label')).to.equal('Find events');
    expect(input.getAttribute('aria-invalid')).to.equal('true');

    // Host aria-label wins over placeholder and label
    el.setAttribute('aria-label', 'Custom host query label');
    await el.updateComplete;
    expect(input.getAttribute('aria-label')).to.equal('Custom host query label');

    // Removing host aria-label and placeholder falls back to localized searchQueryLabel
    el.removeAttribute('aria-label');
    el.placeholder = '';
    await el.updateComplete;
    expect(input.getAttribute('aria-label')).to.equal('Search query');

    // .strings override reaches DOM for both shared keys and component keys
    el.strings = {
      clear: 'Effacer',
      search: 'Rechercher',
      removeWithContext: 'Retirer {label}',
      searchQueryLabel: 'Requête de recherche',
      searchQuerySuggestions: 'Suggestions de recherche',
    };
    await el.updateComplete;
    expect(input.getAttribute('aria-label')).to.equal('Requête de recherche');
    expect(
      el.shadowRoot!.querySelector('[part="clear-button"]')!.getAttribute('aria-label'),
    ).to.equal('Effacer');
    expect(
      el.shadowRoot!.querySelector('[part="submit-button"]')!.getAttribute('aria-label'),
    ).to.equal('Rechercher');
    expect(
      el.shadowRoot!.querySelector('[part="token-remove"]')!.getAttribute('aria-label'),
    ).to.equal('Retirer status:open');
    expect(
      el.shadowRoot!.querySelector('[part="listbox"]')!.getAttribute('aria-label'),
    ).to.equal('Suggestions de recherche');

    // canonical error slot activates error chrome even without error-text attribute
    el.removeAttribute('error-text');
    const slotError = document.createElement('span');
    slotError.slot = 'error';
    slotError.textContent = 'Slotted error';
    el.appendChild(slotError);
    await el.updateComplete;
    expect(error.hidden).to.equal(false);
  });

  it('supports clearable, with-clear, readonly, size, appearance, pill, label-display, and label-placement', async () => {
    const el = await fixture<LyraSearchQueryInput>(html`
      <lr-search-query-input
        label="Search"
        clearable
        size="small"
        appearance="filled"
        pill
        label-display="hidden"
        label-placement="start"
        value="status:open timeout"
      ></lr-search-query-input>
    `);
    await el.updateComplete;

    expect(el.size).to.equal('small');
    expect(el.appearance).to.equal('filled');
    expect(el.pill).to.equal(true);
    expect(el.labelDisplay).to.equal('hidden');
    expect(el.labelPlacement).to.equal('start');

    const clearBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]')!;
    expect(clearBtn.localName).to.equal('button');

    const clearPromise = oneEvent(el, 'lr-clear');
    const changePromise = oneEvent(el, 'lr-change');
    clearBtn.click();
    await clearPromise;
    const changeEv = (await changePromise) as CustomEvent<{ value: string; tokens: readonly unknown[] }>;
    expect(changeEv.detail.value).to.equal('');
    expect(changeEv.detail.tokens.length).to.equal(0);
    expect(el.value).to.equal('');

    // Readonly blocks clear button, token removal, and editing
    el.value = 'status:open';
    el.readonly = true;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="clear-button"]') === null).to.equal(true);
    expect(
      el.shadowRoot!.querySelector<HTMLButtonElement>('[part="token-remove"]')!.disabled,
    ).to.equal(true);

    // Invalid closed-set attributes repair to defaults
    el.setAttribute('size', 'gigantic');
    el.setAttribute('appearance', 'neon');
    el.setAttribute('label-display', 'invisible');
    el.setAttribute('label-placement', 'bottom');
    await el.updateComplete;
    expect(el.size).to.equal('m');
    expect(el.getAttribute('size')).to.equal('m');
    expect(el.appearance).to.equal('outlined');
    expect(el.getAttribute('appearance')).to.equal('outlined');
    expect(el.labelDisplay).to.equal('visible');
    expect(el.labelPlacement).to.equal('top');
  });

  it('maintains zero horizontal overflow at 320px, respects reduced motion, RTL, forced-colors, and clean reconnect', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div style="inline-size: 320px;">
        <lr-search-query-input
          label="Compact search"
          with-clear
          .facets=${SAMPLE_FACETS}
          value='status:open -level:debug author:"Ada Lovelace"'
        ></lr-search-query-input>
      </div>
    `);
    const el = wrapper.querySelector<LyraSearchQueryInput>('lr-search-query-input')!;
    await el.updateComplete;

    expect(el.getBoundingClientRect().width).to.be.at.most(320.5);
    const inputWrapper = el.shadowRoot!.querySelector<HTMLElement>('[part="input-wrapper"]')!;
    expect(inputWrapper.scrollWidth).to.be.at.most(inputWrapper.clientWidth + 1);

    // Rendered template whitespace under preserving white-space
    const preHost = await fixture<HTMLDivElement>(
      html`<div style="white-space: pre-wrap;"><lr-search-query-input
        label="Whitespace test"
        with-clear
        value="status:open"
      ></lr-search-query-input></div>`,
    );
    expect(renderedTemplateWhitespace(preHost)).to.deep.equal([]);

    // Reduced motion collapses popup transition
    await setReducedMotion('reduce');
    try {
      await el.updateComplete;
      const listbox = el.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;
      const transition = getComputedStyle(listbox).transitionDuration;
      expect(transition === '0s' || transition.split(',').every((v) => v.trim() === '0s')).to.equal(
        true,
      );
    } finally {
      await setReducedMotion('no-preference');
    }

    // Disconnect resets transient popup open state on reconnect
    el.focus();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="input"]')!.getAttribute('aria-expanded')).to.equal(
      'true',
    );
    const parent = el.parentElement!;
    el.remove();
    parent.appendChild(el);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="input"]')!.getAttribute('aria-expanded')).to.equal(
      'false',
    );

    // Forced colors emulation
    if (await enterForcedColors()) {
      try {
        await el.updateComplete;
        const token = el.shadowRoot!.querySelector<HTMLElement>('[part="token"]')!;
        expect(getComputedStyle(token).borderTopStyle).to.equal('solid');
      } finally {
        await setForcedColors('none');
      }
    }
  });

  it('handles pre-render focus, dynamic maxTokens shrink, same-reference facets/setters, and document adoption', async () => {
    // Pre-render focus() defers until rendered; pre-render setRangeText/click are safe no-ops
    const fresh = document.createElement('lr-search-query-input') as LyraSearchQueryInput;
    fresh.setRangeText('noop');
    fresh.click();
    document.body.appendChild(fresh);
    fresh.focus();
    await fresh.updateComplete;
    expect(fresh.shadowRoot!.activeElement?.id).to.equal('search-query-input');
    // Fallback accessible name when neither label, aria-label, nor placeholder is set
    expect(fresh.shadowRoot!.querySelector('[part="input"]')!.getAttribute('aria-label')).to.equal(
      'Search query',
    );
    // Clearing optional native attributes removes them from the rendered input
    fresh.autocomplete = '';
    fresh.inputMode = '';
    fresh.enterKeyHint = '';
    fresh.autocapitalize = '';
    await fresh.updateComplete;
    const freshInput = fresh.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    expect(freshInput.hasAttribute('autocomplete')).to.equal(false);
    expect(freshInput.hasAttribute('inputmode')).to.equal(false);
    expect(freshInput.hasAttribute('enterkeyhint')).to.equal(false);
    expect(freshInput.hasAttribute('autocapitalize')).to.equal(false);
    fresh.remove();

    const el = await fixture<LyraSearchQueryInput>(html`
      <lr-search-query-input
        label="Lifecycle"
        value="status:open -level:debug latency:>=250"
      ></lr-search-query-input>
    `);
    await el.updateComplete;

    // Re-assigning facets while value exists re-parses; same reference is a no-op
    el.facets = SAMPLE_FACETS;
    el.facets = SAMPLE_FACETS;
    el.facets = el.facets;
    await el.updateComplete;
    expect(el.tokens.length).to.equal(3);

    // Same-value closed-set property writes are no-ops
    el.size = 'm';
    el.appearance = 'outlined';
    el.labelDisplay = 'visible';
    el.labelPlacement = 'top';
    el.autocorrect = true;
    expect(el.autocorrect).to.equal(true);
    el.autocorrect = 'off';
    expect(el.autocorrect).to.equal(false);

    // Dynamically lowering maxTokens shrinks retained tokens
    el.maxTokens = 1;
    await el.updateComplete;
    expect(el.tokens.length).to.equal(1);

    // Shrinking facets while popup is open clamps activeIndex, and emptying facets closes popup
    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    el.focus();
    await el.updateComplete;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    await el.updateComplete;
    el.facets = [
      {
        key: 'status',
        options: [
          { value: 'open', label: 'Open issues', description: 'Active items' },
          { value: 'closed' },
        ],
      },
    ];
    await el.updateComplete;
    expect(input.getAttribute('aria-expanded')).to.equal('true');
    // Render option rows both with label !== value + description and plain label === value
    input.value = 'status:';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    const optionMetas = el.shadowRoot!.querySelectorAll('[part="option-meta"]');
    expect(optionMetas.length).to.equal(1);
    expect(optionMetas[0]!.textContent).to.equal('open');
    expect(el.shadowRoot!.querySelectorAll('[part="option-description"]').length).to.equal(1);

    el.facets = [];
    await el.updateComplete;
    expect(input.getAttribute('aria-expanded')).to.equal('false');

    // Clicking wrapper when no suggestions exist keeps popup closed
    el.shadowRoot!
      .querySelector<HTMLElement>('[part="input-wrapper"]')!
      .dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true, composed: true }));
    await el.updateComplete;
    expect(input.getAttribute('aria-expanded')).to.equal('false');

    el.facets = SAMPLE_FACETS;
    await el.updateComplete;

    // Nulling optional string attributes safely renders empty strings
    el.label = null as unknown as string;
    el.hint = null as unknown as string;
    el.errorText = null as unknown as string;
    await el.updateComplete;
    el.label = 'Lifecycle';
    await el.updateComplete;

    // Setting readonly while popup is open closes it; readonly wrapper click & arrows do not reopen
    el.blur();
    el.focus();
    await el.updateComplete;
    expect(input.getAttribute('aria-expanded')).to.equal('true');
    el.readonly = true;
    await el.updateComplete;
    expect(input.getAttribute('aria-expanded')).to.equal('false');
    el.shadowRoot!
      .querySelector<HTMLElement>('[part="input-wrapper"]')!
      .dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true, composed: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    expect(input.getAttribute('aria-expanded')).to.equal('false');
    el.readonly = false;
    await el.updateComplete;

    // Synchronous maxTokens shrink followed by setRangeText slices committed tokens safely
    el.maxTokens = 5;
    el.value = 'status:open -level:debug';
    await el.updateComplete;
    el.maxTokens = 1;
    el.setRangeText('note');
    await el.updateComplete;
    expect(el.tokens.length).to.equal(1);

    // Synthetic focus/input/keydown while disabled are blocked cleanly
    el.disabled = true;
    await el.updateComplete;
    let hostFocuses = 0;
    el.addEventListener('focus', () => {
      hostFocuses += 1;
    });
    input.dispatchEvent(new FocusEvent('focus', { bubbles: true }));
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(hostFocuses).to.equal(0);
    el.disabled = false;
    await el.updateComplete;

    // Document adoption closes popup and rebinds controllers cleanly
    const iframe = document.createElement('iframe');
    document.body.appendChild(iframe);
    try {
      const iframeDoc = iframe.contentDocument!;
      el.blur();
      el.focus();
      await el.updateComplete;
      iframeDoc.body.appendChild(iframeDoc.adoptNode(el));
      await el.updateComplete;
      expect(el.ownerDocument === iframeDoc).to.equal(true);
      expect(el.shadowRoot!.querySelector('[part="input"]')!.getAttribute('aria-expanded')).to.equal(
        'false',
      );
    } finally {
      iframe.remove();
    }
  });

  it('guards hostile inputs in public query helpers, detaches facets, reflects clearable, exposes validators, and avoids clipped token-remove', async () => {
    const { proxy: revokedFacets, revoke: revokeFacets } = Proxy.revocable([] as LyraSearchFacet[], {});
    revokeFacets();
    expect(parseSearchQuery('status:open', revokedFacets).length).to.equal(1);

    const { proxy: revokedTokens, revoke: revokeTokens } = Proxy.revocable([], {});
    revokeTokens();
    expect(serializeSearchQuery(revokedTokens as unknown as readonly LyraSearchQueryToken[])).to.equal('');

    const hostileToken = Object.defineProperty({}, 'kind', {
      enumerable: true,
      get() {
        throw new Error('boom');
      },
    });
    expect(serializeSearchQuery([hostileToken as unknown as LyraSearchQueryToken])).to.equal('');

    const sparse = new Array(1e7);
    sparse[0] = { kind: 'text', value: 'needle', raw: 'needle' };
    expect(serializeSearchQuery(sparse)).to.equal('needle');

    const el = await fixture<LyraSearchQueryInput>(html`
      <lr-search-query-input label="Query" value="status:open"></lr-search-query-input>
    `);
    const ctor = el.constructor as typeof LyraSearchQueryInput;
    expect(ctor.validators.length).to.be.greaterThan(0);

    el.clearable = true;
    await el.updateComplete;
    expect([el.withClear, el.clearable, el.hasAttribute('with-clear'), el.hasAttribute('clearable')]).to.deep.equal([
      true, true, true, false,
    ]);
    el.withClear = false;
    await el.updateComplete;
    expect([el.withClear, el.clearable, el.hasAttribute('with-clear'), el.hasAttribute('clearable')]).to.deep.equal([
      false, false, false, false,
    ]);
    el.withClear = true;
    await el.updateComplete;
    expect([el.withClear, el.clearable, el.hasAttribute('with-clear'), el.hasAttribute('clearable')]).to.deep.equal([
      true, true, true, false,
    ]);

    // Mutating and reassigning the same array re-snapshots without retaining caller references.
    const mutableFacets: LyraSearchFacet[] = [{ key: 'status', label: 'Status' }];
    el.facets = mutableFacets;
    mutableFacets.push({ key: 'env', label: 'Env' });
    expect(el.facets.length).to.equal(1);
    el.facets = mutableFacets;
    expect(el.facets.length).to.equal(2);

    // [part="token-remove"] is unclipped inside [part="token"] with full hit target.
    const tokenEl = el.shadowRoot!.querySelector<HTMLElement>('[part="token"]')!;
    const removeEl = el.shadowRoot!.querySelector<HTMLElement>('[part="token-remove"]')!;
    const tokenRect = tokenEl.getBoundingClientRect();
    const removeRect = removeEl.getBoundingClientRect();
    expect(removeRect.width).to.be.at.least(35.5);
    expect(removeRect.height).to.be.at.least(35.5);
    expect(removeRect.top).to.be.at.least(tokenRect.top - 1);
    expect(removeRect.bottom).to.be.at.most(tokenRect.bottom + 1);
  });

  it('isolates token operators, option keys, and caller token values under RTL', async () => {
    const el = await fixture<LyraSearchQueryInput>(html`
      <lr-search-query-input
        dir="rtl"
        label="بحث"
        .facets=${[
          {
            key: 'status',
            label: 'الحالة',
            options: [{ value: 'open', label: 'مفتوح' }],
          },
          { key: 'price', label: 'السعر', operators: ['>='] },
        ]}
        value="-status:open price:>=100"
      ></lr-search-query-input>
    `);
    await el.updateComplete;

    const tokenKeys = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="token-key"]')];
    const tokenValues = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="token-value"]')];
    expect(tokenKeys.length).to.equal(2);
    expect(tokenValues.length).to.equal(2);

    for (const keyEl of tokenKeys) {
      const style = getComputedStyle(keyEl);
      expect(style.direction).to.equal('ltr');
      expect(style.unicodeBidi).to.equal('isolate');
    }
    for (const valEl of tokenValues) {
      expect(valEl.getAttribute('dir')).to.equal('auto');
    }

    const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="input"]')!;
    el.focus();
    input.value = 'status:';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;

    const optionMeta = el.shadowRoot!.querySelector<HTMLElement>('[part="option-meta"]')!;
    const metaStyle = getComputedStyle(optionMeta);
    expect(metaStyle.direction).to.equal('ltr');
    expect(metaStyle.unicodeBidi).to.equal('isolate');
  });

  it('tolerates undefined ownerDocument when assigning facets and tokens during SSR', async () => {
    const el = await fixture<LyraSearchQueryInput>(html`<lr-search-query-input></lr-search-query-input>`);
    Object.defineProperty(el, 'ownerDocument', { configurable: true, get: () => undefined });
    try {
      expect(() => {
        el.facets = [{ key: 'status', label: 'Status' }];
        el.tokens = [{ kind: 'facet', key: 'status', operator: ':', value: 'open', negated: false, raw: 'status:open' }];
      }).to.not.throw();
      expect(el.facets.length).to.equal(1);
      expect(el.tokens.length).to.equal(1);
    } finally {
      Reflect.deleteProperty(el, 'ownerDocument');
    }
  });
});

it('repairs focus and blurs after moving into another document', async () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  try {
    const el = document.createElement('lr-search-query-input') as LyraSearchQueryInput;
    el.label = 'Search';
    el.facets = SAMPLE_FACETS;
    el.value = 'status:open level:debug';
    document.body.append(el);
    await el.updateComplete;
    frame.contentDocument!.body.append(el);
    await el.updateComplete;
    const removers = () => el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="token-remove"]');
    expect(removers().length).to.equal(2);
    removers()[0]!.focus();
    removers()[0]!.click();
    await el.updateComplete;
    expect(removers().length).to.equal(1);
    expect(el.shadowRoot!.activeElement === removers()[0]).to.equal(true);
    el.blur();
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
  } finally {
    frame.remove();
  }
});
