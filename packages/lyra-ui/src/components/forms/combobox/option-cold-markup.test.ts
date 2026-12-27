import { expect } from '@open-wc/testing';
import type { LyraOption } from './option.class.js';

// Its own file: the markup must exist before any definition does, as on a page that loads its
// scripts last. `lr-select.js` defines `lr-option` first.
it('lr-select and lr-combobox: options older than the definitions share one observer for each field', async () => {
  expect(customElements.get('lr-option')).to.equal(undefined);
  const box = document.createElement('div');
  box.innerHTML = ['select', 'combobox'].map((kind) => `<lr-${kind} label="Choice">${Array.from({ length: 40 }, (_, index) =>
    `<lr-option value="v${index}">Option ${index}</lr-option>`).join('')}</lr-${kind}>`).join('');
  document.body.append(box);
  const observe = MutationObserver.prototype.observe;
  const optionObservers = new Set<MutationObserver>();
  MutationObserver.prototype.observe = function (target, options) {
    if ((target as Element).localName === 'lr-option') optionObservers.add(this);
    observe.call(this, target, options);
  };
  try {
    await import('../../lr-select.js');
    await import('../../lr-combobox.js');
    for (const field of box.children as unknown as Iterable<HTMLElement & { open: boolean; updateComplete: Promise<unknown> }>) {
      const options = [...field.querySelectorAll<LyraOption>('lr-option')];
      await Promise.all(options.map((option) => option.updateComplete));
      await field.updateComplete;
      let changes = 0;
      options[7]!.addEventListener('lr-option-change', () => { changes += 1; });
      options[7]!.firstChild!.nodeValue = 'Renamed';
      expect(options[7]!.label).to.equal('Renamed');
      await Promise.resolve();
      expect(changes, 'the shared observer reports the change').to.equal(1);
    }
    expect(optionObservers.size).to.equal(0);
  } finally {
    MutationObserver.prototype.observe = observe;
    box.remove();
  }
});
