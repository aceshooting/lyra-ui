import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-prompt-studio.js';
import type { LyraPromptStudio } from '../../lr-prompt-studio.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { messages, versions } from '../../../../test/prompt-studio-fixtures.js';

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
