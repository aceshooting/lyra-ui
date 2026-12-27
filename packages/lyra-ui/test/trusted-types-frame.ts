import { waitUntil } from '@open-wc/testing';

/** A document whose policy refuses plain strings as HTML, in a frame so that this page keeps its own
 *  policy. `enforced` is false where the browser does not know Trusted Types. */
export async function trustedTypesFrame(): Promise<{ page: Document; enforced: boolean; remove(): void }> {
  const frame = document.createElement('iframe');
  frame.srcdoc = `<!doctype html><meta http-equiv="Content-Security-Policy" content="require-trusted-types-for 'script'"><title>Trusted Types</title><body></body>`;
  document.body.append(frame);
  await waitUntil(() => frame.contentDocument?.title === 'Trusted Types' && frame.contentDocument.body, 'the frame loads');
  const page = frame.contentDocument!;
  let enforced = false;
  try { page.createElement('template').innerHTML = '<b></b>'; } catch { enforced = true; }
  return { page, enforced, remove: () => frame.remove() };
}
