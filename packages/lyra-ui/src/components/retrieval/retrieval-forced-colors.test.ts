import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { enterForcedColors, setForcedColors } from '../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../test/wtr-mouse.js';
import '../lr-ingestion-queue.js';
import '../lr-source-card.js';
import type { LyraIngestionQueue } from '../lr-ingestion-queue.js';
import type { LyraSourceCard } from '../lr-source-card.js';

describe('retrieval interactive forced-colors cues', () => {
  it('paints forced-colors hover, active, and disabled cues on ingestion-queue and source-card', async () => {
    if (!(await enterForcedColors())) return;
    try {
      const root = await fixture<HTMLDivElement>(html`<div style="display: grid; gap: 16px; padding: 16px;">
        <span id="gray" style="forced-color-adjust: none; color: GrayText;"></span>
        <lr-ingestion-queue
          style="--lr-transition-interactive: none"
          .items=${[
            { id: 'a', stage: 'failed', document: { id: 'a', name: 'Report.pdf' } },
            { id: 'b', stage: 'embedding', document: { id: 'b', name: 'Notes.md' } },
          ]}
        ></lr-ingestion-queue>
        <lr-source-card
          id="card"
          style="--lr-transition-interactive: none"
          heading="Quarterly report"
        >
          <span slot="excerpt">Summary excerpt</span>
          <span slot="full">Full document text</span>
        </lr-source-card>
        <lr-source-card
          id="card-disabled"
          disabled
          heading="Locked report"
        >
          <span slot="excerpt">Summary excerpt</span>
          <span slot="full">Full document text</span>
        </lr-source-card>
      </div>`);
      const gray = getComputedStyle(root.querySelector('#gray')!);
      const queue = root.querySelector<LyraIngestionQueue>('lr-ingestion-queue')!;
      const card = root.querySelector<LyraSourceCard>('#card')!;
      const cardDisabled = root.querySelector<LyraSourceCard>('#card-disabled')!;
      await Promise.all([queue.updateComplete, card.updateComplete, cardDisabled.updateComplete]);

      const retryBtn = queue.shadowRoot!.querySelector<HTMLButtonElement>('[part="retry-button"]')!;
      const cancelBtn = queue.shadowRoot!.querySelector<HTMLButtonElement>('[part="cancel-button"]')!;
      const titleBtn = card.shadowRoot!.querySelector<HTMLButtonElement>('[part="title"]')!;
      const toggleBtn = card.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle"]')!;

      for (const control of [retryBtn, cancelBtn, titleBtn, toggleBtn]) {
        await hoverUntilMatched(control, 'retrieval control never hovered');
        await waitUntil(() => getComputedStyle(control).outlineStyle === 'solid', 'hover outline missing');
        await sendMouse({ type: 'down' });
        try {
          await waitUntil(() => getComputedStyle(control).outlineStyle === 'double', 'active outline missing');
        } finally {
          await sendMouse({ type: 'up' });
        }
        await settlePointer();
      }

      const disabledTitle = cardDisabled.shadowRoot!.querySelector<HTMLButtonElement>('[part="title"]')!;
      const disabledBase = cardDisabled.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
      expect(getComputedStyle(disabledTitle).color).to.equal(gray.color);
      expect(getComputedStyle(disabledBase).opacity).to.equal('1');
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
});
