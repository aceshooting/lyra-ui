import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { captureDeprecationWarnings } from '../../../../test/expected-deprecations.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors, setReducedMotion } from '../../../../test/wtr-media.js';
import '../../lr-section-nav.js';
import type { LyraSectionNav } from '../../lr-section-nav.js';
import { ReadingSections } from './section-nav.stories.js';

it('keeps the focused Summary below the wrapped navigation in ReadingSections', async () => {
  const page = await fixture<HTMLElement>(html`<div data-lr-motion="reduce" style="inline-size:8rem">
    ${ReadingSections.render!({}, {} as never)}
  </div>`);
  const nav = page.querySelector('lr-section-nav')!;
  await nav.updateComplete;
  const links = nav.shadowRoot!.querySelectorAll('a');
  expect(links.length).to.equal(3);
  expect(links[2]!.getBoundingClientRect().top).to.be.greaterThan(links[0]!.getBoundingClientRect().bottom);
  const scroller = page.querySelector('#reading-sections')!;
  links[2]!.click();
  expect(scroller.scrollTop).to.be.greaterThan(0);
  links[0]!.click();
  const summary = page.querySelector('#summary')!;
  expect(document.activeElement === summary).to.equal(true);
  expect(summary.getBoundingClientRect().top).to.be.greaterThan(nav.getBoundingClientRect().bottom);
  expect(summary.querySelector('h2')!.getBoundingClientRect().bottom).to.be.lessThan(scroller.getBoundingClientRect().bottom);
});

it('builds accessible native links from a live section container in RTL', async () => {
  const page = await fixture<HTMLElement>(html`<main id="topics"><lr-section-nav for="topics" dir="rtl"
    .strings=${{ navigation: 'Topics' }}></lr-section-nav>
    <section id="a:b"><h2>First</h2></section><section aria-label="Second"></section>
    <section hidden aria-label="Hidden"></section><section></section>
    <section id="a:b" aria-label="Duplicate"></section>
  </main>`);
  const nav = page.querySelector<LyraSectionNav>('lr-section-nav')!;
  const links = () => [...nav.shadowRoot!.querySelectorAll('a')];
  expect(links().map(a => a.textContent)).to.deep.equal(['First', 'Second']);
  expect(links()[0]!.getAttribute('href')).to.equal('#a%3Ab');
  expect(links()[1]!.hash.slice(1)).to.equal(page.children[2]!.id);
  expect(nav.shadowRoot!.querySelector('nav')?.getAttribute('aria-label')).to.equal('Topics');
  await expect(nav).to.be.accessible();
  page.querySelector('h2')!.textContent = 'Updated';
  await waitUntil(() => links()[0]?.textContent === 'Updated');
  nav.setAttribute('aria-label', 'Overview');
  await nav.updateComplete;
  expect(nav.shadowRoot!.querySelector('nav')?.getAttribute('aria-label')).to.equal('Overview');
  nav.selector = '[';
  await nav.updateComplete;
  expect(links()).to.have.lengthOf(0);
  nav.selector = 'h2';
  await nav.updateComplete;
  expect(links().map(a => a.textContent)).to.deep.equal(['Updated']);
});

it('tracks the visible section after scrolling in either direction without link activation', async () => {
  const viewport = await fixture<HTMLElement>(html`<div id="reading" style="overflow:auto;height:180px">
    <lr-section-nav for="reading"></lr-section-nav>
    <section id="start" style="height:300px"><h2>Start</h2></section>
    <section id="middle" style="height:300px"><h2>Middle</h2></section>
    <section id="end" style="height:300px"><h2>End</h2></section>
  </div>`);
  const nav = viewport.querySelector('lr-section-nav')!;
  const active = () => nav.shadowRoot!.querySelector('a[aria-current="location"]')?.getAttribute('href');
  await waitUntil(() => active() === '#start');
  viewport.scrollTop = 350;
  await waitUntil(() => active() === '#middle');
  viewport.scrollTop = viewport.scrollHeight;
  await waitUntil(() => active() === '#end');
  viewport.scrollTop = 0;
  await waitUntil(() => active() === '#start');
});

it('opens enclosing details, focuses the target on Enter and respects reduced motion and opt-out', async () => {
  const page = await fixture<HTMLElement>(html`<div id="chapters"><lr-section-nav for="chapters" selector=".jump"></lr-section-nav>
    <details><summary>Chapters</summary><details class="jump"><summary>Methods</summary></details></details></div>`);
  const nav = page.querySelector('lr-section-nav')!;
  const target = page.querySelector<HTMLElement>('.jump')!;
  const link = nav.shadowRoot!.querySelector('a')!;
  const scroll = target.scrollIntoView;
  const behaviors: (ScrollBehavior | undefined)[] = [];
  target.scrollIntoView = init => { behaviors.push(typeof init === 'object' ? init.behavior : undefined); };
  try {
    await setReducedMotion('reduce');
    await focusByKeyboard(link);
    await sendKeys({ press: 'Enter' });
    expect([...page.querySelectorAll('details')].every(element => element.open)).to.equal(true);
    expect(document.activeElement === target).to.equal(true);
    expect(behaviors).to.deep.equal(['instant']);
    await setReducedMotion('no-preference');
    nav.withoutOpenDetails = true;
    page.querySelector('details')!.open = false;
    link.click();
    expect(page.querySelector('details')!.open).to.equal(false);
    expect(behaviors).to.deep.equal(['instant', 'smooth']);
  } finally {
    target.scrollIntoView = scroll;
    await setReducedMotion('no-preference');
  }
});

it('supports canonical without-open-details without reflection leaks and keeps deprecated open-details working', async () => {
  const OPEN_DETAILS = { tag: 'lr-section-nav', kind: 'property', name: 'openDetails' } as const;
  const cleanWarnings = await captureDeprecationWarnings([OPEN_DETAILS], async () => {
    const el = await fixture<LyraSectionNav>(html`<lr-section-nav without-open-details></lr-section-nav>`);
    expect([el.withoutOpenDetails, el.openDetails]).to.deep.equal([true, false]);
    expect(el.hasAttribute('without-open-details')).to.equal(true);
    expect(el.hasAttribute('open-details')).to.equal(false);
    el.withoutOpenDetails = false;
    await el.updateComplete;
    expect([el.withoutOpenDetails, el.openDetails, el.hasAttribute('open-details')]).to.deep.equal([false, true, false]);
  });
  expect(cleanWarnings).to.have.length(0);

  const aliasWarnings = await captureDeprecationWarnings([OPEN_DETAILS], async () => {
    const el = await fixture<LyraSectionNav>(html`<lr-section-nav open-details="false"></lr-section-nav>`);
    expect([el.withoutOpenDetails, el.openDetails]).to.deep.equal([true, false]);
    el.openDetails = true;
    await el.updateComplete;
    expect([el.withoutOpenDetails, el.openDetails]).to.deep.equal([false, true]);
  });
  expect(aliasWarnings.map((warning) => warning.key)).to.deep.equal(['lyra-deprecated:lr-section-nav:property:openDetails']);
});

it('keeps an unset, missing or replaced container synchronized across reconnects', async () => {
  const page = await fixture<HTMLElement>(html`<div><lr-section-nav></lr-section-nav><article id="old"><section aria-label="Old"></section></article></div>`);
  const nav = page.querySelector('lr-section-nav')!;
  const link = () => nav.shadowRoot!.querySelector('a')?.textContent;
  expect(link()).to.equal(undefined);
  nav.for = 'old';
  await nav.updateComplete;
  expect(link()).to.equal('Old');
  nav.remove();
  page.querySelector('article')!.remove();
  page.append(nav);
  await waitUntil(() => link() === undefined);
  const scope = document.createElement('article');
  scope.id = 'old';
  scope.innerHTML = '<section aria-label="New"></section>';
  page.append(scope);
  await waitUntil(() => link() === 'New');
  nav.for = 'missing';
  await nav.updateComplete;
  expect(link()).to.equal(undefined);
});

it('resolves fragments in its own shadow root and hands focus to the current replacement section', async () => {
  const page = await fixture<HTMLElement>(html`<div><article id="topics-root"><section aria-label="Outside"></section></article></div>`);
  const root = page.attachShadow({ mode: 'open' });
  root.innerHTML = '<lr-section-nav for="topics-root"></lr-section-nav><article id="topics-root"><section id="one" aria-label="Inside"></section><section id="two" aria-label="Second" tabindex="0"></section></article>';
  const nav = root.querySelector('lr-section-nav')!;
  const link = (id: string) => nav.shadowRoot!.querySelector<HTMLAnchorElement>(`a[href="#${id}"]`)!;
  await waitUntil(() => link('one')?.textContent === 'Inside');
  const first = root.querySelector<HTMLElement>('#one')!;
  const second = root.querySelector<HTMLElement>('#two')!;
  const hash = location.hash;
  link('one').click();
  expect(root.activeElement === first).to.equal(true);
  expect(first.tabIndex).to.equal(-1);
  link('two').click();
  expect(root.activeElement === second).to.equal(true);
  expect(first.hasAttribute('tabindex')).to.equal(false);
  expect(second.getAttribute('tabindex')).to.equal('0');
  expect(location.hash).to.equal(hash);

  const oldLink = link('two');
  const replacement = second.cloneNode(false) as HTMLElement;
  replacement.setAttribute('aria-label', 'Replacement');
  second.replaceWith(replacement);
  oldLink.click();
  expect(root.activeElement === replacement).to.equal(false);
  await waitUntil(() => link('two')?.textContent === 'Replacement');
  link('two').click();
  expect(root.activeElement === replacement).to.equal(true);
});

it('preserves modified link and auxiliary activation without opening a disclosure', async () => {
  const page = await fixture<HTMLElement>(html`<div id="appendices"><lr-section-nav for="appendices"></lr-section-nav>
    <details id="appendix"><summary>Appendix</summary></details></div>`);
  const nav = page.querySelector('lr-section-nav')!;
  const anchor = nav.shadowRoot!.querySelector('a')!;
  const details = page.querySelector('details')!;
  const handled: boolean[] = [];
  const intercept = (event: Event) => {
    handled.push(event.defaultPrevented);
    event.preventDefault();
  };
  nav.shadowRoot!.addEventListener('click', intercept);
  nav.shadowRoot!.addEventListener('auxclick', intercept);
  for (const modifiers of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }]) {
    anchor.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ...modifiers }));
  }
  anchor.dispatchEvent(new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 }));
  expect(handled).to.deep.equal([false, false, false, false, false]);
  expect(details.open).to.equal(false);
  anchor.addEventListener('click', event => event.preventDefault(), { once: true, capture: true });
  anchor.click();
  expect(details.open).to.equal(false);
});

it('resumes observing existing sections when the same navigation element reconnects', async () => {
  const page = await fixture<HTMLElement>(html`<div>
    <style>
      .resize-section { height: 100px; }
      .short-section .resize-section { height: 20px; }
    </style>
    <lr-section-nav for="resize-chapters"></lr-section-nav>
    <article id="resize-chapters" style="height:200px;overflow:auto">
      <section id="resize-one" class="resize-section" aria-label="One"></section>
      <section id="resize-two" style="height:200px" aria-label="Two"></section>
    </article>
  </div>`);
  const nav = page.querySelector('lr-section-nav')!;
  const active = () => nav.shadowRoot!.querySelector('a[aria-current]')?.getAttribute('href');
  await waitUntil(() => active() === '#resize-one');
  nav.remove();
  page.insertBefore(nav, page.querySelector('article'));
  await nav.updateComplete;
  await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  // Only an ancestor outside the observed article changes. A section resize must update the index.
  page.classList.add('short-section');
  await waitUntil(() => active() === '#resize-two');
  page.classList.remove('short-section');
  await waitUntil(() => active() === '#resize-one');
});

it('reserves generated fragments around author IDs and leaves changed focus attributes alone on release', async () => {
  const page = await fixture<HTMLElement>(html`<article id="chapters-collision"><lr-section-nav for="chapters-collision"></lr-section-nav>
    <section aria-label="First"></section></article>`);
  const nav = page.querySelector('lr-section-nav')!;
  const first = page.querySelector('section')!;
  await waitUntil(() => !!first.id);
  // Reserve the next generated fragment for an unrelated author's element in this same root.
  const reserved = document.createElement('span');
  reserved.id = first.id.replace(/\d+$/, value => String(Number(value) + 1));
  const next = document.createElement('section');
  next.setAttribute('aria-label', 'Next');
  page.append(reserved, next);
  const links = () => [...nav.shadowRoot!.querySelectorAll('a')];
  await waitUntil(() => links().length === 2);
  expect(next.id).not.to.equal(reserved.id);
  expect(links()[1]!.hash.slice(1)).to.equal(next.id);
  links()[0]!.click();
  first.tabIndex = 0;
  links()[1]!.click();
  expect(first.tabIndex).to.equal(0);
  expect(document.activeElement === next).to.equal(true);
});

it('observes the attributes a runtime selector change starts matching on', async () => {
  const page = await fixture<HTMLElement>(html`<article id="selector-swap"><lr-section-nav for="selector-swap"></lr-section-nav>
    <section aria-label="Plain"></section><div aria-label="Marked"></div></article>`);
  const nav = page.querySelector<LyraSectionNav>('lr-section-nav')!;
  const links = () => [...nav.shadowRoot!.querySelectorAll('a')].map(a => a.textContent);
  await waitUntil(() => links().join() === 'Plain');
  nav.selector = '[data-Section]';
  await nav.updateComplete;
  expect(links()).to.deep.equal([]);
  page.querySelector('div')!.setAttribute('data-section', '');
  await waitUntil(() => links().join() === 'Marked', 'the new selector attribute is observed');
});

it('names the landmark from a trimmed label and honors an explicit empty accessibleLabel', async () => {
  const page = await fixture<HTMLElement>(html`<article id="named-nav"><lr-section-nav for="named-nav" label="   "></lr-section-nav>
    <section aria-label="One"></section></article>`);
  const nav = page.querySelector<LyraSectionNav>('lr-section-nav')!;
  const name = () => nav.shadowRoot!.querySelector('nav')!.getAttribute('aria-label');
  expect(name()).to.equal('Navigation');
  nav.label = '  Contents ';
  await nav.updateComplete;
  expect(name()).to.equal('Contents');
  nav.accessibleLabel = '';
  await nav.updateComplete;
  expect(name()).to.equal('');
});

it('releases its links when disconnected and rebuilds them on reconnect', async () => {
  const page = await fixture<HTMLElement>(html`<div><lr-section-nav for="released"></lr-section-nav>
    <article id="released"><section aria-label="Kept"></section></article></div>`);
  const nav = page.querySelector<LyraSectionNav>('lr-section-nav')!;
  const count = () => nav.shadowRoot!.querySelectorAll('a').length;
  await waitUntil(() => count() === 1);
  nav.remove();
  await nav.updateComplete;
  expect(count()).to.equal(0);
  page.prepend(nav);
  await waitUntil(() => count() === 1, 'reconnect rebuilds the links');
});

it('measures for scrolling that moves its sections, not for unrelated scroll containers', async () => {
  const page = await fixture<HTMLElement>(html`<div>
    <div id="outer-scroller" style="overflow:auto;height:150px">
      <lr-section-nav for="nested-sections"></lr-section-nav>
      <article id="nested-sections">
        <section id="nested-one" style="height:300px"><h2>One</h2></section>
        <section id="nested-two" style="height:300px"><h2>Two</h2></section>
      </article>
    </div>
    <div id="unrelated" style="overflow:auto;height:50px"><div style="height:500px"></div></div>
  </div>`);
  const nav = page.querySelector<LyraSectionNav>('lr-section-nav')!;
  const active = () => nav.shadowRoot!.querySelector('a[aria-current="location"]')?.getAttribute('href');
  await waitUntil(() => active() === '#nested-one');
  const frame = (): Promise<void> => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  await frame();
  const probe = nav as unknown as { measure(): void };
  const original = probe.measure;
  let measures = 0;
  probe.measure = function (this: unknown) { measures += 1; original.call(this); };
  try {
    const unrelated = page.querySelector<HTMLElement>('#unrelated')!;
    unrelated.scrollTop = 200;
    await oneEventOrFrame(unrelated);
    await frame();
    expect(measures, 'an unrelated scroller does not re-measure').to.equal(0);
    page.querySelector<HTMLElement>('#outer-scroller')!.scrollTop = 320;
    await waitUntil(() => active() === '#nested-two', 'an ancestor scroller still updates the current section');
  } finally {
    probe.measure = original;
  }
});

it('transitions the link repaint with the shared interactive token', async () => {
  const page = await fixture<HTMLElement>(html`<article id="motion-nav"><lr-section-nav for="motion-nav"></lr-section-nav>
    <section aria-label="One"></section></article>`);
  const nav = page.querySelector<LyraSectionNav>('lr-section-nav')!;
  await waitUntil(() => nav.shadowRoot!.querySelector('a') !== null);
  const link = nav.shadowRoot!.querySelector('a')!;
  expect(getComputedStyle(link).transitionProperty).to.contain('background-color');
  expect(getComputedStyle(nav).maxWidth).to.equal('100%');
});

it('releases container tracking and links when adopted into another document', async () => {
  const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
  const page = await fixture<HTMLElement>(html`<div>
    <lr-section-nav for="adopted-chapters"></lr-section-nav>
    <article id="adopted-chapters"><section aria-label="One"></section></article>
  </div>`);
  const nav = page.querySelector<LyraSectionNav>('lr-section-nav')!;
  const count = () => nav.shadowRoot!.querySelectorAll('a').length;
  await waitUntil(() => count() === 1);
  try {
    frame.contentDocument!.body.append(nav);
    await nav.updateComplete;
    expect(count(), 'adopted nav clears old-document links').to.equal(0);
    // Mutating the old container must not re-populate the adopted nav.
    const extra = document.createElement('section');
    extra.setAttribute('aria-label', 'Two');
    page.querySelector('#adopted-chapters')!.append(extra);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(count()).to.equal(0);
  } finally {
    nav.remove();
    frame.remove();
  }
});

it('paints a forced-colors outline on the current location link', async () => {
  try {
    await setForcedColors('active');
  } catch {
    return;
  }
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const page = await fixture<HTMLElement>(html`<article id="fc-nav" style="height:200px;overflow:auto">
      <lr-section-nav for="fc-nav"></lr-section-nav>
      <section style="height:180px" aria-label="First"></section>
      <section style="height:180px" aria-label="Second"></section>
    </article>`);
    const nav = page.querySelector<LyraSectionNav>('lr-section-nav')!;
    await waitUntil(() => nav.shadowRoot!.querySelector('a[aria-current="location"]') !== null);
    const current = nav.shadowRoot!.querySelector<HTMLElement>('a[aria-current="location"]')!;
    const style = getComputedStyle(current);
    expect(style.outlineStyle).to.equal('solid');
  } finally {
    await setForcedColors('none');
  }
});

function oneEventOrFrame(target: EventTarget): Promise<void> {
  return new Promise(resolve => {
    const done = (): void => resolve();
    target.addEventListener('scroll', done, { once: true });
    requestAnimationFrame(() => requestAnimationFrame(done));
  });
}

it('restores the declared defaults when for, selector and label attributes are removed', async () => {
  const page = await fixture<HTMLElement>(html`<main id="removal">
    <lr-section-nav for="removal" selector="section" label="Contents"></lr-section-nav>
    <section aria-label="Alpha"></section><details><summary>Beta</summary></details>
  </main>`);
  const nav = page.querySelector<LyraSectionNav>('lr-section-nav')!;
  const links = () => [...nav.shadowRoot!.querySelectorAll('a')].map(a => a.textContent);
  await waitUntil(() => links().length === 1);
  nav.removeAttribute('selector');
  await nav.updateComplete;
  expect(nav.selector).to.equal('section, details');
  await waitUntil(() => links().length === 2, 'the default selector matches sections and details again');
  nav.removeAttribute('label');
  await nav.updateComplete;
  expect(nav.label).to.equal('');
  expect(nav.shadowRoot!.querySelector('nav')!.getAttribute('aria-label')).to.equal('Navigation');
  nav.removeAttribute('for');
  await nav.updateComplete;
  expect(nav.for).to.equal('');
  expect(links()).to.have.lengthOf(0);
});

it('observes attributes named in a selector with whitespace inside the brackets', async () => {
  const page = await fixture<HTMLElement>(html`<main id="spaced">
    <lr-section-nav for="spaced" selector="[ data-chapter ]"></lr-section-nav>
    <section aria-label="One"></section><section aria-label="Two"></section>
  </main>`);
  const nav = page.querySelector<LyraSectionNav>('lr-section-nav')!;
  const links = () => nav.shadowRoot!.querySelectorAll('a').length;
  await nav.updateComplete;
  expect(links()).to.equal(0);
  page.querySelectorAll('section')[1]!.setAttribute('data-chapter', '');
  await waitUntil(() => links() === 1, 'a matched attribute write re-collects the sections');
});

it('gives the focused current link a ring that contrasts with its forced-colors fill', async () => {
  try {
    await setForcedColors('active');
  } catch {
    return;
  }
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const page = await fixture<HTMLElement>(html`<article id="fc-focus" style="height:200px;overflow:auto">
      <lr-section-nav for="fc-focus"></lr-section-nav>
      <section style="height:180px" aria-label="First"></section>
      <section style="height:180px" aria-label="Second"></section>
    </article>`);
    const nav = page.querySelector<LyraSectionNav>('lr-section-nav')!;
    await waitUntil(() => nav.shadowRoot!.querySelector('a[aria-current="location"]') !== null);
    const current = nav.shadowRoot!.querySelector<HTMLElement>('a[aria-current="location"]')!;
    await focusByKeyboard(current);
    await waitUntil(() => current.matches(':focus-visible'));
    const style = getComputedStyle(current);
    expect(style.outlineStyle).to.equal('solid');
    // The ring must not take the Highlight system colour its own forced-colors fill uses.
    const probe = document.createElement('span');
    probe.style.outline = '1px solid Highlight';
    page.append(probe);
    expect(style.outlineColor).to.not.equal(getComputedStyle(probe).outlineColor);
  } finally {
    await setForcedColors('none');
  }
});

describe('reading line under sticky bars', () => {
  it('starts below a sticky navigation offset by --lr-section-nav-inset', async () => {
    const viewport = await fixture<HTMLElement>(html`<div id="inset-scope" style="overflow:auto;height:400px">
      <lr-section-nav for="inset-scope" style="--lr-section-nav-inset:100px;height:40px;overflow:hidden"></lr-section-nav>
      ${[1, 2, 3, 4, 5, 6, 7, 8].map(n => html`<section id=${`inset-${n}`} style="height:100px;margin:0"><h2 style="margin:0">S${n}</h2></section>`)}
    </div>`);
    const nav = viewport.querySelector<LyraSectionNav>('lr-section-nav')!;
    const active = () => nav.shadowRoot!.querySelector('a[aria-current="location"]')?.getAttribute('href');
    await waitUntil(() => active() !== undefined);
    viewport.scrollTop = 230;
    await waitUntil(() => active() === '#inset-4', 'sections hidden behind the stuck bar never become current');
  });

  it('ignores a sticky navigation beside the container', async () => {
    const page = await fixture<HTMLElement>(html`<div style="display:flex;align-items:flex-start">
      <aside style="inline-size:150px;flex:none;position:sticky;top:0">
        <lr-section-nav for="side-scope" style="height:300px"></lr-section-nav>
      </aside>
      <main id="side-scope" style="flex:1">
        ${[1, 2, 3, 4, 5].map(n => html`<section id=${`side-${n}`} style="height:100px;margin:0"><h2 style="margin:0">S${n}</h2></section>`)}
      </main>
    </div>`);
    const nav = page.querySelector<LyraSectionNav>('lr-section-nav')!;
    const active = () => nav.shadowRoot!.querySelector('a[aria-current="location"]')?.getAttribute('href');
    await waitUntil(() => active() !== undefined);
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    expect(active()).to.equal('#side-2');
  });
});

it('keeps a non-empty host aria-label over an empty accessibleLabel property', async () => {
  const nav = await fixture<LyraSectionNav>(html`<lr-section-nav aria-label="On this page"></lr-section-nav>`);
  const name = () => nav.shadowRoot!.querySelector('nav')!.getAttribute('aria-label');
  nav.accessibleLabel = '';
  await nav.updateComplete;
  expect(name()).to.equal('On this page');
  nav.setAttribute('aria-label', '');
  await nav.updateComplete;
  expect(name(), 'an empty host attribute still opts out').to.equal('');
});

it('lets an empty accessibleLabel property opt out of the default name without a host aria-label', async () => {
  const nav = await fixture<LyraSectionNav>(html`<lr-section-nav></lr-section-nav>`);
  nav.accessibleLabel = '';
  await nav.updateComplete;
  expect(nav.shadowRoot!.querySelector('nav')!.getAttribute('aria-label')).to.equal('');
});

it('keeps Highlight fill and HighlightText foreground on hovered current links under forced colors', async () => {
  const page = await fixture<HTMLElement>(html`<div id="fc-hover">
    <lr-section-nav for="fc-hover" data-lr-theme-scope style="--lr-transition-fast: 0ms"></lr-section-nav>
    <section id="one" style="height:240px"><h2>One</h2></section>
  </div>`);
  const nav = page.querySelector<LyraSectionNav>('lr-section-nav')!;
  const currentLink = () => nav.shadowRoot!.querySelector<HTMLAnchorElement>('a[aria-current="location"]');
  await waitUntil(() => currentLink() !== null);
  const link = currentLink()!;
  await setForcedColors('active');
  try {
    const resting = getComputedStyle(link);
    const probe = document.createElement('span');
    probe.style.backgroundColor = 'Highlight';
    probe.style.color = 'HighlightText';
    page.append(probe);
    const expected = getComputedStyle(probe);
    expect(resting.backgroundColor).to.equal(expected.backgroundColor);
    expect(resting.color).to.equal(expected.color);
    const rect = link.getBoundingClientRect();
    const { sendMouse, resetMouse } = await import('../../../../test/wtr-mouse.js');
    try {
      await sendMouse({ type: 'move', position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)] });
      await waitUntil(() => link.matches(':hover'));
      const hovered = getComputedStyle(link);
      expect(hovered.backgroundColor).to.equal(expected.backgroundColor);
      expect(hovered.color).to.equal(expected.color);
    } finally {
      await resetMouse();
    }
  } finally {
    await setForcedColors('none');
  }
});

for (const name of ['getRootNode', 'contains', 'getBoundingClientRect', 'querySelectorAll', 'closest']) {
  it(`links and jumps to the sections of a form with a control named ${name}`, async () => {
    const page = await fixture<HTMLElement>(html`<div><lr-section-nav for="survey"></lr-section-nav>
      <form id="survey"><input name=${name} aria-label="Field"><section id="profile" aria-label="Profile">Text</section></form></div>`);
    const root = page.querySelector('lr-section-nav')!.shadowRoot!;
    expect([...root.querySelectorAll('a')].map(a => a.textContent)).to.deep.equal(['Profile']);
    await waitUntil(() => root.querySelector('a[aria-current="location"]') !== null, 'the section is measured');
    root.querySelector('a')!.click();
    expect(document.activeElement?.id).to.equal('profile');
  });
}

for (const attribute of ['hidden', 'inert']) {
  it(`follows ${attribute} on an element around the container, and a move out of it`, async () => {
    const page = await fixture<HTMLElement>(html`<div><lr-section-nav for="topics"></lr-section-nav>
      <div class="wrapper"><article id="topics"><section id="a" aria-label="A"></section></article></div></div>`);
    const wrapper = page.querySelector('.wrapper')!;
    const count = () => page.querySelector('lr-section-nav')!.shadowRoot!.querySelectorAll('a').length;
    expect(count()).to.equal(1);
    wrapper.toggleAttribute(attribute, true);
    await waitUntil(() => count() === 0, 'the link leaves');
    wrapper.toggleAttribute(attribute, false);
    await waitUntil(() => count() === 1, 'the link returns');
    wrapper.toggleAttribute(attribute, true);
    await waitUntil(() => count() === 0, 'the link leaves again');
    page.append(page.querySelector('#topics')!);
    await waitUntil(() => count() === 1, 'the moved container is read again');
  });
}

for (const name of ['focus', 'scrollIntoView', 'tabIndex', 'getAttribute', 'setAttribute', 'removeAttribute', 'textContent']) {
  for (const tabindex of [true, false]) {
    it(`jumps to a form with a control named ${name}, ${tabindex ? 'with' : 'without'} a tabindex`, async () => {
      const page = await fixture<HTMLElement>(html`<div><lr-section-nav for="topics" selector="form"></lr-section-nav>
        <div id="topics" style="block-size: 100px; overflow: auto"><div style="block-size: 400px"></div>
          <form id="survey" role="heading" aria-level="2" style="block-size: 300px"><input name=${name} aria-label="Field">Survey</form></div></div>`);
      const form = page.querySelector('form')!;
      if (tabindex) Element.prototype.setAttribute.call(form, 'tabindex', '-1');
      const nav = page.querySelector<LyraSectionNav>('lr-section-nav')!;
      await waitUntil(() => nav.shadowRoot!.querySelector('a') !== null, 'the form is linked');
      nav.shadowRoot!.querySelector('a')!.click();
      expect(document.activeElement?.id).to.equal('survey');
      await waitUntil(() => page.querySelector('#topics')!.scrollTop > 300, 'the form is scrolled to');
      nav.remove();
      expect(Element.prototype.hasAttribute.call(form, 'tabindex')).to.equal(tabindex);
    });
  }
}

it('uses the focus and scrolling of a custom element destination', async () => {
  const calls: string[] = [];
  const page = await fixture<HTMLElement>(html`<div><lr-section-nav for="topics" selector="x-section-target"></lr-section-nav>
    <div id="topics"><x-section-target id="own" aria-label="Own" tabindex="-1"></x-section-target></div></div>`);
  Object.assign(page.querySelector('#own')!, { focus: () => calls.push('focus'), scrollIntoView: () => calls.push('scroll') });
  page.querySelector('lr-section-nav')!.shadowRoot!.querySelector('a')!.click();
  expect(calls).to.deep.equal(['focus', 'scroll']);
});
