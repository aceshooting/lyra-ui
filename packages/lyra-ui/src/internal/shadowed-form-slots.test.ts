import { expect, fixture, waitUntil } from '@open-wc/testing';
import '../components/lr-app-rail-item.js';
import '../components/lr-artifact-panel.js';
import '../components/lr-breadcrumb.js';
import '../components/lr-browser-frame.js';
import '../components/lr-callout.js';
import '../components/lr-chat-message.js';
import '../components/lr-chat-viewport.js';
import '../components/lr-context-menu.js';
import '../components/lr-dashboard-grid.js';
import '../components/lr-divider.js';
import '../components/lr-menubar-item.js';
import '../components/lr-page.js';
import '../components/lr-popup.js';
import '../components/lr-progress-bar.js';
import '../components/lr-radio.js';
import '../components/lr-responsive-panel.js';
import '../components/lr-segmented.js';
import '../components/lr-source-list.js';
import '../components/lr-spinner.js';
import '../components/lr-tab-group.js';
import '../components/lr-test-results.js';
import '../components/lr-thread-list.js';
import '../components/lr-toast-item.js';
import '../components/lr-tool-result-dialog.js';
import '../components/lr-transfer-manager.js';
import '../components/lr-widget.js';
import '../components/lr-lightbox-item.js';
import '../components/lr-video.js';
import { captureViewAnchor } from '../components/media/pan-zoom/pan-zoom-anchor.js';

type Host = HTMLElement & { updateComplete: Promise<unknown> };

/** A form with a control named `getAttribute`: `form.getAttribute` is that control. */
function shadowedForm(): HTMLFormElement {
  const form = document.createElement('form');
  form.innerHTML = '<p>Form text</p><input name="getAttribute" aria-label="Value">';
  return form;
}

describe('components with a slotted form that has a control named getAttribute', () => {
  for (const name of [
    'app-rail-item', 'artifact-panel', 'breadcrumb', 'browser-frame', 'callout', 'chat-message', 'chat-viewport',
    'context-menu', 'dashboard-grid', 'divider', 'menubar-item', 'page', 'popup', 'progress-bar', 'radio',
    'responsive-panel', 'segmented', 'source-list', 'spinner', 'tab-group', 'test-results', 'thread-list',
    'toast-item', 'tool-result-dialog', 'transfer-manager', 'widget',
  ]) {
    it(`renders lr-${name} around the form`, async () => {
      const errors: string[] = [];
      const onError = (event: ErrorEvent): void => { errors.push(event.message); };
      const onRejection = (event: PromiseRejectionEvent): void => { errors.push(String(event.reason)); };
      addEventListener('error', onError);
      addEventListener('unhandledrejection', onRejection);
      try {
        const wrapper = await fixture<HTMLElement>('<div></div>');
        const host = document.createElement(`lr-${name}`) as Host;
        host.setAttribute('aria-label', 'Host');
        const form = shadowedForm();
        host.append(form);
        wrapper.append(host);
        await host.updateComplete;
        form.append('more');
        host.append(shadowedForm());
        let done = false;
        // wait-reason: slot and mutation observers report an error only through `window`.
        setTimeout(() => { done = true; }, 60);
        await waitUntil(() => done);
        await host.updateComplete;
        expect(errors).to.deep.equal([]);
      } finally {
        removeEventListener('error', onError);
        removeEventListener('unhandledrejection', onRejection);
      }
    });
  }
});

describe('media components with a slotted form whose controls hide its DOM members', () => {
  const form = (...names: string[]): HTMLFormElement => {
    const element = document.createElement('form');
    element.innerHTML = names.map((name) => `<input name="${name}">`).join('');
    return element;
  };

  it('gives lr-video its source', async () => {
    const video = document.createElement('lr-video') as Host & { src: string };
    const controls = form('getAttribute');
    controls.slot = 'controls-start';
    video.append(controls);
    video.src = 'data:video/mp4;base64,AAAA';
    (await fixture<HTMLElement>('<div></div>')).append(video);
    await video.updateComplete;
    expect(video.shadowRoot!.querySelector('video')!.getAttribute('src')).to.equal('data:video/mp4;base64,AAAA');
  });

  it('finds the thumbnail of a lightbox item after the form', async () => {
    const item = document.createElement('lr-lightbox-item') as Host & { thumbnailElement: HTMLImageElement | null };
    const image = document.createElement('img');
    image.alt = 'Harbor';
    item.append(form('localName', 'querySelector'), image);
    (await fixture<HTMLElement>('<div></div>')).append(item);
    await item.updateComplete;
    expect(item.thumbnailElement?.alt).to.equal('Harbor');
  });

  it('measures the content of a pan and zoom view', () => {
    const viewport = document.createElement('div');
    const content = form('getBoundingClientRect');
    viewport.innerHTML = '<div part="content"><slot></slot></div>';
    viewport.querySelector('slot')!.assignedElements = () => [content];
    document.body.append(viewport, content);
    try {
      expect(Number.isFinite(captureViewAnchor(viewport, { x: 1, y: 1 })?.u)).to.equal(true);
    } finally {
      viewport.remove();
      content.remove();
    }
  });
});
