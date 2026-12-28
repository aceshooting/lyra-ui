import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-artifact-panel.js';
import type { LyraArtifactPanel } from './artifact-panel.class.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

const versions = [{ id: 'v1' }, { id: 'v2' }, { id: 'v3' }];

function action(panel: LyraArtifactPanel, selector: string): HTMLButtonElement {
  return panel.shadowRoot!.querySelector<HTMLButtonElement>(selector)!;
}

it('disables built-in actions immediately and after rendering while leaving slots interactive', async () => {
  const panel = await fixture<LyraArtifactPanel>(html`
    <lr-artifact-panel streaming .versions=${versions} active-version-id="v2"
      copy-text="Report" download-src="/reports/current">
      <input type="checkbox" aria-label="Show details">
      <button slot="actions" type="button">Inspect report</button>
      <pre slot="code">Report source</pre>
    </lr-artifact-panel>
  `);
  const actions = [
    action(panel, '[data-view="code"]'),
    action(panel, '[part="version-previous"]'),
    action(panel, '[part="version-next"]'),
    action(panel, '[part="restore-button"]'),
    action(panel, '[part="copy-button"]'),
    action(panel, '[part="download-button"]'),
  ];
  expect(actions.every(button => !button.disabled)).to.equal(true);

  const events: string[] = [];
  for (const name of ['lr-artifact-view-change-request', 'lr-artifact-view-change',
    'lr-version-change', 'lr-restore', 'lr-copy', 'lr-copy-error', 'lr-error', 'lr-download']) {
    panel.addEventListener(name, () => events.push(name));
  }

  panel.disabled = true;
  for (const button of actions) {
    button.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
  }
  expect(panel.activeVersionId).to.equal('v2');
  expect(panel.view).to.equal('preview');
  await panel.updateComplete;
  expect(panel.hasAttribute('disabled')).to.equal(true);
  expect(panel.hasAttribute('aria-disabled')).to.equal(false);
  expect(actions.every(button => button.disabled)).to.equal(true);
  expect(events).to.deep.equal([]);

  const content = panel.querySelector('input')!;
  const slottedAction = panel.querySelector('button')!;
  await focusByKeyboard(content);
  expect(panel.ownerDocument.activeElement === content).to.equal(true);
  content.click();
  const clicked = oneEvent(slottedAction, 'click');
  slottedAction.click();
  await clicked;
  expect(content.checked).to.equal(true);
  await expect(panel).to.be.accessible();

  panel.removeAttribute('disabled');
  await panel.updateComplete;
  const change = oneEvent(panel, 'lr-version-change');
  action(panel, '[part="version-previous"]').click();
  expect((await change).detail.versionId).to.equal('v1');
});

it('honors view vetoes and disablement from a request listener', async () => {
  const panel = await fixture<LyraArtifactPanel>(html`
    <lr-artifact-panel><p>Preview</p><pre slot="code">Source</pre></lr-artifact-panel>
  `);
  const showCode = action(panel, '[data-view="code"]');
  panel.addEventListener('lr-artifact-view-change-request', event => event.preventDefault(), { once: true });
  showCode.click();
  expect(panel.view).to.equal('preview');

  panel.addEventListener('lr-artifact-view-change-request', () => { panel.disabled = true; }, { once: true });
  showCode.click();
  expect(panel.view).to.equal('preview');
  await panel.updateComplete;
  expect(showCode.disabled).to.equal(true);

  panel.view = 'code';
  await panel.updateComplete;
  expect(panel.view).to.equal('code');
});

it('reconciles an unavailable version silently while disabled', async () => {
  const panel = await fixture<LyraArtifactPanel>(html`
    <lr-artifact-panel disabled .versions=${versions} active-version-id="v2"></lr-artifact-panel>
  `);
  const events: string[] = [];
  panel.addEventListener('lr-version-change', event => events.push(event.detail.versionId));
  panel.versions = [{ id: 'replacement' }];
  await panel.updateComplete;

  expect(panel.activeVersionId).to.equal(null);
  expect(panel.shadowRoot!.querySelector('[part="version-position"]')!.textContent).to.equal('Version 1 of 1');
  expect(events).to.deep.equal([]);
});

it('retires pending clipboard feedback on disablement, even if actions are re-enabled immediately', async () => {
  const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  let finish!: () => void;
  let writes = 0;
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: () => {
      writes += 1;
      return new Promise<void>(resolve => { finish = resolve; });
    } },
  });
  try {
    const panel = await fixture<LyraArtifactPanel>(html`<lr-artifact-panel copy-text="Report"></lr-artifact-panel>`);
    const button = action(panel, '[part="copy-button"]');
    let copied = 0;
    panel.addEventListener('lr-copy', () => { copied += 1; });
    button.click();
    expect(writes).to.equal(1);
    panel.disabled = true;
    panel.disabled = false;
    finish();
    await new Promise<void>(resolve => setTimeout(resolve, 0));
    expect(copied).to.equal(0);
    expect(button.dataset['copyStatus']).to.equal('rest');
  } finally {
    if (original) Object.defineProperty(navigator, 'clipboard', original);
    else Reflect.deleteProperty(navigator, 'clipboard');
  }
});

it('repairs focus at the version boundary and leaves later disablement under host control', async () => {
  const panel = await fixture<LyraArtifactPanel>(html`
    <lr-artifact-panel .versions=${versions} active-version-id="v2"></lr-artifact-panel>
  `);
  const previous = action(panel, '[part="version-previous"]');
  const next = action(panel, '[part="version-next"]');
  await focusByKeyboard(previous);
  previous.click();
  await waitUntil(() => panel.shadowRoot!.activeElement === next);
  expect(panel.activeVersionId).to.equal('v1');
  expect(previous.disabled).to.equal(true);
  expect(next.disabled).to.equal(false);

  panel.addEventListener('lr-version-change', () => { panel.disabled = true; }, { once: true });
  next.click();
  await panel.updateComplete;
  expect(panel.activeVersionId).to.equal('v2');
  expect(previous.disabled && next.disabled).to.equal(true);
});

it('keeps its view when a request listener disables or removes the panel', async () => {
  for (const stop of [(el: LyraArtifactPanel) => { el.disabled = true; }, (el: LyraArtifactPanel) => el.remove()]) {
    const panel = await fixture<LyraArtifactPanel>(html`<lr-artifact-panel .versions=${versions}><pre slot="code">x</pre></lr-artifact-panel>`);
    let committed = 0;
    panel.addEventListener('lr-artifact-view-change', () => { committed += 1; });
    panel.addEventListener('lr-artifact-view-change-request', () => stop(panel));
    action(panel, '[data-view="code"]').click();
    expect(panel.view).to.equal('preview');
    expect(committed).to.equal(0);
  }
});

it('restores once while Enter is held', async () => {
  const panel = await fixture<LyraArtifactPanel>(html`<lr-artifact-panel .versions=${versions} active-version-id="v2"></lr-artifact-panel>`);
  const press = (repeat: boolean) => {
    const event = new KeyboardEvent('keydown', { key: 'Enter', repeat, bubbles: true, composed: true, cancelable: true });
    action(panel, '[part="restore-button"]').dispatchEvent(event);
    return event.defaultPrevented;
  };
  expect([press(false), press(true)]).to.deep.equal([false, true]);
});
