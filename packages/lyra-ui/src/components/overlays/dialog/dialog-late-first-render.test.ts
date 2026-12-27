import { expect, fixture, html, nextFrame } from '@open-wc/testing';
import '../../lr-dialog.js';
import '../../lr-drawer.js';
import type { LyraDialog } from '../../lr-dialog.js';

/** Holds the first update back, as a token sheet that is still loading does. */
function holdFirstUpdate(dialog: LyraDialog): () => void {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const target = dialog as unknown as { scheduleUpdate(): unknown };
  const original = target.scheduleUpdate;
  target.scheduleUpdate = async () => {
    await gate;
    delete (target as Partial<typeof target>).scheduleUpdate;
    return Reflect.apply(original, dialog, []);
  };
  return release;
}

const create = (tag: 'lr-dialog' | 'lr-drawer', open: boolean): LyraDialog => {
  const dialog = document.createElement(tag) as LyraDialog;
  dialog.open = open;
  dialog.innerHTML = '<button data-dialog="close" data-drawer="close">Close</button>';
  return dialog;
};

describe('a modal added above an open one, before its first render', () => {
  let outer: LyraDialog;
  let added: HTMLElement | undefined;
  beforeEach(async () => {
    outer = await fixture<LyraDialog>(html`<lr-dialog open label="Outer">Text</lr-dialog>`);
    await outer.updateComplete;
  });
  afterEach(() => added?.remove());

  for (const tag of ['lr-dialog', 'lr-drawer'] as const) {
    for (const wrapped of [false, true]) {
      it(`${tag}${wrapped ? ' in a wrapper' : ''} takes its close action`, async () => {
        const inner = create(tag, true);
        const release = holdFirstUpdate(inner);
        added = wrapped ? document.createElement('div') : inner;
        if (wrapped) added.append(inner, document.createElement('p'));
        document.body.append(added);
        await nextFrame();
        await nextFrame();
        expect([inner.hasUpdated, inner.closest('[inert]') === null]).to.deep.equal([false, true]);
        if (wrapped) expect(added.querySelector('p')!.inert, 'the background beside it').to.equal(true);
        inner.querySelector('button')!.click();
        expect(inner.open).to.equal(false);
        release();
        await inner.updateComplete;
        expect([inner.open, outer.open]).to.deep.equal([false, true]);
      });
    }
  }

  it('leaves a closed dialog and a contained drawer inert', async () => {
    const closed = create('lr-dialog', false);
    const contained = create('lr-drawer', true);
    contained.setAttribute('contained', '');
    const releases = [closed, contained].map(holdFirstUpdate);
    added = document.createElement('div');
    added.append(closed, contained);
    document.body.append(added);
    await nextFrame();
    await nextFrame();
    expect([closed, contained].map((dialog) => dialog.closest('[inert]') !== null)).to.deep.equal([true, true]);
    for (const release of releases) release();
    await Promise.all([closed.updateComplete, contained.updateComplete]);
  });
});
