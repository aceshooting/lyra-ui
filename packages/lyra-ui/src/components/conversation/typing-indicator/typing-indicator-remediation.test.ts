import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-typing-indicator.js';
import type { LyraTypingIndicator } from '../../lr-typing-indicator.js';

it('restores localized naming on removed label and accepts later caller copy', async () => {
  const el = await fixture<LyraTypingIndicator>(html`<lr-typing-indicator label="Caller copy" .strings=${{ thinking: 'Working now' }}></lr-typing-indicator>`);
  el.removeAttribute('label');
  await el.updateComplete;
  expect(el.label).to.equal(null);
  expect(el.getAttribute('aria-label')).to.equal('Working now');
  el.setAttribute('label', '');
  await el.updateComplete;
  expect(el.label).to.equal('');
  expect(el.getAttribute('aria-label')).to.equal('Working now');
  el.setAttribute('label', 'Again');
  await el.updateComplete;
  expect(el.getAttribute('aria-label')).to.equal('Again');
});

it('announces its label through the shared polite sink on mount and on label change', async () => {
  const sinkText = () =>
    [...document.querySelectorAll(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"] > *`)].map((node) => node.textContent);
  const el = await fixture<LyraTypingIndicator>(html`<lr-typing-indicator label="Drafting"></lr-typing-indicator>`);
  await waitUntil(() => sinkText().includes('Drafting'), 'the mount is announced');
  el.label = 'Searching';
  await waitUntil(() => sinkText().includes('Searching'), 'a label change is announced');
});

it('keeps deriving its name after hydrating its own server-rendered label', async () => {
  const container = await fixture<HTMLDivElement & { setHTMLUnsafe(value: string): void }>(html`<div></div>`);
  container.setHTMLUnsafe('<lr-typing-indicator role="status" aria-label="Thinking…"><template shadowrootmode="open"></template></lr-typing-indicator><lr-typing-indicator role="status" aria-label="Author name"><template shadowrootmode="open"></template></lr-typing-indicator>');
  const [generated, authored] = [...container.children] as LyraTypingIndicator[];
  await waitUntil(() => generated!.hasUpdated && authored!.hasUpdated);
  generated!.label = 'Drafting';
  authored!.label = 'Drafting';
  await Promise.all([generated!.updateComplete, authored!.updateComplete]);
  expect([generated!.getAttribute('aria-label'), authored!.getAttribute('aria-label')]).to.deep.equal(['Drafting', 'Author name']);
});

it('announces a label that changed while it was detached once it reconnects', async () => {
  const sinkText = () =>
    [...document.querySelectorAll(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"] > *`)].map((node) => node.textContent);
  const wrapper = await fixture<HTMLDivElement>(html`<div><lr-typing-indicator label="Drafting"></lr-typing-indicator></div>`);
  const el = wrapper.querySelector<LyraTypingIndicator>('lr-typing-indicator')!;
  await waitUntil(() => sinkText().includes('Drafting'), 'the mount is announced');
  el.remove();
  el.label = 'Searching';
  await el.updateComplete;
  wrapper.append(el);
  await waitUntil(() => sinkText().includes('Searching'), 'the detached label change is announced on reconnect');
});

it('keeps every shape visible under forced colors and app-level reduced motion', async () => {
  const el = await fixture<LyraTypingIndicator>(html`<lr-typing-indicator style="--_lr-motion-animation: none"></lr-typing-indicator>`);
  const dots = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="dot"]')];
  expect(dots.map((dot) => getComputedStyle(dot).opacity)).to.deep.equal(['1', '1', '1']);
  await setForcedColors('active');
  try {
    if (!matchMedia('(forced-colors: active)').matches) return;
    const probe = document.createElement('span');
    probe.style.color = 'CanvasText';
    el.parentElement!.append(probe);
    const canvasText = getComputedStyle(probe).color;
    for (const shape of ['dots', 'pulse', 'cursor'] as const) {
      el.shape = shape;
      await el.updateComplete;
      const painted = el.shadowRoot!.querySelector<HTMLElement>('[part="dot"], [part="pulse"], [part="cursor"]')!;
      expect(getComputedStyle(painted).backgroundColor, shape).to.equal(canvasText);
    }
  } finally {
    await setForcedColors('none');
  }
});

it('wraps a long visible label inside a narrow allocation with a readable line height', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size: 120px">
    <lr-typing-indicator label-placement="after" label="Wärmeübertragungsleistungsberechnung läuft gerade"></lr-typing-indicator>
  </div>`);
  const el = wrapper.querySelector<LyraTypingIndicator>('lr-typing-indicator')!;
  const label = el.shadowRoot!.querySelector<HTMLElement>('[part="label"]')!;
  expect(el.getBoundingClientRect().width).to.be.at.most(120.5);
  expect(label.scrollWidth).to.be.at.most(label.clientWidth + 1);
  const style = getComputedStyle(label);
  expect(Number.parseFloat(style.lineHeight)).to.be.greaterThan(Number.parseFloat(style.fontSize));
});
