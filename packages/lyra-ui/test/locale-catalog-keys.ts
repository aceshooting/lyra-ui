import { expect } from '@open-wc/testing';
import { getRegisteredLyraLocaleKeys, LYRA_DEFAULT_STRINGS } from '../src/localization.js';

/** Compare full catalogs with the core defaults and the independently loaded companion-only families. */
export async function completeLocaleKeys(): Promise<string[]> {
  await import('../src/translations/it/docx-editor.js');
  await import('../src/translations/it/live-chat.js');
  await import('../src/translations/it/xlsx-editor.js');
  const familyKeys = getRegisteredLyraLocaleKeys('it');
  expect(familyKeys.filter(key => key.startsWith('docxEditor'))).to.have.length(277);
  expect(familyKeys.filter(key => key.startsWith('live'))).to.have.length(100);
  expect(familyKeys.filter(key => key.startsWith('xlsxEditor'))).to.have.length(50);
  expect(familyKeys).to.have.length(277 + 100 + 50);
  expect(familyKeys.every(key => !Object.hasOwn(LYRA_DEFAULT_STRINGS, key))).to.equal(true);
  return [...Object.keys(LYRA_DEFAULT_STRINGS), ...familyKeys].sort();
}
