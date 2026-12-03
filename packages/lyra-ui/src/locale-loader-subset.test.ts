import { expect } from '@open-wc/testing';
import {
  createLocaleLoader, getLyraLocale, getRegisteredLyraLocaleKeys, getRegisteredLyraLocales,
  type LyraLocaleLoader, type LyraLocaleLoaderOptions,
} from './localization.js';

it('imports only requested real catalogs from the offered inventory without changing the active locale', async () => {
  const options = { aliases: { pt: 'pt-BR' } } satisfies LyraLocaleLoaderOptions;
  const load: LyraLocaleLoader = createLocaleLoader({
    fr: () => import('./translations/fr.js'),
    'pt-BR': () => import('./translations/pt-BR.js'),
  }, options);

  const active = getLyraLocale();
  expect(getRegisteredLyraLocales()).to.deep.equal(['en']);
  await load('FR');
  expect(getRegisteredLyraLocales()).to.deep.equal(['en', 'fr']);
  expect(getRegisteredLyraLocaleKeys('fr')).to.include('mapLegend');
  const portuguese = load('pt');
  expect(portuguese === load('pt_br')).to.equal(true);
  await portuguese;
  expect(getRegisteredLyraLocales()).to.deep.equal(['en', 'fr', 'pt-BR']);
  expect(getRegisteredLyraLocaleKeys('pt-BR')).to.include('mapLegend');
  expect(getLyraLocale()).to.equal(active);
});
