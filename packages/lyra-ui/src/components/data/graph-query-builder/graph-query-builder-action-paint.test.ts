import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';

import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-graph-query-builder.js';
import type { LyraGraphQueryBuilder, GraphQuerySavedItem } from '../../lr-graph-query-builder.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { query } from '../../../../test/graph-query-builder-fixtures.js';

expectLocaleFallback('ar', ['fieldRequired', 'graphQueryBuilderLabel', 'graphQueryDirectionLabel', 'graphQueryEndLabel', 'graphQueryMaxHopsLabel', 'graphQueryMinHopsLabel', 'graphQueryNodeTypeLabel', 'graphQueryRelationshipTypeLabel', 'graphQueryRun', 'graphQuerySaveButton', 'graphQuerySaveNameLabel', 'graphQuerySavedQueriesLabel', 'graphQueryStartLabel', 'neighborDirectionBoth', 'neighborDirectionIn', 'neighborDirectionOut', 'noData', 'notInCatalog', 'select']);

describe('lr-graph-query-builder', () => {

  it('dims the disabled run button through the shared disabled-opacity token', async () => {
    const wrapper = (await fixture(
      html`<div data-lr-theme-scope style="--lr-theme-opacity-disabled: 0.25">
        <lr-graph-query-builder disabled></lr-graph-query-builder>
      </div>`
    )) as HTMLElement;
    const el = wrapper.querySelector('lr-graph-query-builder') as LyraGraphQueryBuilder;
    await el.updateComplete;
    const button = el.shadowRoot!.querySelector('[part="run-button"]') as HTMLButtonElement;
    expect(button.disabled).to.be.true;
    expect(getComputedStyle(button).opacity).to.equal('0.25');
  });

  it('keeps every text action at the shared minimum hit-target height', async () => {
    const saved: GraphQuerySavedItem[] = [{ id: 's1', name: 'Coworkers', query: query() }];
    const el = (await fixture(html`
      <lr-graph-query-builder .savedQueries=${saved}></lr-graph-query-builder>
    `)) as LyraGraphQueryBuilder;
    const nameInput = el.shadowRoot!.querySelector('[part="save-name-input"]') as HTMLElement;
    nameInput.dispatchEvent(new CustomEvent('lr-input', { detail: { value: 'Saved' } }));
    await el.updateComplete;

    for (const part of ['run-button', 'save-button', 'saved-load-button'] as const) {
      const button = el.shadowRoot!.querySelector(`[part="${part}"]`) as HTMLElement;
      expect(button.getBoundingClientRect().height, part).to.be.at.least(36);
    }
  });

  it('inherits the host-provided component font size into the saved-query delete control and its 1em glyph', async () => {
    const saved: GraphQuerySavedItem[] = [{ id: 's1', name: 'Coworkers', query: query() }];
    const el = (await fixture(html`
      <lr-graph-query-builder style="--lr-font-size-sm: 20px" .savedQueries=${saved}></lr-graph-query-builder>
    `)) as LyraGraphQueryBuilder;
    const control = el.shadowRoot!.querySelector<HTMLElement>('[part="saved-delete-button"]')!;
    const glyph = control.querySelector<SVGElement>('svg')!;

    expect(getComputedStyle(control).fontSize).to.equal('20px');
    expect(getComputedStyle(glyph).width).to.equal('20px');
    expect(getComputedStyle(glyph).height).to.equal('20px');
  });

  it('reveals the max-hops error text after reportValidity when minHops exceeds maxHops', async () => {
    const el = (await fixture(
      html`<lr-graph-query-builder
        .value=${query({ startId: 'node-1', minHops: 3, maxHops: 1 })}
      ></lr-graph-query-builder>`
    )) as LyraGraphQueryBuilder;
    await el.updateComplete;
    el.reportValidity();
    await el.updateComplete;
    const maxHopsSelect = el.shadowRoot!.querySelector('[part="max-hops"]') as HTMLElement & { errorText: string };
    expect(maxHopsSelect.errorText).to.equal(el.errors['max-hops']);
    expect(maxHopsSelect.errorText).to.not.equal('');
  });

  it('inherits independent resting action colors from an ancestor', async () => {
    const saved: GraphQuerySavedItem[] = [{ id: 's1', name: 'Coworkers', query: query() }];
    const wrapper = (await fixture(html`
      <div
        style="
          --lr-graph-query-builder-run-bg: rgb(1, 2, 3);
          --lr-graph-query-builder-run-border-color: rgb(4, 5, 6);
          --lr-graph-query-builder-run-color: rgb(7, 8, 9);
          --lr-graph-query-builder-save-bg: rgb(10, 11, 12);
          --lr-graph-query-builder-save-border-color: rgb(13, 14, 15);
          --lr-graph-query-builder-save-color: rgb(16, 17, 18);
          --lr-graph-query-builder-saved-load-color: rgb(19, 20, 21);
          --lr-graph-query-builder-saved-delete-color: rgb(22, 23, 24);
        "
      >
        <lr-graph-query-builder .savedQueries=${saved}></lr-graph-query-builder>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-graph-query-builder') as LyraGraphQueryBuilder;
    await el.updateComplete;
    const run = el.shadowRoot!.querySelector('[part="run-button"]') as HTMLElement;
    const save = el.shadowRoot!.querySelector('[part="save-button"]') as HTMLElement;
    const load = el.shadowRoot!.querySelector('[part="saved-load-button"]') as HTMLElement;
    const remove = el.shadowRoot!.querySelector('[part="saved-delete-button"]') as HTMLElement;

    expect(getComputedStyle(run).backgroundColor).to.equal('rgb(1, 2, 3)');
    expect(getComputedStyle(run).borderTopColor).to.equal('rgb(4, 5, 6)');
    expect(getComputedStyle(run).color).to.equal('rgb(7, 8, 9)');
    expect(getComputedStyle(save).backgroundColor).to.equal('rgb(10, 11, 12)');
    expect(getComputedStyle(save).borderTopColor).to.equal('rgb(13, 14, 15)');
    expect(getComputedStyle(save).color).to.equal('rgb(16, 17, 18)');
    expect(getComputedStyle(load).color).to.equal('rgb(19, 20, 21)');
    expect(getComputedStyle(remove).color).to.equal('rgb(22, 23, 24)');
  });

  it('rules off the saved-queries section with the subtle border while controls keep the control border', async () => {
    const saved: GraphQuerySavedItem[] = [{ id: 's1', name: 'Coworkers', query: query() }];
    const el = (await fixture(html`<lr-graph-query-builder data-lr-theme-scope
      style="--lr-color-border: rgb(4, 5, 6); --lr-color-border-subtle: rgb(1, 2, 3)"
      .savedQueries=${saved}
    ></lr-graph-query-builder>`)) as LyraGraphQueryBuilder;
    await el.updateComplete;
    const section = el.shadowRoot!.querySelector('[part="saved-queries"]') as HTMLElement;
    const save = el.shadowRoot!.querySelector('[part="save-button"]') as HTMLElement;
    const item = el.shadowRoot!.querySelector('[part="saved-item"]') as HTMLElement;
    expect(getComputedStyle(section).borderTopColor, 'section rule').to.equal('rgb(1, 2, 3)');
    expect(getComputedStyle(save).borderTopColor, 'save button').to.equal('rgb(4, 5, 6)');
    expect(getComputedStyle(item).borderTopColor, 'saved item').to.equal('rgb(4, 5, 6)');
  });

  it('inherits independent hover and pressed action colors from an ancestor', async function () {
    this.timeout(15_000);
    const saved: GraphQuerySavedItem[] = [{ id: 's1', name: 'Coworkers', query: query() }];
    const wrapper = (await fixture(html`
      <div
        style="
          --lr-graph-query-builder-run-hover-bg: rgb(31, 32, 33);
          --lr-graph-query-builder-run-active-bg: rgb(34, 35, 36);
          --lr-graph-query-builder-save-hover-bg: rgb(37, 38, 39);
          --lr-graph-query-builder-save-active-bg: rgb(40, 41, 42);
          --lr-graph-query-builder-saved-load-active-bg: rgb(43, 44, 45);
          --lr-graph-query-builder-saved-delete-hover-color: rgb(46, 47, 48);
          --lr-graph-query-builder-saved-delete-active-color: rgb(49, 50, 51);
          --lr-graph-query-builder-saved-delete-active-bg: rgb(52, 53, 54);
        "
      >
        <lr-graph-query-builder .savedQueries=${saved}></lr-graph-query-builder>
      </div>
    `)) as HTMLElement;
    const el = wrapper.querySelector('lr-graph-query-builder') as LyraGraphQueryBuilder;
    await el.updateComplete;
    const saveName = el.shadowRoot!.querySelector('[part="save-name-input"]') as HTMLElement;
    saveName.dispatchEvent(new CustomEvent('lr-input', { detail: { value: 'Saved' } }));
    await el.updateComplete;

    const probe = async (
      part: string,
      hovered: { property: 'backgroundColor' | 'color'; value: string } | null,
      active: Array<{ property: 'backgroundColor' | 'color'; value: string }>
    ): Promise<void> => {
      const button = el.shadowRoot!.querySelector(`[part="${part}"]`) as HTMLElement;
      button.scrollIntoView();
      const rect = button.getBoundingClientRect();
      try {
        await sendMouse({
          type: 'move',
          position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)],
        });
        if (hovered) {
          await waitUntil(
            () => getComputedStyle(button)[hovered.property] === hovered.value,
            `${part} hover paint did not settle`,
          );
          expect(getComputedStyle(button)[hovered.property], `${part} hover`).to.equal(hovered.value);
        }
        await sendMouse({ type: 'down' });
        await waitUntil(
          () => {
            const pressedStyle = getComputedStyle(button);
            return active.every(({ property, value }) => pressedStyle[property] === value);
          },
          `${part} active paint did not settle`,
        );
        const pressedStyle = getComputedStyle(button);
        for (const expectation of active) {
          expect(pressedStyle[expectation.property], `${part} active ${expectation.property}`).to.equal(
            expectation.value,
          );
        }
      } finally {
        await sendMouse({ type: 'up' });
        await resetMouse();
      }
    };

    await probe('run-button', { property: 'backgroundColor', value: 'rgb(31, 32, 33)' }, [
      { property: 'backgroundColor', value: 'rgb(34, 35, 36)' },
    ]);
    await probe('save-button', { property: 'backgroundColor', value: 'rgb(37, 38, 39)' }, [
      { property: 'backgroundColor', value: 'rgb(40, 41, 42)' },
    ]);
    await probe('saved-load-button', null, [{ property: 'backgroundColor', value: 'rgb(43, 44, 45)' }]);
    await probe('saved-delete-button', { property: 'color', value: 'rgb(46, 47, 48)' }, [
      { property: 'color', value: 'rgb(49, 50, 51)' },
      { property: 'backgroundColor', value: 'rgb(52, 53, 54)' },
    ]);
  });});
