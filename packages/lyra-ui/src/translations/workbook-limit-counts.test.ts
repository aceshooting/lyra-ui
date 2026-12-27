import { expect } from '@open-wc/testing';
import { resolveLyraString } from '../internal/localization-runtime.js';
import './ha/xlsx-editor.js';
import './ln/xlsx-editor.js';

// The limits are plain numbers in one message, so the words beside them cannot follow a plural
// category. In these languages the noun differs for one, and a count label is right for every number.
const messages: Record<string, (cells: number, rows: number) => string> = {
  ha: (cells, rows) => `Littafin aiki ya yi girma da yawa. Iyakokin su ne 5 MB, yawan sel: ${cells}, yawan layuka a kowace takarda: ${rows}.`,
  ln: (cells, rows) => `Buku ya mosala ezali monene mingi. Ndelo ezali 5 MB, motango ya bakazi: ${cells}, motango ya milɔngɔ na lokasa moko: ${rows}.`,
};

for (const [locale, message] of Object.entries(messages)) {
  for (const [cells, rows] of [[1, 1], [1, 2], [2, 1]] as const) {
    it(`states the workbook limits as counts in ${locale} for cells ${cells} and rows ${rows}`, () => {
      const host = document.createElement('div');
      host.lang = locale;
      expect(resolveLyraString(host, 'xlsxEditorErrorTooLarge', undefined, undefined, { size: '5 MB', cells, rows })).to.equal(message(cells, rows));
    });
  }
}
