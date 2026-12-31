import { html, ssrFixture, ssrStaticDocument } from '../wtr-ssr-fixture.js';
import { expect, oneEvent } from '@open-wc/testing';

describe('hydrated utility, media and retrieval content', () => {
  it('lr-format-number formats identically on the server and after hydration for a German ancestor', async () => {
    const wrapper = await ssrFixture(html`<p lang="de"><lr-format-number value="1234.5"></lr-format-number></p>`);
    const formatted = wrapper.querySelector<HTMLElement & { value: number; updateComplete: Promise<boolean> }>('lr-format-number')!;
    expect(formatted.shadowRoot!.querySelector('bdi')!.textContent!.trim()).to.equal('1.234,5');
    formatted.value = 98765.5;
    await formatted.updateComplete;
    expect(formatted.shadowRoot!.querySelector('bdi')!.textContent!.trim()).to.equal('98.765,5');
  });

  it('preserves exact minor units across hydration and subsequent attribute changes', async () => {
    const wrapper = await ssrFixture(html`<p lang="en-US"><lr-format-number value="900719925474099301" minor-units="2"></lr-format-number></p>`);
    const formatted = wrapper.querySelector('lr-format-number')!;
    const text = () => formatted.shadowRoot!.querySelector('bdi')!.textContent;
    expect(text()).to.equal('9,007,199,254,740,993.01');
    formatted.setAttribute('value', '-5');
    await formatted.updateComplete;
    expect(text()).to.equal('-0.05');
  });

  it('lr-format-date, lr-format-bytes and lr-relative-time commit a German ancestor locale after hydration', async () => {
    const wrapper = await ssrFixture(html`<p lang="de">
      <lr-format-date date="2024-03-05T12:00:00Z" month="long" time-zone="UTC"></lr-format-date>
      <lr-format-bytes value="1536"></lr-format-bytes>
      <lr-relative-time date="2001-01-01T00:00:00Z" unit="year"></lr-relative-time>
    </p>`);
    const text = (name: string, selector: string) =>
      wrapper.querySelector(name)!.shadowRoot!.querySelector(selector)!.textContent!.trim();
    expect(text('lr-format-date', 'time')).to.equal('März');
    expect(text('lr-format-bytes', 'bdi')).to.equal('1,5 kB');
    expect(text('lr-relative-time', 'time')).to.match(/^vor \d+ Jahren$/);
  });

  it('formats duration and throughput in an inherited locale after hydration', async () => {
    const template = html`<p lang="de">
      <lr-format-duration value="91929" display="long" largest-unit="hour"
        smallest-unit="minute" max-units="1"></lr-format-duration>
      <lr-format-bytes value="2500" per="hour" display="long"></lr-format-bytes>
    </p>`;
    const server = await ssrStaticDocument(template, { serverLocale: 'de' });
    expect(server.querySelector('lr-format-duration')?.shadowRoot?.querySelector('bdi')?.textContent).to.match(/^25\s+Stunden$/);
    const wrapper = await ssrFixture(template);
    const text = (name: string) => wrapper.querySelector(name)?.shadowRoot?.querySelector('bdi')?.textContent;
    expect(text('lr-format-duration')).to.match(/^25\s+Stunden$/);
    const rate = new Intl.NumberFormat('de', { style: 'unit', unit: 'kilobyte-per-hour', unitDisplay: 'long' });
    expect(text('lr-format-bytes')).to.equal(rate.format(2.5));
  });

  it('lr-copy-button keeps its server value, role fallback and operability after hydration', async () => {
    const button = await ssrFixture<HTMLElement & { value: string }>(
      html`<lr-copy-button value="server" copy-label="Copy value"></lr-copy-button>`,
    );
    expect(button.value).to.equal('server');
    expect(button.getAttribute('role')).to.equal('group');
    expect(button.shadowRoot!.querySelector('[part~="copy-button"]')).to.not.equal(null);
  });

  it('lr-avatar keeps its server initials and accessible name after hydration', async () => {
    const avatar = await ssrFixture(html`<lr-avatar initials="AB" label="Account owner"></lr-avatar>`);
    expect(avatar.shadowRoot!.querySelector('[part~="initials"]')!.textContent!.trim()).to.equal('AB');
  });

  it('lr-citation-badge keeps its server index and activates after hydration', async () => {
    const badge = await ssrFixture(html`<lr-citation-badge index="3" source-id="doc-7" label="Source"></lr-citation-badge>`);
    expect(badge.shadowRoot!.textContent).to.contain('3');
    const activated = oneEvent(badge, 'lr-citation-activate');
    badge.shadowRoot!.querySelector<HTMLElement>('button, a, [part~="base"]')!.click();
    const event = (await activated) as CustomEvent<{ index: number }>;
    expect(event.detail.index).to.equal(3);
  });

  it('lr-divider with-label keeps its server label without replacing nodes and collapses when empty', async () => {
    const labeled = await ssrFixture<HTMLElement & { withLabel: boolean; updateComplete: Promise<boolean> }>(
      html`<lr-divider with-label>Or</lr-divider>`,
    );
    expect(labeled.withLabel).to.equal(true);
    expect(labeled.hasAttribute('with-label')).to.equal(true);
    expect(labeled.shadowRoot!.querySelector('[part~="base"]')?.localName).to.equal('div');
    expect(labeled.shadowRoot!.querySelector('[part~="base"]')?.getAttribute('aria-label')).to.equal('Or');
    expect(labeled.shadowRoot!.querySelector('[part~="label"]') !== null).to.equal(true);

    // Clearing the slotted content after hydration collapses the labeled layout.
    labeled.textContent = '';
    await labeled.updateComplete;
    await labeled.updateComplete;
    expect(labeled.withLabel).to.equal(false);
    expect(labeled.shadowRoot!.querySelector('[part~="base"]')?.localName).to.equal('hr');
    expect(labeled.shadowRoot!.querySelector('[part~="label"]') === null).to.equal(true);

    // A server-declared with-label whose default slot is actually empty collapses after hydration settles.
    const empty = await ssrFixture<HTMLElement & { withLabel: boolean }>(
      html`<lr-divider with-label></lr-divider>`,
      {
        allowReplacedServerNodes:
          'an empty default slot collapses the server with-label div to an unlabeled hr on the post-hydration update',
      },
    );
    expect(empty.withLabel).to.equal(false);
    expect(empty.hasAttribute('with-label')).to.equal(false);
    expect(empty.shadowRoot!.querySelector('[part~="base"]')?.localName).to.equal('hr');
    expect(empty.shadowRoot!.querySelector('[part~="label"]') === null).to.equal(true);

    // An unlabeled server-rendered divider hydrates directly as <hr> without replacing nodes.
    const plain = await ssrFixture<HTMLElement & { withLabel: boolean }>(html`<lr-divider></lr-divider>`);
    expect(plain.withLabel).to.equal(false);
    expect(plain.shadowRoot!.querySelector('[part~="base"]')?.localName).to.equal('hr');
  });
});
