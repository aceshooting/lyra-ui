import { expect, fixture, waitUntil } from '@open-wc/testing';
import '../../lr-combobox.js';
import '../../lr-select.js';

type Field = HTMLElement & { open: boolean; updateComplete: Promise<unknown> };

for (const kind of ['select', 'combobox']) {
  const wrap = async (wrapper: Element, options: string) => {
    wrapper.attachShadow({ mode: 'open' }).innerHTML = `<lr-${kind} label="Choice">${options}</lr-${kind}>`;
    const field = wrapper.shadowRoot!.firstElementChild as Field;
    await field.updateComplete;
    field.open = true;
    const rows = (): string => [...field.shadowRoot!.querySelectorAll('[part~="option"]')].map((row) => row.textContent!.trim()).join();
    const shows = async (expected: string): Promise<void> => {
      await waitUntil(() => rows() === expected, `rows ${expected}`);
      await new Promise(requestAnimationFrame);
      await field.updateComplete;
      expect(rows()).to.equal(expected);
    };
    return { shows };
  };

  const wrapped = async (light: string, options: string) => {
    const wrapper = await fixture<HTMLElement>(`<div>${light}</div>`);
    return { wrapper, ...await wrap(wrapper, options) };
  };

  describe(`lr-${kind} content forwarded by a wrapper`, () => {
    it('keeps all options when content forwarded into one of them changes', async () => {
      const { wrapper, shows } = await wrapped('One', '<lr-option value="s"><slot></slot></lr-option><lr-option value="p">Plain</lr-option>');
      await shows('One,Plain');
      wrapper.firstChild!.nodeValue = 'Two';
      await shows('Two,Plain');
      wrapper.replaceChildren('Three');
      await shows('Three,Plain');
    });

    it('shows text that is replaced behind two nested wrappers', async () => {
      const outer = await fixture<HTMLElement>('<div>One</div>');
      outer.attachShadow({ mode: 'open' }).innerHTML = '<div><slot></slot></div>';
      const { shows } = await wrap(outer.shadowRoot!.firstElementChild!, '<lr-option value="s"><slot></slot></lr-option><lr-option value="p">Plain</lr-option>');
      await shows('One,Plain');
      outer.firstChild!.nodeValue = 'Two';
      await shows('Two,Plain');
      outer.replaceChildren('Three');
      await shows('Three,Plain');
    });

    it('follows the options in one of two forwarded slots', async () => {
      const { wrapper, shows } = await wrapped('<lr-option value="a">A</lr-option><lr-option value="b" slot="more">B</lr-option>', '<slot></slot><slot name="more"></slot>');
      await shows('A,B');
      const late = document.createElement('lr-option');
      late.textContent = 'C';
      wrapper.append(late);
      await shows('A,C,B');
      late.remove();
      await shows('A,B');
    });
  });
}
