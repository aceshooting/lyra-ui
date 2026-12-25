import { expect } from '@open-wc/testing';
import { maxCssTime, parseCssTime, parseCssTimeToken, waitForTransitionSettle } from './css-motion-time.js';

it('parses computed CSS times with the existing permissive unit rule', () => {
  for (const [input, expected] of [
    ['0ms', 0],
    [' 1.5ms ', 1.5],
    ['.25s', 250],
    [' -0.02s ', -20],
    ['', 0],
    ['invalid', 0],
    ['Infinitys', 0],
    ['12px', 0],
  ] as const) {
    expect(parseCssTime(input)).to.equal(expected);
  }
});

it('takes independent zero-floored maxima from duration and delay lists', () => {
  expect(maxCssTime('0ms, .2s, 17ms')).to.equal(200);
  expect(maxCssTime('invalid, -12ms, -0.2s')).to.equal(0);
  expect(maxCssTime('.1s, .3s') + maxCssTime('.4s, 0ms')).to.equal(700);
  expect(maxCssTime('')).to.equal(0);
});

it('parses a leading authored time token with sign, exponent and either unit case', () => {
  expect(parseCssTimeToken('.2S')).to.deep.equal({ ms: 200, rest: '' });
  expect(parseCssTimeToken(' +1.5E1ms ease-out ')).to.deep.equal({ ms: 15, rest: 'ease-out' });
  expect(parseCssTimeToken('-20ms')).to.deep.equal({ ms: -20, rest: '' });
  for (const bad of ['', 'ms', '1', '1px', '1e999s', 'ease 1s', '1sx']) expect(parseCssTimeToken(bad), bad).to.equal(undefined);
});

it('settles on transition cancellation and ignores descendants', async () => {
  const surface = document.createElement('div');
  const child = document.createElement('span');
  surface.style.transitionDuration = '1s';
  surface.append(child);
  document.body.append(surface);
  try {
    const watch = waitForTransitionSettle(surface, surface);
    expect(watch.pending).to.equal(true);
    let settled = false;
    void watch.finished.then(() => { settled = true; });
    child.dispatchEvent(new Event('transitioncancel', { bubbles: true }));
    await Promise.resolve();
    expect(settled).to.equal(false);
    surface.dispatchEvent(new Event('transitioncancel'));
    await watch.finished;
  } finally {
    surface.remove();
  }
});

it('ignores a stale transition event while the exit transition is still running', async () => {
  const surface = document.createElement('div');
  surface.style.transition = 'opacity 1s linear';
  surface.style.opacity = '1';
  document.body.append(surface);
  try {
    getComputedStyle(surface).opacity;
    surface.style.opacity = '0';
    getComputedStyle(surface).opacity;
    expect(surface.getAnimations().map(animation => animation.playState)).to.deep.equal(['running']);
    const watch = waitForTransitionSettle(surface, surface);
    let settled = false;
    void watch.finished.then(() => { settled = true; });
    // A superseded transition's cancel event is dispatched a frame late, after the new wait began.
    surface.dispatchEvent(new Event('transitioncancel'));
    surface.dispatchEvent(new Event('transitionend'));
    await new Promise(resolve => requestAnimationFrame(resolve));
    expect(settled).to.equal(false);
    // The running exit transition's own cancellation still settles well before the fallback.
    const started = performance.now();
    surface.style.transition = 'none';
    await watch.finished;
    expect(performance.now() - started).to.be.below(500);
  } finally {
    surface.remove();
  }
});

it('settles animation cancellation and explicit teardown', async () => {
  const surface = document.createElement('div');
  surface.style.animationDuration = '1s';
  document.body.append(surface);
  try {
    const animation = waitForTransitionSettle(surface, surface, { includeAnimation: true });
    expect(animation.pending).to.equal(true);
    surface.dispatchEvent(new Event('animationcancel'));
    await animation.finished;
    const canceled = waitForTransitionSettle(surface, surface, { includeAnimation: true });
    canceled.cancel();
    await canceled.finished;
  } finally {
    surface.remove();
  }
});

it('ends a surface wait once when it is cancelled more than once', async () => {
  const surface = document.body.appendChild(document.createElement('div'));
  surface.style.transition = 'opacity 20s';
  try {
    const wait = waitForTransitionSettle(surface, surface);
    expect(wait.pending).to.equal(true);
    wait.cancel();
    wait.cancel();
    await wait.finished;
  } finally {
    surface.remove();
  }
});
