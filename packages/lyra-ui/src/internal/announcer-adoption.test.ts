import { sinkTexts } from '../../test/announcements.js';
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { ANNOUNCEMENT_SINK_ATTRIBUTE, AnnouncementSinkController } from './announcer.js';
import { LyraElement } from './lyra-element.js';

/** A host that registers its controller and has no adoptedCallback of its own, like most components. */
class AdoptionProbe extends LyraElement {
  readonly eager = new AnnouncementSinkController(this, { eager: ['polite'] });
  readonly lazy = new AnnouncementSinkController(this);
}
customElements.define('x-announcement-adoption-probe', AdoptionProbe);

const sinks = (doc: Document): number => doc.querySelectorAll(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`).length;

describe('a registered AnnouncementSinkController on adoption', () => {
  it('moves its sinks into the new document with no manual adopted() call', async () => {
    const iframe = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const frameDocument = iframe.contentDocument!;
    const probe = document.createElement('x-announcement-adoption-probe') as AdoptionProbe;
    document.body.append(probe);
    try {
      await probe.updateComplete;
      expect(sinks(frameDocument)).to.equal(0);
      frameDocument.body.append(frameDocument.adoptNode(probe));
      expect(sinks(frameDocument), 'eager sink in the frame').to.equal(1);
      probe.eager.announce('eager in the frame');
      probe.lazy.announce('lazy in the frame');
      await waitUntil(() => sinkTexts('polite', frameDocument).includes('eager in the frame')
        && sinkTexts('polite', frameDocument).includes('lazy in the frame'), 'frame announcements missing');
      expect(sinkTexts('polite').some((text) => text.includes('in the frame'))).to.equal(false);
    } finally {
      probe.remove();
    }
    expect(sinks(frameDocument), 'released with the host').to.equal(0);
  });
});
