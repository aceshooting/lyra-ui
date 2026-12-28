import { expect, waitUntil } from '@open-wc/testing';
import '../../lr-toast.js';
import { createScopedRegistry, supportsScopedRegistries } from '../../../utilities/scoped-registry.js';
import { LyraToast } from './toast.class.js';
import { LyraToastItem } from './toast-item.class.js';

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

it('keeps a toast in its markup that its own scope defines later than the page did', async function () {
  if (!supportsScopedRegistries()) this.skip();
  const scope = createScopedRegistry({ 'lr-toast': LyraToast });
  const host = document.createElement('div');
  const root = scope.attachShadow(host);
  root.innerHTML = '<lr-toast><lr-toast-item>Pending</lr-toast-item></lr-toast>';
  document.body.append(host);
  try {
    const region = root.querySelector('lr-toast') as LyraToast;
    await region.updateComplete;
    expect(region.querySelectorAll('lr-toast-item').length).to.equal(1);
    scope.define('lr-toast-item', LyraToastItem);
    await waitUntil(() => region.querySelector('lr-toast-item')?.shadowRoot, 'the toast renders');
    expect(region.textContent).to.include('Pending');
  } finally { host.remove(); }
});

it('keeps a toast whose own scope defines the region later than the toast', async function () {
  if (!supportsScopedRegistries()) this.skip();
  const scope = createScopedRegistry({ 'lr-toast-item': LyraToastItem });
  const host = document.createElement('div');
  const root = scope.attachShadow(host);
  root.innerHTML = '<lr-toast><lr-toast-item>Pending</lr-toast-item></lr-toast>';
  document.body.append(host);
  try {
    await new Promise((resolve) => { setTimeout(resolve, 0); });
    expect(root.querySelectorAll('lr-toast-item').length).to.equal(1);
    scope.define('lr-toast', LyraToast);
    const item = root.querySelector('lr-toast-item') as LyraToastItem;
    await waitUntil(() => item.hasAttribute('data-visible'), 'the region shows the toast');
  } finally { host.remove(); }
});
