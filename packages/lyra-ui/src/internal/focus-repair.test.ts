import { expect, fixture, html } from '@open-wc/testing';
import { preserveFocusAcross, restoreComposedFocus } from './focus-repair.js';

describe('focus repair', () => {
  async function toolbar() {
    return fixture<HTMLElement>(html`
      <div tabindex="-1">
        <button id="a">A</button><button id="b">B</button>
      </div>
      <button id="outside">Out</button>`).then(host => ({
        host,
        a: host.querySelector<HTMLButtonElement>('#a')!,
        b: host.querySelector<HTMLButtonElement>('#b')!,
        outside: host.parentElement!.querySelector<HTMLButtonElement>('#outside')!,
      }));
  }

  it('never strands focus on body after disabling the focused control', async () => {
    const { host, a, b } = await toolbar();
    a.focus();
    preserveFocusAcross(host, () => { a.disabled = true; });
    expect(document.activeElement === b).to.equal(true);
  });

  it('prefers the supplied fallback and survives removal of the focused control', async () => {
    const { host, a, b } = await toolbar();
    a.focus();
    preserveFocusAcross(host, () => a.remove(), () => b);
    expect(document.activeElement === b).to.equal(true);
  });

  it('falls back to the host when nothing inside can take focus', async () => {
    const { host, a, b } = await toolbar();
    a.focus();
    preserveFocusAcross(host, () => { a.disabled = true; b.disabled = true; });
    expect(document.activeElement === host).to.equal(true);
  });

  it('leaves unrelated focus untouched', async () => {
    const { host, a, outside } = await toolbar();
    outside.focus();
    preserveFocusAcross(host, () => { a.disabled = true; });
    expect(document.activeElement === outside).to.equal(true);
  });

  it('restores after a later render when told focus was inside', async () => {
    const { host, a, b } = await toolbar();
    a.focus();
    a.remove();
    restoreComposedFocus(host, false);
    expect(document.activeElement === document.body).to.equal(true);
    restoreComposedFocus(host, true);
    expect(document.activeElement === b).to.equal(true);
  });

  it('focuses an available same-document fallback directly without scanning host descendants', async () => {
    const host = await fixture<HTMLElement>(html`<div tabindex="-1">
      <button id="gone">Gone</button>
      <button id="sibling">Sibling</button>
      <button id="fallback">Fallback</button>
    </div>`);
    const gone = host.querySelector<HTMLButtonElement>('#gone')!;
    const sibling = host.querySelector<HTMLButtonElement>('#sibling')!;
    const fallback = host.querySelector<HTMLButtonElement>('#fallback')!;

    let siblingStyleReads = 0;
    const originalGetComputedStyle = window.getComputedStyle;
    window.getComputedStyle = ((element: Element, pseudo?: string | null) => {
      if (element === sibling) siblingStyleReads += 1;
      return originalGetComputedStyle.call(window, element, pseudo);
    }) as typeof window.getComputedStyle;

    try {
      gone.focus();
      gone.remove();
      restoreComposedFocus(host, true, fallback);
      expect(document.activeElement?.id).to.equal('fallback');
      expect(siblingStyleReads, 'unrelated sibling was not traversed when fallback succeeded').to.equal(0);
    } finally {
      window.getComputedStyle = originalGetComputedStyle;
    }
  });

  it('ignores a foreign-document fallback and falls back to surviving targets in host', async () => {
    const { host, a, b } = await toolbar();
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const foreignButton = frame.contentDocument!.createElement('button');
      foreignButton.textContent = 'Foreign';
      frame.contentDocument!.body.append(foreignButton);
      a.focus();
      a.remove();
      restoreComposedFocus(host, true, foreignButton);
      expect(document.activeElement?.id).to.equal(b.id);
    } finally {
      frame.remove();
    }
  });
});
