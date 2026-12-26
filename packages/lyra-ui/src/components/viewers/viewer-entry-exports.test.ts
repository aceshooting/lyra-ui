import { expect } from '@open-wc/testing';
import * as root from '../../lyra.js';
import * as calendar from '../lr-calendar-viewer.js';
import * as docx from '../lr-docx-viewer.js';
import * as email from '../lr-email-viewer.js';
import * as spreadsheet from '../lr-spreadsheet-viewer.js';

const PEER_LOADER = /^(?:load|get|clear)\w*(?:Docx|Mammoth|Email|Ical|SheetJs)/u;

for (const [entry, module] of Object.entries({ root, calendar, docx, email, spreadsheet })) {
  it(`publishes no optional-peer loader function from the ${entry} entry`, () => {
    expect(Object.keys(module).filter(name => PEER_LOADER.test(name)).join(',')).to.equal('');
  });
}

it('names the two locale name functions differently', () => {
  expect('localeNativeName' in root).to.equal(false);
  expect(root.languageNativeName('fr')).to.equal('français');
});
