import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-export-button.js';

describe('export ownership across row resolution', () => {
  for (const stage of ['provider', 'serialization'] as const) {
    it(`abandons a download when its owner changes during ${stage}`, async () => {
      const host = await fixture<HTMLElement>(html`<div><lr-export-button></lr-export-button></div>`);
      const button = host.querySelector('lr-export-button')!;
      button.formats = ['json'];
      await button.updateComplete;
      const events: string[] = [];
      for (const name of ['lr-export-request', 'lr-export-complete', 'lr-export-error']) {
        button.addEventListener(name, () => { events.push(name); });
      }
      const move = () => {
        button.remove();
        host.append(button);
      };
      button.getRows = () => {
        if (stage === 'provider') move();
        return [{ get quantity() {
          if (stage === 'serialization') move();
          return 2;
        } }];
      };
      button.click();
      await button.updateComplete;
      expect(events).to.deep.equal(['lr-export-request']);
      expect(button.isConnected).to.be.true;
    });
  }
});
