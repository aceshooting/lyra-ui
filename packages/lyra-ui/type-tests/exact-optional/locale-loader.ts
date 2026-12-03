import { createLocaleLoader, loadLyraLocale, type LyraLocaleLoader, type LyraLocaleLoaderOptions } from '../../src/locale-loader.js';
import { createLocaleLoader as createSelectedLoader } from '../../src/localization.js';

const options: LyraLocaleLoaderOptions = { aliases: undefined };
const selected: LyraLocaleLoader = createLocaleLoader({ fr: async () => ({}) }, options);
const promised: Promise<void> = selected('fr');
const allLocales: LyraLocaleLoader = loadLyraLocale;
const sameFactory: typeof createLocaleLoader = createSelectedLoader;
void promised;
void allLocales;
void sameFactory;

// @ts-expect-error Catalog entries are lazy functions.
createLocaleLoader({ fr: Promise.resolve() });
// @ts-expect-error An alias destination is a locale tag.
createLocaleLoader({}, { aliases: { pt: true } });
