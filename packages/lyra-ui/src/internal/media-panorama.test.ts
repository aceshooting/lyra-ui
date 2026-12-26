import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { captureDevWarnings } from '../../test/expected-dev-warnings.js';
import { focusByKeyboard } from '../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../test/wtr-mouse.js';
import { LyraElement } from './lyra-element.js';
import {
  PANORAMA_DEFAULT_CAMERA,
  PanoramaController,
  panoramaEnvironment,
  panoramaLoader,
  snapshotPanoramaHotspots,
  type LyraPanoramaHotspot,
} from './media-panorama.js';
import { panoramaStyles } from './media-panorama.styles.js';
import { defineElement, tag } from './prefix.js';

class PanoramaTestHost extends LyraElement {
  static override styles = [LyraElement.styles, panoramaStyles];

  changedCalls = 0;
  readonly controller = new PanoramaController(this, {
    changed: () => {
      this.changedCalls += 1;
      this.requestUpdate();
    },
    updated: () => this.updateComplete,
    localize: (key) => key,
    direction: () => 'ltr',
    camera: () => {},
    pick: () => {},
    fallback: () => {},
  });

  hotspots: readonly LyraPanoramaHotspot[] = [];

  override render() {
    return html`
      ${this.controller.renderViewport('Panorama view', true)}
      ${this.controller.renderHotspots(true)}
    `;
  }
}
defineElement('panorama-test-host', PanoramaTestHost);

describe('media-panorama', () => {
  const originalAvailable = panoramaEnvironment.available;

  afterEach(() => {
    panoramaEnvironment.available = originalAvailable;
    panoramaLoader.override(undefined);
  });

  it('trims blank hotspot labels so whitespace-only labels fall back to hotspot.id', async () => {
    const snapshot = snapshotPanoramaHotspots([
      { id: 'blank-space', yaw: 0, pitch: 0, label: '   \t\n  ' },
      { id: 'padded-label', yaw: 1, pitch: 0, label: '  North Door  ' },
    ], window);
    expect(snapshot[0]!.label).to.equal(undefined);
    expect(snapshot[1]!.label).to.equal('North Door');

    const el = await fixture<PanoramaTestHost>(document.createElement(tag('panorama-test-host')));
    el.controller.update(
      true,
      null,
      0,
      [
        { id: 'raw-blank', yaw: 0, pitch: 0, label: '   ' },
        { id: 'raw-trimmed', yaw: 0.5, pitch: 0, label: '  Entry  ' },
      ],
      PANORAMA_DEFAULT_CAMERA,
      null,
    );
    await el.updateComplete;
    const labels = [...el.shadowRoot!.querySelectorAll('[part="panorama-hotspot"]')].map((button) => button.textContent?.trim());
    expect(labels).to.deep.equal(['raw-blank', 'Entry']);
  });

  it('short-circuits move() when focusing the already-active hotspot', async () => {
    const el = await fixture<PanoramaTestHost>(document.createElement(tag('panorama-test-host')));
    el.controller.update(
      true,
      null,
      0,
      [
        { id: 'spot-0', yaw: 0, pitch: 0, label: 'Spot 0' },
        { id: 'spot-1', yaw: 1, pitch: 0, label: 'Spot 1' },
      ],
      PANORAMA_DEFAULT_CAMERA,
      null,
    );
    await el.updateComplete;
    const before = el.changedCalls;
    const first = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-panorama-index="0"]')!;
    await focusByKeyboard(first);
    await el.updateComplete;
    expect(el.changedCalls, 'focusing the active cursor does not trigger redundant updates').to.equal(before);
  });

  it('relocates focus when a pagination click disables the clicked button and preserves focus when it stays enabled', async () => {
    const el = await fixture<PanoramaTestHost>(document.createElement(tag('panorama-test-host')));
    const twoPages = Array.from({ length: 205 }, (_, index) => ({ id: `spot-${index}`, yaw: 0, pitch: 0 }));
    el.controller.update(true, null, 0, twoPages, PANORAMA_DEFAULT_CAMERA, null);
    await el.updateComplete;

    const pageButtons = () => [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="panorama-page"]')];
    expect(pageButtons()[0]!.disabled).to.equal(true);
    expect(pageButtons()[1]!.disabled).to.equal(false);

    // Moving to the final page disables Next: focus must relocate to the first hotspot on page 2.
    await focusByKeyboard(pageButtons()[1]!);
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => el.shadowRoot!.activeElement?.getAttribute('data-panorama-index') === '200');
    expect(pageButtons()[1]!.disabled).to.equal(true);
    expect(pageButtons()[0]!.disabled).to.equal(false);

    // Moving back to page 1 disables Previous: focus must relocate to the first hotspot on page 1.
    await focusByKeyboard(pageButtons()[0]!);
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => el.shadowRoot!.activeElement?.getAttribute('data-panorama-index') === '0');
    expect(pageButtons()[0]!.disabled).to.equal(true);

    // With 3 pages, advancing from page 1 to page 2 keeps Next enabled, so focus stays on Next.
    const threePages = Array.from({ length: 450 }, (_, index) => ({ id: `spot-${index}`, yaw: 0, pitch: 0 }));
    el.controller.update(true, null, 1, threePages, PANORAMA_DEFAULT_CAMERA, null);
    await el.updateComplete;
    const nextButton = pageButtons()[1]!;
    await focusByKeyboard(nextButton);
    await sendKeys({ press: 'Enter' });
    await el.updateComplete;
    expect(nextButton.disabled).to.equal(false);
    expect(el.shadowRoot!.activeElement === nextButton).to.equal(true);
  });

  it('applies interactive transition to panorama viewport and withholds hover styles on disabled page buttons', async () => {
    const el = await fixture<PanoramaTestHost>(document.createElement(tag('panorama-test-host')));
    const hotspots = Array.from({ length: 205 }, (_, index) => ({ id: `spot-${index}`, yaw: 0, pitch: 0 }));
    el.controller.update(true, null, 0, hotspots, PANORAMA_DEFAULT_CAMERA, null);
    await el.updateComplete;

    const viewport = el.shadowRoot!.querySelector<HTMLElement>('[part="panorama"]')!;
    expect(getComputedStyle(viewport).transitionProperty).to.equal('background-color, color, border-color');

    const [previousButton, nextButton] = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="panorama-page"]')];
    expect(previousButton!.disabled).to.equal(true);
    expect(nextButton!.disabled).to.equal(false);

    await hoverUntilMatched(nextButton!, ':hover');
    expect(getComputedStyle(nextButton!).textDecorationLine).to.contain('underline');
    await hoverUntilMatched(previousButton!, ':hover');
    expect(getComputedStyle(previousButton!).textDecorationLine).to.not.contain('underline');
  });

  it('shows the pressed border on an enabled page button only', async () => {
    const el = await fixture<PanoramaTestHost>(document.createElement(tag('panorama-test-host')));
    const hotspots = Array.from({ length: 205 }, (_, index) => ({ id: `spot-${index}`, yaw: 0, pitch: 0 }));
    el.controller.update(true, null, 0, hotspots, PANORAMA_DEFAULT_CAMERA, null);
    await el.updateComplete;
    const [previousButton, nextButton] = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="panorama-page"]')];
    for (const button of [previousButton!, nextButton!]) button.style.transition = 'none';
    const border = (button: HTMLElement) => getComputedStyle(button).borderTopColor;
    const resting = border(nextButton!);
    expect(border(previousButton!)).to.equal(resting);
    try {
      await hoverUntilMatched(previousButton!, 'the disabled page button is hovered');
      await sendMouse({ type: 'down' });
      await settlePointer();
      expect(border(previousButton!), 'a disabled button does not look pressed').to.equal(resting);
      await hoverUntilMatched(nextButton!, 'the enabled page button is hovered');
      await sendMouse({ type: 'down' });
      await waitUntil(() => border(nextButton!) !== resting, 'an enabled button shows the press');
    } finally {
      await resetMouse();
    }
  });

  it('reports the requesting host tag in panoramaLoader dev warnings rather than hardcoding image-viewer', async () => {
    panoramaEnvironment.available = () => true;
    const videoTag = tag('video');
    const imageViewerTag = tag('image-viewer');

    const unavailableWarnings = await captureDevWarnings(async () => {
      panoramaLoader.override(async () => { throw new Error('missing companion'); });
      const videoHost = document.body.appendChild(document.createElement(videoTag));
      const container = document.createElement('div');
      container.style.inlineSize = '120px';
      container.style.blockSize = '80px';
      videoHost.append(container);
      const video = document.createElement('video');
      let failed = false;
      const controller = new PanoramaController(videoHost, {
        changed: () => {},
        updated: () => Promise.resolve(),
        localize: (key) => key,
        direction: () => 'ltr',
        camera: () => {},
        pick: () => {},
        fallback: () => { failed = true; },
      });
      try {
        controller.update(true, video, 1, [], PANORAMA_DEFAULT_CAMERA, container);
        await waitUntil(() => failed, 'fallback reported for missing panorama companion');
      } finally {
        controller.disconnect();
        videoHost.remove();
      }
    });
    expect(unavailableWarnings).to.have.length(1);
    expect(unavailableWarnings[0]).to.contain(`<${videoTag}>`);
    expect(unavailableWarnings[0]).to.contain('`pnpm add @aceshooting/lyra-3d three`');
    expect(unavailableWarnings[0]).to.not.contain(`<${imageViewerTag}>`);

    const incompatibleWarnings = await captureDevWarnings(async () => {
      panoramaLoader.override(async () => ({ createEngine: () => ({ contract: 999 }) }));
      const result = await panoramaLoader.create(videoTag);
      expect(result).to.equal(null);
    });
    expect(incompatibleWarnings).to.have.length(1);
    expect(incompatibleWarnings[0]).to.contain(`<${videoTag}>`);
    expect(incompatibleWarnings[0]).to.not.contain(`<${imageViewerTag}>`);
  });
});
