import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-prompt-studio.js';
import type {
  LyraPromptStudio,
  PromptStudioMessage,
  PromptStudioMessageReorderDetail,
  PromptStudioVersion,
} from '../../lr-prompt-studio.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';

const messages: PromptStudioMessage[] = [
  { id: 'system', role: 'system', content: 'Answer for {{audience}}.' },
  { id: 'user', role: 'user', content: 'Explain retrieval.' },
];
const versions: PromptStudioVersion[] = [{ id: 'v1', label: 'Production', messages }];
const reorderMessages: PromptStudioMessage[] = [
  { id: 'system', role: 'system', content: 'Define the answer.' },
  { id: 'user', role: 'user', content: 'Explain the tradeoff.' },
  { id: 'assistant', role: 'assistant', content: 'I will compare both options.' },
];

it('warns about a large workspace while keeping every message editable and savable', async () => {
  const el = await fixture<LyraPromptStudio>(html`<lr-prompt-studio></lr-prompt-studio>`);
  const notice = () => el.shadowRoot!.querySelector('[part="size-notice"][role="note"]')?.textContent;
  const text = 'This workspace contains 501 rows. Large workspaces may respond slowly.';
  expect(notice()).to.equal(undefined);
  el.messages = Array.from({ length: 501 }, (_, index) => ({
    id: `message-${index}`, role: 'user', content: `Message ${index + 1}`,
  }));
  await el.updateComplete;
  expect(notice()).to.equal(text);
  await waitUntil(() => sinkTexts().includes(text), 'workspace size announcement');
  const controls = el.shadowRoot!.querySelectorAll<HTMLTextAreaElement>('[part="message-content"]');
  expect(controls.length).to.equal(501);
  controls[500]!.value = 'Edited';
  controls[500]!.dispatchEvent(new Event('input'));
  await el.updateComplete;
  const saved = oneEvent(el, 'lr-save');
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="save"]')!.click();
  const detail = (await saved).detail as { messages: readonly PromptStudioMessage[] };
  expect(detail.messages.length).to.equal(501);
  expect(detail.messages[500]!.content).to.equal('Edited');
  el.messages = el.messages.slice(0, 500);
  await el.updateComplete;
  expect(notice()).to.equal(undefined);
});

it('announces changes to the workspace advisory in the adopted document', async () => {
  const el = await fixture<LyraPromptStudio>(html`<lr-prompt-studio></lr-prompt-studio>`);
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  try {
    const otherDocument = iframe.contentDocument!;
    otherDocument.body.append(el);
    await el.updateComplete;
    el.strings = { promptStudioLargeWorkspace: 'Workspace rows: {count}' };
    el.versions = Array.from({ length: 501 }, (_, index) => ({ id: `v${index}`, label: `Version ${index}`, messages: [] }));
    await el.updateComplete;
    await waitUntil(() => sinkTexts('polite', otherDocument).includes('Workspace rows: 501'), 'adopted workspace announcement');
    expect(sinkTexts().includes('Workspace rows: 501')).to.equal(false);
  } finally {
    el.remove();
    iframe.remove();
  }
});

it('treats not-yet-loaded null collections as empty', async () => {
  const el = document.createElement('lr-prompt-studio') as LyraPromptStudio;
  el.messages = null as unknown as PromptStudioMessage[];
  el.variables = null as never;
  el.versions = null as unknown as PromptStudioVersion[];
  document.body.append(el);
  try {
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="message"]')).to.have.lengthOf(0);
    expect(el.shadowRoot!.querySelectorAll('[part="variable"]')).to.have.lengthOf(0);
    expect(el.shadowRoot!.querySelectorAll('[part="version"]')).to.have.lengthOf(0);
    expect(el.shadowRoot!.querySelector('[part="add-message"]')).to.exist;
  } finally {
    el.remove();
  }
});

it('renders messages, resolves variables in preview, and exposes versions', async () => {
  const el = (await fixture(
    html`<lr-prompt-studio
      .messages=${messages}
      .variables=${[{ name: 'audience', value: 'developers' }]}
      .versions=${versions}
    ></lr-prompt-studio>`,
  )) as LyraPromptStudio;
  expect(el.shadowRoot!.querySelectorAll('[part="message"]').length).to.equal(2);
  expect(el.shadowRoot!.querySelector('[part="preview"]')!.textContent).to.contain('Answer for developers.');
  expect(el.shadowRoot!.querySelector('[data-version-id="v1"]')).to.exist;
});

it('wraps a long unbroken version label inside a narrow column', async () => {
  const el = (await fixture(
    html`<div style="inline-size: 240px">
      <lr-prompt-studio
        .messages=${messages}
        .versions=${[{ id: 'v1', label: 'release-candidate-'.repeat(8), messages }]}
      ></lr-prompt-studio>
    </div>`,
  )).querySelector('lr-prompt-studio') as LyraPromptStudio;
  await el.updateComplete;
  const button = el.shadowRoot!.querySelector<HTMLElement>('[data-version-id="v1"]')!;
  const nav = el.shadowRoot!.querySelector<HTMLElement>('[part="versions"]')!;
  expect(button.getBoundingClientRect().right).to.be.at.most(nav.getBoundingClientRect().right + 0.5);
});

it('normalizes a large message collection once per render while retaining keyed row output', async () => {
  const largeMessages: PromptStudioMessage[] = Array.from({ length: 1_000 }, (_, index) => ({
    id: `message-${index}`,
    role: 'user',
    content: `Message ${index}`,
  }));
  const el = await fixture<LyraPromptStudio>(html`
    <lr-prompt-studio reorderable .messages=${largeMessages}></lr-prompt-studio>
  `);
  const firstBefore = el.shadowRoot!.querySelector<HTMLElement>('[data-message-id="message-0"]')!;
  const seam = el as unknown as { uniqueMessages: () => PromptStudioMessage[] };
  const inherited = seam.uniqueMessages;
  let normalizations = 0;
  seam.uniqueMessages = () => {
    normalizations += 1;
    return inherited.call(el);
  };
  try {
    el.heading = 'Updated heading';
    await el.updateComplete;

    expect(normalizations).to.equal(1);
    expect(el.shadowRoot!.querySelectorAll('[part="message"]').length).to.equal(1_000);
    const firstAfter = el.shadowRoot!.querySelector<HTMLElement>('[data-message-id="message-0"]')!;
    expect((firstAfter) === (firstBefore)).to.equal(true);
    expect(firstAfter.querySelector<HTMLTextAreaElement>('[part="message-content"]')!.value).to.equal('Message 0');

    normalizations = 0;
    const reordered = oneEvent(el, 'lr-message-reorder-request');
    firstAfter.querySelector<HTMLButtonElement>('[part="move-message-down"]')!.click();
    await reordered;
    await el.updateComplete;

    // One normalization validates the accepted reorder and one supplies its following render;
    // neither the change proposal nor individual rows may rescan the full collection.
    expect(normalizations).to.equal(2);
    const moved = el.shadowRoot!.querySelector<HTMLElement>('[data-message-id="message-0"]')!;
    expect((moved) === (firstBefore)).to.equal(true);
    expect(moved.querySelector<HTMLTextAreaElement>('[part="message-content"]')!.value).to.equal('Message 0');
  } finally {
    Reflect.deleteProperty(seam, 'uniqueMessages');
  }
});

it('emits lr-save with the current public studio state', async () => {
  const el = await fixture<LyraPromptStudio>(html`
    <lr-prompt-studio
      .messages=${messages}
      .variables=${[{ name: 'audience', value: 'developers' }]}
      .versions=${versions}
    ></lr-prompt-studio>
  `);
  const saved = oneEvent(el, 'lr-save');
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="save"]')!.click();
  const event = await saved;

  expect(event.detail.messages).to.deep.equal(messages);
  expect(event.detail.variables).to.deep.equal([
    { name: 'audience', value: 'developers' },
  ]);
});

it('omits empty or blank message and version ids and uses the first duplicate', async () => {
  const duplicateMessages: PromptStudioMessage[] = [
    { id: '', role: 'user', content: 'Missing identity' },
    { id: '   ', role: 'user', content: 'Blank identity' },
    { id: 'same', role: 'user', content: 'First message' },
    { id: 'same', role: 'assistant', content: 'Second message' },
  ];
  const duplicateVersions: PromptStudioVersion[] = [
    { id: '', label: 'Missing identity', messages: [] },
    { id: '   ', label: 'Blank identity', messages: [] },
    { id: 'same-version', label: 'First version', messages: [] },
    { id: 'same-version', label: 'Second version', messages: [] },
  ];
  const el = await fixture<LyraPromptStudio>(html`
    <lr-prompt-studio .messages=${duplicateMessages} .versions=${duplicateVersions}></lr-prompt-studio>
  `);

  expect(el.shadowRoot!.querySelectorAll('[part="message"]')).to.have.length(1);
  expect(el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="message-content"]')!.value).to.equal('First message');
  expect(el.shadowRoot!.querySelectorAll('[part="version"]')).to.have.length(1);
  expect(el.shadowRoot!.querySelector('[part="version"]')!.textContent!.trim()).to.equal('First version');

  const pending = oneEvent(el, 'lr-change');
  const textarea = el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="message-content"]')!;
  textarea.value = 'Edited first';
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
  const detail = (await pending).detail;
  expect(detail.messages).to.deep.equal([{ id: 'same', role: 'user', content: 'Edited first' }]);
});

it('keeps duplicate variable names occurrence-addressable while resolving the first definition', async () => {
  const el = await fixture<LyraPromptStudio>(html`
    <lr-prompt-studio
      .messages=${[{ id: 'one', role: 'user', content: '{{audience}}' }]}
      .variables=${[
        { name: 'audience', value: 'first' },
        { name: 'audience', value: 'second' },
      ]}
    ></lr-prompt-studio>
  `);
  expect(el.shadowRoot!.querySelector('[part="preview"]')!.textContent).to.contain('first');
  expect(el.shadowRoot!.querySelector('[part="preview"]')!.textContent).not.to.contain('second');

  const inputs = [...el.shadowRoot!.querySelectorAll<HTMLInputElement>('[part="variable"] input')];
  const pending = oneEvent(el, 'lr-change');
  inputs[3]!.value = 'edited second';
  inputs[3]!.dispatchEvent(new Event('input', { bubbles: true }));
  const detail = (await pending).detail;
  expect(detail.variables).to.deep.equal([
    { name: 'audience', value: 'first' },
    { name: 'audience', value: 'edited second' },
  ]);
});

it('emits immutable edits, run requests, and complete version records', async () => {
  const el = (await fixture(
    html`<lr-prompt-studio .messages=${messages} .versions=${versions}></lr-prompt-studio>`,
  )) as LyraPromptStudio;
  const changePending = oneEvent(el, 'lr-change');
  const textarea = el.shadowRoot!.querySelector('textarea')!;
  textarea.value = 'Changed';
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
  const changed = await changePending;
  expect(changed.detail.messages[0].content).to.equal('Changed');
  expect(messages[0]!.content).to.equal('Answer for {{audience}}.');

  const runPending = oneEvent(el, 'lr-run');
  (el.shadowRoot!.querySelector('[part="run"]') as HTMLButtonElement).click();
  expect((await runPending).detail.messages).to.have.length(2);

  const versionPending = oneEvent(el, 'lr-version-select');
  (el.shadowRoot!.querySelector('[data-version-id="v1"]') as HTMLButtonElement).click();
  expect((await versionPending).detail).to.deep.equal({ version: versions[0] });
});

it('is accessible when populated and gates all editing controls while disabled', async () => {
  const el = (await fixture(
    html`<lr-prompt-studio disabled reorderable .messages=${messages} .versions=${versions}></lr-prompt-studio>`,
  )) as LyraPromptStudio;
  expect(
    [...el.shadowRoot!.querySelectorAll('button, textarea, input, select')].every(
      (node) => (node as HTMLInputElement).disabled,
    ),
  ).to.be.true;
  await expect(el).shadowDom.to.be.accessible();
});

it('forwards native editing assistance to every prompt and variable editor', async () => {
  const el = (await fixture(html`
    <lr-prompt-studio
      .messages=${messages}
      .variables=${[
        { name: 'audience', value: 'developers' },
        { name: 'tone', value: 'direct' },
      ]}
      .spellcheck=${false}
      autocapitalize="sentences"
      autocorrect="on"
      wrap="hard"
    ></lr-prompt-studio>
  `)) as LyraPromptStudio;
  const textarea = el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="message-content"]')!;
  const inputs = [...el.shadowRoot!.querySelectorAll<HTMLInputElement>('[part="variable"] input')];

  expect(textarea.spellcheck).to.be.false;
  expect(textarea.getAttribute('autocapitalize')).to.equal('sentences');
  expect(textarea.getAttribute('autocorrect')).to.equal('on');
  expect(textarea.getAttribute('wrap')).to.equal('hard');
  expect(inputs).to.have.length(4);
  for (const input of inputs) {
    expect(input.spellcheck).to.be.false;
    expect(input.getAttribute('autocapitalize')).to.equal('sentences');
    expect(input.getAttribute('autocorrect')).to.equal('on');
    expect(input.hasAttribute('wrap'), 'wrap belongs only to the native textarea').to.be.false;
  }

  el.autocapitalize = '';
  el.autoCorrect = '';
  await el.updateComplete;
  expect(textarea.hasAttribute('autocapitalize')).to.be.false;
  expect(textarea.hasAttribute('autocorrect')).to.be.false;
  expect(inputs.every((input) => !input.hasAttribute('autocapitalize') && !input.hasAttribute('autocorrect'))).to.be.true;
});

it('deliberately limits message editors to native vertical resize without a host resize or auto-grow API', async () => {
  const el = (await fixture(
    html`<lr-prompt-studio .messages=${messages}></lr-prompt-studio>`,
  )) as LyraPromptStudio;
  const textarea = el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="message-content"]')!;

  expect(getComputedStyle(textarea).resize).to.equal('vertical');
  expect(Reflect.has(el, 'resize')).to.be.false;
  expect(el.hasAttribute('resize')).to.be.false;
});

it('parses literal spellcheck="false" for every native editor while retaining prose-friendly defaults', async () => {
  const defaults = (await fixture(html`<lr-prompt-studio .messages=${messages} .variables=${[{ name: 'audience', value: 'developers' }]}></lr-prompt-studio>`)) as LyraPromptStudio;
  const defaultTextarea = defaults.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="message-content"]')!;
  const defaultInputs = [...defaults.shadowRoot!.querySelectorAll<HTMLInputElement>('[part="variable"] input')];
  expect(defaults.spellcheck).to.be.true;
  expect(defaultTextarea.spellcheck).to.be.true;
  expect(defaultTextarea.getAttribute('wrap')).to.equal('soft');
  expect(defaultInputs.every((input) => input.spellcheck)).to.be.true;

  const el = (await fixture(html`<lr-prompt-studio
    spellcheck="false"
    .messages=${messages}
    .variables=${[{ name: 'audience', value: 'developers' }]}
  ></lr-prompt-studio>`)) as LyraPromptStudio;
  expect(el.spellcheck).to.be.false;
  const controls = [
    el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="message-content"]')!,
    ...el.shadowRoot!.querySelectorAll<HTMLInputElement>('[part="variable"] input'),
  ];
  expect(controls.every((control) => !control.spellcheck)).to.be.true;
});

it('honors label="" instead of falling back to the heading', async () => {
  const el = (await fixture(html`<lr-prompt-studio heading="Studio" label=""></lr-prompt-studio>`)) as LyraPromptStudio;
  expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('');
});

it('applies per-instance localized strings', async () => {
  const el = (await fixture(html`<lr-prompt-studio
    .strings=${{ promptStudioLabel: 'Localized prompt workshop' }}
  ></lr-prompt-studio>`)) as LyraPromptStudio;
  expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Localized prompt workshop');
});

it('names duplicate-role message controls by purpose and display position', async () => {
  const duplicateRoles: PromptStudioMessage[] = [
    { id: 'first', role: 'user', content: 'First' },
    { id: 'second', role: 'user', content: 'Second' },
  ];
  const el = (await fixture(html`
    <lr-prompt-studio .messages=${duplicateRoles}></lr-prompt-studio>
  `)) as LyraPromptStudio;
  await el.updateComplete;
  const roles = [...el.shadowRoot!.querySelectorAll<HTMLSelectElement>('[part="message-role"]')];
  const contents = [...el.shadowRoot!.querySelectorAll<HTMLTextAreaElement>('[part="message-content"]')];
  expect(roles.map((control) => control.getAttribute('aria-label'))).to.deep.equal([
    'Message 1 role (User)',
    'Message 2 role (User)',
  ]);
  expect(contents.map((control) => control.getAttribute('aria-label'))).to.deep.equal([
    'Message 1 content (User)',
    'Message 2 content (User)',
  ]);
});

it('shows each message role in its selector from the first render and follows later role changes', async () => {
  const roleMessages: PromptStudioMessage[] = [
    { id: 'a', role: 'user', content: 'First' },
    { id: 'b', role: 'assistant', content: 'Second' },
  ];
  const el = (await fixture(html`<lr-prompt-studio .messages=${roleMessages}></lr-prompt-studio>`)) as LyraPromptStudio;
  const roles = () =>
    [...el.shadowRoot!.querySelectorAll<HTMLSelectElement>('[part="message-role"]')].map((select) => select.value);
  expect(roles()).to.deep.equal(['user', 'assistant']);
  el.messages = [{ id: 'a', role: 'tool', content: 'First' }, roleMessages[1]!];
  await el.updateComplete;
  expect(roles()).to.deep.equal(['tool', 'assistant']);
});

it('keeps both variable controls named when a caller supplies an empty variable name', async () => {
  const el = (await fixture(html`<lr-prompt-studio
    .variables=${[{ name: '', value: 'developers' }]}
  ></lr-prompt-studio>`)) as LyraPromptStudio;
  const inputs = [...el.shadowRoot!.querySelectorAll('[part="variable"] input')];
  expect(inputs.map((input) => input.getAttribute('aria-label'))).to.deep.equal([
    'Variable 1 name',
    'Variable 1 value',
  ]);
});

it('generates a unique message id even when the timestamp-based candidate already exists', async () => {
  const originalNow = Date.now;
  Date.now = () => 123;
  try {
    const existing: PromptStudioMessage[] = [
      { id: 'message-123-1', role: 'system', content: 'Keep me' },
    ];
    const el = (await fixture(html`<lr-prompt-studio .messages=${existing}></lr-prompt-studio>`)) as LyraPromptStudio;
    const pending = oneEvent(el, 'lr-change');
    (el.shadowRoot!.querySelector('[part="add-message"]') as HTMLButtonElement).click();
    const event = await pending;
    const ids = event.detail.messages.map((message: PromptStudioMessage) => message.id);
    expect(new Set(ids).size).to.equal(2);
    expect(ids[0]).to.equal('message-123-1');
  } finally {
    Date.now = originalNow;
  }
});

it('bridges focus/blur from the message textarea and variable inputs to the host', async () => {
  // Dispatch synthetic FocusEvents rather than calling .focus()/.blur(): a real focus change
  // fires the UA's own focus-chain events on every shadow-including ancestor host regardless of
  // this component's own wiring, which would mask a missing bridge. A manually dispatched
  // FocusEvent is not bubbling and only reaches the host if the component explicitly re-emits it
  // -- see file-input.test.ts's "bridges focus and blur from the dropzone" test for precedent.
  const el = (await fixture(html`<lr-prompt-studio
    .messages=${messages}
    .variables=${[{ name: 'audience', value: 'developers' }]}
  ></lr-prompt-studio>`)) as LyraPromptStudio;

  const textarea = el.shadowRoot!.querySelector('textarea')!;
  let focusPending = oneEvent(el, 'focus');
  textarea.dispatchEvent(new FocusEvent('focus'));
  await focusPending;
  let blurPending = oneEvent(el, 'blur');
  textarea.dispatchEvent(new FocusEvent('blur'));
  await blurPending;

  const [nameInput, valueInput] = [
    ...el.shadowRoot!.querySelectorAll('[part="variable"] input'),
  ] as HTMLInputElement[];

  focusPending = oneEvent(el, 'focus');
  nameInput!.dispatchEvent(new FocusEvent('focus'));
  await focusPending;
  blurPending = oneEvent(el, 'blur');
  nameInput!.dispatchEvent(new FocusEvent('blur'));
  await blurPending;

  focusPending = oneEvent(el, 'focus');
  valueInput!.dispatchEvent(new FocusEvent('focus'));
  await focusPending;
  blurPending = oneEvent(el, 'blur');
  valueInput!.dispatchEvent(new FocusEvent('blur'));
  await blurPending;
});

it('renders light and dark native option palettes, resets select appearance, and adds a chevron', async () => {
  const wrapper = await fixture(html`
    <div>
      <lr-prompt-studio data-lr-theme="light" .messages=${messages}></lr-prompt-studio>
      <lr-prompt-studio data-lr-theme="dark" .messages=${messages}></lr-prompt-studio>
    </div>
  `);
  const [light, dark] = [...wrapper.querySelectorAll<LyraPromptStudio>('lr-prompt-studio')];
  const select = light!.shadowRoot!.querySelector('[part="message-role"]') as HTMLSelectElement;
  expect(getComputedStyle(select).appearance).to.equal('none');
  expect(getComputedStyle(select).cursor).to.equal('pointer');
  const selectWrapper = select.closest('.message-role-wrapper');
  expect((selectWrapper) != null, 'the select must be wrapped so a decorative chevron can be positioned over it').to.equal(true);
  expect(
    selectWrapper!.querySelector('.message-role-chevron svg') != null,
    'a decorative chevron must render since appearance:none removes the native one',
  ).to.equal(true);

  const lightOption = select.querySelector('option')!;
  const darkOption = dark!.shadowRoot!.querySelector<HTMLSelectElement>('[part="message-role"]')!.querySelector('option')!;
  expect(getComputedStyle(lightOption).backgroundColor).to.equal('rgb(255, 255, 255)');
  expect(getComputedStyle(lightOption).color).to.equal('rgb(10, 10, 10)');
  expect(getComputedStyle(darkOption).backgroundColor).to.equal('rgb(10, 10, 10)');
  expect(getComputedStyle(darkOption).color).to.equal('rgb(250, 250, 250)');
});

it('paints hover and active feedback on toolbar and direct action buttons', async () => {
  const el = await fixture<LyraPromptStudio>(html`
    <lr-prompt-studio data-lr-theme-scope
      style="--lr-color-surface: rgb(10, 20, 30); --lr-color-surface-raised: rgb(40, 50, 60); --lr-color-mix-partner: rgb(100, 110, 120); --lr-color-mix-active: 50%;"
      .messages=${messages}
    ></lr-prompt-studio>
  `);
  const actions = [
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="save"]')!,
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="add-message"]')!,
  ];

  await resetMouse();
  try {
    for (const action of actions) {
      const rest = getComputedStyle(action).backgroundColor;
      const rect = action.getBoundingClientRect();
      const position: [number, number] = [
        Math.round(rect.left + rect.width / 2),
        Math.round(rect.top + rect.height / 2),
      ];

      await sendMouse({ type: 'move', position });
      await waitUntil(
        () => getComputedStyle(action).backgroundColor !== rest,
        `${action.getAttribute('part')} hover paint did not settle`,
      );
      const hover = getComputedStyle(action).backgroundColor;

      await sendMouse({ type: 'down' });
      await waitUntil(
        () => {
          const active = getComputedStyle(action).backgroundColor;
          return active !== rest && active !== hover;
        },
        `${action.getAttribute('part')} active paint did not settle`,
      );
      await sendMouse({ type: 'up' });
      await resetMouse();
    }
  } finally {
    await sendMouse({ type: 'up' });
    await resetMouse();
  }
});

it('paints the variable field hover hook over its resting border', async () => {
  const el = await fixture<LyraPromptStudio>(html`
    <lr-prompt-studio
      style="--lr-prompt-studio-field-hover-border-color: rgb(1, 2, 3);"
      .messages=${messages}
      .variables=${[{ name: 'audience', value: 'developers' }]}
    ></lr-prompt-studio>
  `);
  const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="variable"] input')!;

  try {
    await hoverUntilMatched(input, 'variable input never received the pointer hover state');
    await waitUntil(
      () => getComputedStyle(input).borderTopColor === 'rgb(1, 2, 3)',
      'variable input hover paint did not settle',
    );
    expect(getComputedStyle(input).borderTopColor).to.equal('rgb(1, 2, 3)');
  } finally {
    await resetMouse();
  }
});

it('renders and exposes a component-scoped theme hook for the selected version', async () => {
  const el = (await fixture(html`
    <lr-prompt-studio
      style="--lr-prompt-studio-version-selected-border-color: rgb(1, 2, 3)"
      selected-version-id="v1"
      .versions=${versions}
    ></lr-prompt-studio>
  `)) as LyraPromptStudio;
  const version = el.shadowRoot!.querySelector('[part="version"]') as HTMLElement;
  expect(version.getAttribute('aria-pressed')).to.equal('true');
  expect(getComputedStyle(version).borderTopColor).to.equal('rgb(1, 2, 3)');
});

it('uses a visibly distinct selected-version hover fallback in light and dark themes', async () => {
  const wrapper = await fixture(html`
    <div>
      <lr-prompt-studio
        data-lr-theme="light"
        style="inline-size: 24rem; --lr-transition-fast: 0s;"
        selected-version-id="v1"
        .versions=${versions}
      ></lr-prompt-studio>
      <lr-prompt-studio
        data-lr-theme="dark"
        style="inline-size: 24rem; --lr-transition-fast: 0s;"
        selected-version-id="v1"
        .versions=${versions}
      ></lr-prompt-studio>
    </div>
  `);
  const studios = [...wrapper.querySelectorAll<LyraPromptStudio>('lr-prompt-studio')];

  await resetMouse();
  try {
    for (const studio of studios) {
      const version = studio.shadowRoot!.querySelector<HTMLElement>('[part="version"]')!;
      const rest = getComputedStyle(version).backgroundColor;
      await hoverUntilMatched(version, 'selected version never received the pointer hover state');
      await waitUntil(
        () => getComputedStyle(version).backgroundColor !== rest,
        `${studio.dataset['lrTheme']} selected version hover never changed the resting fill`,
      );
      expect(getComputedStyle(version).backgroundColor, `${studio.dataset['lrTheme']} selected version hover`).not.to.equal(rest);
      await resetMouse();
    }
  } finally {
    await resetMouse();
  }
});

it('retains the explicit selected-version hover background override', async () => {
  const el = (await fixture(html`
    <lr-prompt-studio data-lr-theme-scope
      style="--lr-transition-fast: 0s; --lr-prompt-studio-version-selected-hover-bg: rgb(1, 2, 3)"
      selected-version-id="v1"
      .versions=${versions}
    ></lr-prompt-studio>
  `)) as LyraPromptStudio;
  const version = el.shadowRoot!.querySelector<HTMLElement>('[part="version"]')!;

  try {
    await hoverUntilMatched(version, 'selected version never received the pointer hover state');
    await waitUntil(
      () => getComputedStyle(version).backgroundColor === 'rgb(1, 2, 3)',
      'selected-version hover background override never rendered',
    );
    expect(getComputedStyle(version).backgroundColor).to.equal('rgb(1, 2, 3)');
  } finally {
    await resetMouse();
  }
});

// -- Message removal and variable editing -----------------------------------

it('removes a message immutably, leaving the original array untouched', async () => {
  const original = messages.map((message) => ({ ...message }));
  const el = (await fixture(
    html`<lr-prompt-studio .messages=${original} .versions=${versions}></lr-prompt-studio>`,
  )) as LyraPromptStudio;
  await el.updateComplete;
  const changePending = oneEvent(el, 'lr-change');
  const remove = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="remove-message"]');
  expect(remove.length).to.equal(2);
  remove[0]!.click();

  const detail = (await changePending).detail as { messages: PromptStudioMessage[] };
  expect(detail.messages.map((m) => m.id)).to.deep.equal(['user']);
  expect(original.map((m) => m.id), 'the caller-supplied array is not mutated').to.deep.equal([
    'system',
    'user',
  ]);
});

it('edits a variable name and value by index without disturbing its siblings', async () => {
  const el = (await fixture(
    html`<lr-prompt-studio
      .messages=${messages}
      .variables=${[
        { name: 'audience', value: 'developers' },
        { name: 'tone', value: 'formal' },
      ]}
    ></lr-prompt-studio>`,
  )) as LyraPromptStudio;
  await el.updateComplete;
  const inputs = [...el.shadowRoot!.querySelectorAll<HTMLInputElement>('[part="variable"] input')];
  expect(inputs.length, 'two variables render a name/value pair each').to.equal(4);

  const namePending = oneEvent(el, 'lr-change');
  inputs[2]!.value = 'register';
  inputs[2]!.dispatchEvent(new Event('input', { bubbles: true }));
  const afterName = (await namePending).detail as { variables: { name: string; value: string }[] };
  expect(afterName.variables).to.deep.equal([
    { name: 'audience', value: 'developers' },
    { name: 'register', value: 'formal' },
  ]);

  const valuePending = oneEvent(el, 'lr-change');
  inputs[1]!.value = 'operators';
  inputs[1]!.dispatchEvent(new Event('input', { bubbles: true }));
  const afterValue = (await valuePending).detail as { variables: { name: string; value: string }[] };
  expect(afterValue.variables[0]).to.deep.equal({ name: 'audience', value: 'operators' });
});

// -- Opt-in controlled message reordering -----------------------------------

it('keeps message reordering opt-in and disables boundary actions', async () => {
  const el = (await fixture(html`<lr-prompt-studio .messages=${reorderMessages}></lr-prompt-studio>`)) as LyraPromptStudio;
  expect(el.hasAttribute('reorderable')).to.be.false;
  expect((el.shadowRoot!.querySelector('[part="message-actions"]')) == null).to.be.true;
  expect((el.shadowRoot!.querySelector('[part="move-message-up"]')) == null).to.be.true;

  el.reorderable = true;
  await el.updateComplete;
  expect(el.hasAttribute('reorderable')).to.be.true;
  const up = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="move-message-up"]')];
  const down = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="move-message-down"]')];
  expect(up).to.have.length(3);
  expect(down).to.have.length(3);
  expect(up[0]!.disabled).to.be.true;
  expect(down[2]!.disabled).to.be.true;
  expect(up[1]!.disabled).to.be.false;
  expect(down[1]!.disabled).to.be.false;
  el.strings = { promptStudioMoveMessageUp: 'Déplacer le message {index} vers le haut', promptStudioMoveMessageDown: 'Déplacer le message {index} vers le bas' };
  await el.updateComplete;
  expect(up[1]!.getAttribute('aria-label')).to.equal('Déplacer le message 2 vers le haut');
  expect(down[1]!.getAttribute('aria-label')).to.equal('Déplacer le message 2 vers le bas');
  await expect(el).shadowDom.to.be.accessible();

  el.reorderable = false;
  await el.updateComplete;
  expect(el.hasAttribute('reorderable')).to.be.false;
  expect((el.shadowRoot!.querySelector('[part="message-actions"]')) == null).to.be.true;
  expect((el.shadowRoot!.querySelector('[part="move-message-up"]')) == null).to.be.true;
});

it('emits a cancelable reorder request before applying an immutable next message order', async () => {
  const original = reorderMessages.map((message) => ({ ...message }));
  const el = (await fixture(html`<lr-prompt-studio reorderable .messages=${original}></lr-prompt-studio>`)) as LyraPromptStudio;
  const emitted: string[] = [];
  el.addEventListener('lr-message-reorder-request', () => emitted.push('lr-message-reorder-request'));
  el.addEventListener('lr-message-reorder', () => emitted.push('lr-message-reorder'));
  el.addEventListener('lr-change-request', () => emitted.push('lr-change-request'));
  el.addEventListener('lr-change', () => emitted.push('lr-change'));
  const reorderPending = oneEvent(el, 'lr-message-reorder-request');
  const changePending = oneEvent(el, 'lr-change');
  (el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="move-message-down"]')[0]!).click();

  const reorder = (await reorderPending) as CustomEvent<PromptStudioMessageReorderDetail>;
  const changed = await changePending;
  expect(reorder.cancelable).to.be.true;
  expect(reorder.detail).to.deep.equal({
    messages: [original[1], original[0], original[2]],
    messageId: 'system',
    fromIndex: 0,
    toIndex: 1,
  });
  expect(reorder.detail.messages === original, 'reorder detail must not expose the caller array').to.be.false;
  expect(changed.detail.messages.map((message: PromptStudioMessage) => message.id)).to.deep.equal(['user', 'system', 'assistant']);
  expect(el.messages.map((message) => message.id)).to.deep.equal(['user', 'system', 'assistant']);
  expect(original.map((message) => message.id), 'the caller array remains untouched').to.deep.equal([
    'system',
    'user',
    'assistant',
  ]);
  expect(emitted).to.deep.equal(['lr-message-reorder-request', 'lr-change-request', 'lr-change']);
});

it('honors a prevented message reorder without mutating state or emitting lr-change', async () => {
  const original = reorderMessages.map((message) => ({ ...message }));
  const el = (await fixture(html`<lr-prompt-studio reorderable .messages=${original}></lr-prompt-studio>`)) as LyraPromptStudio;
  let reorderCount = 0;
  let changeCount = 0;
  el.addEventListener('lr-message-reorder-request', (event) => {
    reorderCount++;
    event.preventDefault();
  });
  el.addEventListener('lr-change', () => changeCount++);

  (el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="move-message-down"]')[0]!).click();
  await el.updateComplete;
  expect(reorderCount).to.equal(1);
  expect(changeCount).to.equal(0);
  expect(el.messages.map((message) => message.id)).to.deep.equal(['system', 'user', 'assistant']);
  expect(original.map((message) => message.id)).to.deep.equal(['system', 'user', 'assistant']);
});

it('emits a cancelable lr-change-request before mutating state, honoring a prevented edit', async () => {
  const original = messages.map((message) => ({ ...message }));
  const el = (await fixture(html`<lr-prompt-studio .messages=${original}></lr-prompt-studio>`)) as LyraPromptStudio;
  const accepted = el.messages;
  let changeCount = 0;
  el.addEventListener('lr-change-request', (event) => {
    changeCount++;
    expect(event.cancelable).to.be.true;
    expect(el.messages, 'messages must still be the accepted pre-edit snapshot while lr-change-request is pending').to.equal(accepted);
    event.preventDefault();
  });

  const textarea = el.shadowRoot!.querySelector('textarea')!;
  textarea.value = 'Changed';
  textarea.dispatchEvent(new Event('input', { bubbles: true }));

  expect(changeCount).to.equal(1);
  expect(el.messages).to.equal(accepted);
  expect(el.messages[0]!.content).to.equal(original[0]!.content);
});

it('supports native keyboard activation and keeps focus with the moved message action', async () => {
  const el = (await fixture(html`<lr-prompt-studio reorderable .messages=${reorderMessages}></lr-prompt-studio>`)) as LyraPromptStudio;
  const moveDown = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="move-message-down"]')[0]!;
  moveDown.focus();
  const reorderPending = oneEvent(el, 'lr-message-reorder-request');
  const changePending = oneEvent(el, 'lr-change');
  await sendKeys({ press: 'Enter' });
  await Promise.all([reorderPending, changePending]);
  await el.updateComplete;

  const focusedAction = el.shadowRoot!.activeElement as HTMLElement | null;
  expect(focusedAction?.closest<HTMLElement>('[data-message-id]')?.dataset['messageId']).to.equal('system');
  expect(focusedAction?.getAttribute('part')).to.equal('move-message-down');
  expect(el.messages.map((message) => message.id)).to.deep.equal(['user', 'system', 'assistant']);

  const secondMoveDown = el.shadowRoot!.querySelector<HTMLButtonElement>(
    '[data-message-id="system"] [part="move-message-down"]',
  )!;
  secondMoveDown.focus();
  const secondReorderPending = oneEvent(el, 'lr-message-reorder-request');
  const secondChangePending = oneEvent(el, 'lr-change');
  await sendKeys({ press: 'Enter' });
  await Promise.all([secondReorderPending, secondChangePending]);
  await el.updateComplete;

  const boundaryFocusedAction = el.shadowRoot!.activeElement as HTMLElement | null;
  expect(boundaryFocusedAction?.closest<HTMLElement>('[data-message-id]')?.dataset['messageId']).to.equal('system');
  expect(boundaryFocusedAction?.getAttribute('part')).to.equal('move-message-up');
  expect(el.messages.map((message) => message.id)).to.deep.equal(['user', 'assistant', 'system']);
});

it('omits unsupported message roles before deduplication, rendering, and emitted state', async () => {
  const supported: PromptStudioMessage[] = (['system', 'user', 'assistant', 'tool'] as const)
    .map((role) => ({ id: role, role, content: role }));
  const source = [
    { id: 'system', role: 'bogus', content: 'Rejected' },
    { id: 'missing', content: 'Missing role' },
    { id: 'null', role: null, content: 'Null role' },
    ...supported,
  ] as unknown as PromptStudioMessage[];
  const original = source.map((message) => ({ ...message }));
  const variable = { name: 'topic', value: 'roles' };
  const version = { id: 'v', label: 'Version', messages: source, variables: [null, variable] };
  const el = await fixture<LyraPromptStudio>(html`
    <lr-prompt-studio .messages=${source} .versions=${[version]}></lr-prompt-studio>
  `);

  expect(el.shadowRoot!.querySelectorAll('[part="message"]').length).to.equal(4);
  expect(Array.from(el.shadowRoot!.querySelectorAll<HTMLSelectElement>('[part="message-role"]'),
    (select) => select.value)).to.deep.equal(['system', 'user', 'assistant', 'tool']);
  expect(el.shadowRoot!.querySelector('[part="preview"]')!.textContent).not.to.contain('Rejected');

  for (const [eventName, part] of [['lr-run', 'run'], ['lr-save', 'save']] as const) {
    const pending = oneEvent(el, eventName);
    el.shadowRoot!.querySelector<HTMLButtonElement>(`[part="${part}"]`)!.click();
    expect((await pending).detail.messages).to.deep.equal(supported);
  }

  const selected = oneEvent(el, 'lr-version-select');
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="version"]')!.click();
  expect((await selected).detail.version).to.deep.equal({ ...version, messages: supported, variables: [variable] });

  const proposal = oneEvent(el, 'lr-change-request');
  const change = oneEvent(el, 'lr-change');
  const textarea = el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="message-content"]')!;
  textarea.value = 'Edited';
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
  const expected = supported.map((message) => message.id === 'system' ? { ...message, content: 'Edited' } : message);
  expect((await proposal).detail.messages).to.deep.equal(expected);
  expect((await change).detail.messages).to.deep.equal(expected);
  expect(source).to.deep.equal(original);
  expect(version.variables).to.deep.equal([null, variable]);
});

it('tolerates a message with missing `content` without blanking the rest of the panel', async () => {
  const el = (await fixture(html`<lr-prompt-studio></lr-prompt-studio>`)) as LyraPromptStudio;
  el.messages = [
    { id: 'bad', role: 'user' } as unknown as PromptStudioMessage,
    { id: 'good', role: 'user', content: 'hi' },
  ];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="message"]')).to.have.lengthOf(2);
});

it('tolerates a message with `content: null` without blanking the rest of the panel', async () => {
  const el = (await fixture(html`<lr-prompt-studio></lr-prompt-studio>`)) as LyraPromptStudio;
  el.messages = [
    { id: 'bad', role: 'user', content: null as unknown as string },
    { id: 'good', role: 'user', content: 'hi' },
  ];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="message"]')).to.have.lengthOf(2);
});

// The selected version's hover and press defaults used to mix from the literal brand-quiet, so a
// themed selected fill vanished under the pointer. Both now start from the selected fill.
it('mixes the selected version hover and press from --lr-prompt-studio-version-selected-bg', async () => {
  const el = (await fixture(html`
    <lr-prompt-studio data-lr-theme-scope
      style="--lr-transition-fast: 0s; --lr-prompt-studio-version-selected-bg: rgb(200, 0, 0)"
      selected-version-id="v1"
      .versions=${versions}
    ></lr-prompt-studio>
  `)) as LyraPromptStudio;
  await el.updateComplete;
  const version = el.shadowRoot!.querySelector<HTMLElement>('[part="version"]')!;
  const resolve = (color: string): string => {
    const probe = document.createElement('span');
    probe.style.backgroundColor = color;
    el.shadowRoot!.append(probe);
    const value = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return value;
  };
  const hover =
    'color-mix(in oklab, rgb(200, 0, 0), var(--lr-color-mix-partner) var(--lr-color-mix-hover))';
  const expectedHover = resolve(hover);
  const expectedPress = resolve(
    `color-mix(in oklab, ${hover}, var(--lr-color-mix-partner) var(--lr-color-mix-active))`,
  );
  try {
    await hoverUntilMatched(version, 'selected version never received the pointer hover state');
    await waitUntil(
      () => getComputedStyle(version).backgroundColor === expectedHover,
      'selected version hover did not mix from the selected fill',
    );
    await sendMouse({ type: 'down' });
    await waitUntil(
      () => version.matches(':active') && getComputedStyle(version).backgroundColor === expectedPress,
      'selected version press did not mix from the selected fill',
    );
  } finally {
    await sendMouse({ type: 'up' });
    await resetMouse();
  }
});

describe('lr-prompt-studio retired lr-message-reorder event', () => {
  const moveFirstDown = (el: LyraPromptStudio): void =>
    el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="move-message-down"]')[0]!.click();

  it('ignores the old event while the canonical request still commits the move', async () => {
    const el = await fixture<LyraPromptStudio>(html`<lr-prompt-studio reorderable .messages=${reorderMessages}></lr-prompt-studio>`);
    const canonical: CustomEvent<PromptStudioMessageReorderDetail>[] = [];
    let retiredCount = 0;
    let changes = 0;
    el.addEventListener('lr-message-reorder-request', (event) => canonical.push(event));
    el.addEventListener('lr-change', () => changes++);
    (el as HTMLElement).addEventListener('lr-message-reorder', () => retiredCount++);
    moveFirstDown(el);
    await el.updateComplete;
    expect(canonical).to.have.length(1);
    expect(canonical[0]!.cancelable).to.equal(true);
    expect(retiredCount).to.equal(0);
    expect(changes).to.equal(1);
    expect(el.messages.map((message) => message.id)).to.deep.equal(['user', 'system', 'assistant']);
  });

  it('keeps canonical veto effective and the old event cannot veto or emit', async () => {
    const el = await fixture<LyraPromptStudio>(html`<lr-prompt-studio reorderable .messages=${reorderMessages}></lr-prompt-studio>`);
    let retiredCount = 0;
    (el as HTMLElement).addEventListener('lr-message-reorder', (event) => {
      retiredCount++;
      event.preventDefault();
    });
    el.addEventListener('lr-message-reorder-request', (event) => event.preventDefault());
    moveFirstDown(el);
    await el.updateComplete;
    expect(retiredCount).to.equal(0);
    expect(el.messages.map((message) => message.id)).to.deep.equal(['system', 'user', 'assistant']);
  });
});

describe('lr-prompt-studio heading-level', () => {
  const heading = (el: LyraPromptStudio): Element => el.shadowRoot!.querySelector('[part="toolbar"]')!.firstElementChild!;

  it('renders the toolbar title without heading semantics by default', async () => {
    const el = await fixture<LyraPromptStudio>(html`<lr-prompt-studio heading="Studio"></lr-prompt-studio>`);
    expect(el.headingLevel).to.equal('none');
    expect(heading(el).localName).to.equal('span');
    expect(heading(el).textContent).to.equal('Studio');
  });

  it('renders the requested level and drops heading semantics for none, keeping the visual size and weight', async () => {
    const el = await fixture<LyraPromptStudio>(html`<lr-prompt-studio heading="Studio" heading-level="4"></lr-prompt-studio>`);
    const size = getComputedStyle(heading(el)).fontSize;
    const weight = getComputedStyle(heading(el)).fontWeight;
    expect(heading(el).localName).to.equal('h4');
    el.headingLevel = 'none';
    await el.updateComplete;
    expect(heading(el).localName).to.equal('span');
    expect(heading(el).textContent).to.equal('Studio');
    expect(getComputedStyle(heading(el)).fontSize).to.equal(size);
    expect(getComputedStyle(heading(el)).fontWeight).to.equal(weight);
    await expect(el).to.be.accessible();
  });

  it('returns to the non-heading default when the heading-level attribute is removed', async () => {
    const el = await fixture<LyraPromptStudio>(html`<lr-prompt-studio heading="Studio" heading-level="4"></lr-prompt-studio>`);
    expect(heading(el).localName).to.equal('h4');
    el.removeAttribute('heading-level');
    await el.updateComplete;
    expect(heading(el).localName).to.equal('span');
  });
});


it('notifies accepted prompt state only after its cancelable request', async () => {
  const el = await fixture<LyraPromptStudio>(html`<lr-prompt-studio .messages=${messages}></lr-prompt-studio>`);
  const seen: string[] = [];
  el.addEventListener('lr-change-request', (event) => {
    seen.push('request');
    expect(event.cancelable).to.equal(true);
    expect(el.messages[0]!.content).to.equal(messages[0]!.content);
    expect(Object.isFrozen((event as CustomEvent).detail.messages)).to.equal(true);
  });
  el.addEventListener('lr-change', (event) => {
    seen.push('change');
    expect(event.cancelable).to.equal(false);
    expect(el.messages[0]!.content).to.equal('Accepted text');
    event.preventDefault();
    expect(event.defaultPrevented).to.equal(false);
  });
  const textarea = el.shadowRoot!.querySelector('textarea')!;
  textarea.value = 'Accepted text';
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
  expect(seen).to.deep.equal(['request', 'change']);
});

it('does not overwrite host prompt state or recurse during a change request', async () => {
  const el = await fixture<LyraPromptStudio>(html`<lr-prompt-studio .messages=${messages}></lr-prompt-studio>`);
  const textarea = el.shadowRoot!.querySelector('textarea')!;
  let requests = 0;
  let changes = 0;
  el.addEventListener('lr-change-request', () => {
    requests++;
    if (requests === 1) textarea.dispatchEvent(new Event('input', { bubbles: true }));
    el.messages = [{ id: 'host', role: 'user', content: 'Host replacement' }];
  });
  el.addEventListener('lr-change', () => changes++);
  textarea.value = 'Proposed text';
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
  expect(requests).to.equal(1);
  expect(changes).to.equal(0);
  expect(el.messages.map(message => message.content)).to.deep.equal(['Host replacement']);
});


it('restores every native prompt field after a veto without an accepted notification', async () => {
  const el = await fixture<LyraPromptStudio>(html`
    <lr-prompt-studio .messages=${messages} .variables=${[{ name: 'audience', value: 'developers' }]}></lr-prompt-studio>
  `);
  let changes = 0;
  let requests = 0;
  el.addEventListener('lr-change-request', event => { requests++; event.preventDefault(); });
  el.addEventListener('lr-change', () => changes++);
  const fields = [...el.shadowRoot!.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
    '[part="message-role"], [part="message-content"], [part="variable"] input',
  )];
  for (const field of fields) {
    const accepted = field.value;
    field.value = field.localName === 'select' ? 'tool' : 'Rejected';
    field.dispatchEvent(new Event(field.localName === 'select' ? 'change' : 'input', { bubbles: true }));
    await el.updateComplete;
    expect(field.value).to.equal(accepted);
  }
  expect(requests).to.equal(fields.length);
  expect(changes).to.equal(0);
});

it('preserves host replacement during a reorder request and prevents recursive moves', async () => {
  const el = await fixture<LyraPromptStudio>(html`
    <lr-prompt-studio reorderable .messages=${reorderMessages}></lr-prompt-studio>
  `);
  const move = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="move-message-down"]')!;
  let requests = 0;
  let changes = 0;
  el.addEventListener('lr-message-reorder-request', () => {
    requests++;
    if (requests === 1) move.click();
    el.messages = [{ id: 'host', role: 'system', content: 'Replacement' }];
  });
  el.addEventListener('lr-change', () => changes++);
  move.click();
  expect(requests).to.equal(1);
  expect(changes).to.equal(0);
  expect(el.messages.map(message => message.id)).to.deep.equal(['host']);
});

it('renders a studio whose variables carry null rows or a null value used by a message', async () => {
  const el = await fixture<LyraPromptStudio>(html`
    <lr-prompt-studio
      .messages=${[{ id: 'm', role: 'system', content: 'Hello {{x}}' }]}
      .variables=${[null, { name: 'x', value: null }, { name: 'y', value: 'ok' }]}
    ></lr-prompt-studio>
  `);
  expect(el.shadowRoot!.querySelectorAll('[data-message-id]').length).to.equal(1);
  expect(el.shadowRoot!.querySelectorAll('input[type="text"], input:not([type])').length).to.be.greaterThan(0);
});

it('does not re-snapshot the unchanged variables when a message is edited', async () => {
  const el = await fixture<LyraPromptStudio>(html`
    <lr-prompt-studio .messages=${messages} .variables=${[{ name: 'audience', value: 'learners' }]}></lr-prompt-studio>
  `);
  const before = el.variables;
  const textarea = el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="message-content"]')!;
  textarea.value = 'Edited';
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
  await el.updateComplete;
  expect(el.messages[0]!.content).to.equal('Edited');
  expect(el.variables === before).to.equal(true);
});

it('reuses unchanged message previews while editing a different message', async () => {
  const longContent = 'Hello {{audience}}. '.repeat(40);
  const el = await fixture<LyraPromptStudio>(html`
    <lr-prompt-studio
      .messages=${[
        { id: 'long', role: 'system', content: longContent },
        { id: 'short', role: 'user', content: 'Hi {{audience}}' },
      ]}
      .variables=${[{ name: 'audience', value: 'team' }]}
    ></lr-prompt-studio>
  `);
  const original = RegExp.prototype.exec;
  let placeholderScans = 0;
  RegExp.prototype.exec = function (text: string): RegExpExecArray | null {
    if (this.source.includes('([^{}]+)')) placeholderScans++;
    return original.call(this, text);
  };
  try {
    el.heading = 'Updated heading';
    await el.updateComplete;
    expect(placeholderScans).to.equal(0);

    const short = el.shadowRoot!.querySelectorAll<HTMLTextAreaElement>('[part="message-content"]')[1]!;
    short.value = 'Updated {{audience}}';
    short.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    expect(placeholderScans).to.be.lessThan(10);
    expect(el.shadowRoot!.querySelectorAll('[part="preview"] pre')[0]!.textContent).to.include('Hello team.');
    expect(el.shadowRoot!.querySelectorAll('[part="preview"] pre')[1]!.textContent).to.equal('Updated team');
  } finally {
    RegExp.prototype.exec = original;
  }
});

it('retires previews from older accepted edits instead of retaining the editing history', async () => {
  const content = 'Hello {{audience}}. '.repeat(40);
  const el = await fixture<LyraPromptStudio>(html`
    <lr-prompt-studio .messages=${[{ id: 'one', role: 'user', content }]}
      .variables=${[{ name: 'audience', value: 'team' }]}></lr-prompt-studio>
  `);
  const original = RegExp.prototype.exec;
  let scans = 0;
  RegExp.prototype.exec = function (text: string): RegExpExecArray | null {
    if (this.source.includes('([^{}]+)')) scans++;
    return original.call(this, text);
  };
  try {
    for (const next of ['Changed once', 'Changed twice', content]) {
      el.messages = [{ id: 'one', role: 'user', content: next }];
      await el.updateComplete;
    }
    expect(scans).to.be.greaterThan(40);
    expect(el.shadowRoot!.querySelector('[part="preview"] pre')!.textContent).to.include('Hello team.');
  } finally {
    RegExp.prototype.exec = original;
  }
});

it('keeps the shared substitution ceiling when identical message previews are reused', async () => {
  const content = '{{x}}'.repeat(6_000);
  const el = await fixture<LyraPromptStudio>(html`
    <lr-prompt-studio
      .messages=${[
        { id: 'first', role: 'system', content },
        { id: 'second', role: 'user', content },
      ]}
      .variables=${[{ name: 'x', value: 'a' }]}
    ></lr-prompt-studio>
  `);
  expect(el.shadowRoot!.querySelector('[part="preview"]')?.textContent).to.include('Preview unavailable');
});

it('keeps an explicitly empty heading verbatim instead of the localized default', async () => {
  const el = await fixture<LyraPromptStudio>(html`<lr-prompt-studio heading=""></lr-prompt-studio>`);
  expect(el.shadowRoot!.querySelector('[part="toolbar"]')!.firstElementChild!.textContent!.trim()).to.equal('');
});

it('names each per-message action with its message number', async () => {
  const el = (await fixture(html`<lr-prompt-studio reorderable .messages=${reorderMessages}></lr-prompt-studio>`)) as LyraPromptStudio;
  const names = (part: string) => [...el.shadowRoot!.querySelectorAll(`[part="${part}"]`)].map((node) => node.getAttribute('aria-label'));
  expect(names('move-message-up')).to.deep.equal(['Move message 1 up', 'Move message 2 up', 'Move message 3 up']);
  expect(names('move-message-down')).to.deep.equal(['Move message 1 down', 'Move message 2 down', 'Move message 3 down']);
  expect(names('remove-message')).to.deep.equal(['Remove message 1', 'Remove message 2', 'Remove message 3']);
  el.strings = { promptStudioRemoveMessageNumbered: 'Retirer {index}' };
  await el.updateComplete;
  expect(names('remove-message')).to.deep.equal(['Retirer 1', 'Retirer 2', 'Retirer 3']);
  el.messages = reorderMessages.slice(0, 1);
  await el.updateComplete;
  expect(names('remove-message')).to.deep.equal(['Remove message']);
});

it('keeps keyboard focus inside the studio when the focused message is removed', async () => {
  const el = (await fixture(html`<lr-prompt-studio reorderable .messages=${reorderMessages}></lr-prompt-studio>`)) as LyraPromptStudio;
  const remove = el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="remove-message"]')[1]!;
  await focusByKeyboard(remove);
  remove.click();
  await waitUntil(() => el.shadowRoot!.querySelectorAll('[data-message-id]').length === 2, 'row removed');
  await el.updateComplete;
  await new Promise((resolve) => requestAnimationFrame(resolve));
  const active = el.shadowRoot!.activeElement as HTMLElement | null;
  expect(active?.getAttribute('part')).to.equal('remove-message');
});

it('preserves application focus transferred by a message reorder listener', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <lr-prompt-studio reorderable .messages=${reorderMessages}></lr-prompt-studio>
      <button type="button">Continue to review</button>
    </div>
  `);
  const el = wrapper.querySelector('lr-prompt-studio')!;
  const next = wrapper.querySelector('button')!;
  const move = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-message-id="system"] [part="move-message-down"]')!;
  await focusByKeyboard(move);
  el.addEventListener('lr-change', () => next.focus({ preventScroll: true }), { once: true });
  await sendKeys({ press: 'Enter' });
  await el.updateComplete;
  expect(el.messages.map(message => message.id)).to.deep.equal(['user', 'system', 'assistant']);
  expect(document.activeElement === next).to.equal(true);
});

it('repairs focus inside the studio when the focused run action becomes disabled', async () => {
  const el = await fixture<LyraPromptStudio>(html`<lr-prompt-studio .messages=${reorderMessages}></lr-prompt-studio>`);
  const run = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="run"]')!;
  await focusByKeyboard(run);
  el.running = true;
  await el.updateComplete;
  const active = el.shadowRoot!.activeElement as HTMLElement | null;
  expect(active !== null).to.equal(true);
  expect(active === run).to.equal(false);
});

it('restores the soft wrap default when the wrap attribute is removed', async () => {
  const el = await fixture<LyraPromptStudio>(html`<lr-prompt-studio wrap="hard" .messages=${messages}></lr-prompt-studio>`);
  expect(el.wrap).to.equal('hard');
  el.removeAttribute('wrap');
  await el.updateComplete;
  expect(el.wrap).to.equal('soft');
  expect(el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="message-content"]')!.getAttribute('wrap')).to.equal('soft');
});

it('guards stale save, run, version, and reorder actions and preserves messages identity on variable edits', async () => {
  const el = await fixture<LyraPromptStudio>(html`<lr-prompt-studio
    reorderable
    .messages=${reorderMessages}
    .variables=${[{ name: 'audience', value: 'team' }]}
    .versions=${versions}
  ></lr-prompt-studio>`);
  let events = 0;
  for (const name of ['lr-save', 'lr-run', 'lr-version-select']) el.addEventListener(name, () => { events += 1; });
  const save = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="save"]')!;
  const run = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="run"]')!;
  const version = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="version"]')!;
  el.disabled = true;
  save.click();
  run.click();
  version.click();
  el.disabled = false;
  el.running = true;
  run.click();
  el.running = false;
  el.versions = [{ id: 'v2', label: 'Staging', messages }];
  version.click();
  expect(events).to.equal(0);

  await el.updateComplete;
  let reordered = 0;
  el.addEventListener('lr-message-reorder-request', () => { el.reorderable = false; }, { once: true });
  el.addEventListener('lr-change', () => { reordered += 1; }, { once: true });
  el.shadowRoot!.querySelector<HTMLButtonElement>('[data-message-id="system"] [part="move-message-down"]')!.click();
  expect(reordered).to.equal(0);
  expect(el.messages.map((message) => message.id)).to.deep.equal(['system', 'user', 'assistant']);

  const messagesBefore = el.messages;
  const variableValue = el.shadowRoot!.querySelectorAll<HTMLInputElement>('[part="variable"] input')[1]!;
  variableValue.value = 'engineers';
  variableValue.dispatchEvent(new InputEvent('input', { bubbles: true }));
  await el.updateComplete;
  expect(el.messages).to.equal(messagesBefore);
  expect(el.variables[0]!.value).to.equal('engineers');
  expect(el.shadowRoot!.querySelector('[part="remove-message"] svg')).to.exist;
});

it('announces the large-workspace transition once without re-announcing on further row growth', async () => {
  const el = await fixture<LyraPromptStudio>(html`<lr-prompt-studio></lr-prompt-studio>`);
  const makeMessages = (count: number): PromptStudioMessage[] =>
    Array.from({ length: count }, (_, index) => ({ id: `m-${index}`, role: 'user', content: '' }));
  el.messages = makeMessages(501);
  await el.updateComplete;
  await waitUntil(() => sinkTexts().some((text) => text.includes('501')));
  el.messages = makeMessages(502);
  await el.updateComplete;
  expect(sinkTexts().some((text) => text.includes('502'))).to.equal(false);
});

it('returns keyboard focus to Add message when the last message is removed', async () => {
  const studio = await fixture<LyraPromptStudio>(html`<lr-prompt-studio
    .messages=${[{ id: 'one', role: 'user', content: 'Last message' }]}
  ></lr-prompt-studio>`);
  const remove = studio.shadowRoot!.querySelector<HTMLButtonElement>('[part="remove-message"]')!;
  const changes: string[][] = [];
  studio.addEventListener('lr-change', event => changes.push(event.detail.messages.map(message => message.id)));
  await focusByKeyboard(remove);
  await sendKeys({ press: 'Enter' });
  await waitUntil(() => studio.shadowRoot!.activeElement?.getAttribute('part') === 'add-message');
  expect(studio.messages.length).to.equal(0);
  expect(changes).to.deep.equal([[]]);
});

it('announces a large-workspace transition assigned synchronously after document adoption', async () => {
  const el = await fixture<LyraPromptStudio>(html`<lr-prompt-studio></lr-prompt-studio>`);
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  try {
    const otherDocument = iframe.contentDocument!;
    otherDocument.body.append(el);
    el.strings = { promptStudioLargeWorkspace: 'Workspace rows: {count}' };
    el.versions = Array.from({ length: 501 }, (_, index) => ({ id: `v${index}`, label: `Version ${index}`, messages: [] }));
    await el.updateComplete;
    await waitUntil(
      () => sinkTexts('polite', otherDocument).includes('Workspace rows: 501'),
      'synchronous post-adoption workspace announcement',
    );
    expect(sinkTexts().includes('Workspace rows: 501')).to.equal(false);
  } finally {
    el.remove();
    iframe.remove();
  }
});

it('keeps focus inside the studio when a focused button, textarea, or variable input is disabled or removed', async () => {
  const el = await fixture<LyraPromptStudio>(html`<lr-prompt-studio
    .messages=${reorderMessages}
    .variables=${[{ name: 'audience', value: 'developers' }]}
  ></lr-prompt-studio>`);
  const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;

  for (const selector of ['[part="run"]', '[part="message-content"]', '[part="variable"] input']) {
    el.disabled = false;
    await el.updateComplete;
    const target = el.shadowRoot!.querySelector<HTMLElement>(selector)!;
    await focusByKeyboard(target);
    el.disabled = true;
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === base, `disabling ${selector}`).to.equal(true);
  }

  el.disabled = false;
  await el.updateComplete;
  const textarea = el.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="message-content"]')!;
  await focusByKeyboard(textarea);
  el.messages = reorderMessages.slice(1);
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement !== null, 'removing focused message row').to.equal(true);

  const variableInput = el.shadowRoot!.querySelector<HTMLInputElement>('[part="variable"] input')!;
  await focusByKeyboard(variableInput);
  el.variables = [];
  await el.updateComplete;
  expect(el.shadowRoot!.activeElement !== null, 'removing focused variable row').to.equal(true);
});

it('keeps focus inside the studio when a reorder listener disables reordering', async () => {
  const el = await fixture<LyraPromptStudio>(html`<lr-prompt-studio reorderable .messages=${reorderMessages}></lr-prompt-studio>`);
  const moveDown = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-message-id="system"] [part="move-message-down"]')!;
  await focusByKeyboard(moveDown);
  el.addEventListener('lr-change', () => { el.reorderable = false; }, { once: true });
  const changePending = oneEvent(el, 'lr-change');
  await sendKeys({ press: 'Enter' });
  await changePending;
  await el.updateComplete;
  await Promise.resolve();
  expect(el.reorderable).to.equal(false);
  expect(el.shadowRoot!.activeElement === el.shadowRoot!.querySelector('[part="base"]')).to.equal(true);
});

it('leaves focus on an external control when a message move is clicked programmatically', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div>
      <button type="button">Outside</button>
      <lr-prompt-studio reorderable .messages=${reorderMessages}></lr-prompt-studio>
    </div>
  `);
  const outside = wrapper.querySelector<HTMLButtonElement>('button')!;
  const el = wrapper.querySelector<LyraPromptStudio>('lr-prompt-studio')!;
  await el.updateComplete;
  await focusByKeyboard(outside);
  const moveDown = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-message-id="system"] [part="move-message-down"]')!;
  moveDown.click();
  await el.updateComplete;
  await Promise.resolve();
  expect(el.messages.map((message) => message.id)).to.deep.equal(['user', 'system', 'assistant']);
  expect(document.activeElement === outside).to.equal(true);
});

it('rotates only the chevron glyphs on reorder buttons so custom inline padding keeps uniform non-overlapping boxes', async () => {
  const el = await fixture<LyraPromptStudio>(html`
    <lr-prompt-studio
      reorderable
      style="inline-size: 48rem; --lr-button-padding-inline: 1.25rem;"
      .messages=${reorderMessages}
    ></lr-prompt-studio>
  `);
  const actions = el.shadowRoot!.querySelector<HTMLElement>('[part="message-actions"]')!;
  const up = actions.querySelector<HTMLElement>('[part="move-message-up"]')!.getBoundingClientRect();
  const down = actions.querySelector<HTMLElement>('[part="move-message-down"]')!.getBoundingClientRect();
  const remove = actions.querySelector<HTMLElement>('[part="remove-message"]')!.getBoundingClientRect();
  expect(up.width).to.be.closeTo(remove.width, 0.5);
  expect(up.height).to.be.closeTo(remove.height, 0.5);
  expect(down.width).to.be.closeTo(remove.width, 0.5);
  expect(down.height).to.be.closeTo(remove.height, 0.5);
  expect(up.bottom).to.be.at.most(down.top + 0.5);
  expect(down.bottom).to.be.at.most(remove.top + 0.5);
});

it('ignores an invalid role selection and restores the controlled role', async () => {
  const el = await fixture<LyraPromptStudio>(html`<lr-prompt-studio .messages=${messages}></lr-prompt-studio>`);
  let requests = 0;
  let changes = 0;
  el.addEventListener('lr-change-request', () => { requests += 1; });
  el.addEventListener('lr-change', () => { changes += 1; });
  const roleSelect = el.shadowRoot!.querySelector<HTMLSelectElement>('[part="message-role"]')!;
  roleSelect.selectedIndex = -1;
  roleSelect.dispatchEvent(new Event('change', { bubbles: true }));
  await el.updateComplete;
  expect(requests).to.equal(0);
  expect(changes).to.equal(0);
  expect(el.messages.map((message) => message.role)).to.deep.equal(['system', 'user']);
  expect(roleSelect.value).to.equal('system');
});

it('aborts state mutation and lr-change when a request listener disconnects the studio', async () => {
  const editEl = await fixture<LyraPromptStudio>(html`<lr-prompt-studio .messages=${messages}></lr-prompt-studio>`);
  let editChanges = 0;
  editEl.addEventListener('lr-change-request', () => editEl.remove(), { once: true });
  editEl.addEventListener('lr-change', () => { editChanges += 1; });
  const textarea = editEl.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="message-content"]')!;
  textarea.value = 'Detached edit';
  textarea.dispatchEvent(new Event('input', { bubbles: true }));
  await editEl.updateComplete;
  expect(editChanges).to.equal(0);
  expect(editEl.messages[0]!.content).to.equal(messages[0]!.content);
  expect(textarea.value).to.equal(messages[0]!.content);

  const moveEl = await fixture<LyraPromptStudio>(html`<lr-prompt-studio reorderable .messages=${reorderMessages}></lr-prompt-studio>`);
  let reorderChangeRequests = 0;
  let reorderChanges = 0;
  moveEl.addEventListener('lr-message-reorder-request', () => moveEl.remove(), { once: true });
  moveEl.addEventListener('lr-change-request', () => { reorderChangeRequests += 1; });
  moveEl.addEventListener('lr-change', () => { reorderChanges += 1; });
  moveEl.shadowRoot!.querySelector<HTMLButtonElement>('[data-message-id="system"] [part="move-message-down"]')!.click();
  await moveEl.updateComplete;
  expect(reorderChangeRequests).to.equal(0);
  expect(reorderChanges).to.equal(0);
  expect(moveEl.messages.map((message) => message.id)).to.deep.equal(['system', 'user', 'assistant']);
});

it('renders no template whitespace inside a white-space-preserving wrapper', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`
    <div style="white-space: pre-wrap"><lr-prompt-studio
      reorderable
      .messages=${messages}
      .variables=${[{ name: 'audience', value: 'developers' }]}
      .versions=${versions}
    ></lr-prompt-studio></div>
  `);
  const el = wrapper.querySelector<LyraPromptStudio>('lr-prompt-studio')!;
  await el.updateComplete;
  expect(renderedTemplateWhitespace(el.shadowRoot!)).to.deep.equal([]);
  expect(el.shadowRoot!.querySelector('[part="save"]')!.textContent).to.equal('Save version');
  expect(el.shadowRoot!.querySelector('[part="run"]')!.textContent).to.equal('Run prompt');
  expect(el.shadowRoot!.querySelector('[part="add-message"]')!.textContent).to.equal('Add message');
  expect(el.shadowRoot!.querySelector('[part="version"]')!.textContent).to.equal('Production');
});

const manyVersions = (count: number): LyraPromptStudio['versions'] =>
  Array.from({ length: count }, (_, index) => ({ id: `v${index}`, label: `Version ${index}`, messages: [] }));

for (const move of ['assigned before a reparent', 'assigned while detached', 'assigned after adoptNode'] as const) {
  it(`announces the large-workspace notice once when the crossing write is ${move}`, async () => {
    const el = await fixture<LyraPromptStudio>(html`<lr-prompt-studio></lr-prompt-studio>`);
    const container = document.createElement('div');
    const iframe = document.createElement('iframe');
    document.body.append(container, iframe);
    const otherDocument = iframe.contentDocument!;
    const target = move === 'assigned after adoptNode' ? otherDocument : document;
    const notice = (): string => el.shadowRoot!.querySelector('[part="size-notice"]')?.textContent?.trim() ?? '';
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
      relocate(() => { el.versions = manyVersions(501); });
      await el.updateComplete;
      expect(notice()).to.not.equal('');
      expect(sinkTexts('polite', target)).to.deep.equal([notice()]);

      // Already over the limit: the same move is resting content, not a new crossing.
      relocate(() => { el.versions = manyVersions(502); });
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
