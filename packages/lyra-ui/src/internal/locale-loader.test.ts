import { expect } from '@open-wc/testing';
import { createLocaleLoader as createLoader } from '../locale-loader.js';

it('shares canonical in-flight and completed catalog loads without selecting the locale', async () => {
  let calls = 0;
  let settle!: () => void;
  const load = createLoader({ 'pt-BR': () => { calls++; return new Promise<void>((resolve) => { settle = resolve; }); } });
  const first = load('pt_br');
  const second = load('PT-BR');
  expect(first === second).to.equal(true);
  await Promise.resolve();
  expect(calls).to.equal(1);
  settle();
  await first;
  expect(load('pt-BR') === first).to.equal(true);
});

it('canonicalizes configured keys and shares one cache across explicit aliases', async () => {
  let calls = 0;
  const catalogs = { PT_br: () => { calls++; return Promise.resolve('loaded'); } };
  const aliases = { PT: 'pt_BR', 'en-AU': 'en' };
  const load = createLoader(catalogs, { aliases });
  const first = load('PT');
  catalogs.PT_br = () => Promise.reject(new Error('changed table'));
  aliases.PT = 'fr';
  expect(load('pt-BR') === first).to.equal(true);
  expect(load('en-AU') === load('EN')).to.equal(true);
  expect(await first).to.equal(undefined);
  expect(load('pt') === first).to.equal(true);
  expect(calls).to.equal(1);
});

it('rejects invalid configurations before any catalog loader runs', () => {
  const loader = () => { throw new Error('must not run'); };
  expect(() => createLoader({ fr: null as never })).to.throw(TypeError, 'must be a function');
  expect(() => createLoader({ fr: loader, FR: loader })).to.throw(RangeError);
  expect(() => createLoader({ fr: loader, de: loader }, { aliases: { FR: 'de' } })).to.throw(RangeError);
  expect(() => createLoader({ fr: loader, de: loader }, { aliases: { 'fr-CA': 'fr', fr_ca: 'de' } }))
    .to.throw(RangeError, 'conflicts with an existing catalog or alias');
  expect(() => createLoader({ 'pt-BR': loader }, { aliases: { pt: 'pt-PT' } })).to.throw(RangeError);
  expect(() => createLoader({ fr: loader }, { aliases: { en: 'fr' } })).to.throw(RangeError);
  expect(() => createLoader({ fr: loader }, { aliases: { '!': 'fr' } })).to.throw(RangeError);
});

it('allows equivalent alias spellings and exact self-aliases to share a catalog', async () => {
  let calls = 0;
  const load = createLoader({ fr: async () => { calls++; } }, {
    aliases: { FR: 'fr', 'fr-CA': 'fr', fr_ca: 'FR' },
  });
  const direct = load('fr');
  expect(load('FR_ca')).to.equal(direct);
  await direct;
  expect(calls).to.equal(1);
});

it('evicts synchronous callback failures and rejected promises so the loader is invoked again', async () => {
  let calls = 0;
  const load = createLoader({ fr: () => {
    calls++;
    if (calls === 1) throw new Error('sync failure');
    if (calls === 2) return Promise.reject(new Error('async failure'));
    return Promise.resolve();
  } }, { aliases: { 'fr-MC': 'fr' } });
  for (let index = 0; index < 2; index++) {
    let rejected = false;
    const loading = load('fr-MC');
    expect(load('FR') === loading).to.equal(true);
    await loading.catch(() => { rejected = true; });
    expect(rejected).to.equal(true);
  }
  await load('fr');
  expect(calls).to.equal(3);
});

it('handles only exact shipped canonical tags and treats English as an immediate no-op', async () => {
  let calls = 0;
  const unexpected = () => { calls++; return Promise.resolve(); };
  const load = createLoader({ fr: unexpected, en: unexpected });
  expect(load('EN') === load('en')).to.equal(true);
  await load('EN');
  for (const locale of ['fr-CA', 'en-GB', '__proto__', '', '!', null as never]) {
    let rejected = false;
    await load(locale).catch(() => { rejected = true; });
    expect(rejected, String(locale)).to.equal(true);
  }
  expect(calls).to.equal(0);
});
