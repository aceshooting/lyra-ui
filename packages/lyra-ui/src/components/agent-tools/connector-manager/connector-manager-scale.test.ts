import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-connector-manager.js';
import type { AgentConnector, LyraConnectorManager } from './connector-manager.class.js';
import { recordScaleMeasurement } from '../../../../test/scale-budgets.js';

it('mounts at most 100 of 1,000 connectors and reuses their projection across unrelated updates', async () => {
  const connectors: AgentConnector[] = Array.from({ length: 1000 }, (_, index) => ({
    id: `connector-${index}`, name: `Connector ${index}`, kind: 'mcp', status: 'disconnected',
  }));
  const el = await fixture<LyraConnectorManager>(html`<lr-connector-manager .connectors=${connectors}></lr-connector-manager>`);
  const model = el as unknown as { readonly normalizedConnectors: readonly AgentConnector[] };
  const projection = model.normalizedConnectors;
  el.label = 'Integrations';
  await el.updateComplete;
  const mountedRows = el.shadowRoot!.querySelectorAll('[part="connector"]').length;
  const reprojections = model.normalizedConnectors === projection ? 0 : 1;
  expect(mountedRows).to.equal(100);
  expect(reprojections).to.equal(0);
  recordScaleMeasurement('lr-connector-manager', 'n=1000 connectors', { mountedRows, reprojections });
});
