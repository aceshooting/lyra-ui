import { LANGUAGE_TO_COUNTRY, languageToCountry } from '../src/lyra.js';
import type { LyraDropZone } from '../src/components/lr-drop-zone.js';

declare const zone: LyraDropZone;

zone.addEventListener('lr-files', event => {
  const host: LyraDropZone = event.currentTarget;
  // @ts-expect-error A file control inside the zone can be the source.
  const source: LyraDropZone = event.target;
  void [host, source, event.detail.files];
});

// @ts-expect-error A language without an entry has no country.
LANGUAGE_TO_COUNTRY['is'].toUpperCase();
LANGUAGE_TO_COUNTRY['is'] = 'is';
const country: string | undefined = languageToCountry('is');
void country;
