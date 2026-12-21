import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';

import { fixture, expect, html, oneEvent } from '@open-wc/testing';
import '../../lr-graph-query-builder.js';
import type { LyraGraphQueryBuilder, GraphQuerySavedItem } from '../../lr-graph-query-builder.js';
import { query } from '../../../../test/graph-query-builder-fixtures.js';

expectLocaleFallback('ar', ['fieldRequired', 'graphQueryBuilderLabel', 'graphQueryDirectionLabel', 'graphQueryEndLabel', 'graphQueryMaxHopsLabel', 'graphQueryMinHopsLabel', 'graphQueryNodeTypeLabel', 'graphQueryRelationshipTypeLabel', 'graphQueryRun', 'graphQuerySaveButton', 'graphQuerySaveNameLabel', 'graphQuerySavedQueriesLabel', 'graphQueryStartLabel', 'neighborDirectionBoth', 'neighborDirectionIn', 'neighborDirectionOut', 'noData', 'notInCatalog', 'select']);

describe('lr-graph-query-builder', () => {

  it('does not emit lr-query-run when invalid, and reveals the start-entity error', async () => {
    const el = (await fixture(html`<lr-graph-query-builder></lr-graph-query-builder>`)) as LyraGraphQueryBuilder;
    await el.updateComplete;
    const run = el.shadowRoot!.querySelector('[part="run-button"]') as HTMLElement;
    let fired = false;
    el.addEventListener('lr-query-run', () => (fired = true));
    run.click();
    await el.updateComplete;
    expect(fired).to.be.false;
    const startInput = el.shadowRoot!.querySelector('[part="start-input"]') as HTMLElement & { errorText: string };
    expect(startInput.errorText).to.equal('This field is required.');
  });

  it('emits lr-query-run with the current query once valid', async () => {
    const el = (await fixture(
      html`<lr-graph-query-builder .value=${query({ startId: 'node-1' })}></lr-graph-query-builder>`
    )) as LyraGraphQueryBuilder;
    await el.updateComplete;
    const run = el.shadowRoot!.querySelector('[part="run-button"]') as HTMLElement;
    setTimeout(() => run.click());
    const ev = await oneEvent(el, 'lr-query-run');
    expect(ev.detail.query.startId).to.equal('node-1');
    expect(Object.isFrozen(ev.detail)).to.equal(true);
    expect(Object.isFrozen(ev.detail.query)).to.equal(true);
    expect(Object.isFrozen(ev.detail.query.relationshipTypes)).to.equal(true);
  });

  it('emits one cancelable before phase followed by one noncancelable accepted event for every query action', async () => {
    const saved: GraphQuerySavedItem[] = [
      { id: 'saved-1', name: 'Saved traversal', query: query({ startId: 'saved-node' }) },
    ];
    const el = (await fixture(html`
      <lr-graph-query-builder
        .value=${query({ startId: 'current-node' })}
        .savedQueries=${saved}
      ></lr-graph-query-builder>
    `)) as LyraGraphQueryBuilder;
    await el.updateComplete;

    const order: string[] = [];
    const events: Event[] = [];
    const names = [
      'lr-query-run-request',
      'lr-query-run',
      'lr-query-save-request',
      'lr-query-save',
      'lr-query-load-request',
      'lr-query-load',
      'lr-query-delete-request',
      'lr-query-delete',
    ] as const;
    for (const name of names) {
      el.addEventListener(name, (event) => {
        order.push(name);
        events.push(event);
      });
    }

    (el.shadowRoot!.querySelector('[part="run-button"]') as HTMLButtonElement).click();
    const nameInput = el.shadowRoot!.querySelector('[part="save-name-input"]') as HTMLElement;
    nameInput.dispatchEvent(new CustomEvent('lr-input', { detail: { value: 'Snapshot' } }));
    await el.updateComplete;
    (el.shadowRoot!.querySelector('[part="save-button"]') as HTMLButtonElement).click();
    (el.shadowRoot!.querySelector('[part="saved-load-button"]') as HTMLButtonElement).click();
    (el.shadowRoot!.querySelector('[part="saved-delete-button"]') as HTMLButtonElement).click();

    expect(order).to.deep.equal(names);
    expect(events.filter((event) => event.cancelable)).to.have.length(4);
    expect(events.filter((event) => !event.cancelable)).to.have.length(4);
    expect(events.every((event) => Object.isFrozen((event as CustomEvent).detail))).to.equal(true);
    for (let index = 0; index < events.length; index += 2) {
      expect(
        (events[index] as CustomEvent).detail === (events[index + 1] as CustomEvent).detail,
        names[index]
      ).to.equal(false);
      const before = (events[index] as CustomEvent).detail;
      const accepted = (events[index + 1] as CustomEvent).detail;
      if ("query" in before) {
        expect(
          before.query === accepted.query,
          `${names[index]} nested query`
        ).to.equal(false);
        expect(Object.isFrozen(before.query)).to.equal(true);
        expect(Object.isFrozen(accepted.query)).to.equal(true);
      }
  }
  });

  for (const action of ['run', 'save'] as const) {
    it(`posts the proposed ${action} query after a listener replaces the value`, async () => {
      const el = await fixture<LyraGraphQueryBuilder>(html`<lr-graph-query-builder .value=${query({ startId: 'old' })}></lr-graph-query-builder>`);
      if (action === 'save') {
        el.shadowRoot!.querySelector('[part="save-name-input"]')!.dispatchEvent(
          new CustomEvent('lr-input', { detail: { value: 'Saved' } }),
        );
        await el.updateComplete;
      }
      el.addEventListener(`lr-query-${action}-request`, () => { el.value = query({ startId: 'new' }); });
      const accepted: string[] = [];
      el.addEventListener(`lr-query-${action}`, event => accepted.push(event.detail.query.startId));
      el.shadowRoot!.querySelector<HTMLElement>(`[part="${action}-button"]`)!.click();
      expect(accepted).to.deep.equal(['old']);
      expect(el.value.startId).to.equal('new');
    });
  }

  it('lets every canonical query request veto its action without an accepted event or local mutation', async () => {
    const saved: GraphQuerySavedItem[] = [
      { id: 'saved-1', name: 'Saved traversal', query: query({ startId: 'saved-node' }) },
    ];
    const el = (await fixture(html`
      <lr-graph-query-builder
        .value=${query({ startId: 'current-node' })}
        .savedQueries=${saved}
      ></lr-graph-query-builder>
    `)) as LyraGraphQueryBuilder;
    await el.updateComplete;

    const accepted = new Map<string, number>();
    for (const action of ['run', 'save', 'load', 'delete'] as const) {
      el.addEventListener(`lr-query-${action}-request`, (event) => event.preventDefault());
      el.addEventListener(`lr-query-${action}`, () => accepted.set(action, (accepted.get(action) ?? 0) + 1));
    }

    (el.shadowRoot!.querySelector('[part="run-button"]') as HTMLButtonElement).click();
    const nameInput = el.shadowRoot!.querySelector('[part="save-name-input"]') as HTMLElement & { value: string };
    nameInput.dispatchEvent(new CustomEvent('lr-input', { detail: { value: 'Needs approval' } }));
    await el.updateComplete;
    (el.shadowRoot!.querySelector('[part="save-button"]') as HTMLButtonElement).click();
    (el.shadowRoot!.querySelector('[part="saved-load-button"]') as HTMLButtonElement).click();
    (el.shadowRoot!.querySelector('[part="saved-delete-button"]') as HTMLButtonElement).click();
    await el.updateComplete;

    expect([...accepted.values()].reduce((sum, count) => sum + count, 0)).to.equal(0);
    expect(el.value.startId).to.equal('current-node');
    expect(nameInput.value).to.equal('Needs approval');
    expect(el.savedQueries.map((item) => item.id)).to.deep.equal(['saved-1']);
  });

  it('fires only canonical query requests for every action', async () => {
    const saved: GraphQuerySavedItem[] = [
      { id: 'saved-1', name: 'Saved traversal', query: query({ startId: 'saved-node' }) },
    ];
    const el = (await fixture(html`
      <lr-graph-query-builder
        .value=${query({ startId: 'current-node' })}
        .savedQueries=${saved}
      ></lr-graph-query-builder>
    `)) as LyraGraphQueryBuilder;
    await el.updateComplete;

    const requests = new Map<string, CustomEvent[]>();
    const removedAliasEvents = new Map<string, number>();
    for (const action of ['run', 'save', 'load', 'delete'] as const) {
      requests.set(action, []);
      removedAliasEvents.set(action, 0);
      el.addEventListener(`lr-query-${action}-request`, (event) =>
        requests.get(action)!.push(event as CustomEvent),
      );
      el.addEventListener(`lr-before-query-${action}`, () =>
        removedAliasEvents.set(action, removedAliasEvents.get(action)! + 1),
      );
    }

    (el.shadowRoot!.querySelector('[part="run-button"]') as HTMLButtonElement).click();
    const nameInput = el.shadowRoot!.querySelector('[part="save-name-input"]') as HTMLElement;
    nameInput.dispatchEvent(new CustomEvent('lr-input', { detail: { value: 'Snapshot' } }));
    await el.updateComplete;
    (el.shadowRoot!.querySelector('[part="save-button"]') as HTMLButtonElement).click();
    (el.shadowRoot!.querySelector('[part="saved-load-button"]') as HTMLButtonElement).click();
    (el.shadowRoot!.querySelector('[part="saved-delete-button"]') as HTMLButtonElement).click();

    for (const action of ['run', 'save', 'load', 'delete'] as const) {
      expect(requests.get(action)!.length, action).to.equal(1);
      expect(removedAliasEvents.get(action), action).to.equal(0);
      expect(requests.get(action)![0]!.cancelable, action).to.equal(true);
    }
  });

  it('lets every canonical -request phase veto its action without an accepted event or local mutation', async () => {
    const saved: GraphQuerySavedItem[] = [
      { id: 'saved-1', name: 'Saved traversal', query: query({ startId: 'saved-node' }) },
    ];
    const el = (await fixture(html`
      <lr-graph-query-builder
        .value=${query({ startId: 'current-node' })}
        .savedQueries=${saved}
      ></lr-graph-query-builder>
    `)) as LyraGraphQueryBuilder;
    await el.updateComplete;

    const accepted = new Map<string, number>();
    for (const action of ['run', 'save', 'load', 'delete'] as const) {
      el.addEventListener(`lr-query-${action}-request`, (event) => event.preventDefault());
      el.addEventListener(`lr-query-${action}`, () => accepted.set(action, (accepted.get(action) ?? 0) + 1));
    }

    (el.shadowRoot!.querySelector('[part="run-button"]') as HTMLButtonElement).click();
    const nameInput = el.shadowRoot!.querySelector('[part="save-name-input"]') as HTMLElement & { value: string };
    nameInput.dispatchEvent(new CustomEvent('lr-input', { detail: { value: 'Needs approval' } }));
    await el.updateComplete;
    (el.shadowRoot!.querySelector('[part="save-button"]') as HTMLButtonElement).click();
    (el.shadowRoot!.querySelector('[part="saved-load-button"]') as HTMLButtonElement).click();
    (el.shadowRoot!.querySelector('[part="saved-delete-button"]') as HTMLButtonElement).click();
    await el.updateComplete;

    expect([...accepted.values()].reduce((sum, count) => sum + count, 0)).to.equal(0);
    expect(el.value.startId).to.equal('current-node');
    expect(nameInput.value).to.equal('Needs approval');
    expect(el.savedQueries.map((item) => item.id)).to.deep.equal(['saved-1']);
  });

  it('disables the save button until a name is entered, then emits lr-query-save and clears the name field', async () => {
    const el = (await fixture(
      html`<lr-graph-query-builder .value=${query({ startId: 'node-1' })}></lr-graph-query-builder>`
    )) as LyraGraphQueryBuilder;
    await el.updateComplete;
    const saveButton = el.shadowRoot!.querySelector('[part="save-button"]') as HTMLButtonElement;
    expect(saveButton.disabled).to.be.true;

    const nameInput = el.shadowRoot!.querySelector('[part="save-name-input"]') as HTMLElement;
    nameInput.dispatchEvent(new CustomEvent('lr-input', { detail: { value: 'My saved search' } }));
    await el.updateComplete;
    expect(saveButton.disabled).to.be.false;

    setTimeout(() => saveButton.click());
    const ev = await oneEvent(el, 'lr-query-save');
    expect(ev.cancelable).to.equal(false);
    expect(ev.detail.name).to.equal('My saved search');
    expect(ev.detail.query.startId).to.equal('node-1');
    await el.updateComplete;
    expect(
      (el.shadowRoot!.querySelector('[part="save-name-input"]') as HTMLElement & { value: string }).value
    ).to.equal('');
  });

  it('keeps the save-name draft when the cancelable save request is vetoed', async () => {
    const el = (await fixture(
      html`<lr-graph-query-builder .value=${query({ startId: 'node-1' })}></lr-graph-query-builder>`
    )) as LyraGraphQueryBuilder;
    const nameInput = el.shadowRoot!.querySelector('[part="save-name-input"]') as HTMLElement & { value: string };
    nameInput.dispatchEvent(new CustomEvent('lr-input', { detail: { value: 'Needs approval' } }));
    await el.updateComplete;
    el.addEventListener('lr-query-save-request', (event) => event.preventDefault());
    const requested = oneEvent(el, 'lr-query-save-request');

    (el.shadowRoot!.querySelector('[part="save-button"]') as HTMLButtonElement).click();
    const event = await requested;
    await el.updateComplete;
    expect(event.defaultPrevented).to.equal(true);
    expect((el.shadowRoot!.querySelector('[part="save-name-input"]') as HTMLElement & { value: string }).value)
      .to.equal('Needs approval');
  });

  it('renders saved queries and loads one on click, replacing the current value', async () => {
    const saved: GraphQuerySavedItem[] = [
      {
        id: 's1',
        name: 'Coworkers',
        query: query({ startId: 'node-9', relationshipTypes: ['works_for'] }),
      },
    ];
    const el = (await fixture(
      html`<lr-graph-query-builder .savedQueries=${saved}></lr-graph-query-builder>`
    )) as LyraGraphQueryBuilder;
    await el.updateComplete;
    const loadButton = el.shadowRoot!.querySelector('[part="saved-load-button"]') as HTMLElement;
    expect(loadButton.textContent!.trim()).to.equal('Coworkers');
    setTimeout(() => loadButton.click());
    const ev = await oneEvent(el, 'lr-query-load');
    expect(ev.detail.queryId).to.equal('s1');
    expect(el.value.startId).to.equal('node-9');
    expect(el.value.relationshipTypes).to.deep.equal(['works_for']);
  });

  it('gives each saved-query load button an action-specific accessible name', async () => {
    const saved: GraphQuerySavedItem[] = [{ id: 's1', name: 'Coworkers', query: query() }];
    const el = (await fixture(
      html`<lr-graph-query-builder
        .savedQueries=${saved}
        .strings=${{ graphQueryLoadWithContext: 'Open query {name}' }}
      ></lr-graph-query-builder>`
    )) as LyraGraphQueryBuilder;
    const loadButton = el.shadowRoot!.querySelector('[part="saved-load-button"]') as HTMLButtonElement;
    expect(loadButton.getAttribute('aria-label')).to.equal('Open query Coworkers');
  });

  it('emits lr-query-delete without mutating savedQueries itself', async () => {
    const saved: GraphQuerySavedItem[] = [{ id: 's1', name: 'Coworkers', query: query() }];
    const el = (await fixture(
      html`<lr-graph-query-builder .savedQueries=${saved}></lr-graph-query-builder>`
    )) as LyraGraphQueryBuilder;
    await el.updateComplete;
    const deleteButton = el.shadowRoot!.querySelector('[part="saved-delete-button"]') as HTMLElement;
    setTimeout(() => deleteButton.click());
    const ev = await oneEvent(el, 'lr-query-delete');
    expect(ev.detail.queryId).to.equal('s1');
    expect(el.savedQueries).to.not.equal(saved);
    expect(el.savedQueries).to.deep.equal(saved);
    expect(el.savedQueries.length).to.equal(1);
  });

  it('moves focus to the stable save input when controlled deletion removes the sole saved query', async () => {
    const saved: GraphQuerySavedItem[] = [{ id: 's1', name: 'Coworkers', query: query() }];
    const el = (await fixture(
      html`<lr-graph-query-builder .savedQueries=${saved}></lr-graph-query-builder>`
    )) as LyraGraphQueryBuilder;
    el.addEventListener('lr-query-delete', (event) => {
      el.savedQueries = el.savedQueries.filter((item) => item.id !== event.detail.queryId);
    });
    const deleteButton = el.shadowRoot!.querySelector<HTMLElement>('[part="saved-delete-button"]')!;
    deleteButton.focus();
    deleteButton.click();
    await el.updateComplete;

    expect(el.savedQueries).to.have.lengthOf(0);
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('save-name-input');
  });

  it('moves controlled saved-query deletion focus to the adjacent delete action', async () => {
    const saved: GraphQuerySavedItem[] = [
      { id: 's1', name: 'First', query: query() },
      { id: 's2', name: 'Second', query: query() },
      { id: 's3', name: 'Third', query: query() },
    ];
    const el = (await fixture(
      html`<lr-graph-query-builder .savedQueries=${saved}></lr-graph-query-builder>`
    )) as LyraGraphQueryBuilder;
    el.addEventListener('lr-query-delete', (event) => {
      el.savedQueries = el.savedQueries.filter((item) => item.id !== event.detail.queryId);
    });
    const deleteButtons = el.shadowRoot!.querySelectorAll<HTMLElement>('[part="saved-delete-button"]');
    deleteButtons[1]!.focus();
    deleteButtons[1]!.click();
    await el.updateComplete;

    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('saved-delete-button');
    expect(
      (el.shadowRoot!.activeElement as HTMLElement | null)?.closest('[data-query-id]')?.getAttribute('data-query-id')
    ).to.equal('s3');
  });

  it('does not steal external focus when an unfocused saved query is removed', async () => {
    const wrapper = await fixture(html`
      <div>
        <button id="outside-query-builder">Outside</button>
        <lr-graph-query-builder .savedQueries=${[{ id: 's1', name: 'Only', query: query() }]}></lr-graph-query-builder>
      </div>
    `);
    const el = wrapper.querySelector('lr-graph-query-builder') as LyraGraphQueryBuilder;
    wrapper.querySelector<HTMLElement>('#outside-query-builder')!.focus();
    el.savedQueries = [];
    await el.updateComplete;

    expect(el.ownerDocument.activeElement?.id).to.equal('outside-query-builder');
  });});

it('preserves a replacement draft and leaves the live query intact when a saved load becomes stale', async () => {
  const builder = await fixture<LyraGraphQueryBuilder>(html`
    <lr-graph-query-builder
      .value=${query({ startId: 'original' })}
      .savedQueries=${[{ id: 'previous', name: 'Previous', query: query({ startId: 'saved' }) }]}
    ></lr-graph-query-builder>`);
  const root = builder.shadowRoot!;
  const name = root.querySelector('[part="save-name-input"]') as HTMLElement & { value: string };
  name.dispatchEvent(new CustomEvent('lr-input', { detail: { value: 'Save draft' } }));
  await builder.updateComplete;

  const savedNames: string[] = [];
  builder.addEventListener('lr-query-save', event => savedNames.push(event.detail.name));
  builder.addEventListener('lr-query-save-request', () => {
    name.dispatchEvent(new CustomEvent('lr-input', { detail: { value: 'Replacement draft' } }));
  }, { once: true });
  root.querySelector<HTMLButtonElement>('[part="save-button"]')!.click();
  await builder.updateComplete;
  expect(savedNames).to.deep.equal(['Save draft']);
  expect(name.value).to.equal('Replacement draft');

  let loads = 0;
  builder.addEventListener('lr-query-load', () => { loads += 1; });
  builder.addEventListener('lr-query-load-request', () => { builder.savedQueries = []; }, { once: true });
  root.querySelector<HTMLButtonElement>('[part="saved-load-button"]')!.click();
  expect(builder.value.startId).to.equal('original');
  expect(loads).to.equal(0);
});
