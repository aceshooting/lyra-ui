import { fixture, expect, html, oneEvent } from '@open-wc/testing';
import '../../lr-checkbox-group.js';
import '../../lr-checkbox.js';
import type { LyraCheckboxGroup } from '../../lr-checkbox-group.js';
import type { LyraCheckbox } from '../../lr-checkbox.js';

/** Records every write that reaches `checked`'s own setter on one child, then restores the
 *  prototype accessor. A veto that lets the child flip and then writes it back does so inside the
 *  same task, so Lit coalesces both writes into one render and neither the property nor the
 *  rendered `aria-checked` can tell "never flipped" from "flipped and snapped back" afterwards.
 *  The write log can. */
function recordCheckedWrites(box: LyraCheckbox): {
  writes: boolean[];
  release: () => void;
} {
  // The accessor lives on a mixin prototype, so walk the chain to the class that defines it.
  let owner = Object.getPrototypeOf(box) as object;
  while (!Object.prototype.hasOwnProperty.call(owner, 'checked')) owner = Object.getPrototypeOf(owner) as object;
  const descriptor = Object.getOwnPropertyDescriptor(owner, 'checked')!;
  const writes: boolean[] = [];
  Object.defineProperty(box, 'checked', {
    configurable: true,
    get: () => descriptor.get!.call(box) as boolean,
    set: (next: boolean) => {
      writes.push(Boolean(next));
      descriptor.set!.call(box, next);
    },
  });
  return {
    writes,
    release: () => {
      delete (box as unknown as Record<string, unknown>)['checked'];
    },
  };
}

describe('lr-checkbox-group-toggle-request', () => {
  it('keeps the last remaining option checked when the host vetoes the emptying toggle, with no flip at all', async () => {
    const el = (await fixture(html`
      <lr-checkbox-group name="topics">
        <lr-checkbox value="a" checked>A</lr-checkbox>
        <lr-checkbox value="b" checked>B</lr-checkbox>
      </lr-checkbox-group>
    `)) as LyraCheckboxGroup;
    const boxes = Array.from(el.querySelectorAll('lr-checkbox')) as LyraCheckbox[];
    expect(boxes.length, 'the group owns both options').to.equal(2);
    const first = boxes[0]!;
    const second = boxes[1]!;
    const proposals: Array<{
      value: readonly string[];
      previousValue: readonly string[];
      option: string | null;
    }> = [];
    el.addEventListener('lr-checkbox-group-toggle-request', (event) => {
      const detail = (event as CustomEvent<{
        value: readonly string[];
        previousValue: readonly string[];
        option: LyraCheckbox;
      }>).detail;
      proposals.push({
        value: detail.value,
        previousValue: detail.previousValue,
        option: detail.option.getAttribute('value'),
      });
      // The filed scenario: refuse any toggle that would leave the group with nothing checked.
      if (detail.value.length === 0) event.preventDefault();
    });
    const settled: string[] = [];
    for (const name of ['input', 'change', 'lr-change'] as const) {
      el.addEventListener(name, (event) => settled.push(event.type));
    }

    // Unchecking the first of two is allowed and commits.
    (
      first.shadowRoot!.querySelector('[part~="base"]') as HTMLElement
    ).click();
    await el.updateComplete;
    expect(el.value).to.deep.equal(['b']);
    expect(settled).to.deep.equal(['input', 'change', 'lr-change']);

    // Unchecking the last one is refused, and the control must never flip.
    const spy = recordCheckedWrites(second);
    const secondBase = second.shadowRoot!.querySelector(
      '[part~="base"]',
    ) as HTMLElement;
    try {
      secondBase.click();
      await el.updateComplete;
      await second.updateComplete;

      expect(proposals).to.deep.equal([
        { value: ['b'], previousValue: ['a', 'b'], option: 'a' },
        { value: [], previousValue: ['b'], option: 'b' },
      ]);
      expect(spy.writes, 'the vetoed option is never written at all').to.deep.equal([]);
      expect(second.checked, 'the vetoed option stays checked').to.be.true;
      expect(secondBase.getAttribute('aria-checked')).to.equal('true');
      expect(el.value).to.deep.equal(['b']);
      expect(settled, 'no second round of group change events').to.deep.equal([
        'input',
        'change',
        'lr-change',
      ]);
    } finally {
      spy.release();
    }
  });

  it('translates the child request into one group-level veto point', async () => {
    const el = (await fixture(html`
      <lr-checkbox-group>
        <lr-checkbox value="a">A</lr-checkbox>
      </lr-checkbox-group>
    `)) as LyraCheckboxGroup;
    const box = el.querySelector('lr-checkbox') as LyraCheckbox;
    const seen: string[] = [];
    for (const name of [
      'lr-checkbox-toggle-request',
      'lr-checkbox-group-toggle-request',
    ] as const) {
      el.addEventListener(name, (event) => seen.push(event.type));
    }

    (box.shadowRoot!.querySelector('[part~="base"]') as HTMLElement).click();
    await el.updateComplete;

    expect(seen).to.deep.equal(['lr-checkbox-group-toggle-request']);
    expect(el.value).to.deep.equal(['a']);
  });

  it('fires no group toggle request while the group itself is disabled', async () => {
    const el = (await fixture(html`
      <lr-checkbox-group disabled>
        <lr-checkbox value="a">A</lr-checkbox>
      </lr-checkbox-group>
    `)) as LyraCheckboxGroup;
    const box = el.querySelector('lr-checkbox') as LyraCheckbox;
    let requests = 0;
    el.addEventListener(
      'lr-checkbox-group-toggle-request',
      () => (requests += 1),
    );

    (box.shadowRoot!.querySelector('[part~="base"]') as HTMLElement).click();
    box.click();
    await el.updateComplete;

    expect(requests).to.equal(0);
    expect(el.value).to.deep.equal([]);
  });

  it('leaves the commit to a listener that resolves the request by assigning value itself', async () => {
    const el = (await fixture(html`
      <lr-checkbox-group>
        <lr-checkbox value="a" checked>A</lr-checkbox>
        <lr-checkbox value="b">B</lr-checkbox>
      </lr-checkbox-group>
    `)) as LyraCheckboxGroup;
    const box = el.querySelector('lr-checkbox') as LyraCheckbox;
    el.addEventListener('lr-checkbox-group-toggle-request', () => {
      // No preventDefault(): the host answers by assigning the value it wants, which is the value
      // the group already holds. A before/after value compare cannot see this write.
      el.value = ['a'];
    });

    (box.shadowRoot!.querySelector('[part~="base"]') as HTMLElement).click();
    await el.updateComplete;

    expect(el.value, "the host's own assignment survives").to.deep.equal(['a']);
    expect(box.checked).to.be.true;
  });

  it('behaves exactly as before when nothing listens for the group request', async () => {
    const el = (await fixture(html`
      <lr-checkbox-group>
        <lr-checkbox value="a">A</lr-checkbox>
      </lr-checkbox-group>
    `)) as LyraCheckboxGroup;
    const box = el.querySelector('lr-checkbox') as LyraCheckbox;
    const order: string[] = [];
    for (const name of ['input', 'change', 'lr-change'] as const) {
      el.addEventListener(name, (event) => order.push(event.type));
    }

    (box.shadowRoot!.querySelector('[part~="base"]') as HTMLElement).click();
    await el.updateComplete;

    expect(order).to.deep.equal(['input', 'change', 'lr-change']);
    expect(el.value).to.deep.equal(['a']);
    expect(box.checked).to.be.true;
  });

  it('still translates and can still veto after a disconnect and reconnect', async () => {
    const el = (await fixture(html`
      <lr-checkbox-group>
        <lr-checkbox value="a" checked>A</lr-checkbox>
      </lr-checkbox-group>
    `)) as LyraCheckboxGroup;
    const parent = el.parentNode as ParentNode & { append: (node: Node) => void };
    el.remove();
    parent.append(el);
    await el.updateComplete;

    const box = el.querySelector('lr-checkbox') as LyraCheckbox;
    const seen: string[] = [];
    el.addEventListener('lr-checkbox-toggle-request', (event) => seen.push(event.type));
    el.addEventListener('lr-checkbox-group-toggle-request', (event) => {
      seen.push(event.type);
      event.preventDefault();
    });

    (box.shadowRoot!.querySelector('[part~="base"]') as HTMLElement).click();
    await el.updateComplete;

    expect(seen).to.deep.equal(['lr-checkbox-group-toggle-request']);
    expect(box.checked, 'the reconnected group still vetoes the toggle').to.be.true;
    expect(el.value).to.deep.equal(['a']);
  });

  it('is accessible while a vetoed option keeps its checked state', async () => {
    const el = (await fixture(html`
      <lr-checkbox-group label="Topics">
        <lr-checkbox value="a" checked>A</lr-checkbox>
        <lr-checkbox value="b">B</lr-checkbox>
      </lr-checkbox-group>
    `)) as LyraCheckboxGroup;
    el.addEventListener('lr-checkbox-group-toggle-request', (event) => {
      if ((event as CustomEvent<{ value: readonly string[] }>).detail.value.length === 0) {
        event.preventDefault();
      }
    });
    const box = el.querySelector('lr-checkbox') as LyraCheckbox;
    (box.shadowRoot!.querySelector('[part~="base"]') as HTMLElement).click();
    await el.updateComplete;

    expect(box.checked).to.be.true;
    await expect(el).to.be.accessible();
  });
});

describe('aggregate state consistency', () => {
  const fieldsetOf = (group: LyraCheckboxGroup): HTMLFieldSetElement =>
    group.shadowRoot!.querySelector('fieldset')!;

  it('stops reporting aria-invalid while disabled with a retained custom error', async () => {
    const group = await fixture<LyraCheckboxGroup>(html`<lr-checkbox-group label="Topics">
      <lr-checkbox value="a">A</lr-checkbox>
    </lr-checkbox-group>`);
    group.setCustomValidity('Rejected');
    group.reportValidity();
    await group.updateComplete;
    expect(fieldsetOf(group).getAttribute('aria-invalid'), 'precondition').to.equal('true');
    group.disabled = true;
    await group.updateComplete;
    expect(fieldsetOf(group).getAttribute('aria-invalid')).to.equal('false');
    expect(group.hasAttribute('data-invalid')).to.equal(false);
  });

  it('freezes the lr-input detail like the other aggregate events', async () => {
    const group = await fixture<LyraCheckboxGroup>(html`<lr-checkbox-group label="Topics">
      <lr-checkbox value="a">A</lr-checkbox>
    </lr-checkbox-group>`);
    const box = group.querySelector<LyraCheckbox>('lr-checkbox')!;
    await box.updateComplete;
    const input = oneEvent(group, 'lr-input');
    box.click();
    const { detail } = await input;
    expect(Object.isFrozen(detail)).to.equal(true);
    expect([...detail.value]).to.deep.equal(['a']);
  });

  it('does not schedule a render for a reconciliation that leaves the selection unchanged', async () => {
    const group = await fixture<LyraCheckboxGroup>(html`<lr-checkbox-group label="Topics">
      <lr-checkbox value="a" checked>A</lr-checkbox>
    </lr-checkbox-group>`);
    const box = group.querySelector<LyraCheckbox>('lr-checkbox')!;
    await box.updateComplete;
    await group.updateComplete;
    group.notifyCheckboxStateChange(box);
    expect(group.isUpdatePending).to.equal(false);
    box.checked = false;
    expect(group.isUpdatePending, 'a real change still renders').to.equal(true);
  });

  it('lays a start-placed toolbar out as a full row aligned with the hint', async () => {
    const group = await fixture<LyraCheckboxGroup>(html`<lr-checkbox-group
      label="Topics" hint="Pick any" label-placement="start" style="inline-size: 640px">
      <button type="button" slot="toolbar">Filter</button>
      <lr-checkbox value="a">A</lr-checkbox>
    </lr-checkbox-group>`);
    await group.updateComplete;
    const style = (part: string): CSSStyleDeclaration =>
      getComputedStyle(group.shadowRoot!.querySelector<HTMLElement>(`[part~="${part}"]`)!);
    const toolbar = style('toolbar');
    const hint = style('hint');
    expect([toolbar.order, hint.order, toolbar.flexGrow, toolbar.flexBasis]).to.deep.equal(['1', '2', '0', '100%']);
    expect(Number.parseFloat(toolbar.paddingInlineStart) > 0, 'aligned under the field column').to.equal(true);
    expect(toolbar.paddingInlineStart).to.equal(hint.paddingInlineStart);
  });

  it('ignores a child change arriving in the same turn a fieldset disables the group', async () => {
    const fieldset = await fixture<HTMLFieldSetElement>(html`<fieldset>
      <lr-checkbox-group label="Topics">
        <lr-checkbox value="a">A</lr-checkbox>
      </lr-checkbox-group>
    </fieldset>`);
    const group = fieldset.querySelector<LyraCheckboxGroup>('lr-checkbox-group')!;
    const box = group.querySelector<LyraCheckbox>('lr-checkbox')!;
    await Promise.all([group.updateComplete, box.updateComplete]);
    let changes = 0;
    group.addEventListener('lr-change', () => { changes += 1; });
    fieldset.disabled = true;
    // Dispatch synchronously before formDisabledCallback turns effectiveDisabled true.
    box.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
    expect(changes).to.equal(0);
  });
});

describe('lr-checkbox-group request listener mutations and reset', () => {
  for (const mutation of ['move-out', 'detach-group', 'disable-option'] as const) {
    it(`does not commit an option toggle when a group request listener performs ${mutation}`, async () => {
      const wrapper = await fixture<HTMLElement>(html`<div>
        <lr-checkbox-group label="Topics"><lr-checkbox value="a">A</lr-checkbox><lr-checkbox value="b">B</lr-checkbox></lr-checkbox-group>
        <div class="outside"></div>
      </div>`);
      const group = wrapper.querySelector<LyraCheckboxGroup>('lr-checkbox-group')!;
      const a = group.querySelector<LyraCheckbox>('lr-checkbox')!;
      const events: string[] = [];
      for (const type of ['input', 'change', 'lr-input', 'lr-change']) {
        a.addEventListener(type, () => events.push(`a:${type}`));
        group.addEventListener(type, () => events.push(`group:${type}`));
      }
      group.addEventListener('lr-checkbox-group-toggle-request', () => {
        if (mutation === 'move-out') wrapper.querySelector('.outside')!.append(a);
        else if (mutation === 'detach-group') group.remove();
        else a.disabled = true;
      }, { once: true });
      a.shadowRoot!.querySelector<HTMLElement>('.checkbox-owner')!.click();
      expect(a.checked).to.equal(false);
      expect(events).to.deep.equal([]);
    });
  }

  it('returns an option owned by another form to pristine validity when the group form resets', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div>
      <form id="group-reset-form"><lr-checkbox-group label="Topics">
        <lr-checkbox value="a" required form="group-reset-other">A</lr-checkbox>
      </lr-checkbox-group></form>
      <form id="group-reset-other"></form>
    </div>`);
    const form = wrapper.querySelector<HTMLFormElement>('#group-reset-form')!;
    const a = form.querySelector<LyraCheckbox>('lr-checkbox')!;
    const owner = a.shadowRoot!.querySelector<HTMLElement>('.checkbox-owner')!;
    owner.click();
    owner.click();
    await a.updateComplete;
    expect(owner.getAttribute('aria-invalid'), 'precondition').to.equal('true');
    expect(a.matches(':state(user-invalid)'), 'precondition state').to.equal(true);
    form.reset();
    await a.updateComplete;
    expect(a.checked).to.equal(false);
    expect(owner.getAttribute('aria-invalid')).to.equal('false');
    expect(a.matches(':state(user-invalid)')).to.equal(false);
    expect(a.matches(':state(invalid)'), 'still genuinely invalid').to.equal(true);
  });
});
