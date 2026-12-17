import { sinkTexts } from '../../../../test/announcements.js';
import { fixture, expect, html, oneEvent } from '@open-wc/testing';
import '../../lr-export-button.js';
import { LYRA_DEFAULT_STRINGS, registerLyraLocale } from '../../../internal/localization.js';
import type { LyraExportButton } from '../../lr-export-button.js';
import { rows, columns, exportedCsv } from '../../../../test/export-button-fixtures.js';

describe('label localization', () => {
  it('defaults the trigger button text to the built-in English "Export"', async () => {
    const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
    const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
    expect(trigger.textContent!.trim()).to.equal('Export');
  });

  it('localizes the default trigger label via .strings (exportButtonLabel) when label is left unset', async () => {
    const el = (await fixture(html`
      <lr-export-button .strings=${{ exportButtonLabel: 'Exporter' }}></lr-export-button>
    `)) as LyraExportButton;
    const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
    expect(trigger.textContent!.trim()).to.equal('Exporter');
  });

  it('centers a short label within the icon-button-size floor instead of dumping slack on the trailing side', async () => {
    const el = (await fixture(html`
      <lr-export-button label="X"></lr-export-button>
    `)) as LyraExportButton;
    const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
    expect(getComputedStyle(trigger).justifyContent).to.equal('center');
    const triggerRect = trigger.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(trigger);
    const textRect = range.getBoundingClientRect();
    const leadingGap = textRect.left - triggerRect.left;
    const trailingGap = triggerRect.right - textRect.right;
    expect(Math.abs(leadingGap - trailingGap), 'text is centered, not flush to one side').to.be.at.most(2);
  });

  it('still honors an explicit label attribute when no .strings override applies', async () => {
    const el = (await fixture(
      html`<lr-export-button label="Télécharger"></lr-export-button>`,
    )) as LyraExportButton;
    const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
    expect(trigger.textContent!.trim()).to.equal('Télécharger');
  });

  it('keeps every explicit label caller-owned, including the old English default and empty text', async () => {
    const el = (await fixture(html`
      <lr-export-button label="Télécharger" .strings=${{ exportButtonLabel: 'Exporter' }}></lr-export-button>
    `)) as LyraExportButton;
    const trigger = el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement;
    expect(trigger.textContent!.trim()).to.equal('Télécharger');

    el.label = 'Export';
    await el.updateComplete;
    expect(trigger.textContent!.trim()).to.equal('Export');

    el.label = '';
    await el.updateComplete;
    expect(trigger.textContent!.trim()).to.equal('');
    expect(trigger.getAttribute('aria-label')).to.equal('Exporter');
    await expect(el).to.be.accessible();

    el.label = '   ';
    await el.updateComplete;
    expect(el.label).to.equal('   ');
    expect(trigger.textContent!.trim()).to.equal('');
    expect(trigger.getAttribute('aria-label')).to.equal('Exporter');

    el.removeAttribute('label');
    await el.updateComplete;
    expect(trigger.textContent!.trim()).to.equal('Exporter');
    expect(trigger.getAttribute('aria-label')).to.equal(null);
  });
});

describe('lazy row source', () => {
  /** Captures the Blob the built-in download hands to `URL.createObjectURL`. */
  async function captureDownload(el: LyraExportButton, act: () => void): Promise<string> {
    const originalCreateObjectURL = URL.createObjectURL.bind(URL);
    let capturedBlob: Blob | undefined;
    URL.createObjectURL = (blob: Blob) => {
      capturedBlob = blob;
      return originalCreateObjectURL(blob);
    };
    const complete = oneEvent(el, 'lr-export-complete');
    try {
      act();
      await complete;
    } finally {
      URL.createObjectURL = originalCreateObjectURL;
    }
    return capturedBlob ? capturedBlob.text() : '';
  }

  it('reads getRows at export time and exports its result instead of rows', async () => {
    const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
    el.rows = [{ id: 'stale', name: 'Stale' }];
    el.columns = columns;
    await el.updateComplete;

    const callsBeforeExport: string[] = [];
    el.addEventListener('lr-export-request', () => callsBeforeExport.push('export-event'));
    let calls = 0;
    el.getRows = () => {
      calls += 1;
      callsBeforeExport.push('get-rows');
      return [{ id: 'fresh', name: 'Fresh' }];
    };
    await el.updateComplete;
    expect(calls, 'getRows is not called before an export runs').to.equal(0);

    const text = await captureDownload(el, () =>
      (el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement).click(),
    );
    expect(calls).to.equal(1);
    expect(callsBeforeExport).to.deep.equal(['export-event', 'get-rows']);
    expect(text).to.equal('ID,Name\r\nfresh,Fresh');
  });

  it('uses the columns and CSV options selected before the row callback runs', async () => {
    const el = await fixture<LyraExportButton>(html`<lr-export-button delimiter=";" decimal=","></lr-export-button>`);
    el.columns = columns;
    el.getRows = () => {
      el.columns = [{ key: 'other', label: 'Other' }];
      el.delimiter = ',';
      el.decimal = '.';
      el.lineEnding = '\n';
      return [{ id: 2.5, name: 'North' }];
    };
    await el.updateComplete;
    const text = await captureDownload(el, () => el.shadowRoot!.querySelector<HTMLButtonElement>('[part="trigger"]')!.click());
    expect(text).to.equal('ID;Name\r\n2,5;North');
  });

  it('derives the column fallback from the lazily supplied rows when columns is unset', async () => {
    const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
    el.getRows = () => [{ lazyKey: 'value' }];
    await el.updateComplete;

    const text = await captureDownload(el, () =>
      (el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement).click(),
    );
    expect(text).to.equal('lazyKey\r\nvalue');
  });

  it('keeps exporting rows unchanged when getRows is left unset', async () => {
    const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
    el.rows = rows;
    el.columns = columns;
    await el.updateComplete;
    expect(el.getRows).to.equal(undefined);

    const text = await captureDownload(el, () =>
      (el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement).click(),
    );
    expect(text).to.equal('ID,Name\r\na,Alpha');
  });

  it('honours rows assigned late, from inside the cancelable lr-export-request listener', async () => {
    const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
    el.columns = columns;
    await el.updateComplete;
    el.addEventListener('lr-export-request', () => {
      el.rows = [{ id: 'late', name: 'Late' }];
    });

    const text = await captureDownload(el, () =>
      (el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement).click(),
    );
    expect(text).to.equal('ID,Name\r\nlate,Late');
  });

  it('never calls getRows for a vetoed export', async () => {
    const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
    let calls = 0;
    el.getRows = () => {
      calls += 1;
      return rows;
    };
    el.addEventListener('lr-export-request', (event) => event.preventDefault());
    await el.updateComplete;

    (el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement).click();
    await el.updateComplete;
    expect(calls).to.equal(0);
  });

  it('reports a throwing getRows through lr-export-error without completing', async () => {
    const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
    el.getRows = () => {
      throw new Error('no rows available');
    };
    await el.updateComplete;

    let completed = false;
    el.addEventListener('lr-export-complete', () => (completed = true));
    const errorEvent = oneEvent(el, 'lr-export-error');
    (el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement).click();
    const event = await errorEvent;

    expect(event.detail.format).to.equal('csv');
    expect((event.detail.error as Error).message).to.equal('no rows available');
    expect(completed).to.equal(false);
    await el.updateComplete;
    expect(sinkTexts('polite').length).to.be.greaterThan(0);
  });

  it('drops a row-provider error from an export interrupted by reparenting and accepts a fresh download', async () => {
    const parent = await fixture<HTMLDivElement>(html`<div>
      <lr-export-button></lr-export-button>
      <section></section>
    </div>`);
    const el = parent.querySelector<LyraExportButton>('lr-export-button')!;
    const destination = parent.querySelector('section')!;
    el.columns = columns;
    const trigger = () => el.shadowRoot!.querySelector<HTMLButtonElement>('[part="trigger"]')!.click();
    const events: string[] = [];
    el.addEventListener('lr-export-error', () => events.push('error'));
    el.addEventListener('lr-export-complete', () => events.push('complete'));
    el.getRows = () => {
      destination.append(el);
      throw new Error('Rows from the old mount are unavailable');
    };
    await el.updateComplete;
    trigger();
    await el.updateComplete;
    expect(events).to.deep.equal([]);
    expect(el.parentElement?.localName).to.equal('section');

    el.getRows = () => [{ id: 'new', name: 'Current rows' }];
    expect(await captureDownload(el, trigger)).to.equal('ID,Name\r\nnew,Current rows');
    expect(events).to.deep.equal(['complete']);
  });

  it('treats a non-array getRows result as no rows rather than throwing', async () => {
    const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
    el.columns = columns;
    (el as unknown as { getRows: () => unknown }).getRows = () => 'not-an-array';
    await el.updateComplete;

    const text = await captureDownload(el, () =>
      (el.shadowRoot!.querySelector('[part="trigger"]') as HTMLButtonElement).click(),
    );
    expect(text).to.equal('ID,Name');
  });
});

// `lr-button` exposes its resting and hover paint as public custom properties
// (`--lr-button-hover-color`, `--lr-button-hover-border-color`, ...) layered over private `--_lr-button-*`
// defaults. `lr-export-button` resolved the same nine values, but only through private
// `--_lr-export-button-*` names, so the ONLY way to repaint a trigger was `::part(trigger)` --
// which two consumers independently ended up doing, one of them to undo `appearance="outlined"`
// recolouring its label to `--lr-color-brand` with no neutral escape hatch.
describe('trigger paint custom properties', () => {
  it('themes the trigger text transform and tracking', async () => {
    const el = await fixture<LyraExportButton>(html`<lr-export-button label="Export" style="--lr-export-button-text-transform: uppercase; --lr-export-button-letter-spacing: 2px"></lr-export-button>`);
    const trigger = el.shadowRoot!.querySelector('[part~="trigger"]')!;
    expect(getComputedStyle(trigger).textTransform).to.equal('uppercase');
    expect(getComputedStyle(trigger).letterSpacing).to.equal('2px');
    el.style.removeProperty('--lr-export-button-text-transform');
    el.style.removeProperty('--lr-export-button-letter-spacing');
    expect(getComputedStyle(trigger).textTransform).to.equal('none');
    expect(getComputedStyle(trigger).letterSpacing).to.equal('normal');
  });

  const trigger = (el: LyraExportButton) =>
    el.shadowRoot!.querySelector<HTMLElement>('[part~="trigger"]')!;

  it('honors the resting background, color and border properties', async () => {
    const el = (await fixture(html`
      <lr-export-button data-lr-theme-scope
        .rows=${rows}
        .columns=${columns}
        style="--lr-transition-fast: 0s; --lr-export-button-bg: rgb(1, 2, 3); --lr-export-button-color: rgb(4, 5, 6); --lr-export-button-border: rgb(7, 8, 9);"
      ></lr-export-button>
    `)) as LyraExportButton;
    await el.updateComplete;
    const styles = getComputedStyle(trigger(el));
    expect(styles.backgroundColor).to.equal('rgb(1, 2, 3)');
    expect(styles.color).to.equal('rgb(4, 5, 6)');
    expect(styles.borderTopColor).to.equal('rgb(7, 8, 9)');
  });

  // The reported case: outlined paints the label `--lr-color-brand` and offers no `variant`
  // opt-out, so a neutral-text outlined trigger was unreachable through documented properties.
  it('lets an author override the outlined appearance back to neutral text', async () => {
    const el = (await fixture(html`
      <lr-export-button data-lr-theme-scope
        appearance="outlined"
        .rows=${rows}
        .columns=${columns}
        style="--lr-transition-fast: 0s; --lr-export-button-color: rgb(11, 22, 33);"
      ></lr-export-button>
    `)) as LyraExportButton;
    await el.updateComplete;
    expect(getComputedStyle(trigger(el)).color).to.equal('rgb(11, 22, 33)');
  });

  it('leaves the appearance defaults untouched when the properties are unset', async () => {
    const plain = (await fixture(html`
      <lr-export-button .rows=${rows} .columns=${columns}></lr-export-button>
    `)) as LyraExportButton;
    const outlined = (await fixture(html`
      <lr-export-button appearance="outlined" .rows=${rows} .columns=${columns}></lr-export-button>
    `)) as LyraExportButton;
    await Promise.all([plain.updateComplete, outlined.updateComplete]);
    // Not an assertion on specific values -- only that the two appearances still differ, i.e.
    // adding the public layer did not collapse them onto one paint.
    expect(getComputedStyle(trigger(plain)).color)
      .to.not.equal(getComputedStyle(trigger(outlined)).color);
  });

  it('exposes --lr-export-button-gap and --lr-export-button-radius, defaulting to the shared Shadcn tokens', async () => {
    const el = (await fixture(html`
      <lr-export-button .rows=${rows} .columns=${columns}></lr-export-button>
    `)) as LyraExportButton;
    const styles = getComputedStyle(trigger(el));
    expect(styles.gap).to.equal('4px');
    expect(styles.borderRadius).to.equal('8px');
  });

  it('retunes the trigger gap and corner radius with no ::part(trigger) rule', async () => {
    const el = (await fixture(html`
      <lr-export-button
        .rows=${rows}
        .columns=${columns}
        style="--lr-export-button-gap: 10px; --lr-export-button-radius: 3px;"
      ></lr-export-button>
    `)) as LyraExportButton;
    const styles = getComputedStyle(trigger(el));
    expect(styles.gap).to.equal('10px');
    expect(styles.borderRadius).to.equal('3px');
  });
});

describe('trigger -bg custom properties and their deprecated -background aliases', () => {
  const trigger = (el: LyraExportButton) =>
    el.shadowRoot!.querySelector<HTMLElement>('[part~="trigger"]')!;

  for (const [label, style] of [
    ['canonical --lr-export-button-bg', '--lr-export-button-bg: rgb(1, 2, 3);'],
    [
      'canonical property over the deprecated one',
      '--lr-export-button-background: rgb(9, 9, 9); --lr-export-button-bg: rgb(1, 2, 3);',
    ],
  ] as const) {
    it(`paints the resting trigger fill from the ${label}`, async () => {
      const el = (await fixture(html`
        <lr-export-button data-lr-theme-scope
          .rows=${rows}
          .columns=${columns}
          style=${`--lr-transition-fast: 0s; ${style}`}
        ></lr-export-button>
      `)) as LyraExportButton;
      await el.updateComplete;
      expect(getComputedStyle(trigger(el)).backgroundColor).to.equal('rgb(1, 2, 3)');
    });
  }
});

describe('lr-export-button delimiter and line ending', () => {
  const data = [{ id: 'a;b', name: 'x,y', note: 'q"r' }];
  const cols = [
    { key: 'id', label: 'ID' },
    { key: 'name', label: 'Name' },
    { key: 'note', label: 'Note' },
  ];

  it('keeps the default output (comma, CRLF) unchanged when unset', async () => {
    const el = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
    el.rows = data;
    el.columns = cols;
    expect(el.delimiter).to.equal(',');
    expect(el.lineEnding).to.equal('\r\n');
    expect(await exportedCsv(el)).to.equal('ID,Name,Note\r\na;b,"x,y","q""r"');
  });

  it('uses a semicolon and quotes only fields containing it', async () => {
    const el = (await fixture(html`<lr-export-button delimiter=";"></lr-export-button>`)) as LyraExportButton;
    el.rows = data;
    el.columns = cols;
    expect(await exportedCsv(el)).to.equal('ID;Name;Note\r\n"a;b";x,y;"q""r"');
  });

  it('accepts the tab alias attribute, literal tab attribute, and literal tab property', async () => {
    const el = (await fixture(html`<lr-export-button delimiter="tab"></lr-export-button>`)) as LyraExportButton;
    expect(el.delimiter).to.equal('\t');
    el.rows = data;
    el.columns = cols;
    expect(await exportedCsv(el)).to.equal('ID\tName\tNote\r\na;b\tx,y\t"q""r"');

    const literal = (await fixture(html`<lr-export-button></lr-export-button>`)) as LyraExportButton;
    literal.setAttribute('delimiter', '\t');
    expect(literal.delimiter).to.equal('\t');
    literal.rows = data;
    literal.columns = cols;
    expect(await exportedCsv(literal)).to.equal('ID\tName\tNote\r\na;b\tx,y\t"q""r"');
    literal.setAttribute('delimiter', '   ');
    expect(literal.delimiter).to.equal(',');
  });

  it('auto picks semicolon for a comma-decimal locale and comma otherwise', async () => {
    registerLyraLocale('de-x-csv', { ...LYRA_DEFAULT_STRINGS });
    const de = (await fixture(html`<lr-export-button delimiter="auto" lang="de-x-csv"></lr-export-button>`)) as LyraExportButton;
    de.rows = rows;
    de.columns = columns;
    expect(await exportedCsv(de)).to.equal('ID;Name\r\na;Alpha');
    const en = (await fixture(html`<lr-export-button delimiter="auto" lang="en"></lr-export-button>`)) as LyraExportButton;
    en.rows = rows;
    en.columns = columns;
    expect(await exportedCsv(en)).to.equal('ID,Name\r\na,Alpha');
  });

  it('supports lf, literal newline attribute, and crlf line endings and quotes embedded line breaks', async () => {
    const el = (await fixture(html`<lr-export-button line-ending="lf"></lr-export-button>`)) as LyraExportButton;
    expect(el.lineEnding).to.equal('\n');
    el.rows = [{ id: 'a', name: 'l1\nl2' }];
    el.columns = columns;
    expect(await exportedCsv(el)).to.equal('ID,Name\na,"l1\nl2"');
    el.lineEnding = '\r\n';
    expect(await exportedCsv(el)).to.equal('ID,Name\r\na,"l1\nl2"');
    el.setAttribute('line-ending', '\n');
    expect(el.lineEnding).to.equal('\n');
    expect(await exportedCsv(el)).to.equal('ID,Name\na,"l1\nl2"');
    el.setAttribute('line-ending', '   ');
    expect(el.lineEnding).to.equal('\r\n');
  });

  it('still guards formula injection under a custom delimiter', async () => {
    const el = (await fixture(html`<lr-export-button delimiter=";"></lr-export-button>`)) as LyraExportButton;
    el.rows = [{ id: '=1+1', name: 'ok' }];
    el.columns = columns;
    expect(await exportedCsv(el)).to.equal("ID;Name\r\n'=1+1;ok");
  });

  describe('decimal mark', () => {
    const amounts = [{ id: 'a', amount: 1234.5 }, { id: 'b', amount: -12.5 }, { id: 'c', amount: '=1+1' }];
    const amountColumns = [{ key: 'id', label: 'ID' }, { key: 'amount', label: 'Amount' }];
    before(() => registerLyraLocale('fr-FR', { ...LYRA_DEFAULT_STRINGS }));

    async function exported(markup: ReturnType<typeof html>): Promise<{ el: LyraExportButton; csv: string }> {
      const el = (await fixture(markup)) as LyraExportButton;
      el.rows = amounts;
      el.columns = amountColumns;
      return { el, csv: await exportedCsv(el) };
    }

    it('writes the locale decimal comma with the auto delimiter and keeps negatives unguarded', async () => {
      const { el, csv } = await exported(html`<lr-export-button delimiter="auto" lang="fr-FR"></lr-export-button>`);
      expect(el.decimal).to.equal(undefined);
      expect(csv).to.equal("ID;Amount\r\na;1234,5\r\nb;-12,5\r\nc;'=1+1");
    });

    it('keeps the point under an explicit delimiter or an English auto delimiter', async () => {
      expect((await exported(html`<lr-export-button delimiter=";" lang="fr-FR"></lr-export-button>`)).csv)
        .to.equal("ID;Amount\r\na;1234.5\r\nb;-12.5\r\nc;'=1+1");
      expect((await exported(html`<lr-export-button delimiter="auto" lang="en"></lr-export-button>`)).csv)
        .to.equal("ID,Amount\r\na,1234.5\r\nb,-12.5\r\nc,'=1+1");
    });

    it('honors an explicit decimal and quotes a comma decimal under a comma delimiter', async () => {
      const { el, csv } = await exported(html`<lr-export-button decimal="," lang="en"></lr-export-button>`);
      expect(el.decimal).to.equal(',');
      expect(csv).to.equal('ID,Amount\r\na,"1234,5"\r\nb,"-12,5"\r\nc,\'=1+1');
      expect((await exported(html`<lr-export-button delimiter="auto" decimal="." lang="fr-FR"></lr-export-button>`)).csv)
        .to.equal("ID;Amount\r\na;1234.5\r\nb;-12.5\r\nc;'=1+1");
      expect((await exported(html`<lr-export-button delimiter="tab" decimal="auto" lang="fr-FR"></lr-export-button>`)).csv)
        .to.equal("ID\tAmount\r\na\t1234,5\r\nb\t-12,5\r\nc\t'=1+1");
    });

    it('treats a blank, unknown or removed decimal attribute as unset', async () => {
      const { el } = await exported(html`<lr-export-button delimiter="auto" decimal="  AUTO " lang="fr-FR"></lr-export-button>`);
      expect(el.decimal).to.equal('auto');
      el.setAttribute('decimal', 'comma');
      expect(el.decimal).to.equal(undefined);
      el.setAttribute('decimal', '');
      expect(el.decimal).to.equal(undefined);
      el.decimal = '.';
      el.removeAttribute('decimal');
      expect(el.decimal).to.equal(undefined);
      el.decimal = 'bogus' as never;
      expect(await exportedCsv(el)).to.equal("ID;Amount\r\na;1234,5\r\nb;-12,5\r\nc;'=1+1");
    });
  });
});

describe('lr-export-button large and sparse sources', () => {
  /** A sparse array that throws past 10,000 traps, so an index walk fails the test. */
  function hugeSparse<T extends object>(
    length: number,
    entries: readonly (readonly [number, T])[],
  ): { source: T[]; lookups: () => number } {
    const target: T[] = [];
    target.length = length;
    for (const [index, entry] of entries) target[index] = entry;
    let lookups = 0;
    const count = (): void => {
      if (++lookups > 10_000) throw new Error('unbounded walk');
    };
    return {
      lookups: () => lookups,
      source: new Proxy(target, {
        get: (array, key, receiver) => { count(); return Reflect.get(array, key, receiver); },
        has: (array, key) => { count(); return Reflect.has(array, key); },
        getOwnPropertyDescriptor: (array, key) => { count(); return Reflect.getOwnPropertyDescriptor(array, key); },
        ownKeys: (array) => { count(); return Reflect.ownKeys(array); },
      }),
    };
  }

  it('exports the present entries of a huge sparse getRows result in index order', async () => {
    const el = await fixture<LyraExportButton>(html`<lr-export-button></lr-export-button>`);
    const lazy = hugeSparse(2 ** 32 - 1, [[2 ** 32 - 2, { id: 'd' }], [3, { id: 'c' }]]);
    el.getRows = () => lazy.source;
    let failed = 0;
    el.addEventListener('lr-export-error', () => failed++);
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="trigger"]')!.click();
    expect(failed, 'the walk stays within its budget').to.equal(0);
    expect(await exportedCsv(el)).to.equal('id\r\nc\r\nd');
    expect(lazy.lookups()).to.be.lessThan(10_000);
  });

  it('snapshots the present entries of huge sparse rows and columns in index order', async () => {
    const el = await fixture<LyraExportButton>(html`<lr-export-button></lr-export-button>`);
    // Snapshots swallow trap errors, so this length stays short enough for an index walk to finish and fail.
    const length = 3_000_000;
    const data = hugeSparse(length, [[length - 1, { id: 'b', name: 'Beta' }], [3, { id: 'a', name: 'Alpha' }]]);
    const heads = hugeSparse(length, [[length - 1, { key: 'id', label: 'ID' }], [7, { key: 'name', label: 'Name' }]]);
    el.rows = data.source;
    el.columns = heads.source;
    expect([data.lookups() < 10_000, heads.lookups() < 10_000]).to.deep.equal([true, true]);
    expect(await exportedCsv(el)).to.equal('Name,ID\r\nAlpha,a\r\nBeta,b');
  });

  it('exports every row of a dense source longer than the indexed walk', async function () {
    this.timeout(20_000);
    const length = 1_000_002;
    const el = await fixture<LyraExportButton>(html`<lr-export-button></lr-export-button>`);
    const row = { id: 1 };
    const dense = Array.from({ length }, (_, index) => index === length - 1 ? { id: 2 } : row);
    el.getRows = () => dense;
    const csv = await exportedCsv(el);
    expect(csv.length).to.equal('id'.length + length * '\r\n1'.length);
    expect(csv.endsWith('\r\n1\r\n2')).to.equal(true);
  });

  it('keeps the column policy read before getRows reassigns columns', async () => {
    const el = await fixture<LyraExportButton>(html`<lr-export-button></lr-export-button>`);
    (el as unknown as { columns: unknown }).columns = [{ label: 'no key' }];
    el.getRows = () => {
      el.columns = [{ key: 'id', label: 'ID' }];
      return [{ id: 'a', secret: 'x' }];
    };
    expect(await exportedCsv(el), 'an unusable allow-list still exports no field').to.not.include('secret');
    expect(await exportedCsv(el)).to.equal('ID\r\na');
  });
});
