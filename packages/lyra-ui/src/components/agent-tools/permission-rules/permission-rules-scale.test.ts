import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-permission-rules.js';
import type { LyraPermissionRules, PermissionRule } from './permission-rules.class.js';
import { recordScaleMeasurement } from '../../../../test/scale-budgets.js';

it('mounts at most 100 of 1,000 rules with one decision select each', async () => {
  const rules: PermissionRule[] = Array.from({ length: 1000 }, (_, index) => ({
    id: `rule-${index}`, label: `Rule ${index}`, scope: `scope:${index}`, decision: 'ask',
  }));
  const el = await fixture<LyraPermissionRules>(html`<lr-permission-rules .rules=${rules}></lr-permission-rules>`);
  const mountedRows = el.shadowRoot!.querySelectorAll('[part="rule"]').length;
  const selects = el.shadowRoot!.querySelectorAll('select[part="decision"]').length;
  expect(mountedRows).to.equal(100);
  expect(selects).to.equal(100);
  recordScaleMeasurement('lr-permission-rules', 'n=1000 rules', { mountedRows, selects });
});
