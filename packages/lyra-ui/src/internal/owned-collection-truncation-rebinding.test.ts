import { expect, fixture, html } from '@open-wc/testing';
import { property } from 'lit/decorators.js';
import type { PropertyValues, TemplateResult } from 'lit';
import { LyraElement } from './lyra-element.js';
import { collectionSupport, collectionTruncationWarningKey, publicCollectionTruncation } from './collection-snapshot.js';
import { captureDevWarnings, expectDevWarning } from '../../test/expected-dev-warnings.js';
import { tag } from './prefix.js';

class LossRebindingDemo extends LyraElement {
  protected static override collectionSupport = collectionSupport;
  protected static override readonly ownedCollectionProperties = ['rows'];
  protected static override readonly identityCollectionProperties = ['rows'];
  protected static readonly ownedCollectionLimits = { rows: { entries: 2 } };
  @property({ attribute: false }) rows: readonly { label: string }[] = [];
  rowUpdates = 0;
  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('rows')) this.rowUpdates++;
  }
  override render(): TemplateResult { return html`<span>${this.rows[0]?.label}</span>`; }
}
class DeepLossRebindingDemo extends LyraElement {
  protected static override collectionSupport = collectionSupport;
  protected static override readonly ownedCollectionProperties = ['rows'];
  protected static readonly ownedCollectionLimits = { rows: { entries: 2 } };
  @property({ attribute: false }) rows: readonly { label: string }[] = [];
  rowUpdates = 0;
  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    if (changed.has('rows')) this.rowUpdates++;
  }
}
class AccessorLossRebindingDemo extends LyraElement {
  protected static readonly appendOrderedCollectionProperties = ['rows'];
  protected static override collectionSupport = collectionSupport;
  protected static override readonly ownedCollectionProperties = ['rows'];
  protected static override readonly identityCollectionProperties = ['rows'];
  protected static readonly ownedCollectionLimits = { rows: { entries: 2 } };
  private storedRows: { label: string }[] = [];
  @property({ attribute: false, hasChanged: () => true })
  get rows(): { label: string }[] { return this.storedRows; }
  set rows(value: readonly { label: string }[]) {
    const previous = this.storedRows;
    this.storedRows = [...value];
    this.requestUpdate('rows', previous);
  }
}
class ObjectPassThroughLossDemo extends LyraElement {
  protected static override collectionSupport = collectionSupport;
  protected static override readonly ownedCollectionProperties = ['rows'];
  protected static override readonly identityCollectionObjectProperties = ['rows'];
  protected static readonly ownedCollectionLimits = { rows: { entries: 2 } };
  @property({ attribute: false }) rows: unknown = [];
}
customElements.define(tag('object-pass-through-loss-demo'), ObjectPassThroughLossDemo);
expectDevWarning(collectionTruncationWarningKey(tag('object-pass-through-loss-demo'), 'rows'));
class ExplicitDeepLossRebindingDemo extends DeepLossRebindingDemo {
  @property({ attribute: false, hasChanged: () => true }) override rows: readonly { label: string }[] = [];
}
customElements.define(tag('explicit-deep-loss-rebinding-demo'), ExplicitDeepLossRebindingDemo);
expectDevWarning(collectionTruncationWarningKey(tag('explicit-deep-loss-rebinding-demo'), 'rows'));
class ExplicitIdentityLossRebindingDemo extends LossRebindingDemo {
  @property({ attribute: false, hasChanged: () => true }) override rows: readonly { label: string }[] = [];
}
customElements.define(tag('explicit-identity-loss-rebinding-demo'), ExplicitIdentityLossRebindingDemo);
expectDevWarning(collectionTruncationWarningKey(tag('explicit-identity-loss-rebinding-demo'), 'rows'));
customElements.define(tag('loss-rebinding-demo'), LossRebindingDemo);
customElements.define(tag('deep-loss-rebinding-demo'), DeepLossRebindingDemo);
customElements.define(tag('accessor-loss-rebinding-demo'), AccessorLossRebindingDemo);
for (const name of ['loss-rebinding-demo', 'deep-loss-rebinding-demo', 'accessor-loss-rebinding-demo']) {
  expectDevWarning(collectionTruncationWarningKey(tag(name), 'rows'));
}

it('ignores an exact owned identity snapshot and a same source, keeping the original loss until a new array arrives', async () => {
  const host = await fixture<LossRebindingDemo>(html`<lr-loss-rebinding-demo></lr-loss-rebinding-demo>`);
  const source = [{ label: 'before' }, { label: 'second' }, { label: 'omitted' }];
  host.rows = source; await host.updateComplete;
  const snapshot = host.rows;
  const updates = host.rowUpdates;
  source[0]!.label = 'after';
  host.rows = snapshot; host.rows = source; await host.updateComplete;
  expect(host.rows === snapshot).to.equal(true);
  expect(host.rowUpdates).to.equal(updates);
  expect(host.shadowRoot!.textContent?.trim()).to.equal('before');
  expect(publicCollectionTruncation(host, 'rows')).to.deep.equal({ source: 3, retained: 2, kept: 'oldest' });
  host.rows = [...host.rows]; await host.updateComplete;
  expect(host.rows === snapshot).to.equal(false);
  expect(host.rowUpdates).to.equal(updates + 1);
  expect(host.shadowRoot!.textContent?.trim()).to.equal('after');
  expect(publicCollectionTruncation(host, 'rows')).to.equal(undefined);
});

it('keeps original loss on an exact owned identity snapshot while a custom change detector refreshes live row content', async () => {
  const host = await fixture<ExplicitIdentityLossRebindingDemo>(html`<lr-explicit-identity-loss-rebinding-demo></lr-explicit-identity-loss-rebinding-demo>`);
  const source = [{ label: 'before' }, { label: 'second' }, { label: 'omitted' }];
  host.rows = source; await host.updateComplete;
  const snapshot = host.rows;
  const updates = host.rowUpdates;
  source[0]!.label = 'after';
  host.rows = snapshot; await host.updateComplete;
  expect(host.rows === snapshot).to.equal(false);
  expect(host.rowUpdates).to.equal(updates + 1);
  expect(host.shadowRoot!.textContent?.trim()).to.equal('after');
  expect(publicCollectionTruncation(host, 'rows')).to.deep.equal({ source: 3, retained: 2, kept: 'oldest' });
  host.rows = [...host.rows]; await host.updateComplete;
  expect(publicCollectionTruncation(host, 'rows')).to.equal(undefined);
});

it('recomputes provenance for a new array from the original mutable source and preserves deep-owned snapshot no-ops', async () => {
  const host = await fixture<LossRebindingDemo>(html`<lr-loss-rebinding-demo></lr-loss-rebinding-demo>`);
  const source = [{ label: 'first' }, { label: 'second' }, { label: 'third' }];
  host.rows = source; await host.updateComplete;
  source.pop(); source[0]!.label = 'current';
  host.rows = [...source]; await host.updateComplete;
  expect(publicCollectionTruncation(host, 'rows')).to.equal(undefined);
  expect(host.shadowRoot!.textContent?.trim()).to.equal('current');
  const deep = await fixture<DeepLossRebindingDemo>(html`<lr-deep-loss-rebinding-demo></lr-deep-loss-rebinding-demo>`);
  deep.rows = [...source, { label: 'third' }]; await deep.updateComplete;
  const snapshot = deep.rows; const updates = deep.rowUpdates;
  deep.rows = snapshot; await deep.updateComplete;
  expect(deep.rows === snapshot).to.equal(true);
  expect(deep.rowUpdates).to.equal(updates);
  expect(publicCollectionTruncation(deep, 'rows')).to.deep.equal({ source: 3, retained: 2, kept: 'oldest' });
});

it('combines original source provenance with newly limited accessor-backed snapshot admission', async () => {
  const host = await fixture<AccessorLossRebindingDemo>(html`<lr-accessor-loss-rebinding-demo></lr-accessor-loss-rebinding-demo>`);
  host.rows = Array.from({ length: 8 }, (_, index) => ({ label: String(index) }));
  await host.updateComplete;
  const snapshot = host.rows;
  snapshot.push({ label: 'new' });
  host.rows = snapshot; await host.updateComplete;
  expect(host.rows.length).to.equal(2);
  expect(publicCollectionTruncation(host, 'rows')).to.deep.equal({ source: 8, retained: 2, kept: 'newest' });
  host.rows.pop(); host.rows = host.rows; await host.updateComplete;
  expect(publicCollectionTruncation(host, 'rows')).to.deep.equal({ source: 8, retained: 1, kept: 'newest' });
});

it('excludes raw object-identity pass-through policy from snapshot provenance inheritance', async () => {
  const host = await fixture<ObjectPassThroughLossDemo>(html`<lr-object-pass-through-loss-demo></lr-object-pass-through-loss-demo>`);
  host.rows = ['first', 'second', 'third']; await host.updateComplete;
  expect(publicCollectionTruncation(host, 'rows')?.source).to.equal(3);
  host.rows = host.rows; await host.updateComplete;
  expect(publicCollectionTruncation(host, 'rows')).to.equal(undefined);
  const object = { mode: 'raw' };
  host.rows = object; await host.updateComplete;
  expect(host.rows === object).to.equal(true);
});

it('records no cut for a rejected hole when an explicit deep change detector refreshes an owned snapshot', async () => {
  const host = await fixture<ExplicitDeepLossRebindingDemo>(html`<lr-explicit-deep-loss-rebinding-demo></lr-explicit-deep-loss-rebinding-demo>`);
  let reads = 0;
  const source = [{ label: 'kept' }, { label: 'rejected' }];
  Object.defineProperty(source, 1, { get() { reads++; return { label: 'unsafe' }; } });
  const warnings = await captureDevWarnings(async () => { host.rows = source; await host.updateComplete; }, [
    collectionTruncationWarningKey(host.localName, 'rows'),
  ]);
  expect(warnings).to.have.length(1);
  expect(warnings[0]).to.include(`<${host.localName}>: 'rows' left out 1 of 2 entries`);
  expect(publicCollectionTruncation(host, 'rows')).to.equal(undefined);
  expect(host.rows.length).to.equal(2);
  expect(Object.hasOwn(host.rows, 1)).to.equal(false);
  host.rows = host.rows; await host.updateComplete;
  expect(publicCollectionTruncation(host, 'rows')).to.equal(undefined);
  expect(reads).to.equal(0);
});

it('reports the property\'s own entry ceiling in the truncation diagnostic', async () => {
  const host = document.createElement(tag('deep-loss-rebinding-demo')) as DeepLossRebindingDemo;
  const messages = await captureDevWarnings(() => {
    host.rows = [{ label: 'a' }, { label: 'b' }, { label: 'c' }];
  });
  expect(messages.length).to.equal(1);
  expect(messages[0]).to.include('kept 2 of 3 entries');
  expect(messages[0]).to.include('keeps at most 2 per array');
});
