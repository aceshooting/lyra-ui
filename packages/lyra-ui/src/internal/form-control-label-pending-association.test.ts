import { expect, waitUntil } from '@open-wc/testing';
import '../components/lr-checkbox.js';
import type { LyraCheckbox } from '../components/lr-checkbox.js';
import { tag } from './prefix.js';

it('discovers implicit and explicit labels when competing controls stop owning them', async () => {
  const panel = document.createElement('div');
  const controls: LyraCheckbox[] = [];
  const labels: HTMLLabelElement[] = [];
  const blockers: HTMLInputElement[] = [];
  for (const kind of ['implicit', 'explicit']) {
    const host = document.createElement('div');
    const root = host.attachShadow({ mode: 'open' });
    const label = document.createElement('label');
    label.textContent = kind;
    const blocker = document.createElement('input');
    const control = document.createElement(tag('checkbox')) as LyraCheckbox;
    control.id = 'choice';
    if (kind === 'implicit') {
      label.append(blocker, control);
      root.append(label);
    } else {
      label.htmlFor = control.id;
      blocker.id = control.id;
      root.append(label, blocker, control);
    }
    panel.append(host);
    labels.push(label);
    controls.push(control);
    blockers.push(blocker);
  }
  document.body.append(panel);
  const name = (index: number) => controls[index]!.shadowRoot!
    .querySelector<HTMLElement>('[role="checkbox"],input')!.getAttribute('aria-label');
  try {
    await Promise.all(controls.map(control => control.updateComplete));
    expect(labels.every((label, index) => label.control === blockers[index])).to.equal(true);
    blockers[0]!.remove();
    blockers[1]!.removeAttribute('id');
    await waitUntil(() => name(0) === 'implicit' && name(1) === 'explicit');
    labels[0]!.firstChild!.textContent = 'Updated implicit label';
    await waitUntil(() => name(0) === 'Updated implicit label');
    expect(name(1)).to.equal('explicit');
  } finally { panel.remove(); }
});
