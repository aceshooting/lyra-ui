import { expect, fixture } from '@open-wc/testing';
import { twoFrames } from '../../test/frames.js';
import '../components/lr-chip.js';
import '../components/lr-empty.js';
import '../components/lr-known-date.js';
import '../components/lr-menu-item.js';
import '../components/lr-menubar-item.js';
import '../components/lr-message-feedback.js';
import '../components/lr-option.js';
import '../components/lr-progress-bar.js';
import '../components/lr-progress-ring.js';
import '../components/lr-responsive-panel.js';
import '../components/lr-spinner.js';
import '../components/lr-tag.js';
import '../components/lr-toast-item.js';
import '../components/lr-widget.js';

const part = (host: Element, name: string) => host.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`)!;

const progressName = (host: Element) => host.shadowRoot!.querySelector('[role="progressbar"]')!.getAttribute('aria-label');

const cases: { open: string; slot?: string; visible: unknown; hidden: unknown; /** Reads the text only when it renders. */ once?: true; read: (host: any) => unknown }[] = [
  {
    open: 'lr-widget heading-level="2" expandable', slot: 'label', visible: ['Secret', 'heading'], hidden: [null, null],
    read: (host) => [host.labelSlotText ?? null, part(host, 'label').getAttribute('role')],
  },
  { open: 'lr-option value="v"', visible: 'Secret', hidden: '', read: (host) => host.defaultLabel },
  { open: 'lr-menu-item', visible: 'Secret', hidden: '', read: (host) => host.getTextLabel() },
  { open: 'lr-menubar-item', visible: 'Secret', hidden: '', read: (host) => host.textLabel },
  {
    open: 'lr-responsive-panel mode="overlay"', slot: 'header', visible: 'Secret', hidden: 'Panel',
    read: (host) => part(host, 'panel').getAttribute('aria-label'),
  },
  { open: 'lr-chip removable', visible: 'Remove Secret', hidden: 'Remove', read: (host) => part(host, 'remove-button').getAttribute('aria-label') },
  { open: 'lr-tag with-remove', visible: 'Remove Secret', hidden: 'Remove', read: (host) => part(host, 'remove-button').getAttribute('aria-label') },
  { open: 'lr-spinner label-placement="after"', visible: 'Secret', hidden: 'Loading…', read: progressName },
  { open: 'lr-progress-bar', visible: 'Secret', hidden: 'Progress', read: progressName },
  { open: 'lr-progress-ring', visible: 'Secret', hidden: 'Progress', read: progressName },
  { open: 'lr-toast-item', visible: 'Secret', hidden: '', read: (host) => host.messageText },
  { open: 'lr-empty', slot: 'heading', visible: 'Secret', hidden: '', read: (host) => host.announcementText() },
  { open: 'lr-message-feedback', slot: 'error', visible: 'Secret', hidden: '', once: true, read: (host) => host.announcedError },
  { open: 'lr-known-date', slot: 'error', visible: 'Secret', hidden: '', read: (host) => host.visibleErrorText() },
];

const build = async (open: string, slot: string | undefined, hiding: string, mode: ShadowRootMode, nested: boolean, light: string) => {
  const name = open.split(' ')[0]!;
  const outer = await fixture<HTMLElement>(`<div>${light}</div>`);
  let inner: Element = outer;
  if (nested) {
    const root = outer.attachShadow({ mode });
    root.innerHTML = '<div><slot></slot></div>';
    inner = root.firstElementChild!;
  }
  const root = inner.attachShadow({ mode });
  root.innerHTML = `<${open}><slot${slot ? ` slot="${slot}"` : ''} ${hiding}></slot></${name}>`;
  return { outer, host: root.firstElementChild! };
};
const settle = async (): Promise<void> => { for (let index = 0; index < 4; index += 1) await twoFrames(); };

for (const { open, slot, visible, hidden, once, read } of cases) {
  describe(open.split(' ')[0]!, () => {
    for (const [hiding, expected] of [
      ['', visible], ['aria-hidden="true"', hidden], ['hidden', hidden], ['inert', hidden], ['style="display: none"', hidden],
    ] as const) {
      it(hiding ? `leaves out content behind a forwarding slot with ${hiding}` : 'reads content behind visible forwarding slots', async () => {
        const variants = (['open', 'closed'] as const).flatMap((mode) => [false, true].flatMap((nested) =>
          ['<span>Secret</span>', 'Secret'].flatMap((content) => [false, true].map((late) => ({ mode, nested, content, late })))));
        // All at once: one after the other needs too many frames for one test on a busy machine.
        const built = await Promise.all(variants.map(async ({ mode, nested, content, late }) => ({
          ...await build(open, slot, hiding, mode, nested, late ? '' : content), mode, nested, content, late,
        })));
        await settle();
        for (const { outer, content, late } of built) if (late) outer.innerHTML = content;
        await settle();
        const wrong = built.map(({ host, mode, nested, content, late }) =>
          `${mode}${nested ? ' nested' : ''}${late ? ' late' : ''} ${content}: ${JSON.stringify(read(host))}`)
          .filter((line) => !line.endsWith(`: ${JSON.stringify(expected)}`));
        expect(wrong).to.deep.equal([]);
      });
    }

    if (!once) it('follows a forwarding slot that is shown and hidden, and its bare text', async () => {
      const { outer, host } = await build(open, slot, 'aria-hidden="true"', 'open', false, 'Secret');
      await settle();
      const forwarding = host.querySelector('slot')!;
      const seen = [read(host)];
      forwarding.removeAttribute('aria-hidden');
      await settle();
      seen.push(read(host));
      outer.firstChild!.nodeValue = 'Changed';
      await settle();
      const changed = JSON.stringify(read(host));
      outer.firstChild!.nodeValue = 'Secret';
      forwarding.setAttribute('aria-hidden', 'true');
      await settle();
      seen.push(read(host));
      expect(seen).to.deep.equal([hidden, visible, hidden]);
      expect(changed).to.contain('Changed');
    });
  });
}

describe('lr-responsive-panel heading behind forwarding slots', () => {
  for (const mode of ['open', 'closed'] as const) {
    it(`names the panel by a visible heading, not by one in a hidden slot (${mode} root)`, async () => {
      const outer = await fixture<HTMLElement>('<div><h2 slot="a">First</h2><div slot="b"><h2>Second</h2></div></div>');
      const root = outer.attachShadow({ mode });
      root.innerHTML = '<lr-responsive-panel mode="overlay"><div slot="header">Text <slot name="a" hidden></slot><slot name="b"></slot></div></lr-responsive-panel>';
      const host = root.firstElementChild as HTMLElement & { open: boolean };
      const name = () => part(host, 'panel').getAttribute('aria-label');
      await settle();
      const seen = [name()];
      root.querySelector('slot')!.hidden = false;
      // WebKit computes the new style only for an open panel.
      host.open = true;
      await settle();
      seen.push(name());
      outer.querySelector('h2')!.firstChild!.nodeValue = 'Changed';
      await settle();
      seen.push(name());
      const parent = host.parentNode!;
      host.remove();
      outer.querySelector('h2')!.firstChild!.nodeValue = 'Moved';
      parent.append(host);
      await settle();
      seen.push(name());
      expect(seen).to.deep.equal(['Second', 'First', 'Changed', 'Moved']);
    });
  }
});

it('lr-widget neither shows nor takes a name from the fallback of an empty forwarding slot', async () => {
  const outer = await fixture<HTMLElement>('<div></div>');
  outer.attachShadow({ mode: 'open' }).innerHTML = '<lr-widget expandable heading-level="2"><slot slot="label">Fall</slot></lr-widget>';
  const host = outer.shadowRoot!.firstElementChild as any;
  const seen: unknown[] = [];
  const see = async () => { await settle(); seen.push([part(host, 'label').checkVisibility(), host.labelSlotText ?? null]); };
  await see();
  outer.textContent = 'Secret';
  await see();
  outer.replaceChildren();
  await see();
  expect(seen).to.deep.equal([[false, null], [true, 'Secret'], [false, null]]);
});
