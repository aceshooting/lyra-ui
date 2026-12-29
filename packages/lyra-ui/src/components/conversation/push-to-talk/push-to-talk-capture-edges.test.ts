import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-push-to-talk.js';
import type { LyraPushToTalk } from '../../lr-push-to-talk.js';
import { stubMicrophone } from '../../../../test/push-to-talk-fixtures.js';

/** Records until told otherwise: `stop()` is acknowledged, and `finish()` delivers its stop event. */
class ManualRecorder {
  static instances: ManualRecorder[] = [];
  static isTypeSupported = (): boolean => false;
  readonly mimeType = '';
  state: RecordingState = 'inactive';
  stops = 0;
  ondataavailable: ((event: BlobEvent) => void) | null = null;
  onstop: ((event: Event) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  constructor() { ManualRecorder.instances.push(this); }
  start(): void { this.state = 'recording'; }
  stop(): void { this.stops += 1; this.state = 'inactive'; }
  finish(): void {
    this.ondataavailable?.({ data: new Blob(['voice']) } as BlobEvent);
    this.onstop?.(new Event('stop'));
  }
}

/** Reports the failure of a stop request and then throws from it. */
class FailingStopRecorder extends ManualRecorder {
  override stop(): void {
    this.onerror?.(Object.assign(new Event('error'), { error: new DOMException('device lost', 'NotReadableError') }));
    throw new DOMException('recorder unavailable', 'InvalidStateError');
  }
}

describe('lr-push-to-talk capture edges', () => {
  const runtime = window as unknown as { MediaRecorder: unknown };
  let restore: () => void;
  let permissions = 0;
  let stoppedTracks = 0;

  beforeEach(() => {
    permissions = 0;
    stoppedTracks = 0;
    ManualRecorder.instances = [];
    restore = stubMicrophone(async () => {
      permissions += 1;
      return { getTracks: () => [{ stop: () => { stoppedTracks += 1; } }] };
    }, ManualRecorder);
  });
  afterEach(() => restore());

  const trigger = (el: LyraPushToTalk): HTMLButtonElement => el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="trigger"]')!;
  const key = (el: LyraPushToTalk, type: 'keydown' | 'keyup', name: string): KeyboardEvent => {
    const event = new KeyboardEvent(type, { key: name, bubbles: true, composed: true, cancelable: true });
    trigger(el).dispatchEvent(event);
    return event;
  };
  const pointer = (target: EventTarget, type: string, pointerId: number): void => {
    target.dispatchEvent(new PointerEvent(type, { pointerId, button: 0, bubbles: true, composed: true, cancelable: true }));
  };
  function record(el: LyraPushToTalk): string[] {
    const events: string[] = [];
    for (const type of ['lr-record-start', 'lr-record-stop', 'lr-record-cancel', 'lr-record-error']) {
      el.addEventListener(type, () => { events.push(type); });
    }
    return events;
  }
  const mount = (): Promise<LyraPushToTalk> => fixture<LyraPushToTalk>(html`<lr-push-to-talk></lr-push-to-talk>`);

  it('starts nothing once the browser withdraws recording support', async () => {
    const el = await mount();
    const events = record(el);
    runtime.MediaRecorder = undefined;
    pointer(trigger(el), 'pointerdown', 1);
    pointer(trigger(el), 'pointerup', 1);
    key(el, 'keydown', 'Enter');
    key(el, 'keyup', 'Enter');
    el.click();
    expect(await el.start()).to.equal(false);
    expect([permissions, el.state, events.length]).to.deep.equal([0, 'idle', 0]);
  });

  it('leaves unrelated keys to the page and opens one take for a second activation during a hold', async () => {
    const el = await mount();
    expect(key(el, 'keydown', 'a').defaultPrevented).to.equal(false);
    expect(key(el, 'keyup', 'a').defaultPrevented).to.equal(false);
    key(el, 'keydown', 'Enter');
    await waitUntil(() => el.state === 'recording');
    key(el, 'keydown', ' ');
    expect(key(el, 'keyup', 'a').defaultPrevented).to.equal(false);
    expect([permissions, el.state]).to.deep.equal([1, 'recording']);
    key(el, 'keyup', 'Enter');
    ManualRecorder.instances[0]!.finish();
    expect(el.state).to.equal('idle');
  });

  it('forgets a press queued behind a finishing take when it is released first', async () => {
    const el = await mount();
    const events = record(el);
    pointer(trigger(el), 'pointerdown', 1);
    await waitUntil(() => el.state === 'recording');
    pointer(trigger(el), 'pointerup', 1);
    pointer(trigger(el), 'pointerdown', 2);
    pointer(trigger(el), 'pointerup', 2);
    ManualRecorder.instances[0]!.finish();
    await el.updateComplete;
    expect(events).to.deep.equal(['lr-record-start', 'lr-record-stop']);
    expect([permissions, el.state, stoppedTracks]).to.deep.equal([1, 'idle', 1]);
  });

  it('does not stop a recorder that already ended and labels its untyped recording as WebM', async () => {
    const el = await mount();
    expect(await el.start()).to.equal(true);
    const [active] = ManualRecorder.instances;
    active!.state = 'inactive';
    el.stop();
    expect(active!.stops).to.equal(0);
    const stopped = oneEvent(el, 'lr-record-stop');
    active!.finish();
    const { blob } = (await stopped).detail;
    expect([blob.type, blob.size, stoppedTracks]).to.deep.equal(['audio/webm', 5, 1]);
  });

  it('reports one error when a failing recorder also throws from the stop request', async () => {
    runtime.MediaRecorder = FailingStopRecorder;
    const el = await mount();
    const events = record(el);
    await el.start();
    el.stop();
    expect(events).to.deep.equal(['lr-record-start', 'lr-record-error']);
    expect([el.state, stoppedTracks]).to.deep.equal(['error', 1]);
  });

  it('shares the pending permission request with a start() made while it is being announced', async () => {
    const el = await mount();
    let nested: Promise<boolean> | undefined;
    el.addEventListener('lr-record-state-change', () => { nested = el.start(); }, { once: true });
    expect(await el.start()).to.equal(true);
    expect(await nested).to.equal(false);
    expect([permissions, ManualRecorder.instances.length, el.state]).to.deep.equal([1, 1, 'recording']);
  });

  for (const [name, retire] of [
    ['stopped', (el: LyraPushToTalk) => el.stop()],
    ['removed', (el: LyraPushToTalk) => el.remove()],
  ] as const) {
    it(`arms no duration limit for a take ${name} by its own lr-record-start listener`, async () => {
      const el = await mount();
      el.maxDurationMs = 1;
      el.addEventListener('lr-record-start', () => retire(el), { once: true });
      expect(await el.start()).to.equal(true);
      const [active] = ManualRecorder.instances;
      expect(active!.stops).to.equal(1);
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(active!.stops).to.equal(1);
      active!.finish();
      expect([el.state, stoppedTracks]).to.deep.equal(['idle', 1]);
    });
  }

  for (const [name, end, expected] of [
    ['cancel()', el => el.cancel(), []],
    ['stop() and then cancel()', el => { el.stop(); el.cancel(); }, []],
    ['disabling', el => { el.disabled = true; }, []],
    ['stop() and then disabling', el => { el.stop(); el.disabled = true; }, []],
    ['removal', el => el.remove(), []],
    ['a normal stop()', el => el.stop(), ['lr-record-chunk', 'lr-record-stop']],
  ] as [string, (el: LyraPushToTalk) => void, string[]][]) {
    it(`gives out ${expected.length ? 'the last audio' : 'no more audio'} after ${name}`, async () => {
      const el = await fixture<LyraPushToTalk>(html`<lr-push-to-talk timeslice-ms="250"></lr-push-to-talk>`);
      const events: string[] = [];
      for (const type of ['lr-record-chunk', 'lr-record-stop'] as const) el.addEventListener(type, () => events.push(type));
      expect(await el.start()).to.equal(true);
      const [recorder] = ManualRecorder.instances;
      end(el);
      if (!expected.length) recorder!.ondataavailable!({ data: new Blob(['voice']) } as BlobEvent);
      await el.updateComplete;
      recorder!.finish();
      expect(events).to.deep.equal(expected);
      expect(stoppedTracks).to.equal(1);
    });
  }
});
