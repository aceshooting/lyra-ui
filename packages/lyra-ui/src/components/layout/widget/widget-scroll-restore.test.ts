import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-widget.js';
import type { LyraWidget } from '../../lr-widget.js';

/** A page taller than the viewport holding a scrolling container that holds the widget. */
async function mountScrolledPage(): Promise<{ page: HTMLElement; container: HTMLElement; widget: LyraWidget }> {
  const page = await fixture<HTMLElement>(html`<div>
    <div class="lead" style="block-size: 3000px"></div>
    <div class="container" style="block-size: 200px; overflow: auto">
      <div style="block-size: 600px"></div>
      <lr-widget label="Revenue" expandable><p>Body</p></lr-widget>
      <div style="block-size: 600px"></div>
    </div>
    <div style="block-size: 3000px"></div>
  </div>`);
  const container = page.querySelector<HTMLElement>('.container')!;
  const widget = page.querySelector<LyraWidget>('lr-widget')!;
  await widget.updateComplete;
  return { page, container, widget };
}

const settle = (): Promise<void> => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

describe('lr-widget fullscreen scroll restoration', () => {
  afterEach(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  });

  it('restores the document and scrolling-ancestor positions when fullscreen exits', async () => {
    const { container, widget } = await mountScrolledPage();
    window.scrollTo({ top: 2900, left: 0, behavior: 'instant' });
    container.scrollTop = 550;
    await settle();
    const pageTop = window.scrollY;
    const containerTop = container.scrollTop;
    expect(pageTop > 0).to.equal(true);
    expect(containerTop > 0).to.equal(true);

    widget.fullscreen = true;
    await widget.updateComplete;
    await settle();
    // The page behind the top layer reflows or is scrolled away while the widget is fullscreen.
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    container.scrollTop = 0;
    await settle();

    widget.fullscreen = false;
    await widget.updateComplete;
    await waitUntil(() => window.scrollY === pageTop && container.scrollTop === containerTop, 'positions restored');
    expect(window.scrollY).to.equal(pageTop);
    expect(container.scrollTop).to.equal(containerTop);
  });

  it('records the positions again on each entry rather than replaying the first one', async () => {
    const { container, widget } = await mountScrolledPage();
    container.scrollTop = 100;
    widget.fullscreen = true;
    await widget.updateComplete;
    widget.fullscreen = false;
    await widget.updateComplete;
    await settle();

    container.scrollTop = 300;
    await settle();
    const second = container.scrollTop;
    widget.fullscreen = true;
    await widget.updateComplete;
    container.scrollTop = 0;
    widget.fullscreen = false;
    await widget.updateComplete;
    await waitUntil(() => container.scrollTop === second, 'second entry position restored');
    expect(container.scrollTop).to.equal(second);
  });

  it('keeps the docked position when a listener of the exit enters fullscreen again', async () => {
    const { container, widget } = await mountScrolledPage();
    container.scrollTop = 550;
    await settle();
    const docked = container.scrollTop;
    widget.fullscreen = true;
    await widget.updateComplete;
    container.scrollTop = 0;
    widget.addEventListener('lr-fullscreen-change', () => { widget.fullscreen = true; }, { once: true });
    widget.shadowRoot!.querySelector<HTMLElement>('[part="fullscreen-button"]')!.click();
    await widget.updateComplete;
    expect(widget.fullscreen).to.equal(true);
    widget.fullscreen = false;
    await widget.updateComplete;
    await waitUntil(() => container.scrollTop === docked, 'the docked position is restored');
  });

  it('restores a scrolling ancestor outside the shadow root that hosts the widget', async () => {
    const container = await fixture<HTMLElement>(html`<div style="block-size: 200px; overflow: auto">
      <div style="block-size: 600px"></div>
      <div class="shadow-host"></div>
      <div style="block-size: 600px"></div>
    </div>`);
    const shadow = container.querySelector('.shadow-host')!.attachShadow({ mode: 'open' });
    const widget = document.createElement('lr-widget') as LyraWidget;
    widget.label = 'Revenue';
    widget.expandable = true;
    widget.textContent = 'Body';
    shadow.append(widget);
    await widget.updateComplete;
    container.scrollTop = 450;
    await settle();
    const containerTop = container.scrollTop;
    expect(containerTop > 0).to.equal(true);

    widget.fullscreen = true;
    await widget.updateComplete;
    container.scrollTop = 0;
    await settle();
    widget.fullscreen = false;
    await widget.updateComplete;
    await waitUntil(() => container.scrollTop === containerTop, 'the light-DOM ancestor position is restored');
    expect(container.scrollTop).to.equal(containerTop);
  });

  it('restores a scrolling container inside the shadow root that slots the widget', async () => {
    const host = await fixture<HTMLElement>(html`<div><lr-widget label="Revenue" expandable>Body</lr-widget></div>`);
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<div style="block-size: 200px; overflow: auto"><div style="block-size: 600px"></div><slot></slot><div style="block-size: 600px"></div></div>';
    const scroller = shadow.firstElementChild as HTMLElement;
    const widget = host.querySelector<LyraWidget>('lr-widget')!;
    await widget.updateComplete;
    scroller.scrollTop = 450;
    await settle();
    const top = scroller.scrollTop;
    expect(top > 0).to.equal(true);

    widget.fullscreen = true;
    await widget.updateComplete;
    scroller.scrollTop = 0;
    await settle();
    widget.fullscreen = false;
    await widget.updateComplete;
    await waitUntil(() => scroller.scrollTop === top, 'the slotting shadow scroller is restored');
  });

  it('drops the second restore pass when fullscreen is re-entered within the same frame', async () => {
    const { container, widget } = await mountScrolledPage();
    container.scrollTop = 500;
    await settle();
    widget.fullscreen = true;
    await widget.updateComplete;
    widget.fullscreen = false;
    await widget.updateComplete;
    container.scrollTop = 100;
    const moved = container.scrollTop;
    widget.fullscreen = true;
    await widget.updateComplete;
    await settle();
    expect(container.scrollTop).to.equal(moved);
    widget.fullscreen = false;
    await widget.updateComplete;
  });
});
