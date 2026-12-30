import { expect, fixture, html } from '@open-wc/testing';
import { layoutPassDone } from '../../test/layout-pass.js';
import {
  scheduleAdornmentInsetPass,
  type AdornmentInsetConfig,
} from './adornment-insets.js';

const CONFIG: AdornmentInsetConfig = {
  propertyPrefix: '--_lr-test',
  gapValue: 'var(--lr-space-xs)',
  extraEndGap: true,
};

describe('adornment-insets', () => {
  it('skips measuring adornments when the control is missing', async () => {
    const root = await fixture<HTMLDivElement>(html`<div><span part="start"></span></div>`);
    const start = root.querySelector('span')!;
    let reads = 0;
    start.getBoundingClientRect = () => {
      reads++;
      return new DOMRect();
    };
    scheduleAdornmentInsetPass(Object.assign(root, { renderRoot: root }), {}, CONFIG);
    await layoutPassDone();
    expect(reads).to.equal(0);
  });

  it('completes all geometry reads before performing any CSSOM style writes', async () => {
    const root = await fixture<HTMLDivElement>(html`
      <div>
        <div class="control">
          <span part="start" style="display:inline-block;inline-size:32px;block-size:12px"></span>
          <span part="end" style="display:inline-block;inline-size:24px;block-size:12px"></span>
        </div>
      </div>
    `);
    const control = root.querySelector<HTMLElement>('.control')!;
    const start = root.querySelector<HTMLElement>('[part="start"]')!;
    const end = root.querySelector<HTMLElement>('[part="end"]')!;

    const log: string[] = [];
    const origStartRect = start.getBoundingClientRect.bind(start);
    const origEndRect = end.getBoundingClientRect.bind(end);
    const origSetProp = control.style.setProperty.bind(control.style);
    start.getBoundingClientRect = () => {
      log.push('read:start');
      return origStartRect();
    };
    end.getBoundingClientRect = () => {
      log.push('read:end');
      return origEndRect();
    };
    control.style.setProperty = (prop: string, value: string | null, priority?: string) => {
      log.push(`write:${prop}`);
      origSetProp(prop, value, priority);
    };

    const host = Object.assign(root, { renderRoot: root });
    const key = {};
    scheduleAdornmentInsetPass(host, key, CONFIG);
    expect(log).to.deep.equal([]);
    await layoutPassDone();
    expect(log).to.deep.equal([
      'read:start',
      'read:end',
      'write:--_lr-test-start-inset',
      'write:--_lr-test-end-inset',
    ]);
    expect(control.style.getPropertyValue('--_lr-test-start-inset')).to.equal(
      'calc(32px + var(--lr-space-xs))',
    );
    expect(control.style.getPropertyValue('--_lr-test-end-inset')).to.equal(
      'calc(24px + var(--lr-space-xs) + var(--lr-space-xs))',
    );

    // A second identical measurement performs no redundant writes.
    log.length = 0;
    scheduleAdornmentInsetPass(host, key, CONFIG);
    await layoutPassDone();
    expect(log).to.deep.equal(['read:start', 'read:end']);
  });

  it('batches reads across multiple hosts before any host writes in one layout pass', async () => {
    const container = await fixture<HTMLDivElement>(html`
      <div>
        <div class="host">
          <div class="control">
            <span part="start" style="display:inline-block;inline-size:20px;block-size:10px"></span>
            <span part="end" style="display:inline-block;inline-size:16px;block-size:10px"></span>
          </div>
        </div>
        <div class="host">
          <div class="control">
            <span part="start" style="display:inline-block;inline-size:28px;block-size:10px"></span>
            <span part="end" style="display:inline-block;inline-size:18px;block-size:10px"></span>
          </div>
        </div>
      </div>
    `);
    const hosts = [...container.querySelectorAll<HTMLElement>('.host')];
    const events: string[] = [];

    hosts.forEach((host, idx) => {
      const control = host.querySelector<HTMLElement>('.control')!;
      const start = host.querySelector<HTMLElement>('[part="start"]')!;
      const origRect = start.getBoundingClientRect.bind(start);
      const origSet = control.style.setProperty.bind(control.style);
      start.getBoundingClientRect = () => {
        events.push(`read:${idx}`);
        return origRect();
      };
      control.style.setProperty = (prop: string, value: string | null, priority?: string) => {
        events.push(`write:${idx}:${prop}`);
        origSet(prop, value, priority);
      };
      const fakeHost = Object.assign(host, { renderRoot: host });
      scheduleAdornmentInsetPass(fakeHost, {}, CONFIG);
    });

    await layoutPassDone();
    const firstWrite = events.findIndex((entry) => entry.startsWith('write:'));
    const lastRead = events.map((entry, idx) => (entry.startsWith('read:') ? idx : -1)).reduce((a, b) => Math.max(a, b), -1);
    expect(firstWrite).to.be.greaterThan(lastRead);
    expect(lastRead).to.be.at.least(1);
  });

  it('skips scheduling a redundant layout pass when ResizeObserver entries match the last measured widths', async () => {
    const host = await fixture<HTMLDivElement>(html`
      <div>
        <div class="control">
          <span part="start" style="display:inline-block;inline-size:30px;block-size:10px"></span>
          <span part="end" style="display:inline-block;inline-size:20px;block-size:10px"></span>
        </div>
      </div>
    `);
    const fakeHost = Object.assign(host, { renderRoot: host });
    const start = host.querySelector<HTMLElement>('[part="start"]')!;
    const end = host.querySelector<HTMLElement>('[part="end"]')!;
    const key = {};

    scheduleAdornmentInsetPass(fakeHost, key, CONFIG);
    await layoutPassDone();

    let reads = 0;
    const origStartRect = start.getBoundingClientRect.bind(start);
    start.getBoundingClientRect = () => {
      reads += 1;
      return origStartRect();
    };

    const sameEntries = [
      { target: start, borderBoxSize: [{ inlineSize: 30, blockSize: 10 }] },
      { target: end, borderBoxSize: [{ inlineSize: 20, blockSize: 10 }] },
    ] as unknown as ResizeObserverEntry[];
    scheduleAdornmentInsetPass(fakeHost, key, CONFIG, sameEntries);
    await layoutPassDone();
    expect(reads).to.equal(0);

    const changedEntries = [
      { target: start, borderBoxSize: [{ inlineSize: 44, blockSize: 10 }] },
    ] as unknown as ResizeObserverEntry[];
    scheduleAdornmentInsetPass(fakeHost, key, CONFIG, changedEntries);
    await layoutPassDone();
    expect(reads).to.equal(1);
  });
});
