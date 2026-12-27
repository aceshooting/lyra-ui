import { expect, fixture } from '@open-wc/testing';
import { twoFrames } from '../../test/frames.js';
import '../components/lr-option.js';
import '../components/lr-widget.js';

const part = (host: Element, name: string) => host.shadowRoot!.querySelector<HTMLElement>(`[part~="${name}"]`)!;

const cases: { open: string; slot?: string; visible: unknown; hidden: unknown; read: (host: any) => unknown }[] = [
  {
    open: 'lr-widget heading-level="2" expandable', slot: 'label', visible: ['Secret', 'heading'], hidden: [null, null],
    read: (host) => [host.labelSlotText ?? null, part(host, 'label').getAttribute('role')],
  },
  { open: 'lr-option value="v"', visible: 'Secret', hidden: '', read: (host) => host.defaultLabel },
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

for (const { open, slot, visible, hidden, read } of cases) {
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

    it('follows a forwarding slot that is shown and hidden, and its bare text', async () => {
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
