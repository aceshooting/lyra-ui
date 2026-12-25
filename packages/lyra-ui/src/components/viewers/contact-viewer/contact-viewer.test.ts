import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { twoFrames } from '../../../../test/frames.js';
import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-contact-viewer.js';
import type { LyraContactViewer } from '../../lr-contact-viewer.js';
import { getDefaultDocumentRendererRegistry, loadDocumentRenderer } from '../document-viewer/registry.js';
import type { LyraHighlight } from '../../../internal/document-anchors.js';

const CARD = ['BEGIN:VCARD', 'VERSION:4.0', 'FN:John Q. Public', 'ORG:ABC, Inc.', 'TEL;TYPE=work:+1-404', 'EMAIL;TYPE=work:john@example.com', 'ADR;TYPE=work:;;Main Street;Town;CA;123;USA', 'END:VCARD'].join('\r\n');
function response(body: string): Response { return { ok: true, status: 200, statusText: 'OK', text: () => Promise.resolve(body) } as Response; }

describe('lr-contact-viewer', () => {

  it('makes the body a named keyboard stop only while content overflows', async () => {
    const original = window.fetch;
    window.fetch = async () => response(Array.from({ length: 12 }, () => CARD).join('\r\n'));
    try {
      const el = await fixture<HTMLElementTagNameMap['lr-contact-viewer']>(html`
        <lr-contact-viewer name="Report" max-height="100px" src="https://example.test/contacts.vcf"></lr-contact-viewer>
      `);
      await waitUntil(() => el.shadowRoot!.querySelector('[part="contact"]') !== null);
      const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
      await waitUntil(() => body.getAttribute('tabindex') === '0');
      expect(body.scrollHeight).to.be.greaterThan(body.clientHeight);
      expect(body.getAttribute('role')).to.equal('region');
      // The scroll body is named for its purpose; the viewer owner keeps the viewer name.
      expect(body.getAttribute('aria-label')).to.equal('Scrollable content');
      await focusByKeyboard(body);
      expect(el.shadowRoot!.activeElement === body).to.equal(true);
      await sendKeys({ press: 'ArrowDown' });
      await waitUntil(() => body.scrollTop > 0, 'arrow key did not scroll the focused body');

      const parent = el.parentElement!;
      el.remove();
      el.name = '  ';
      el.strings = { scrollerLabel: 'Document body' };
      await el.updateComplete;
      expect(body.hasAttribute('tabindex')).to.equal(false);
      parent.append(el);
      await waitUntil(() => body.getAttribute('tabindex') === '0');
      expect(body.getAttribute('aria-label')).to.equal('Document body');

      el.maxHeight = 'none';
      await waitUntil(() => !body.hasAttribute('tabindex'));
      expect(body.scrollHeight).to.be.at.most(body.clientHeight + 1);
      expect(body.hasAttribute('role')).to.equal(false);
      expect(body.hasAttribute('aria-label')).to.equal(false);
    } finally {
      window.fetch = original;
    }
  });
  it('does not search its own empty-state text', async () => {
    const el = await fixture<LyraContactViewer>(html`<lr-contact-viewer></lr-contact-viewer>`);
    const note = el.shadowRoot!.querySelector('[part="body"]')!.textContent!.trim();
    expect(note.length).to.be.greaterThan(0);
    expect(await el.search(note.split(' ')[0]!)).to.equal(0);
  });

  it('keeps loaded contacts and later updates working when a highlight omits its anchor', async () => {
    const original = window.fetch;
    window.fetch = (() => Promise.resolve(response(CARD))) as typeof window.fetch;
    try {
      const el = await fixture<LyraContactViewer>(
        html`<lr-contact-viewer src="https://example.test/a.vcf"></lr-contact-viewer>`,
      );
      await waitUntil(() => el.shadowRoot!.querySelector('[part="contact"]') !== null);

      el.highlights = [{ id: 'missing-anchor' }] as unknown as LyraContactViewer['highlights'];
      await el.updateComplete;
      el.headingLevel = '2';
      await el.updateComplete;

      expect(el.highlights.map((highlight) => highlight.id)).to.deep.equal([]);
      expect(el.shadowRoot!.querySelectorAll('[part="contact"]').length).to.equal(1);
      expect(el.shadowRoot!.querySelector('[part="contact-name"]')!.getAttribute('aria-level')).to.equal('2');
    } finally {
      window.fetch = original;
    }
  });

  it('wraps a long unbreakable value inside a 320px host', async () => {
    const original = window.fetch;
    const card = CARD.replace('john@example.com', `${'a'.repeat(120)}@example.com`);
    window.fetch = (() => Promise.resolve(response(card))) as typeof window.fetch;
    try {
      const el = await fixture<LyraContactViewer>(
        html`<lr-contact-viewer style="inline-size:320px" src="https://example.test/a.vcf"></lr-contact-viewer>`,
      );
      await waitUntil(() => el.shadowRoot!.querySelector('[part="contact"]') !== null);
      const contact = el.shadowRoot!.querySelector('[part="contact"]')!;
      expect(contact.scrollWidth).to.be.at.most(contact.clientWidth);
    } finally {
      window.fetch = original;
    }
  });

  it('renders a localized empty state by default', async () => {
    const el = (await fixture(html`<lr-contact-viewer></lr-contact-viewer>`)) as LyraContactViewer;
    expect(el.shadowRoot!.querySelector('.empty-note')!.textContent).to.equal('No contact to display.');
  });
  it('reports found:false for a fragment matching generated contact data because contact cards have no ids', async () => {
    const original = window.fetch;
    window.fetch = (() => Promise.resolve(response(CARD))) as typeof window.fetch;
    try {
      const el = await fixture<LyraContactViewer>(
        html`<lr-contact-viewer src="https://example.test/a.vcf"></lr-contact-viewer>`,
      );
      await waitUntil(
        () => el.shadowRoot!.querySelector('[part="contact"]') !== null,
      );
      const timing = el as unknown as {
        anchorTimeoutMs: number;
        anchorRetryIntervalMs: number;
      };
      timing.anchorTimeoutMs = 20;
      timing.anchorRetryIntervalMs = 2;
      expect(
        el.shadowRoot!.querySelector('[part="contact"]')!.hasAttribute('id'),
      ).to.equal(false);
      const resultEvent = oneEvent(el, 'lr-anchor-result');
      expect(
        await el.scrollToAnchor({ kind: 'fragment', id: 'john@example.com' }),
      ).to.equal(false);
      expect((await resultEvent).detail).to.deep.equal({ found: false });
    } finally {
      window.fetch = original;
    }
  });
  it('renders contact fields and multiple cards', async () => {
    const original = window.fetch;
    window.fetch = (() => Promise.resolve(response(`${CARD}\r\nBEGIN:VCARD\r\nVERSION:4.0\r\nFN:Second\r\nEND:VCARD`))) as typeof window.fetch;
    try {
      const el = (await fixture(html`<lr-contact-viewer src="https://example.test/a.vcf"></lr-contact-viewer>`)) as LyraContactViewer;
      await twoFrames();
      await waitUntil(() => el.shadowRoot!.querySelector('[part="contact"]') !== null);
      await el.updateComplete;
      expect(el.shadowRoot!.querySelectorAll('[part="contact"]')).to.have.length(2);
      expect(el.shadowRoot!.querySelector('[part="contact-name"]')!.textContent).to.equal('John Q. Public');
      expect(el.shadowRoot!.querySelector('[part="contact-org"]')!.textContent).to.contain('ABC, Inc.');
      expect(el.shadowRoot!.querySelector('[part="contact-tel"]')!.textContent).to.contain('+1-404');
      expect(el.shadowRoot!.querySelector('[part="contact-email"]')!.textContent).to.contain('john@example.com');
      expect(el.shadowRoot!.querySelector('[part="contact-adr"]')!.textContent).to.contain('Main Street');
    } finally { window.fetch = original; }
  });
  it('preserves level 3 by default, supports another contact-name heading level, and allows none', async () => {
    const original = window.fetch;
    window.fetch = (() => Promise.resolve(response(CARD))) as typeof window.fetch;
    try {
      const defaultViewer = (await fixture(
        html`<lr-contact-viewer src="https://example.test/default.vcf"></lr-contact-viewer>`,
      )) as LyraContactViewer;
      await waitUntil(() => defaultViewer.shadowRoot!.querySelector('[part="contact-name"]') !== null);
      const defaultName = defaultViewer.shadowRoot!.querySelector<HTMLElement>('[part="contact-name"]')!;
      expect(defaultName.getAttribute('role')).to.equal('heading');
      expect(defaultName.getAttribute('aria-level')).to.equal('3');

      const configured = (await fixture(
        html`<lr-contact-viewer heading-level="2" src="https://example.test/configured.vcf"></lr-contact-viewer>`,
      )) as LyraContactViewer;
      await waitUntil(() => configured.shadowRoot!.querySelector('[part="contact-name"]') !== null);
      const configuredName = configured.shadowRoot!.querySelector<HTMLElement>('[part="contact-name"]')!;
      expect(configuredName.getAttribute('role')).to.equal('heading');
      expect(configuredName.getAttribute('aria-level')).to.equal('2');
      await expect(configured).to.be.accessible();

      const unheaded = (await fixture(
        html`<lr-contact-viewer heading-level="none" src="https://example.test/unheaded.vcf"></lr-contact-viewer>`,
      )) as LyraContactViewer;
      await waitUntil(() => unheaded.shadowRoot!.querySelector('[part="contact-name"]') !== null);
      const unheadedName = unheaded.shadowRoot!.querySelector<HTMLElement>('[part="contact-name"]')!;
      expect(unheadedName.hasAttribute('role')).to.equal(false);
      expect(unheadedName.hasAttribute('aria-level')).to.equal(false);
    } finally { window.fetch = original; }
  });
  it('formats organization, type, and address lists with the effective locale', async () => {
    const original = window.fetch;
    const source = ['BEGIN:VCARD', 'VERSION:4.0', 'FN:Ada', 'ORG:Research;Analysis', 'TEL;TYPE=work,voice:+352', 'ADR:;;Street;Town;Region;123;Country', 'END:VCARD'].join('\r\n');
    window.fetch = (() => Promise.resolve(response(source))) as typeof window.fetch;
    try {
      const el = (await fixture(html`<lr-contact-viewer lang="en" src="https://example.test/a.vcf"></lr-contact-viewer>`)) as LyraContactViewer;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="contact"]') !== null);
      expect(el.shadowRoot!.querySelector('[part="contact-org"]')!.textContent).to.contain('Research and Analysis');
      expect(el.shadowRoot!.querySelector('[part="contact-tel"]')!.textContent).to.equal('+352 (Work and Voice)');
      expect(el.shadowRoot!.querySelector('[part="contact-adr"]')!.textContent).to.contain('Street\nTown Region 123\nCountry');
    } finally { window.fetch = original; }
  });
  it('lets whole-message overrides reorder postal fields and typed values', async () => {
    const original = window.fetch;
    const source = ['BEGIN:VCARD', 'VERSION:4.0', 'FN:Ada', 'ORG:Research;Analysis', 'TEL;TYPE=work,custom:+352', 'ADR;TYPE=work:PO 9;Building A;Street;Town;Region;123;Country', 'END:VCARD'].join('\r\n');
    window.fetch = (() => Promise.resolve(response(source))) as typeof window.fetch;
    try {
      const el = (await fixture(html`<lr-contact-viewer
        src="https://example.test/a.vcf"
        .strings=${{
          contactViewerOrganization: '{value} — organisation',
          contactViewerTypedValue: '{types}: {value}',
          contactViewerAddressFormat: '{country}\n{postalCode} {locality}\n{streetAddress}\n{extendedAddress}\n{poBox}',
          contactViewerTypeWork: 'Travail',
        }}
      ></lr-contact-viewer>`)) as LyraContactViewer;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="contact"]') !== null);
      expect(el.shadowRoot!.querySelector('[part="contact-org"]')!.textContent).to.equal('Research and Analysis — organisation');
      expect(el.shadowRoot!.querySelector('[part="contact-tel"]')!.textContent).to.equal('Travail and custom: +352');
      expect(el.shadowRoot!.querySelector('[part="contact-adr"]')!.textContent).to.equal(
        'Travail: Country\n123 Town\nStreet\nBuilding A\nPO 9',
      );
    } finally { window.fetch = original; }
  });
  it('shows a neutral empty-note, not the assertively-announced error chrome, for a vCard with zero contacts', async () => {
    // Regression test: a syntactically valid (or merely content-free) vCard document with zero
    // VCARD records used to throw the same LyraUserFacingError funneled through the generic catch
    // block into `case 'error'` -- assertive announcement and error-styled chrome for a state that isn't
    // actually a failure (matching <lr-calendar-viewer>'s identical zero-events handling).
    const original = window.fetch; window.fetch = (() => Promise.resolve(response(' \r\n\t'))) as typeof window.fetch;
    try {
      const el = (await fixture(html`<lr-contact-viewer></lr-contact-viewer>`)) as LyraContactViewer;
      let renderErrors = 0;
      el.addEventListener('lr-render-error', () => { renderErrors++; });
      el.src = 'https://example.test/a.vcf';
      await twoFrames();
      await waitUntil(() => el.shadowRoot!.querySelector('.empty-note') !== null);
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('.empty-note')!.textContent).to.equal('No contacts found in this file.');
      expect(el.shadowRoot!.querySelectorAll('[part="error"]')).to.have.lengthOf(0);
      expect(renderErrors).to.equal(0);
    } finally { window.fetch = original; }
  });
  it('surfaces malformed fetched vCards through the generic visible failure state', async () => {
    const original = window.fetch;
    window.fetch = (() => Promise.resolve(response('not a vCard'))) as typeof window.fetch;
    try {
      const el = await fixture<LyraContactViewer>(html`<lr-contact-viewer></lr-contact-viewer>`);
      const failure = oneEvent(el, 'lr-render-error');
      el.src = 'https://example.test/malformed.vcf';
      await failure;
      await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null);

      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent)
        .to.equal('Failed to load document.');
      expect(el.shadowRoot!.querySelectorAll('[part="contact"]')).to.have.lengthOf(0);
    } finally {
      window.fetch = original;
    }
  });
  it('ignores a stale response body after a newer contact file has loaded', async () => {
    const original = window.fetch;
    const fresh = CARD.replace('John Q. Public', 'Fresh Contact');
    const stale = CARD.replace('John Q. Public', 'Stale Contact');
    let staleReadStarted = false;
    let resolveStale!: (value: string) => void;
    window.fetch = ((url: RequestInfo | URL) => {
      const body = String(url).includes('stale')
        ? new Promise<string>((resolve) => {
            staleReadStarted = true;
            resolveStale = resolve;
          })
        : Promise.resolve(fresh);
      return Promise.resolve({
        ok: true,
        status: 200,
        statusText: 'OK',
        text: () => body,
      } as Response);
    }) as typeof window.fetch;
    try {
      const el = await fixture<LyraContactViewer>(html`<lr-contact-viewer></lr-contact-viewer>`);
      el.src = 'https://example.test/stale.vcf';
      await waitUntil(() => staleReadStarted);
      el.src = 'https://example.test/fresh.vcf';
      await waitUntil(
        () => el.shadowRoot!.querySelector('[part="contact-name"]')?.textContent === 'Fresh Contact',
      );

      resolveStale(stale);
      await aTimeout(0);

      expect(el.shadowRoot!.querySelector('[part="contact-name"]')!.textContent)
        .to.equal('Fresh Contact');
    } finally {
      window.fetch = original;
    }
  });
  it('renders an unnamed contact and omits a signal when AbortController is unavailable', async () => {
    const originalAbortController = globalThis.AbortController;
    const originalFetch = window.fetch;
    let observedSignal: AbortSignal | null | undefined = null;
    globalThis.AbortController = undefined as unknown as typeof AbortController;
    window.fetch = ((_url: RequestInfo | URL, init?: RequestInit) => {
      observedSignal = init?.signal;
      return Promise.resolve(response('BEGIN:VCARD\nVERSION:4.0\nEND:VCARD'));
    }) as typeof window.fetch;
    try {
      const el = await fixture<LyraContactViewer>(html`<lr-contact-viewer></lr-contact-viewer>`);
      el.src = 'https://example.test/unnamed.vcf';
      await waitUntil(() => el.shadowRoot!.querySelector('[part="contact"]') !== null);

      expect(observedSignal).to.equal(undefined);
      expect(el.shadowRoot!.querySelector('[part="contact-name"]')!.textContent)
        .to.equal('Unnamed contact');
    } finally {
      window.fetch = originalFetch;
      globalThis.AbortController = originalAbortController;
    }
  });
  it('is accessible', async () => { const el = await fixture(html`<lr-contact-viewer></lr-contact-viewer>`); await expect(el).to.be.accessible(); });
  it('is accessible with contact cards populated, not only the bare empty default', async () => {
    // The default-render axe check above only ever mounts the bare idle state -- a regression in
    // the actually-rendered contact cards (name/org/tel/email/adr lists and their aria-labels)
    // would be invisible to it.
    const original = window.fetch;
    window.fetch = (() => Promise.resolve(response(`${CARD}\r\nBEGIN:VCARD\r\nVERSION:4.0\r\nFN:Second\r\nEND:VCARD`))) as typeof window.fetch;
    try {
      const el = (await fixture(html`<lr-contact-viewer src="https://example.test/a.vcf"></lr-contact-viewer>`)) as LyraContactViewer;
      await twoFrames();
      await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="contact"]').length === 2);
      await el.updateComplete;
      await expect(el).to.be.accessible();
    } finally { window.fetch = original; }
  });
  it('uses name or a localized fallback in shadow while leaving a non-empty host name on the host', async () => {
    const named = (await fixture(html`<lr-contact-viewer name="contacts.vcf"></lr-contact-viewer>`)) as LyraContactViewer;
    expect(named.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('contacts.vcf');
    const labeled = (await fixture(html`<lr-contact-viewer aria-label="Team contacts"></lr-contact-viewer>`)) as LyraContactViewer;
    expect(labeled.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.be.null;
    expect(labeled.shadowRoot!.querySelector('[part="base"]')!.getAttribute('role')).to.be.null;
    const unnamed = (await fixture(html`<lr-contact-viewer></lr-contact-viewer>`)) as LyraContactViewer;
    expect(unnamed.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Contact viewer');
  });
  it('preserves an explicitly empty host aria-label ahead of name', async () => {
    const el = (await fixture(html`<lr-contact-viewer name="contacts.vcf" aria-label=""></lr-contact-viewer>`)) as LyraContactViewer;
    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    expect(base.hasAttribute('aria-label')).to.be.true;
    expect(base.getAttribute('aria-label')).to.equal('');
  });
  it('supports a .strings override for the contactViewerLabel fallback', async () => {
    const el = (await fixture(html`<lr-contact-viewer .strings=${{ contactViewerLabel: 'Visionneuse de contacts' }}></lr-contact-viewer>`)) as LyraContactViewer;
    expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Visionneuse de contacts');
  });
  it('emits exactly one render error for an unsafe URL', async () => {
    const el = (await fixture(html`<lr-contact-viewer></lr-contact-viewer>`)) as LyraContactViewer;
    let count = 0;
    el.addEventListener('lr-render-error', () => { count++; });
    const event = oneEvent(el, 'lr-render-error');
    el.src = 'javascript:alert(1)';
    await event;
    await aTimeout(0);
    expect(count).to.equal(1);
  });
  it('keeps its loaded content across a same-task DOM move', async () => {
    const original = window.fetch;
    let calls = 0;
    window.fetch = (() => { calls++; return Promise.resolve(response(CARD)); }) as typeof window.fetch;
    try {
      const el = await fixture<LyraContactViewer>(html`<lr-contact-viewer src="https://example.test/a.vcf"></lr-contact-viewer>`);
      await waitUntil(() => el.shadowRoot!.querySelector('[part="contact"]') !== null);
      el.parentElement!.append(document.createElement('span'), el);
      await twoFrames();
      expect(calls).to.equal(1);
      expect(el.shadowRoot!.querySelector('[part="contact"]') !== null).to.be.true;
    } finally {
      window.fetch = original;
    }
  });
  it('reloads after reconnect and exposes its accessible name on a region', async () => {
    const original = window.fetch;
    let calls = 0;
    window.fetch = (() => { calls++; return Promise.resolve(response(CARD)); }) as typeof window.fetch;
    try {
      const el = (await fixture(html`<lr-contact-viewer src="https://example.test/a.vcf"></lr-contact-viewer>`)) as LyraContactViewer;
      await waitUntil(() => calls === 1 && el.shadowRoot!.querySelector('[part="contact"]') !== null);
      const parent = el.parentElement!;
      el.remove();
      await aTimeout(0);
      parent.append(el);
      await waitUntil(() => calls === 2);
      expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('role')).to.equal('region');
    } finally { window.fetch = original; }
  });
  it('forwards document anchors/highlights and advertises its text contracts', async () => {
    const definition = getDefaultDocumentRendererRegistry().get('text/vcard')!;
    const loaded = await loadDocumentRenderer(definition);
    const highlights: LyraHighlight[] = [{ id: 'contact', anchor: { kind: 'text-quote', quote: 'Ada' } }];
    const anchor = { kind: 'fragment' as const, id: 'contact' };
    const host = await fixture<HTMLElement>(html`<div>${loaded.render!({
      name: 'team.vcf',
      mimeType: 'text/vcard',
      src: 'https://example.test/team.vcf',
      anchor,
      highlights,
    })}</div>`);
    const rendered = host.querySelector('lr-contact-viewer') as LyraContactViewer;
    expect(rendered.anchor).to.deep.equal(anchor);
    expect(rendered.anchor).not.to.equal(anchor);
    expect(Object.isFrozen(rendered.anchor)).to.be.true;
    expect(rendered.highlights).to.deep.equal(highlights);
    expect(definition.capabilities).to.deep.equal({
      anchors: ['text-quote', 'fragment'],
      search: true,
      textSelect: true,
    });
  });
});

it('validates maxHeight before assigning the base custom property', async () => {
  const el = await fixture<LyraContactViewer>(html`<lr-contact-viewer></lr-contact-viewer>`);
  el.maxHeight = '10rem;position:fixed';
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(base.style.position).to.equal('');
  expect(base.style.getPropertyValue('--lr-contact-viewer-max-height')).to.equal('');
  el.maxHeight = 'calc(10rem + 2px)';
  await el.updateComplete;
  expect(base.style.getPropertyValue('--lr-contact-viewer-max-height')).to.equal('calc(10rem + 2px)');
});

// -- Document-renderer registry entry ---------------------------------------

it('registers a text/vcard renderer whose matches() and render() behave as declared', async () => {
  const { getDefaultDocumentRendererRegistry } = await import('../document-viewer/registry.js');
  const def = getDefaultDocumentRendererRegistry().get('text/vcard');
  expect(def, 'importing the module registers the renderer').to.exist;
  expect(def!.matches!({ name: 'Card.VCF', mimeType: 'text/vcard', src: 'https://example.test/f' }), 'Card.VCF').to.be.true;
  expect(def!.matches!({ name: 'card.txt', mimeType: 'text/plain', src: 'https://example.test/f' }), 'card.txt').to.be.false;
  expect(def!.capabilities, 'capabilities are declared for host feature-detection').to.exist;

  const loaded = await loadDocumentRenderer(def!);
  const host = (await fixture(html`<div>${loaded.render!({
    name: 'Card.VCF', mimeType: 'text/vcard', src: 'https://example.test/f',
  })}</div>`)) as HTMLElement;
  expect(host.querySelector('lr-contact-viewer'), 'render() produces the viewer element').to.exist;
});

it('emits a localized render error for an unsuccessful HTTP response', async () => {
  const original = window.fetch;
  window.fetch = (() => Promise.resolve({
    ok: false,
    status: 503,
    statusText: 'Unavailable',
  } as Response)) as typeof window.fetch;
  try {
    const el = await fixture<LyraContactViewer>(html`<lr-contact-viewer></lr-contact-viewer>`);
    const failed = oneEvent(el, 'lr-render-error');
    el.src = 'https://example.test/unavailable.vcf';
    await failed;
    await el.updateComplete;

    expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent)
      .to.equal('Failed to load document.');
  } finally {
    window.fetch = original;
  }
});

it('renders the localized unnamed fallback for a card without FN', async () => {
  const original = window.fetch;
  window.fetch = (() => Promise.resolve(response(
    ['BEGIN:VCARD', 'VERSION:4.0', 'END:VCARD'].join('\r\n'),
  ))) as typeof window.fetch;
  try {
    const el = await fixture<LyraContactViewer>(html`
      <lr-contact-viewer src="https://example.test/unnamed.vcf"></lr-contact-viewer>
    `);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="contact-name"]') !== null);

    expect(el.shadowRoot!.querySelector('[part="contact-name"]')!.textContent)
      .to.equal('Unnamed contact');
  } finally {
    window.fetch = original;
  }
});

it('isolates contact names, addresses and typed values in a right-to-left document', async () => {
  const original = window.fetch;
  window.fetch = async () => new Response(CARD);
  try {
    const el = await fixture<LyraContactViewer>(html`<lr-contact-viewer dir="rtl" src="/person.vcf"></lr-contact-viewer>`);
    await waitUntil(() => !!el.shadowRoot!.querySelector('[part="contact-name"]'));
    for (const part of ['contact-name','contact-org','contact-tel','contact-email','contact-adr']) {
      expect(el.shadowRoot!.querySelector(`[part="${part}"] bdi`)?.getAttribute('dir'), part).to.equal('auto');
    }
  } finally { window.fetch = original; }
});

it('does not double-pad the empty state inside the padded body', async () => {
  const original = window.fetch;
  window.fetch = (() => Promise.resolve(new Response(''))) as typeof window.fetch;
  try {
    const el = await fixture<LyraContactViewer>(html`<lr-contact-viewer src="/empty.vcf"></lr-contact-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelector('.empty-note') !== null);
    expect(getComputedStyle(el.shadowRoot!.querySelector('.empty-note')!).paddingInlineStart).to.equal('0px');
  } finally { window.fetch = original; }
});

it('rechecks the same document when max-contacts changes', async () => {
  const previous = window.fetch;
  window.fetch = () => Promise.resolve(new Response(CARD + '\r\n' + CARD));
  try {
    const el = await fixture<LyraContactViewer>(html`<lr-contact-viewer src="/c.vcf"></lr-contact-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="contact"]').length === 2);
    el.setAttribute('max-contacts', '1');
    await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null);
    el.removeAttribute('max-contacts');
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="contact"]').length === 2);
  } finally { window.fetch = previous; }
});

it('admits a document above the default on request and enforces the absolute maximum', async () => {
  const originalFetch = window.fetch;
  let count = 251;
  window.fetch = async () => new Response(Array.from({ length: count }, (_, i) => 'BEGIN:VCARD\r\nVERSION:4.0\r\nFN:Contact ' + i + '\r\nEND:VCARD').join('\r\n'));
  try {
    const el = await fixture<LyraContactViewer>(html`<lr-contact-viewer src="/directory"></lr-contact-viewer>`);
    const error = () => el.shadowRoot!.querySelector('[part="error"]') !== null;
    await waitUntil(error);
    el.setAttribute('max-contacts', '251');
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="contact"]').length === 251, 'raised limit admits 251 records');
    count = 2501;
    // A changed limit reuses the loaded file; the longer one needs its own address.
    el.setAttribute('max-contacts', '99999');
    el.src = '/longer-directory';
    await waitUntil(error);
    expect(el.shadowRoot!.querySelectorAll('[part="contact"]').length).to.equal(0);
  } finally { window.fetch = originalFetch; }
});

it('isolates only the caller value inside the localized typed-value template under RTL', async () => {
  const originalFetch = window.fetch;
  window.fetch = async () => response(CARD);
  try {
    const el = await fixture<LyraContactViewer>(html`<lr-contact-viewer dir="rtl" src="https://example.test/a.vcf"></lr-contact-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="contact"]') !== null);
    const isolated = (selector: string): string[] =>
      [...el.shadowRoot!.querySelectorAll(selector)].map((node) => `${node.getAttribute('dir')}:${node.textContent}`);
    expect(isolated('[part="contact-tel"] li > bdi')).to.deep.equal(['auto:+1-404']);
    expect(isolated('[part="contact-email"] li > bdi')).to.deep.equal(['auto:john@example.com']);
    expect(isolated('[part="contact-org"] > bdi')).to.deep.equal(['auto:ABC, Inc.']);
    expect(el.shadowRoot!.querySelector('[part="contact-tel"] li')!.textContent).to.equal('+1-404 (Work)');
  } finally { window.fetch = originalFetch; }
});

describe('lr-contact-viewer untrusted card text', () => {
  const contactFixture = async (body: string): Promise<LyraContactViewer> => {
    const original = window.fetch;
    window.fetch = async () => response(body);
    try {
      const el = await fixture<LyraContactViewer>(html`<lr-contact-viewer src="https://example.test/card.vcf"></lr-contact-viewer>`);
      await waitUntil(() => el.shadowRoot!.querySelector('[part="contact"], [part="error"]') !== null);
      return el;
    } finally { window.fetch = original; }
  };

  it('renders object-prototype TYPE names as plain text', async () => {
    const el = await contactFixture(['BEGIN:VCARD', 'VERSION:4.0', 'FN:Proto', 'TEL;TYPE=constructor,__proto__,toString:+1-555', 'END:VCARD'].join('\r\n'));
    expect(el.shadowRoot!.querySelector('[part="contact-tel"] li')?.textContent).to.equal('+1-555 (constructor, __proto__, and tostring)');
  });

  it('names a whitespace-only FN with the localized fallback', async () => {
    const el = await contactFixture(['BEGIN:VCARD', 'VERSION:4.0', 'FN:   ', 'END:VCARD'].join('\r\n'));
    expect(el.shadowRoot!.querySelector('[part="contact-name"]')?.textContent).to.equal('Unnamed contact');
  });

  it('never reports the failure of a fetch superseded by a src change', async () => {
    const original = window.fetch;
    const rejects: ((reason: unknown) => void)[] = [];
    window.fetch = ((input: RequestInfo | URL) => String(input).endsWith('/old.vcf')
      ? new Promise<Response>((_resolve, reject) => { rejects.push(reject); })
      : Promise.resolve(response(CARD))) as typeof window.fetch;
    try {
      const el = await fixture<LyraContactViewer>(html`<lr-contact-viewer src="https://example.test/old.vcf"></lr-contact-viewer>`);
      await waitUntil(() => rejects.length === 1);
      const errors: unknown[] = [];
      el.addEventListener('lr-render-error', (event) => { errors.push(event.detail.error); });
      el.src = 'https://example.test/new.vcf';
      rejects[0]!(new TypeError('stale network failure'));
      await waitUntil(() => el.shadowRoot!.querySelector('[part="contact"]') !== null);
      expect(errors.length).to.equal(0);
    } finally { window.fetch = original; }
  });

  it('draws an inset tokenized focus ring on the keyboard-focused scroll body', async () => {
    const el = await contactFixture(Array.from({ length: 12 }, () => CARD).join('\r\n'));
    el.maxHeight = '100px';
    const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    await waitUntil(() => body.getAttribute('tabindex') === '0');
    await focusByKeyboard(body);
    const style = getComputedStyle(body);
    expect([style.outlineStyle !== 'none', parseFloat(style.outlineOffset) < 0]).to.deep.equal([true, true]);
  });

  it('routes an extensionless legacy text/x-vcard file to the contact renderer', async () => {
    const { findDocumentRenderer } = await import('../document-viewer/registry.js');
    const vcard = getDefaultDocumentRendererRegistry().get('text/vcard');
    const found = findDocumentRenderer({ name: 'download', mimeType: 'Text/X-VCard; charset=utf-8', src: 'https://example.test/download' }, getDefaultDocumentRendererRegistry());
    expect([vcard?.matches !== undefined, found?.matches === vcard?.matches]).to.deep.equal([true, true]);
  });

  it('normalizes invalid and removed heading-level attributes back to 3', async () => {
    const el = await fixture<LyraContactViewer>(html`<lr-contact-viewer heading-level="2"></lr-contact-viewer>`);
    el.removeAttribute('heading-level');
    await el.updateComplete;
    expect(el.headingLevel).to.equal('3');
    el.setAttribute('heading-level', 'bogus');
    await el.updateComplete;
    expect(el.headingLevel).to.equal('3');
    expect(el.getAttribute('heading-level')).to.equal('3');
  });
});
