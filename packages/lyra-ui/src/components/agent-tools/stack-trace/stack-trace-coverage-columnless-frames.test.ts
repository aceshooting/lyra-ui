import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-stack-trace.js';
import type { LyraStackTrace } from '../../lr-stack-trace.js';

const frameText = async (trace: string): Promise<string> => {
  const el = await fixture<LyraStackTrace>(html`<lr-stack-trace .trace=${trace}></lr-stack-trace>`);
  return el.shadowRoot!.textContent ?? '';
};

describe('<lr-stack-trace> frame locations', () => {
  it('prints file:line for a Python frame without a column and file:line:column for a JavaScript frame', async () => {
    const python = await frameText([
      'Traceback (most recent call last):',
      '  File "/srv/app/main.py", line 3, in <module>',
      '    main()',
      'ValueError: boom',
    ].join('\n'));
    expect(python).to.contain('main.py:3');
    expect(python).to.not.contain('main.py:3:');

    const javascript = await frameText(['Error: boom', '    at handler (/srv/app/handler.js:12:7)'].join('\n'));
    expect(javascript).to.contain('handler.js:12:7');
  });
});
