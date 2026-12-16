import { expect } from '@open-wc/testing';
import { isResourceLimitError } from '../../../internal/resource-loader.js';
import { MAX_DECODE_SECONDS, channelPeaks, decodeAudioPeaks } from './audio-waveform-decode.js';

type View = Parameters<typeof decodeAudioPeaks>[0];
const decoder = (duration: number) => class {
  decodeAudioData(): Promise<unknown> {
    return Promise.resolve({ duration, length: 4, numberOfChannels: 1, getChannelData: () => Float32Array.of(0, 0.5, -1, 0.25) });
  }
};
const viewWith = (members: Record<string, unknown>): View => new Proxy(window, {
  get: (target, key) => {
    if (key === 'OfflineAudioContext' || key === 'webkitOfflineAudioContext') return members[key as string];
    const value = Reflect.get(target, key, target) as unknown;
    return typeof value === 'function' ? value.bind(target) as unknown : value;
  },
}) as unknown as View;
const decode = (view: View): Promise<unknown> => decodeAudioPeaks(view, new ArrayBuffer(0), () => true, 2).then(({ peaks }) => peaks);
const failure = (work: Promise<unknown>): Promise<unknown> => work.then(() => undefined, (error: unknown) => error);

it('decodes through the standard or the prefixed context and reports a missing one', async () => {
  for (const name of ['OfflineAudioContext', 'webkitOfflineAudioContext']) {
    expect(await decode(viewWith({ [name]: decoder(1) }))).to.deep.equal([0.5, 1]);
  }
  expect((await failure(decode(viewWith({}))) as Error).message).to.equal('Audio decoding is not supported.');
});

it('refuses decoded audio longer than the limit or without a finite duration', async () => {
  for (const duration of [MAX_DECODE_SECONDS + 1, Infinity]) {
    expect(isResourceLimitError(await failure(decode(viewWith({ OfflineAudioContext: decoder(duration) }))))).to.equal(true);
  }
  expect(await decode(viewWith({ OfflineAudioContext: decoder(MAX_DECODE_SECONDS) }))).to.deep.equal([0.5, 1]);
});

it('returns no peaks when no bars are requested', () => {
  expect(channelPeaks([[0.5, 1]], 0)).to.deep.equal([]);
  expect(channelPeaks([[0.5, 1]], 2)).to.deep.equal([0.5, 1]);
});
