import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-random-content.js';
import type { LyraRandomContent } from '../../lr-random-content.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import { shownChild, shownIds, stubRandomSequence } from '../../../../test/random-content-fixtures.js';

it('explicitly stops the rendered ::slotted entrance animation under prefers-reduced-motion', async () => {
  // The shared reduced-motion rule in tokens.styles.ts only reaches the
  // shadow tree, not ::slotted() content, so activate this component's media rule and assert the
  // rendered result rather than merely matching stylesheet text.
  const el = (await fixture(html`
    <lr-random-content animation="fade"
      ><div>One</div>
      <div>Two</div></lr-random-content
    >
  `)) as LyraRandomContent;
  await el.updateComplete;
  const shown = shownChild(el);
  expect(getComputedStyle(shown).animationName).to.equal('lr-random-content-fade-in');
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    expect(getComputedStyle(shown).animationName).to.equal('none');
    return;
  }
  try {
    await setReducedMotion('reduce');
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    expect(getComputedStyle(shown).animationName).to.equal('none');
  } finally {
    await setReducedMotion('no-preference');
  }
});

it('reflects the animation attribute and gates the matching keyframe', async () => {
  const el = (await fixture(html`
    <lr-random-content animation="fade-up">
      <div>1</div>
      <div>2</div>
    </lr-random-content>
  `)) as LyraRandomContent;
  await el.updateComplete;
  expect(el.getAttribute('animation')).to.equal('fade-up');
  expect(getComputedStyle(shownChild(el)).animationName).to.equal('lr-random-content-fade-in-up');
});

it('gives an inline candidate a transformable box and real directional travel', async () => {
  const el = (await fixture(html`
    <lr-random-content animation="fade-left" style="--animation-duration: 10s">
      <span id="inline-candidate">Inline candidate</span>
      <span>Other</span>
    </lr-random-content>
  `)) as LyraRandomContent;
  await el.updateComplete;
  const shown = shownChild(el);

  expect(getComputedStyle(shown).display).to.equal('inline-block');
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const animation = shown
    .getAnimations()
    .find(
      (candidate) =>
        'animationName' in candidate && candidate.animationName === 'lr-random-content-fade-in-left',
    );
  expect(animation).to.exist;
  const keyframes = (animation!.effect as KeyframeEffect).getKeyframes();
  expect(keyframes.some((frame) => frame['transform'] !== undefined && frame['transform'] !== 'none')).to.be.true;
});

it('supports mapped short animation CSS aliases while retaining the existing long names', async () => {
  const upstream = (await fixture(html`
    <lr-random-content
      animation="fade-up"
      style="--animation-duration: 3s; --animation-easing: steps(2); --animation-translate: 12px"
      ><div>One</div>
      <div>Two</div></lr-random-content
    >
  `)) as LyraRandomContent;
  const upstreamStyle = getComputedStyle(shownChild(upstream));
  expect(upstreamStyle.animationDuration).to.equal('3s');
  expect(upstreamStyle.animationTimingFunction).to.equal('steps(2)');

  const short = (await fixture(html`
    <lr-random-content
      animation="fade-up"
      style="--lr-animation-duration: 2s; --lr-animation-easing: linear; --lr-animation-translate: 10px"
      ><div>One</div>
      <div>Two</div></lr-random-content
    >
  `)) as LyraRandomContent;
  const shortStyle = getComputedStyle(shownChild(short));
  expect(shortStyle.animationDuration).to.equal('2s');
  expect(shortStyle.animationTimingFunction).to.equal('linear');
  expect(shortStyle.getPropertyValue('--lr-animation-translate').trim()).to.equal('10px');

  const legacy = (await fixture(html`
    <lr-random-content
      animation="fade"
      style="--lr-random-content-animation-duration: 4s; --lr-random-content-animation-easing: ease-in"
      ><div>One</div>
      <div>Two</div></lr-random-content
    >
  `)) as LyraRandomContent;
  const legacyStyle = getComputedStyle(shownChild(legacy));
  expect(legacyStyle.animationDuration).to.equal('4s');
  expect(legacyStyle.animationTimingFunction).to.equal('ease-in');
});

it('treats invalid runtime animation as none and invalid mode as unique', async () => {
  const el = (await fixture(html`
    <lr-random-content animation="invalid" mode="invalid">
      <div id="a">One</div>
      <div id="b">Two</div>
    </lr-random-content>
  `)) as LyraRandomContent;
  expect(getComputedStyle(shownChild(el)).animationName).to.equal('none');

  const previous = shownIds(el)[0]!;
  const samePick = previous === 'a' ? 0 : 0.99;
  const differentPick = previous === 'a' ? 0.99 : 0;
  const restore = stubRandomSequence([samePick, differentPick]);
  try {
    el.randomize();
    expect(shownIds(el)).to.deep.equal([previous === 'a' ? 'b' : 'a']);
  } finally {
    restore();
  }
});

it('reacts to prefers-reduced-motion changing after mount', async () => {
  // Captures the media-query listener so the preference can flip while the component is live --
  // the only way to reach the change handler, since the real query can't be driven from the page.
  const originalMatchMedia = window.matchMedia;
  const listeners = new Set<EventListenerOrEventListenerObject>();
  let matches = false;
  window.matchMedia = (query: string) => {
    const nativeQuery = originalMatchMedia.call(window, query);
    return new Proxy(nativeQuery, {
      get(target, property) {
        if (property === 'matches') {
          return query === '(prefers-reduced-motion: reduce)' ? matches : false;
        }
        if (property === 'addEventListener') {
          return (type: string, listener: EventListenerOrEventListenerObject | null) => {
            if (type === 'change' && listener) listeners.add(listener);
          };
        }
        if (property === 'removeEventListener') {
          return (type: string, listener: EventListenerOrEventListenerObject | null) => {
            if (type === 'change' && listener) listeners.delete(listener);
          };
        }
        const value = Reflect.get(target, property, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  };

  const dispatchPreference = (nextMatches: boolean): void => {
    const event = new MediaQueryListEvent('change', {
      matches: nextMatches,
      media: '(prefers-reduced-motion: reduce)',
    });
    for (const listener of [...listeners]) {
      if (typeof listener === 'function') listener.call(window, event);
      else listener.handleEvent(event);
    }
  };

  try {
    const el = (await fixture(html`
      <lr-random-content autoplay autoplay-interval="1000">
        <div id="a">A</div>
        <div id="b">B</div>
      </lr-random-content>
    `)) as LyraRandomContent;
    await el.updateComplete;
    expect((el as unknown as { reduceMotion: boolean }).reduceMotion).to.be.false;

    matches = true;
    dispatchPreference(true);
    await el.updateComplete;
    expect((el as unknown as { reduceMotion: boolean }).reduceMotion, 'the preference is adopted').to.be.true;

    matches = false;
    dispatchPreference(false);
    await el.updateComplete;
    expect((el as unknown as { reduceMotion: boolean }).reduceMotion).to.be.false;
  } finally {
    window.matchMedia = originalMatchMedia;
  }
});

it('normalizes an initial, removed, or programmatic unsupported animation to none', async () => {
  const initial = await fixture<LyraRandomContent>(html`<lr-random-content animation="spin"><div>A</div></lr-random-content>`);
  expect(initial.animation).to.equal('none');
  expect(initial.getAttribute('animation')).to.equal('none');

  const el = await fixture<LyraRandomContent>(html`<lr-random-content animation="fade"><div>A</div></lr-random-content>`);
  el.removeAttribute('animation');
  await el.updateComplete;
  expect(el.animation).to.equal('none');
  el.setAttribute('animation', 'spin');
  await el.updateComplete;
  expect(el.animation).to.equal('none');
  expect(el.getAttribute('animation')).to.equal('none');
  Reflect.set(el, 'animation', 'invalid');
  await el.updateComplete;
  expect(el.animation).to.equal('none');
  expect(el.getAttribute('animation')).to.equal('none');
});
