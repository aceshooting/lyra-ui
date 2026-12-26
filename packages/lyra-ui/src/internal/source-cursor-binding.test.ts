import { expect } from '@open-wc/testing';
import type { ReactiveController, ReactiveControllerHost } from 'lit';
import type { LyraCursorSource } from '../data-sources.js';
import { SourceCursorController, type SourceCursorBinding } from '../components/data/document-library/source-cursor-controller.js';

type Row = { readonly text: string };
type Query = { readonly search: string };

function setup(textUnits = 1) {
  const host = Object.assign(document.createElement('div'), {
    addController: (_controller: ReactiveController) => {}, removeController: () => {},
    requestUpdate: () => {}, updateComplete: Promise.resolve(true),
  }) satisfies HTMLElement & ReactiveControllerHost;
  document.body.append(host);
  const control = new SourceCursorController<Row, Query>(host, {
    normalizeRecord: (_key, value) => ({ value: value as Row, textUnits }), onChange: () => {},
  });
  return { host, control };
}
const source = (nextCursor: string | null = null): LyraCursorSource<Row, Query> => ({
  revision: 1, scope: 'scope', query: async (request) => ({ rows: [{ key: request.cursor ?? 'first', value: { text: 'a' } }], nextCursor }),
});
const binding = (overrides: object = {}): SourceCursorBinding<Row, Query> =>
  ({ source: source(), revision: 1, scope: 'scope', epoch: 0, locale: 'en', ...overrides }) as SourceCursorBinding<Row, Query>;

describe('source cursor bindings', () => {
  it('fails closed on a malformed binding and recovers with a valid one', async () => {
    const { host, control } = setup();
    try {
      for (const bad of [{ source: null }, { source: 'text' }, { locale: 7 }, { epoch: -1 }, { epoch: 0.5 }, { scope: '' },
        { revision: 'r'.repeat(8_193) }, { source: { ...source(), query: 'nope' } }]) {
        control.bind(binding(bad));
        expect(control.state.navigation.status, JSON.stringify(Object.keys(bad))).to.equal('error');
        expect(await control.request({ search: '' }, 1)).to.equal(false);
      }
      control.bind(binding());
      expect(await control.request({ search: '' }, 1)).to.equal(true);
      expect(control.state.rows.length).to.equal(1);
      expect(await control.request({ search: '' }, 0)).to.equal(false);
      expect(control.state.navigation.status).to.equal('error');
    } finally { host.remove(); }
  });

  it('refuses a page whose record size is not a bounded count', async () => {
    for (const units of [Number.NaN, -1, 65_537]) {
      const { host, control } = setup(units);
      try {
        control.bind(binding());
        expect(await control.request({ search: '' }, 1), String(units)).to.equal(false);
        expect(control.state.navigation.status).to.equal('error');
        expect(control.state.rows.length).to.equal(0);
      } finally { host.remove(); }
    }
  });

  it('does nothing for navigation without a page, and nothing once the host is gone', async () => {
    const { host, control } = setup();
    control.bind(binding({ source: source('next') }));
    expect(await control.next()).to.equal(false);
    expect(await control.previous()).to.equal(false);
    expect(await control.retry()).to.equal(false);
    expect(await control.request({ search: '' }, 1)).to.equal(true);
    host.remove();
    expect(await control.next()).to.equal(false);
    expect(await control.request({ search: '' }, 1)).to.equal(false);
  });
});
