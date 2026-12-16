import { expect } from '@open-wc/testing';
import '../lr-background-runs.js';
import '../lr-connector-manager.js';
import '../lr-permission-grant.js';
import '../lr-permission-rules.js';

type Panel = HTMLElement & { updateComplete: Promise<boolean>; disabled: boolean } & Record<string, unknown>;

/** The four request/list panels of this family, each in its populated state. */
const PANELS: ReadonlyArray<readonly [string, (el: Panel) => void]> = [
  ['lr-permission-grant', (el) => {
    el.setAttribute('request-id', 'request-1');
    el.setAttribute('scope', 'documents:read');
    el.setAttribute('description', 'Read selected documents');
  }],
  ['lr-connector-manager', (el) => {
    el['connectors'] = [
      { id: 'files', name: 'Project files', kind: 'mcp', status: 'disconnected' },
      { id: 'calendar', name: 'Calendar', kind: 'connector', status: 'connected' },
    ];
  }],
  ['lr-background-runs', (el) => {
    el['runs'] = [
      { id: 'queued', label: 'Index the project', status: 'queued' },
      { id: 'running', label: 'Review dependencies', status: 'running' },
    ];
  }],
  ['lr-permission-rules', (el) => {
    el['rules'] = [{ id: 'read', label: 'Read records', scope: 'accounts:read', decision: 'ask' }];
  }],
];

const CONTROLS = 'lr-button, button, select';

function isFormAssociated(element: Element): boolean {
  const ctor = customElements.get(element.localName) as { formAssociated?: boolean } | undefined;
  return ctor?.formAssociated === true;
}

/** Native `<fieldset>`s of `root` (and of any nested shadow root) holding a form-associated custom
 *  element of the same tree, reported as `<host tag> > <control tag>`. */
function fieldsetsWithCustomControls(root: ShadowRoot, host: string): string[] {
  const found: string[] = [];
  for (const fieldset of root.querySelectorAll('fieldset')) {
    for (const element of fieldset.querySelectorAll('*')) {
      if (element.localName.includes('-') && isFormAssociated(element)) found.push(`${host} > ${element.localName}`);
    }
  }
  for (const element of root.querySelectorAll('*')) {
    if (element.shadowRoot) found.push(...fieldsetsWithCustomControls(element.shadowRoot, element.localName));
  }
  return found;
}

async function mount(tag: string, populate: (el: Panel) => void): Promise<Panel> {
  const el = document.createElement(tag) as Panel;
  populate(el);
  document.body.append(el);
  await el.updateComplete;
  return el;
}

describe('agent-tools panel groups', () => {
  for (const [tag, populate] of PANELS) {
    describe(tag, () => {
      let el: Panel | undefined;
      afterEach(() => {
        el?.remove();
        el = undefined;
      });

      // Gecko's cycle collector can crash the content process (a null dereference in
      // HTMLFieldSetElement::RemoveElement() reached from ElementInternals::Unlink()) when it frees
      // a detached tree in which a form-associated custom element sits inside a native fieldset of
      // the same tree, so no panel renders that structure.
      it('renders no native fieldset around a form-associated control', async () => {
        el = await mount(tag, populate);
        expect(fieldsetsWithCustomControls(el.shadowRoot!, tag)).to.deep.equal([]);
        expect(el.shadowRoot!.querySelectorAll('fieldset, legend').length).to.equal(0);
      });

      it('names its group from the visible legend, or from a host aria-label', async () => {
        el = await mount(tag, populate);
        const base = el.shadowRoot!.querySelector('[part="base"]')!;
        const legend = el.shadowRoot!.querySelector('[part="legend"]')!;
        expect(base.getAttribute('role')).to.equal('group');
        expect(legend.id).to.not.equal('');
        expect(base.getAttribute('aria-labelledby')).to.equal(legend.id);
        expect(base.hasAttribute('aria-label')).to.equal(false);
        expect(legend.textContent!.trim()).to.not.equal('');

        el.setAttribute('aria-label', 'Workspace panel');
        await el.updateComplete;
        expect(base.getAttribute('aria-label')).to.equal('Workspace panel');
        expect(base.hasAttribute('aria-labelledby')).to.equal(false);
      });

      it('keeps the localized group name while the visible legend is blank', async () => {
        el = await mount(tag, (panel) => {
          populate(panel);
          panel.setAttribute('label', '');
        });
        const base = el.shadowRoot!.querySelector('[part="base"]')!;
        expect(base.getAttribute('aria-label')?.trim()).to.not.equal('');
        expect(base.hasAttribute('aria-labelledby')).to.equal(false);
      });

      it('disables every rendered control while disabled', async () => {
        el = await mount(tag, populate);
        const controls = () => [...el!.shadowRoot!.querySelectorAll<HTMLElement>(CONTROLS)];
        expect(controls().length).to.be.greaterThan(0);
        expect(controls().filter((control) => control.matches(':disabled')).length).to.equal(0);

        el.disabled = true;
        await el.updateComplete;
        expect(controls().filter((control) => !control.matches(':disabled')).length).to.equal(0);

        el.disabled = false;
        await el.updateComplete;
        expect(controls().filter((control) => control.matches(':disabled')).length).to.equal(0);
      });

      it('lays the legend out as the first line inside the frame', async () => {
        el = await mount(tag, populate);
        const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
        const legend = el.shadowRoot!.querySelector<HTMLElement>('[part="legend"]')!;
        const frame = base.getBoundingClientRect();
        const label = legend.getBoundingClientRect();
        const style = getComputedStyle(base);
        expect(label.top).to.be.closeTo(frame.top + parseFloat(style.borderTopWidth) + parseFloat(style.paddingTop), 1);
        expect(label.left).to.be.closeTo(frame.left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft), 1);
        // Shrink-wrapped like a native legend, never wider than the frame's content box.
        expect(label.width).to.be.below(base.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight));
      });
    });
  }
});
