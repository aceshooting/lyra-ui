import { fixture, expect, html, oneEvent } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-permission-rules.js';
import type { LyraPermissionRules, PermissionRule } from './permission-rules.class.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { sinkTexts } from '../../../../test/announcements.js';

const rules: PermissionRule[] = [
  { id: 'read', label: 'Read records', description: 'Read account data', scope: 'accounts:read', decision: 'ask' },
  { id: 'write', label: 'Update records', scope: 'accounts:write', decision: 'deny' },
];

describe('lr-permission-rules', () => {
  it('renders each rule and scope with its controlled decision', async () => {
    const el = await fixture<LyraPermissionRules>(html`<lr-permission-rules .rules=${rules}></lr-permission-rules>`);
    const selects = [...el.shadowRoot!.querySelectorAll<HTMLSelectElement>('[part="decision"]')];
    expect(selects.map((select) => select.value)).to.deep.equal(['ask', 'deny']);
    expect(el.shadowRoot!.querySelectorAll('[part="rule"]')).to.have.lengthOf(2);
    expect(el.shadowRoot!.textContent).to.contain('accounts:read');
  });

  it('gives the decision select the shared control padding, radius and minimum height', async () => {
    const el = await fixture<LyraPermissionRules>(html`<lr-permission-rules .rules=${rules}
      style="--lr-icon-button-size: 24px"></lr-permission-rules>`);
    const style = getComputedStyle(el.shadowRoot!.querySelector('[part="decision"]')!);
    expect([style.paddingLeft, style.paddingRight, style.borderTopLeftRadius, style.minHeight])
      .to.deep.equal(['12px', '12px', '8px', '36px']);
  });

  it('emits a correlated controlled decision and restores the supplied value', async () => {
    const el = await fixture<LyraPermissionRules>(html`<lr-permission-rules .rules=${rules}></lr-permission-rules>`);
    const select = el.shadowRoot!.querySelector<HTMLSelectElement>('[part="decision"]')!;
    const changed = oneEvent(el, 'lr-permission-rule-change');
    select.value = 'allow';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    expect((await changed as CustomEvent).detail).to.deep.equal({ ruleId: 'read', decision: 'allow' });
    await el.updateComplete;
    expect(select.value).to.equal('ask');
  });

  it('normalizes duplicate and blank identities first-wins and honors the render ceiling', async () => {
    const many: PermissionRule[] = Array.from({ length: 102 }, (_, index) => ({
      id: `rule-${index}`,
      label: `Rule ${index}`,
      scope: `scope:${index}`,
      decision: 'ask',
    }));
    const input = [rules[0]!, { ...rules[0]!, label: 'duplicate should not win' }, { ...rules[1]!, id: '   ' }, ...many];
    const el = await fixture<LyraPermissionRules>(html`<lr-permission-rules .rules=${input}></lr-permission-rules>`);
    expect(el.shadowRoot!.querySelectorAll('[part="rule"]')).to.have.lengthOf(100);
    expect(el.shadowRoot!.querySelector('[part="limit"]')?.textContent).to.contain('100');
    expect(el.shadowRoot!.querySelector('[part="rule"]')?.textContent).to.contain('Read records');
    expect(el.shadowRoot!.textContent).not.to.contain('duplicate should not win');
  });

  it('re-renders replaced and shrinking controlled data without stale rows', async () => {
    const el = await fixture<LyraPermissionRules>(html`<lr-permission-rules .rules=${rules}></lr-permission-rules>`);
    el.rules = [{ id: 'new', label: 'New rule', scope: 'new:scope', decision: 'allow' }];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="rule"]')).to.have.lengthOf(1);
    expect(el.shadowRoot!.textContent).to.contain('New rule');
    expect(el.shadowRoot!.textContent).not.to.contain('Read records');
  });

  it('keeps an assigned array detached from later caller mutations', async () => {
    const source: PermissionRule[] = [{ ...rules[0]! }];
    const el = await fixture<LyraPermissionRules>(html`<lr-permission-rules .rules=${source}></lr-permission-rules>`);
    source[0]!.label = 'Mutated outside the component';
    await el.updateComplete;
    expect(el.shadowRoot!.textContent).to.contain('Read records');
    expect(el.shadowRoot!.textContent).not.to.contain('Mutated outside the component');
  });

  it('disables decisions when disabled, and renders plain text instead of a select when readonly', async () => {
    const disabled = await fixture<LyraPermissionRules>(html`<lr-permission-rules disabled .rules=${rules}></lr-permission-rules>`);
    expect([...disabled.shadowRoot!.querySelectorAll<HTMLSelectElement>('[part="decision"]')].every((item) => item.disabled)).to.be.true;
    const readonly = await fixture<LyraPermissionRules>(html`<lr-permission-rules readonly .rules=${rules}></lr-permission-rules>`);
    const decisions = [...readonly.shadowRoot!.querySelectorAll<HTMLElement>('[part="decision"]')];
    expect(decisions.length).to.equal(rules.length);
    expect(decisions.every((item) => item.localName !== 'select' && item.textContent!.trim() !== '')).to.be.true;
    expect(readonly.shadowRoot!.querySelectorAll('select').length).to.equal(0);
  });

  it('isolates the scope as left-to-right text inside a right-to-left rules list', async () => {
    const el = await fixture<LyraPermissionRules>(html`<lr-permission-rules dir="rtl" .rules=${rules}></lr-permission-rules>`);
    expect(el.shadowRoot!.querySelector('[part="scope"]')!.textContent).to.contain('\u2066accounts:read\u2069');
  });

  it('names a rule with a blank label from its scope', async () => {
    const el = await fixture<LyraPermissionRules>(html`<lr-permission-rules .rules=${[{ id: 'b', label: '  ', scope: 'files:write', decision: 'ask' }]}></lr-permission-rules>`);
    const name = el.shadowRoot!.querySelector('[part="decision"]')!.getAttribute('aria-label')!;
    expect(name).to.contain('files:write');
    expect(name.trim().endsWith(':')).to.equal(false);
    el.rules = [{id: 'scope-fallback', label: ' ', scope: '  ', decision: 'ask'}];
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('select')!.getAttribute('aria-label')).to.contain('scope-fallback');
  });

  it('does not emit changes from a stale select after host readonly state is applied', async () => {
    const el = await fixture<LyraPermissionRules>(html`<lr-permission-rules .rules=${rules}></lr-permission-rules>`);
    let changes = 0;
    el.addEventListener('lr-permission-rule-change', () => changes++);
    const stale = el.shadowRoot!.querySelector<HTMLSelectElement>('[part="decision"]')!;
    el.readonly = true;
    await el.updateComplete;
    stale.value = 'allow';
    stale.dispatchEvent(new Event('change', { bubbles: true }));
    expect(changes).to.equal(0);
    expect(stale.value).to.equal('ask');
  });

  it('rejects removed and replaced rule identities before the next render', async () => {
    const el = await fixture<LyraPermissionRules>(html`<lr-permission-rules .rules=${rules}></lr-permission-rules>`);
    const stale = el.shadowRoot!.querySelector<HTMLSelectElement>('[part="decision"]')!;
    let changes = 0;
    el.addEventListener('lr-permission-rule-change', () => changes++);
    el.rules = [{ ...rules[0]!, scope: 'different:scope' }];
    stale.value = 'allow';
    stale.dispatchEvent(new Event('change', { bubbles: true }));
    expect(changes).to.equal(0);
    await el.updateComplete;
    const removed = el.shadowRoot!.querySelector<HTMLSelectElement>('[part="decision"]')!;
    el.rules = [];
    removed.value = 'allow';
    removed.dispatchEvent(new Event('change', { bubbles: true }));
    expect(changes).to.equal(0);
  });

  it('restores the latest host decision and blocks reentrant changes', async () => {
    const el = await fixture<LyraPermissionRules>(html`<lr-permission-rules .rules=${rules}></lr-permission-rules>`);
    const select = el.shadowRoot!.querySelector<HTMLSelectElement>('[part="decision"]')!;
    let changes = 0;
    el.addEventListener('lr-permission-rule-change', () => {
      changes++;
      if (changes === 1) {
        el.rules = [{ ...rules[0]!, decision: 'allow' }];
        select.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    select.value = 'allow';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    expect(changes).to.equal(1);
    expect(select.value).to.equal('allow');
    await el.updateComplete;
    expect(select.value).to.equal('allow');
  });

  it('follows a host acknowledgement that arrives after the change event returns', async () => {
    const el = await fixture<LyraPermissionRules>(html`<lr-permission-rules .rules=${rules}></lr-permission-rules>`);
    const select = el.shadowRoot!.querySelector<HTMLSelectElement>('[part="decision"]')!;
    el.addEventListener('lr-permission-rule-change', (event) => {
      const { ruleId, decision } = (event as CustomEvent<{ ruleId: string; decision: PermissionRule['decision'] }>).detail;
      // The host applies the change after the listener returns.
      void Promise.resolve().then(() => {
        el.rules = el.rules.map((rule) => (rule.id === ruleId ? { ...rule, decision } : rule));
      });
    });
    select.value = 'allow';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    expect(select.value).to.equal('ask');
    await Promise.resolve();
    await el.updateComplete;
    expect(select.value).to.equal('allow');
    select.value = 'deny';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await Promise.resolve();
    await el.updateComplete;
    expect(select.value).to.equal('deny');
  });

  it('keeps each decision select bound to its own rule when the host reorders rules', async () => {
    const el = await fixture<LyraPermissionRules>(html`<lr-permission-rules .rules=${rules}></lr-permission-rules>`);
    const readSelect = el.shadowRoot!.querySelector<HTMLSelectElement>('[part="decision"]')!;
    const readLabel = readSelect.getAttribute('aria-label');
    el.rules = [rules[1]!, rules[0]!];
    await el.updateComplete;
    expect(readSelect.getAttribute('aria-label')).to.equal(readLabel);
    expect(readSelect.value).to.equal('ask');
  });

  it('uses host aria-label on the semantic group and allows a strings override', async () => {
    const el = await fixture<LyraPermissionRules>(html`
      <lr-permission-rules aria-label="Workspace rules" .strings=${{ permissionRulesLabel: 'Access rules' }} .rules=${rules}></lr-permission-rules>
    `);
    expect(el.shadowRoot!.querySelector('[part="base"]')?.getAttribute('aria-label')).to.equal('Workspace rules');
    expect(el.shadowRoot!.querySelector('[part="legend"]')?.textContent).to.equal('Access rules');
  });

  it('restores the localized label when its attribute is removed', async () => {
    const el = await fixture<LyraPermissionRules>(html`<lr-permission-rules label="Custom" .strings=${{ permissionRulesLabel: 'Access rules' }}></lr-permission-rules>`);
    el.removeAttribute('label');
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="legend"]')?.textContent).to.equal('Access rules');
  });

  it('is accessible in empty and populated states, including narrow long-content layout', async () => {
    const empty = await fixture<LyraPermissionRules>(html`<lr-permission-rules></lr-permission-rules>`);
    await expect(empty).to.be.accessible();
    const populated = await fixture<LyraPermissionRules>(html`
      <lr-permission-rules dir="rtl" style="inline-size: 320px" .rules=${[
        { id: 'long', label: 'A very long unbroken permission label '.repeat(4), description: 'Long description '.repeat(20), scope: 'resource:'.repeat(14), decision: 'ask' as const },
      ]}></lr-permission-rules>
    `);
    await expect(populated).to.be.accessible();
    expect(getComputedStyle(populated.shadowRoot!.querySelector('[part="rule-label"]')!).overflowWrap).to.equal('anywhere');
    const hostWidth = populated.getBoundingClientRect().width;
    const group = populated.shadowRoot!.querySelector('[part="base"]')!;
    expect(group.getBoundingClientRect().width).to.be.at.most(hostWidth);
    expect(group.scrollWidth).to.be.at.most(group.clientWidth);
    const hostRect = populated.getBoundingClientRect();
    const row = populated.shadowRoot!.querySelector('[part="rule"]')!.getBoundingClientRect();
    const copy = populated.shadowRoot!.querySelector('[part="rule-copy"]')!.getBoundingClientRect();
    const decision = populated.shadowRoot!.querySelector('[part="decision"]')!.getBoundingClientRect();
    expect(populated.scrollWidth).to.be.at.most(populated.clientWidth);
    expect(row.left).to.be.at.least(hostRect.left - 1);
    expect(row.right).to.be.at.most(hostRect.right + 1);
    expect(copy.left).to.be.at.least(decision.right - 1);
    expect(copy.right).to.be.at.most(hostRect.right + 1);
    expect(getComputedStyle(populated.shadowRoot!.querySelector('[part="rule"]')!).direction).to.equal('rtl');
  });
});

it('keeps the native select on the original decision when the host removes the rule while acknowledging', async () => {
  const el = await fixture<LyraPermissionRules>(html`<lr-permission-rules .rules=${rules}></lr-permission-rules>`);
  const select = el.shadowRoot!.querySelector<HTMLSelectElement>('[part="decision"]')!;
  el.addEventListener('lr-permission-rule-change', () => { el.rules = []; }, { once: true });
  select.value = 'allow';
  select.dispatchEvent(new Event('change', { bubbles: true }));
  expect(select.value).to.equal('ask');
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="decision"]').length).to.equal(0);
});

it('admits only rows with a label, scope and known decision before deduplicating', async () => {
  const row = rules[0]!;
  const el = await fixture<LyraPermissionRules>(html`<lr-permission-rules
    .rules=${[{ ...row, label: 5 }, { ...row, scope: null }, { ...row, decision: 'other' }, row]}>
  </lr-permission-rules>`);
  expect(el.shadowRoot!.querySelectorAll('[part="rule"]').length).to.equal(1);
  expect(el.shadowRoot!.querySelector('select')!.value).to.equal(row.decision);
});

it('suppresses lr-permission-rule-change if a request listener disables, makes readonly, or replaces the rule', async () => {
  for (const mutate of [
    (el: LyraPermissionRules) => { el.disabled = true; },
    (el: LyraPermissionRules) => { el.readonly = true; },
    (el: LyraPermissionRules) => { el.rules = []; },
  ]) {
    const el = await fixture<LyraPermissionRules>(html`<lr-permission-rules .rules=${rules}></lr-permission-rules>`);
    let emitted = 0;
    el.addEventListener('lr-permission-rule-change-request', () => mutate(el), { once: true });
    el.addEventListener('lr-permission-rule-change', () => { emitted += 1; });
    const select = el.shadowRoot!.querySelector<HTMLSelectElement>('[part="decision"]')!;
    select.value = 'allow';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    expect(emitted).to.equal(0);
  }
});

it('resyncs a mutated select option back to the controlled decision on update', async () => {
  const el = await fixture<LyraPermissionRules>(html`<lr-permission-rules .rules=${rules}></lr-permission-rules>`);
  const select = el.shadowRoot!.querySelector<HTMLSelectElement>('[part="decision"]')!;
  select.value = 'allow';
  el.requestUpdate();
  await el.updateComplete;
  expect(select.value).to.equal('ask');
});

it('tabs through the decision selects in rule order and offers no stop when disabled or readonly', async () => {
  const el = await fixture<LyraPermissionRules>(html`<lr-permission-rules .rules=${rules}></lr-permission-rules>`);
  const before = document.createElement('button');
  before.textContent = 'Before';
  el.before(before);
  try {
    await focusByKeyboard(before);
    const visited: (string | null | undefined)[] = [];
    for (let step = 0; step < 2; step += 1) {
      await sendKeys({ press: 'Tab' });
      visited.push(el.shadowRoot!.activeElement?.getAttribute('aria-label'));
    }
    expect(visited).to.deep.equal(['Decision for Read records', 'Decision for Update records']);
    await sendKeys({ press: 'Shift+Tab' });
    expect(el.shadowRoot!.activeElement?.getAttribute('aria-label')).to.equal('Decision for Read records');

    for (const state of ['disabled', 'readonly'] as const) {
      el.disabled = state === 'disabled';
      el.readonly = state === 'readonly';
      await el.updateComplete;
      await focusByKeyboard(before);
      await sendKeys({ press: 'Tab' });
      expect(el.shadowRoot!.activeElement === null, state).to.equal(true);
    }
  } finally {
    before.remove();
  }
});

const manyRules = (count: number): PermissionRule[] => Array.from({ length: count }, (_, index) => ({
  id: `rule-${index}`, label: `Rule ${index}`, scope: `scope:${index}`, decision: 'ask' as const,
}));
const decisionSelects = (el: LyraPermissionRules): HTMLSelectElement[] =>
  [...el.shadowRoot!.querySelectorAll<HTMLSelectElement>('select[part="decision"]')];

it('keeps keyboard focus inside the rules when the focused decision is removed, made readonly or disabled', async () => {
  const el = await fixture<LyraPermissionRules>(html`<lr-permission-rules .rules=${rules}></lr-permission-rules>`);
  await focusByKeyboard(decisionSelects(el)[0]!);
  el.rules = rules.slice(1);
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement === decisionSelects(el)[0]).to.equal(true);

  el.readonly = true;
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('legend');

  el.readonly = false;
  await el.updateComplete;
  await focusByKeyboard(decisionSelects(el)[0]!);
  el.disabled = true;
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('legend');
});

it('leaves focus outside the rules alone when the decisions change', async () => {
  const el = await fixture<LyraPermissionRules>(html`<lr-permission-rules .rules=${rules}></lr-permission-rules>`);
  const outside = document.createElement('button');
  outside.textContent = 'Outside';
  el.after(outside);
  try {
    await focusByKeyboard(outside);
    el.readonly = true;
    await el.updateComplete;
    expect(document.activeElement === outside).to.equal(true);
  } finally {
    outside.remove();
  }
});

it('exposes the render cap as a note and announces it once when it starts truncating', async () => {
  await fixture<LyraPermissionRules>(html`<lr-permission-rules .rules=${manyRules(101)}></lr-permission-rules>`);
  expect(sinkTexts()).to.deep.equal([]);
  const el = await fixture<LyraPermissionRules>(html`<lr-permission-rules .rules=${manyRules(3)}></lr-permission-rules>`);
  el.rules = manyRules(101);
  await el.updateComplete;
  const limit = el.shadowRoot!.querySelector('[part="limit"]');
  expect(limit?.getAttribute('role')).to.equal('note');
  expect(sinkTexts()).to.deep.equal([limit?.textContent?.trim()]);
  el.rules = manyRules(102);
  await el.updateComplete;
  expect(sinkTexts()).to.have.lengthOf(1);
});

it('suppresses lr-permission-rule-change when a request listener removes the element', async () => {
  const el = await fixture<LyraPermissionRules>(html`<lr-permission-rules .rules=${rules}></lr-permission-rules>`);
  const parent = el.parentNode!;
  let changes = 0;
  el.addEventListener('lr-permission-rule-change-request', () => el.remove());
  el.addEventListener('lr-permission-rule-change', () => { changes += 1; });
  const select = decisionSelects(el)[0]!;
  select.value = 'allow';
  select.dispatchEvent(new Event('change', { bubbles: true }));
  expect(changes).to.equal(0);
  expect(select.value).to.equal('ask');
  parent.appendChild(el);
});

it('moves focus to the previous rule when the focused last rule is removed', async () => {
  const el = await fixture<LyraPermissionRules>(html`<lr-permission-rules .rules=${rules}></lr-permission-rules>`);
  await focusByKeyboard(decisionSelects(el)[1]!);
  el.rules = rules.slice(0, 1);
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement === decisionSelects(el)[0]).to.equal(true);
});

it('falls back to the named group, not a blank legend, when no decision remains operable', async () => {
  const el = await fixture<LyraPermissionRules>(html`<lr-permission-rules label="" .rules=${rules}></lr-permission-rules>`);
  expect(el.shadowRoot!.querySelector('[part="legend"]')!.hasAttribute('tabindex')).to.equal(false);
  await focusByKeyboard(decisionSelects(el)[0]!);
  el.readonly = true;
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part="base"]')!;
  expect(el.shadowRoot!.activeElement === base).to.equal(true);
  expect(base.getAttribute('aria-label')).to.equal('Permission rules');

  el.readonly = false;
  await el.updateComplete;
  await focusByKeyboard(decisionSelects(el)[0]!);
  el.disabled = true;
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('list');
});

it('announces the render cap once and not again when only its localized text changes', async () => {
  const el = await fixture<LyraPermissionRules>(html`<lr-permission-rules .rules=${manyRules(3)}></lr-permission-rules>`);
  el.rules = manyRules(101);
  await el.updateComplete;
  expect(sinkTexts()).to.have.lengthOf(1);
  el.strings = { permissionRulesLimit: 'Only {count} rules are listed.' };
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="limit"]')?.textContent).to.equal('Only 100 rules are listed.');
  expect(sinkTexts()).to.have.lengthOf(1);
});

it('moves focus to the last surviving decision after several trailing rules are removed', async () => {
  const input = manyRules(4);
  const el = await fixture<LyraPermissionRules>(html`<lr-permission-rules .rules=${input}></lr-permission-rules>`);
  await focusByKeyboard(decisionSelects(el)[3]!);
  el.rules = input.slice(0, 2);
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement === decisionSelects(el)[1]).to.equal(true);
});

it('announces crossing the render cap after reparenting or iframe adoption without duplicating an already-limited cap', async () => {
  const el = await fixture<LyraPermissionRules>(html`<lr-permission-rules .rules=${manyRules(3)}></lr-permission-rules>`);
  const container = document.createElement('div');
  document.body.append(container);
  try {
    container.append(el);
    el.rules = manyRules(101);
    await el.updateComplete;
    const limitText = el.shadowRoot!.querySelector('[part="limit"]')?.textContent?.trim();
    expect(sinkTexts()).to.deep.equal([limitText]);
  } finally {
    container.remove();
  }

  const adopted = await fixture<LyraPermissionRules>(html`<lr-permission-rules .rules=${manyRules(3)}></lr-permission-rules>`);
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  try {
    const otherDocument = iframe.contentDocument!;
    otherDocument.body.append(adopted);
    adopted.rules = manyRules(101);
    await adopted.updateComplete;
    const limitText = adopted.shadowRoot!.querySelector('[part="limit"]')?.textContent?.trim();
    expect(sinkTexts('polite', otherDocument)).to.deep.equal([limitText]);
    expect(sinkTexts()).to.deep.equal([]);
  } finally {
    adopted.remove();
    iframe.remove();
  }

  const alreadyLimited = await fixture<LyraPermissionRules>(html`<lr-permission-rules .rules=${manyRules(101)}></lr-permission-rules>`);
  const nextContainer = document.createElement('div');
  document.body.append(nextContainer);
  try {
    nextContainer.append(alreadyLimited);
    alreadyLimited.rules = manyRules(102);
    await alreadyLimited.updateComplete;
    expect(sinkTexts()).to.deep.equal([]);
  } finally {
    nextContainer.remove();
  }
});

it('paints light and dark option surfaces on the native decision select', async () => {
  const wrapper = await fixture(html`
    <div>
      <lr-permission-rules data-lr-theme="light" .rules=${rules}></lr-permission-rules>
      <lr-permission-rules data-lr-theme="dark" .rules=${rules}></lr-permission-rules>
    </div>
  `);
  const [light, dark] = [...wrapper.querySelectorAll<LyraPermissionRules>('lr-permission-rules')];
  await Promise.all([light!.updateComplete, dark!.updateComplete]);
  const lightOption = light!.shadowRoot!.querySelector<HTMLOptionElement>('select[part="decision"] option')!;
  const darkOption = dark!.shadowRoot!.querySelector<HTMLOptionElement>('select[part="decision"] option')!;
  expect(getComputedStyle(lightOption).backgroundColor).to.equal('rgb(255, 255, 255)');
  expect(getComputedStyle(lightOption).color).to.equal('rgb(10, 10, 10)');
  expect(getComputedStyle(darkOption).backgroundColor).to.equal('rgb(10, 10, 10)');
  expect(getComputedStyle(darkOption).color).to.equal('rgb(250, 250, 250)');
});

for (const move of ['assigned before a reparent', 'assigned while detached', 'assigned after adoptNode'] as const) {
  it(`announces the render cap once when the crossing write is ${move}`, async () => {
    const el = await fixture<LyraPermissionRules>(html`<lr-permission-rules .rules=${manyRules(3)}></lr-permission-rules>`);
    const container = document.createElement('div');
    const iframe = document.createElement('iframe');
    document.body.append(container, iframe);
    const otherDocument = iframe.contentDocument!;
    const target = move === 'assigned after adoptNode' ? otherDocument : document;
    const notice = (): string => el.shadowRoot!.querySelector('[part="limit"]')?.textContent?.trim() ?? '';
    const relocate = (write: () => void): void => {
      if (move === 'assigned before a reparent') {
        write();
        container.append(el);
      } else if (move === 'assigned while detached') {
        el.remove();
        write();
        container.append(el);
      } else {
        otherDocument.adoptNode(el);
        write();
        otherDocument.body.append(el);
      }
    };
    try {
      relocate(() => { el.rules = manyRules(101); });
      await el.updateComplete;
      expect(notice()).to.not.equal('');
      expect(sinkTexts('polite', target)).to.deep.equal([notice()]);

      // Already over the limit: the same move is resting content, not a new crossing.
      relocate(() => { el.rules = manyRules(102); });
      await el.updateComplete;
      expect(notice()).to.not.equal('');
      expect(sinkTexts('polite', target)).to.deep.equal([]);
    } finally {
      el.remove();
      container.remove();
      iframe.remove();
    }
  });
}
