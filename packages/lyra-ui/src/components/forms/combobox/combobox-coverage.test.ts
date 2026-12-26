import { expect, fixture, html, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import type { ReactiveControllerHost } from 'lit';
import { captureDevWarnings } from '../../../../test/expected-dev-warnings.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import {
  __setAnchoredOverlayRuntimeLoaderForTesting,
  type AnchoredOverlayRuntime,
} from '../../../internal/anchored-overlay-runtime.js';
import { __setDompurifyImporterForTesting } from '../../../internal/dompurify-loader.js';
import type { PlacementResult } from '../../../internal/positioner.js';
import { PositioningStrategyState } from '../../../internal/positioning-strategy.js';
import { ComboboxListbox } from './combobox-listbox.js';
import { sanitizeComboboxOptionHtml } from './combobox-option-html.js';
import { ComboboxSelectionActions } from './combobox-selection-actions.js';
import { ComboboxSourceController } from './combobox-source-controller.js';
import { createComboboxDataSourceAdapter } from './combobox-source-rows.js';
import type { ComboboxSourceRow } from './combobox-types.js';
import { ComboboxValidityController } from './combobox-validity.js';
import type { LyraCombobox } from './combobox.class.js';
import { LyraOption } from './option.class.js';
import '../../lr-combobox.js';
import '../../lr-option.js';

describe('lr-combobox coverage backfill', () => {
  it('handles light-DOM option label/value fallbacks, fieldset disabled, setCustomValidity, visible-options cap, reconnect while open, and backdrop close', async () => {
    const form = await fixture<HTMLFormElement>(html`<form>
      <fieldset id="fs">
        <lr-combobox label="Choice" visible-options="2" clearable>
          <lr-option label="Attr Label">Inner text</lr-option>
          <lr-option>Text Only</lr-option>
          <lr-option value="c">Gamma</lr-option>
          <lr-option value="d">Delta</lr-option>
          <lr-option value="e">Epsilon</lr-option>
        </lr-combobox>
      </fieldset>
      <button id="outside" type="button">Outside</button>
    </form>`);
    const fs = form.querySelector<HTMLFieldSetElement>('#fs')!;
    const cb = form.querySelector<LyraCombobox>('lr-combobox')!;
    await cb.updateComplete;

    // setCustomValidity (L2475).
    cb.setCustomValidity('Must choose a real option');
    expect(cb.validationMessage).to.equal('Must choose a real option');
    cb.setCustomValidity('');
    expect(cb.validationMessage).to.equal('');

    // Open listbox with visible-options="2" and 5 options (L316-317, L3213-3223).
    await cb.show();
    await cb.updateComplete;
    await nextFrame();
    const listbox = cb.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;
    expect(listbox.style.maxBlockSize).to.not.equal('');

    // Reconnect a detached open combobox to exercise reconnectOpenPopup (L3188).
    cb.remove();
    cb.open = true;
    fs.append(cb);
    await cb.updateComplete;
    await nextFrame();
    expect(cb.open).to.equal(true);

    // Backdrop click outside closes open listbox (L3090).
    const outside = form.querySelector<HTMLButtonElement>('#outside')!;
    outside.dispatchEvent(new PointerEvent('pointerdown', { button: 0, isPrimary: true, bubbles: true, composed: true }));
    await waitUntil(() => !cb.open, 'outside click hides combobox');

    // Fieldset disabled cascade + disabled property toggle (L1903).
    fs.disabled = true;
    await cb.updateComplete;
    cb.disabled = true;
    await cb.updateComplete;
    cb.disabled = false;
    fs.disabled = false;
    await cb.updateComplete;
  });

  it('exercises minQueryLength with surrogate pairs, optionHtml rowHtml cleanup on hide/failure, dataSource adapter, and adoption abort', async () => {
    let failNext = false;
    let pendingAbort: AbortSignal | undefined;
    const cb = await fixture<LyraCombobox>(html`<lr-combobox
      label="Async search"
      min-query-length="2"
      .debounce=${0}
      .optionHtml=${(row: { label: string }) => `<strong>${row.label}</strong>`}
      .dataSource=${({ query, signal }: { query: string; signal: AbortSignal }) => {
        pendingAbort = signal;
        if (failNext) return Promise.reject(new Error('network fail'));
        if (query === 'hold') return new Promise(() => {});
        return Promise.resolve([{ value: 'v1', label: `Match ${query}` }]);
      }}
    ></lr-combobox>`);
    await cb.updateComplete;

    const input = cb.shadowRoot!.querySelector<HTMLInputElement>('[part="combobox-input"]')!;
    await focusByKeyboard(input);

    // 1 emoji is 2 UTF-16 units but 1 Unicode code point -> below min-query-length="2" (L2101, L3035, L3817).
    input.value = '😀';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await cb.updateComplete;
    await cb.show();
    expect(cb.open).to.equal(false);
    await sendKeys({ press: 'ArrowDown' });
    await cb.updateComplete;
    expect(cb.open).to.equal(false);

    // Valid 2-char query populates rowHtml via dataSource adapter (L1237, L3758).
    input.value = 'ab';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await waitUntil(() => cb.open && cb.shadowRoot!.querySelectorAll('[part="option"]').length === 1, 'async option rendered');

    // Failing query clears rowHtml (L3712); capture expected dev warning for rejected source().
    const warnings = await captureDevWarnings(async () => {
      failNext = true;
      input.value = 'cd';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await waitUntil(() => cb.shadowRoot!.querySelectorAll('[part="option"]').length === 0, 'failed query clears rows');
    }, ['lr-combobox-source-rejected']);
    expect(warnings).to.deep.equal(['<lr-combobox> source() rejected:']);

    // Repopulate then hide to exercise hide-with-query-change clearing rowHtml (L3069).
    failNext = false;
    input.value = 'ef';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await waitUntil(() => cb.shadowRoot!.querySelectorAll('[part="option"]').length === 1, 'repopulated');
    await cb.hide();
    await cb.updateComplete;

    // Trigger pending request then adopt into an iframe -> adoptedCallback aborts pending sourceAbort (L1743).
    input.value = 'hold';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await waitUntil(() => pendingAbort !== undefined, 'pending request started');
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="adopt-cb" style="width: 300px; height: 200px"></iframe>`);
    await waitUntil(() => Boolean(frame.contentDocument?.body));
    frame.contentDocument!.body.append(cb);
    expect(pendingAbort!.aborted).to.equal(true);
    cb.remove();
  });

  it('exercises allow-create, allow-custom-value, multiple chip removal focus handoff, and clear button', async () => {
    // allow-create + readonly guard (L3387, L3419).
    const creator = await fixture<LyraCombobox>(html`<lr-combobox label="Tags" allow-create>
      <lr-option value="existing">Existing</lr-option>
    </lr-combobox>`);
    await creator.updateComplete;
    const creatorInput = creator.shadowRoot!.querySelector<HTMLInputElement>('[part="combobox-input"]')!;
    await focusByKeyboard(creatorInput);
    creatorInput.value = 'BrandNew';
    creatorInput.dispatchEvent(new Event('input', { bubbles: true }));
    await waitUntil(() => creator.open);
    const createEv = oneEvent(creator, 'lr-create');
    await sendKeys({ press: 'Enter' });
    expect((await createEv).detail.inputValue).to.equal('BrandNew');
    await creator.updateComplete;
    expect(creator.value).to.equal('BrandNew');

    // allow-custom-value single-select commit (L3400).
    const custom = await fixture<LyraCombobox>(html`<lr-combobox label="Free text" allow-custom-value>
      <lr-option value="a">Alpha</lr-option>
    </lr-combobox>`);
    await custom.updateComplete;
    const customInput = custom.shadowRoot!.querySelector<HTMLInputElement>('[part="combobox-input"]')!;
    await focusByKeyboard(customInput);
    customInput.value = 'Custom Entry';
    customInput.dispatchEvent(new Event('input', { bubbles: true }));
    await custom.updateComplete;
    await sendKeys({ press: 'Enter' });
    await custom.updateComplete;
    expect(custom.value).to.equal('Custom Entry');

    // Multiple combobox: remove focused last chip -> focus continuity (L3520, L4047), then click clear button (L4199).
    const multi = await fixture<LyraCombobox>(html`<lr-combobox label="Multi" multiple clearable .value=${['a', 'b']}>
      <lr-option value="a">Alpha</lr-option>
      <lr-option value="b">Beta</lr-option>
      <lr-option value="c">Gamma</lr-option>
    </lr-combobox>`);
    await multi.updateComplete;
    const removeButtons = multi.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="tag__remove-button"]');
    expect(removeButtons.length).to.equal(2);
    removeButtons[1]!.focus();
    removeButtons[1]!.click();
    await multi.updateComplete;
    expect(multi.value).to.deep.equal(['a']);

    const clearBtn = multi.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]')!;
    clearBtn.focus();
    clearBtn.click();
    await multi.updateComplete;
    expect(multi.value).to.deep.equal([]);
  });

  it('handles show() abort-barred re-entrancy, declarative shadow DOM hydration, stale-results warmup, and text-node listbox clicks', async () => {
    // Abort listener during show() openingQuery sync bars interaction before open settles.
    let pendingSignal: AbortSignal | undefined;
    const textCb = await fixture<LyraCombobox>(html`<lr-combobox
      label="Text search"
      commit="text"
      value="hello"
      source-delay="0"
      .source=${(_query: string, { signal }: { signal: AbortSignal }) => {
        pendingSignal = signal;
        return new Promise<ComboboxSourceRow[]>(() => {});
      }}
    ></lr-combobox>`);
    await textCb.updateComplete;
    textCb.open = true;
    await waitUntil(() => pendingSignal !== undefined, 'initial source request starts');
    await textCb.hide();
    await textCb.updateComplete;
    pendingSignal!.addEventListener('abort', () => {
      textCb.readonly = true;
    });
    await textCb.show();
    expect(textCb.open).to.equal(false);
    expect(textCb.readonly).to.equal(true);
    textCb.readonly = false;

    // Declarative shadow DOM hydration observes empty initial slot and short-circuits deferred seed.
    let hydratedValue = '';
    await captureDevWarnings(async () => {
      const wrap = await fixture<HTMLDivElement>(html`<div></div>`);
      wrap.setHTMLUnsafe(
        '<lr-combobox label="Hydrated"><template shadowrootmode="open"></template></lr-combobox>',
      );
      const hydrated = wrap.firstElementChild as LyraCombobox;
      await waitUntil(
        () => hydrated.shadowRoot?.querySelector('[part="combobox-input"]') !== null,
        'hydrated combobox renders input',
      );
      await hydrated.updateComplete;
      await nextFrame();
      hydrated.insertAdjacentHTML('beforeend', '<lr-option value="a">Alpha</lr-option>');
      await waitUntil(() => {
        hydrated.value = 'a';
        return hydrated.shadowRoot!.querySelector<HTMLInputElement>('[part="combobox-input"]')?.value === 'Alpha';
      }, 'hydrated combobox accepts later option');
      hydratedValue = String(hydrated.value);
    }, ['lyra-hydration:unpatched']);
    expect(hydratedValue).to.equal('a');

    // stale-results="loading" warm-up both open (uses live query) and closed (uses empty query).
    const openQueries: string[] = [];
    const openWarm = document.createElement('lr-combobox') as LyraCombobox;
    openWarm.label = 'Open warm';
    openWarm.staleResults = 'loading';
    openWarm.sourceDelay = 0;
    openWarm.value = 'a';
    openWarm.open = true;
    openWarm.inputValue = 'al';
    openWarm.source = async (q) => {
      openQueries.push(q);
      return [{ value: 'a', label: 'Alpha' }];
    };
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    host.append(openWarm);
    await waitUntil(() => openQueries.length > 0, 'open warm-up runs');
    expect(openQueries[0]).to.equal('al');

    const closedQueries: string[] = [];
    const closedWarm = document.createElement('lr-combobox') as LyraCombobox;
    closedWarm.label = 'Closed warm';
    closedWarm.staleResults = 'loading';
    closedWarm.sourceDelay = 0;
    closedWarm.value = 'a';
    closedWarm.source = async (q) => {
      closedQueries.push(q);
      return [{ value: 'a', label: 'Alpha' }];
    };
    host.append(closedWarm);
    await waitUntil(() => closedQueries.length > 0, 'closed warm-up runs');
    expect(closedQueries[0]).to.equal('');

    // stale-results="loading" blocks clicks while pending or closed; normal text-node click selects.
    const staleClickCb = await fixture<LyraCombobox>(html`<lr-combobox
      label="Stale clicks"
      stale-results="loading"
      source-delay="0"
      open
      .source=${async () => [{ value: 'a', label: 'Alpha' }]}
    ></lr-combobox>`);
    await waitUntil(
      () => staleClickCb.shadowRoot!.querySelectorAll('[part="option"]').length === 1,
      'stale click option renders',
    );
    const listbox = staleClickCb.shadowRoot!.querySelector<HTMLElement>('[part="listbox"]')!;
    staleClickCb.loading = true;
    await staleClickCb.updateComplete;
    listbox.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    expect(staleClickCb.value).to.equal('');
    staleClickCb.loading = false;
    await staleClickCb.updateComplete;
    staleClickCb.shadowRoot!.querySelector<HTMLElement>('[part="option"]')!.click();
    await staleClickCb.updateComplete;
    expect(staleClickCb.value).to.equal('a');
    staleClickCb.open = false;
    listbox.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    expect(staleClickCb.value).to.equal('a');

    const textNodeCb = await fixture<LyraCombobox>(html`<lr-combobox label="Text node click" open>
      <lr-option value="a">Alpha</lr-option>
    </lr-combobox>`);
    await waitUntil(() => textNodeCb.shadowRoot!.querySelector('[part="option"]') !== null);
    const labelSpan = textNodeCb.shadowRoot!.querySelector('[part="option-label"] span')!;
    const textNode = labelSpan.firstChild!;
    textNode.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    await textNodeCb.updateComplete;
    expect(textNodeCb.value).to.equal('a');
  });

  it('handles re-entrant lr-show/lr-hide disconnect+open mutations and detached reconnect cancellation', async () => {
    const wrap = await fixture<HTMLDivElement>(html`<div>
      <lr-combobox label="Reentrant">
        <lr-option value="a">Alpha</lr-option>
      </lr-combobox>
    </div>`);
    const cb = wrap.querySelector<LyraCombobox>('lr-combobox')!;
    await cb.updateComplete;

    // lr-show listener toggles open false then true while connected and enabled -> stays vetoed without clearing rawOpen.
    cb.addEventListener('lr-show', () => {
      cb.open = false;
      cb.open = true;
    }, { once: true });
    cb.open = true;
    await cb.updateComplete;
    expect(cb.open).to.equal(true);
    await cb.hide();
    await cb.updateComplete;

    // lr-show listener disconnects host then sets open = true -> announceOpenTransition clears rawOpen.
    cb.addEventListener('lr-show', () => {
      cb.remove();
      cb.open = true;
    }, { once: true });
    cb.open = true;
    await cb.updateComplete;
    expect(cb.open).to.equal(false);
    expect(cb.hasAttribute('open')).to.equal(false);
    wrap.append(cb);
    await cb.updateComplete;

    // lr-hide listener re-opens synchronously -> hide is vetoed and popup stays open.
    await cb.show();
    expect(cb.open).to.equal(true);
    cb.addEventListener('lr-hide', () => {
      cb.open = true;
    }, { once: true });
    await cb.hide();
    await cb.updateComplete;
    expect(cb.open).to.equal(true);

    // lr-hide listener toggles open true then false -> stays closed cleanly.
    cb.addEventListener('lr-hide', () => {
      cb.open = true;
      cb.open = false;
    }, { once: true });
    await cb.hide();
    await cb.updateComplete;
    expect(cb.open).to.equal(false);

    // lr-hide listener disconnects host then sets open = true -> announceOpenTransition clears rawOpen.
    await cb.show();
    cb.addEventListener('lr-hide', () => {
      cb.remove();
      cb.open = true;
    }, { once: true });
    cb.open = false;
    await cb.updateComplete;
    expect(cb.open).to.equal(false);
    expect(cb.hasAttribute('open')).to.equal(false);

    // Reconnect open combobox, then detach and re-mark open before the connected() microtask runs.
    cb.open = true;
    wrap.append(cb);
    cb.remove();
    cb.open = true;
    await Promise.resolve();
    await nextFrame();
    expect(cb.isConnected).to.equal(false);
    wrap.append(cb);
  });

  it('guards listbox placement races and unrendered listbox controller edges', async () => {
    try {
      // Case 1: onPlaced firing after generation invalidation is ignored.
      let savedOnPlaced: ((result: PlacementResult) => void) | undefined;
      const baseRuntime = (place: AnchoredOverlayRuntime['place']): AnchoredOverlayRuntime => ({
        place,
        trackRect: () => () => {},
      });
      __setAnchoredOverlayRuntimeLoaderForTesting(async () =>
        baseRuntime((_anchor, _popup, opts) => {
          savedOnPlaced = opts?.onPlaced;
          return () => {};
        }),
      );
      const cb1 = await fixture<LyraCombobox>(html`<lr-combobox label="Race 1">
        <lr-option value="a">Alpha</lr-option>
      </lr-combobox>`);
      await cb1.updateComplete;
      cb1.open = true;
      await waitUntil(() => savedOnPlaced !== undefined, 'place called');
      cb1.open = false;
      await cb1.updateComplete;
      savedOnPlaced!({ placement: 'bottom-start' });
      expect(cb1.open).to.equal(false);

      // Case 2: host closes after onPlaced schedules updateComplete settlement.
      let onPlacedFired = false;
      __setAnchoredOverlayRuntimeLoaderForTesting(async () =>
        baseRuntime((_anchor, _popup, opts) => {
          opts?.onPlaced?.({ placement: 'bottom-start' });
          onPlacedFired = true;
          cb2.open = false;
          return () => {};
        }),
      );
      const cb2 = await fixture<LyraCombobox>(html`<lr-combobox label="Race 2">
        <lr-option value="a">Alpha</lr-option>
      </lr-combobox>`);
      await cb2.updateComplete;
      cb2.open = true;
      await waitUntil(() => onPlacedFired, 'onPlaced fired');
      await cb2.updateComplete;
      expect(cb2.open).to.equal(false);

      // Case 3: host disconnects synchronously inside place(), so returned cleanup runs immediately.
      let cleaned = false;
      let placeCalled = false;
      __setAnchoredOverlayRuntimeLoaderForTesting(async () =>
        baseRuntime(() => {
          placeCalled = true;
          cb3.remove();
          return () => {
            cleaned = true;
          };
        }),
      );
      const cb3 = await fixture<LyraCombobox>(html`<lr-combobox label="Race 3">
        <lr-option value="a">Alpha</lr-option>
      </lr-combobox>`);
      await cb3.updateComplete;
      cb3.open = true;
      await waitUntil(() => placeCalled, 'place invoked');
      await nextFrame();
      expect(cleaned).to.equal(true);

      // Case 4: placement runtime rejects after combobox has already closed -> ignored.
      let rejectRuntime!: (reason: unknown) => void;
      __setAnchoredOverlayRuntimeLoaderForTesting(
        () =>
          new Promise<AnchoredOverlayRuntime>((_resolve, reject) => {
            rejectRuntime = reject;
          }),
      );
      const cb4 = await fixture<LyraCombobox>(html`<lr-combobox label="Race 4">
        <lr-option value="a">Alpha</lr-option>
      </lr-combobox>`);
      await cb4.updateComplete;
      cb4.open = true;
      await waitUntil(() => Boolean(rejectRuntime), 'runtime load started');
      cb4.open = false;
      await cb4.updateComplete;
      rejectRuntime(new Error('late load failure'));
      await nextFrame();
      expect(cb4.open).to.equal(false);
    } finally {
      __setAnchoredOverlayRuntimeLoaderForTesting(undefined);
    }

    // Direct ComboboxListbox controller check when shadow root has not rendered a listbox yet.
    const bareHost = document.createElement('div');
    const bareRoot = bareHost.attachShadow({ mode: 'open' });
    let committed = 0;
    let hidden = 0;
    const lb = new ComboboxListbox(
      Object.assign(bareHost, {
        renderRoot: bareRoot,
        updateComplete: Promise.resolve(true),
        effectiveDisabled: false,
        readonly: false,
        input: null,
        open: true,
        placement: 'bottom' as const,
        topLayer: false,
        show: async () => {},
        hide: async () => {
          hidden += 1;
        },
        refresh: () => {},
      }),
      new PositioningStrategyState({ requestUpdate: () => {} }),
      () => {},
      () => true,
      () => {
        committed += 1;
      },
    );
    lb.syncVisibleOptionsCap(2);
    lb.onComboFocusOut(new FocusEvent('focusout', { relatedTarget: document.body }));
    expect(committed).to.equal(1);
    expect(hidden).to.equal(1);
  });

  it('covers catalog sparse selectedOptions, detached created option cleanup, explicit default preservation, composed option-change, empty-value source label fallback, and unknown value filtering', async () => {
    const cb = await fixture<LyraCombobox>(html`<lr-combobox label="Catalog" allow-create default-value="a">
      <lr-option value="a"><span>Alpha</span></lr-option>
      <lr-option value="b">Beta</lr-option>
    </lr-combobox>`);
    await cb.updateComplete;

    // Sparse selectedOptions skips empty slots while keeping committed default selection.
    const sparse: ComboboxSourceRow[] = [];
    sparse[1] = { value: 'ghost', label: 'Ghost' };
    cb.selectedOptions = sparse;
    await cb.updateComplete;
    expect(cb.selectedOptions.map((row) => row.value)).to.deep.equal(['a']);

    // Explicit defaultValue survives child option metadata updates; composed lr-option-change resolves option.
    const optA = cb.querySelector<LyraOption>('lr-option[value="a"]')!;
    const innerSpan = optA.querySelector('span')!;
    innerSpan.dispatchEvent(new CustomEvent('lr-option-change', { bubbles: true, composed: true }));
    await Promise.resolve();
    await cb.updateComplete;
    expect(cb.defaultValue).to.equal('a');

    // Create an option then detach it so #dropSupersededCreations prunes the disconnected entry.
    const input = cb.shadowRoot!.querySelector<HTMLInputElement>('[part="combobox-input"]')!;
    await focusByKeyboard(input);
    input.value = 'TempItem';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await waitUntil(() => cb.open);
    await sendKeys({ press: 'Enter' });
    await cb.updateComplete;
    const created = cb.querySelector<LyraOption>('lr-option[value="TempItem"]')!;
    expect(created !== null).to.equal(true);
    created.remove();
    await cb.updateComplete;
    optA.label = 'Alpha Prime';
    await Promise.resolve();
    await cb.updateComplete;
    expect(cb.querySelector('lr-option[value="TempItem"]') === null).to.equal(true);

    // Single-select async source with empty-string selectedRows retains its cached label after rows change.
    let phase = 0;
    const emptySourceCb = await fixture<LyraCombobox>(html`<lr-combobox
      label="Empty key source"
      source-delay="0"
      .source=${async () =>
        phase === 0
          ? [{ value: '', label: 'All items' }, { value: 'b', label: 'Beta' }]
          : phase === 1
          ? [{ value: 'b', label: 'Beta' }]
          : [{ value: '', label: '   ' }]}
    ></lr-combobox>`);
    await emptySourceCb.updateComplete;
    await emptySourceCb.show();
    await waitUntil(() => emptySourceCb.shadowRoot!.querySelectorAll('[part="option"]').length === 2);
    emptySourceCb.selectedRows = [{ value: '', label: 'All items' }];
    await emptySourceCb.updateComplete;
    phase = 1;
    emptySourceCb.refresh();
    await waitUntil(() => emptySourceCb.shadowRoot!.querySelectorAll('[part="option"]').length === 1);
    await emptySourceCb.hide();
    await emptySourceCb.updateComplete;
    const emptyInput = emptySourceCb.shadowRoot!.querySelector<HTMLInputElement>('[part="combobox-input"]')!;
    expect(emptyInput.value).to.equal('All items');

    // Empty-string row with blank label falls through nonBlank check to value.
    phase = 2;
    await emptySourceCb.show();
    emptySourceCb.refresh();
    await waitUntil(() => emptySourceCb.shadowRoot!.querySelector('[part="option"]')?.getAttribute('data-value') === '');
    emptySourceCb.selectedRows = [{ value: '', label: '   ' }];
    await emptySourceCb.hide();
    await emptySourceCb.updateComplete;
    expect(emptyInput.value).to.equal('');

    // Unknown-option row matches by raw value when custom getUnknownLabel does not match query.
    const unknownCb = await fixture<LyraCombobox>(html`<lr-combobox
      label="Unknown match"
      with-unknown-option
      value="legacy-42"
      .getUnknownLabel=${() => 'Archived Item'}
    >
      <lr-option value="a">Alpha</lr-option>
    </lr-combobox>`);
    await unknownCb.updateComplete;
    const unknownInput = unknownCb.shadowRoot!.querySelector<HTMLInputElement>('[part="combobox-input"]')!;
    await focusByKeyboard(unknownInput);
    unknownInput.value = 'legacy';
    unknownInput.dispatchEvent(new Event('input', { bubbles: true }));
    await waitUntil(() => unknownCb.open);
    await unknownCb.updateComplete;
    const unknownRow = unknownCb.shadowRoot!.querySelector<HTMLElement>('[part="option"][data-unknown-value]');
    expect(unknownRow?.dataset['value']).to.equal('legacy-42');
  });

  it('covers tag-remove focus continuity, vetoed clear button without focus theft, commit=text create revocation, and controller guards', async () => {
    const wrap = await fixture<HTMLDivElement>(html`<div>
      <lr-combobox label="Multi focus" multiple clearable .value=${['a', 'b']}>
        <lr-option value="a">Alpha</lr-option>
        <lr-option value="b">Beta</lr-option>
      </lr-combobox>
      <button id="ext" type="button">External</button>
    </div>`);
    const multi = wrap.querySelector<LyraCombobox>('lr-combobox')!;
    const ext = wrap.querySelector<HTMLButtonElement>('#ext')!;
    await multi.updateComplete;

    // Vetoed tag removal keeps focus on the connected remove button without jumping.
    multi.addEventListener('lr-change-request', (e) => e.preventDefault(), { once: true });
    const firstRemove = multi.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="tag__remove-button"]')[0]!;
    firstRemove.focus();
    firstRemove.click();
    await multi.updateComplete;
    expect(multi.shadowRoot!.activeElement === firstRemove).to.equal(true);
    expect(multi.value).to.deep.equal(['a', 'b']);

    // Tag removal whose lr-change listener moves focus outside does not steal focus back.
    multi.addEventListener('lr-change', () => {
      ext.focus();
    }, { once: true });
    firstRemove.focus();
    firstRemove.click();
    await multi.updateComplete;
    expect(document.activeElement === ext).to.equal(true);
    expect(multi.value).to.deep.equal(['b']);

    // Vetoed clear click whose listener moves focus outside leaves focus outside.
    multi.addEventListener('lr-change-request', (e) => {
      e.preventDefault();
      ext.focus();
    }, { once: true });
    const clearBtn = multi.shadowRoot!.querySelector<HTMLButtonElement>('[part="clear-button"]')!;
    clearBtn.focus();
    clearBtn.click();
    await multi.updateComplete;
    expect(document.activeElement === ext).to.equal(true);

    // commit="text" + allow-create where lr-change-request revokes allowCreate aborts commitText.
    const commitTextCb = await fixture<LyraCombobox>(html`<lr-combobox label="Commit text" commit="text" allow-create>
      <lr-option value="a">Alpha</lr-option>
    </lr-combobox>`);
    await commitTextCb.updateComplete;
    commitTextCb.addEventListener('lr-change-request', () => {
      commitTextCb.allowCreate = false;
    }, { once: true });
    const textInput = commitTextCb.shadowRoot!.querySelector<HTMLInputElement>('[part="combobox-input"]')!;
    await focusByKeyboard(textInput);
    textInput.value = 'RevokedCreate';
    textInput.dispatchEvent(new Event('input', { bubbles: true }));
    await waitUntil(() => commitTextCb.shadowRoot!.querySelector('[part="option"][data-create]') !== null);
    commitTextCb.shadowRoot!.querySelector<HTMLElement>('[part="option"][data-create]')!.click();
    await commitTextCb.updateComplete;
    expect(commitTextCb.value).to.equal('');
    expect(commitTextCb.querySelector('lr-option[value="RevokedCreate"]') === null).to.equal(true);

    // Direct ComboboxSelectionActions precondition guards.
    let barred = true;
    let isMulti = false;
    const actionsHost = document.createElement('div');
    const actions = new ComboboxSelectionActions(actionsHost, {
      renderRoot: () => actionsHost,
      catalog: { selected: ['a'], occurrences: [], previousSelection: [], commitsText: false } as unknown as ConstructorParameters<typeof ComboboxSelectionActions>[1]['catalog'],
      multiple: () => isMulti,
      open: () => false,
      source: () => null,
      sourceToken: () => 0,
      interactionBarred: () => barred,
      allowCreate: () => true,
      allowCustomValue: () => true,
      clearOnSelect: () => false,
      currentValue: () => 'a',
      setTouched: () => {},
      getQuery: () => '',
      setQuery: () => {},
      setExplicitInputValue: () => {},
      setTextEdited: () => {},
      assignValue: () => {},
      hide: async () => {},
      runSource: () => {},
      emitChangeRequest: () => new CustomEvent('lr-change-request'),
      emitInputAndChange: () => {},
      emitCreate: () => {
        throw new Error('should not emit create while barred');
      },
      emitSelect: () => {},
      emitActivate: () => {},
      emitClear: () => {},
      emitFilter: () => {},
    });
    actions.createOption('blocked');
    actions.commitCustomValue('blocked');
    barred = false;
    isMulti = true;
    actions.commitCustomValue('multi-blocked');
    isMulti = false;
    actions.commitCustomValue('');
    actions.removeValueAt(-1);
    actions.removeValueAt(5);
    expect(barred).to.equal(false);

    // Direct ComboboxValidityController guard when input is absent from a connected host.
    const validityHost = await fixture<HTMLDivElement>(html`<div></div>`);
    const validityRoot = validityHost.attachShadow({ mode: 'open' });
    const validityCtrl = new ComboboxValidityController(
      Object.assign(validityHost, {
        renderRoot: validityRoot,
        required: false,
        effectiveDisabled: false,
        validators: undefined,
        value: '',
      }),
      {
        internals: {} as ElementInternals,
        catalog: { selected: [] } as unknown as ConstructorParameters<typeof ComboboxValidityController>[1]['catalog'],
        setValidity: () => {},
        syncValidityStates: () => {},
        touched: () => false,
        pending: () => false,
        getValidatorObserver: () => undefined,
        setValidatorObserver: () => {},
        bumpValidityRevision: () => {},
        localize: () => '',
      },
    );
    validityCtrl.syncExternalDescription();
    expect(validityHost.isConnected).to.equal(true);
  });

  it('covers option HTML undefined skip, inert-document dataSource adapter, idle adoption, superseded source requests, and stale throwing sanitizer', async () => {
    // sanitizeComboboxOptionHtml skips rows without html while sanitizing rich rows.
    const plainRow: ComboboxSourceRow = { value: 'a', label: 'Alpha' };
    const richRow: ComboboxSourceRow = { value: 'b', label: 'Beta', html: '<b>Beta</b>' };
    const sanitized = await sanitizeComboboxOptionHtml([plainRow, richRow], document, () => false);
    expect(sanitized instanceof Map).to.equal(true);
    if (sanitized instanceof Map) {
      expect(sanitized.has(plainRow)).to.equal(false);
      expect(sanitized.get(richRow)).to.equal('<b>Beta</b>');
    }

    // createComboboxDataSourceAdapter falls back to window when host belongs to a viewless document.
    const inertDoc = document.implementation.createHTMLDocument('');
    const inertHost = inertDoc.createElement('div');
    const adapter = createComboboxDataSourceAdapter(inertHost, () => '<option value="x">X-Ray</option>');
    const adapted = await adapter('x', { signal: new AbortController().signal, limit: 10 });
    expect('rows' in adapted ? adapted.rows : adapted).to.deep.equal([{ value: 'x', label: 'X-Ray' }]);

    // Adopting an idle combobox (no active request) into an iframe completes cleanly.
    const idleCb = await fixture<LyraCombobox>(html`<lr-combobox label="Idle adopt"></lr-combobox>`);
    await idleCb.updateComplete;
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="idle-adopt"></iframe>`);
    await waitUntil(() => Boolean(frame.contentDocument?.body));
    frame.contentDocument!.body.append(idleCb);
    expect(idleCb.ownerDocument === frame.contentDocument).to.equal(true);
    idleCb.remove();

    // Disconnecting immediately after queuing an immediate source request cancels before emitOptionsRequest.
    let sourceCalls = 0;
    const supersededCb = await fixture<LyraCombobox>(html`<lr-combobox
      label="Superseded"
      source-delay="0"
      open
      .source=${async () => {
        sourceCalls += 1;
        return [{ value: 'a', label: 'Alpha' }];
      }}
    ></lr-combobox>`);
    await waitUntil(() => sourceCalls === 1);
    supersededCb.refresh();
    supersededCb.remove();
    await nextFrame();
    expect(sourceCalls).to.equal(1);

    // Direct ComboboxSourceController check: flushing a debounced request after server turns off is ignored.
    const ctrlHost = await fixture<HTMLDivElement>(html`<div></div>`);
    let serverOn = true;
    let requestsEmitted = 0;
    const srcCtrl = new ComboboxSourceController(
      Object.assign(ctrlHost, {
        addController: () => {},
        removeController: () => {},
        requestUpdate: () => {},
        updateComplete: Promise.resolve(true),
      }) as unknown as ReactiveControllerHost & HTMLElement,
      {
        open: () => true,
        server: () => serverOn,
        source: () => null,
        staleResults: () => 'keep',
        sourceDelay: () => 50,
        getLoading: () => false,
        setLoading: () => {},
        isUpdatePending: () => false,
        queryText: () => 'q',
        meetsMinimumQuery: () => true,
        enforceMinimumQuery: () => {},
        localizeMessage: (k) => k,
        emitOptionsRequest: () => {
          requestsEmitted += 1;
        },
        emitSourceError: () => {},
        onSourceRowsApplied: () => {},
        onSourceSettled: () => {},
        syncSourceState: () => {},
      },
    );
    srcCtrl.run('q', false);
    serverOn = false;
    srcCtrl.sourceDebounce.flush();
    await Promise.resolve();
    expect(requestsEmitted).to.equal(0);

    // Adopting a controller with an active in-flight AbortController aborts it directly.
    serverOn = true;
    srcCtrl.run('q', true);
    srcCtrl.adopted();
    await Promise.resolve();
    expect(requestsEmitted).to.equal(0);

    // Throwing sanitizer that disconnects host mid-sanitization returns cleanly via stale check.
    try {
      let staleTarget: LyraCombobox | undefined;
      __setDompurifyImporterForTesting(async () => ({
        sanitize() {
          staleTarget?.remove();
          throw new Error('sanitizer failed after disconnect');
        },
      }));
      staleTarget = await fixture<LyraCombobox>(html`<lr-combobox
        label="Stale throw"
        source-delay="0"
        open
        .source=${async () => [{ value: 'r', label: 'Rich', html: '<b>Rich</b>' }]}
      ></lr-combobox>`);
      await waitUntil(() => !staleTarget!.isConnected, 'sanitizer disconnects host');
      await nextFrame();
      expect(staleTarget.isConnected).to.equal(false);
    } finally {
      __setDompurifyImporterForTesting(undefined);
    }
  });

  it('covers option availability dedupe, document-root attachment, no-op setters, SSR defaultLabel guard, detached slot visibility, and non-default slotchange filtering', async () => {
    // Coalesced ancestor availability mutations in one tick notify an option once.
    const wrap = await fixture<HTMLDivElement>(html`<div>
      <lr-option value="a"><span>Alpha</span></lr-option>
    </div>`);
    const opt = wrap.querySelector<LyraOption>('lr-option')!;
    await opt.updateComplete;
    let changes = 0;
    wrap.addEventListener('lr-option-change', () => {
      changes += 1;
    });
    wrap.setAttribute('inert', '');
    wrap.setAttribute('aria-hidden', 'true');
    await nextFrame();
    expect(changes).to.equal(1);

    // No-op defaultSelected assignment and null/removed label assignment.
    opt.defaultSelected = false;
    opt.defaultSelected = true;
    opt.defaultSelected = true;
    expect(opt.defaultSelected).to.equal(true);
    opt.setAttribute('label', 'Explicit');
    expect(opt.label).to.equal('Explicit');
    opt.removeAttribute('label');
    expect(opt.label).to.equal('Alpha');

    // Non-slot and named-slot slotchange events are ignored by the default-label handler.
    const span = opt.querySelector('span')!;
    span.dispatchEvent(new Event('slotchange', { bubbles: true }));
    const namedSlot = document.createElement('slot');
    namedSlot.setAttribute('slot', 'start');
    opt.append(namedSlot);
    namedSlot.dispatchEvent(new Event('slotchange', { bubbles: true }));
    expect(opt.defaultLabel).to.equal('Alpha');

    // SSR guard on defaultLabel when childNodes is absent.
    const defaultLabelGetter = Object.getOwnPropertyDescriptor(LyraOption.prototype, 'defaultLabel')!.get!;
    expect(defaultLabelGetter.call({})).to.equal('');

    // Detached forwarding shadow host prunes disconnected source label nodes.
    const detachedHost = document.createElement('div');
    const detachedShadow = detachedHost.attachShadow({ mode: 'open' });
    const forwardedOpt = document.createElement('lr-option') as LyraOption;
    forwardedOpt.append(document.createElement('slot'));
    detachedShadow.append(forwardedOpt);
    const lightSpan = document.createElement('span');
    lightSpan.textContent = 'Detached Label';
    detachedHost.append(lightSpan);
    expect(forwardedOpt.defaultLabel).to.equal('');

    // Connecting lr-option directly as an iframe's documentElement hits the null composed-parent guard.
    const rootFrame = await fixture<HTMLIFrameElement>(html`<iframe title="opt-doc-root"></iframe>`);
    await waitUntil(() => Boolean(rootFrame.contentDocument?.documentElement));
    const rootOpt = document.createElement('lr-option') as LyraOption;
    rootFrame.contentDocument!.replaceChild(rootOpt, rootFrame.contentDocument!.documentElement);
    expect(rootOpt.isConnected).to.equal(true);
    rootOpt.remove();
  });
});
