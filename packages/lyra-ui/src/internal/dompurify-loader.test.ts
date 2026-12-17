import { expect } from '@open-wc/testing';
import { assertOptionalPeerSilent } from '../../test/contracts/optional-peer-loader.js';
import { expectDevWarning } from '../../test/expected-dev-warnings.js';
import { clearDompurifyCache, loadDompurify } from './dompurify-loader.js';

describe('loadDompurify', () => {
  afterEach(() => clearDompurifyCache());

  it('loads and caches the real sanitizer, shared across every caller', async () => {
    const first = await loadDompurify();
    expect(first !== null).to.equal(true);
    expect(String(first!.sanitize('<img src=x onerror=alert(1)>'))).to.not.contain('onerror');
    expect((await loadDompurify()) === first).to.equal(true);
  });

  it('accepts an injected importer in either module shape and rejects a non-sanitizer', async () => {
    const fake = { sanitize: (input: string) => input };
    expect((await loadDompurify(() => Promise.resolve({ default: fake }))) === fake).to.equal(true);
    expect((await loadDompurify(() => Promise.resolve(fake))) === fake).to.equal(true);
    expectDevWarning('lyra-dompurify-unavailable');
    expect((await loadDompurify(() => Promise.resolve({ default: { sanitize: true } }))) === null).to.equal(true);
    expect((await loadDompurify(() => Promise.resolve({}))) === null).to.equal(true);
  });

  it('falls back to the module namespace when .default exists but is not a usable sanitizer', async () => {
    const bareApi = { sanitize: (input: string) => input, default: {} };
    expect((await loadDompurify(() => Promise.resolve(bareApi))) === bareApi).to.equal(true);
  });

  it('strips scripts and event handlers from SVG markup while keeping its shapes', async () => {
    const clean = String((await loadDompurify())!.sanitize('<svg onload="alert(1)"><circle r="10"/><script>alert(1)</script></svg>'));
    expect(clean).to.include('<circle');
    expect(clean).not.to.include('onload');
    expect(clean).not.to.include('<script');
  });

  it('loads an injected importer uncached and leaves the shared cache untouched', async () => {
    const shared = await loadDompurify();
    const fake = { sanitize: () => '' };
    const other = { sanitize: () => '' };
    expect((await loadDompurify(() => Promise.resolve(fake))) === fake).to.equal(true);
    expect((await loadDompurify(() => Promise.resolve(other))) === other).to.equal(true);
    expect((await loadDompurify()) === shared).to.equal(true);
  });

  it('returns null with one fixed dev diagnostic that never includes importer failures', async () => {
    const originalWarn = console.warn;
    const runtime = globalThis as typeof globalThis & { litIssuedWarnings?: Set<string> };
    const originalIssuedWarnings = runtime.litIssuedWarnings;
    const calls: unknown[][] = [];
    console.warn = (...args: unknown[]) => calls.push(args);
    runtime.litIssuedWarnings = new Set();
    try {
      expect(await loadDompurify(() => Promise.reject(new Error('dompurify boom; account-99')))).to.equal(null);
      expect(await loadDompurify(() => Promise.reject(new Error('second failure')))).to.equal(null);
      expect(calls).to.have.length(1);
      expect(calls.flat().map(String).join(' ')).to.equal('A lyra-ui component could not load its optional dompurify peer.');
    } finally {
      console.warn = originalWarn;
      if (originalIssuedWarnings === undefined) delete runtime.litIssuedWarnings;
      else runtime.litIssuedWarnings = originalIssuedWarnings;
    }
  });

  it('stays silent when Lit development diagnostics are unavailable', async () => {
    await assertOptionalPeerSilent(() => loadDompurify(() => Promise.reject(new Error('production secret'))));
  });
});
