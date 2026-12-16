import { expect } from '@open-wc/testing';
import { captureConsoleWarnings } from '../expected-dev-warnings.js';

/** Verifies that an optional-peer failure does not warn without Lit diagnostics. */
export async function assertOptionalPeerSilent(run: () => Promise<unknown>): Promise<void> {
  const calls = await captureConsoleWarnings(async () => {
    expect(await run()).to.equal(null);
  }, { diagnostics: false });
  expect(calls).to.have.length(0);
}
