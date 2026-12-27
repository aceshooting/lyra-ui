import { expect, waitUntil } from '@open-wc/testing';
import '../../lr-toast.js';
import { supportsScopedRegistries } from '../../../utilities/scoped-registry.js';
import type { LyraToast } from './toast.class.js';

it('creates toasts in a globally created region inside a root with a scoped registry of its own', async function () {
  if (!supportsScopedRegistries()) this.skip();
  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'open', customElementRegistry: new CustomElementRegistry() } as ShadowRootInit);
  const region = document.createElement('lr-toast') as LyraToast;
  root.append(region);
  document.body.append(host);
  try {
    await region.updateComplete;
    void region.create('Saved');
    await waitUntil(() => region.querySelector('lr-toast-item')?.shadowRoot, 'the toast renders');
    expect(region.textContent).to.include('Saved');
  } finally { host.remove(); }
});
