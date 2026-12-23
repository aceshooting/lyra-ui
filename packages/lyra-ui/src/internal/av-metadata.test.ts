import { expect } from '@open-wc/testing';
import {
  EMPTY_LYRA_AV_CUES,
  EMPTY_LYRA_AV_TRACKS,
  hasSearchableLyraAvCues,
  snapshotLyraAvCues,
  snapshotLyraAvTracks,
} from './av-metadata.js';

describe('av-metadata snapshots', () => {
  it('separates owned cue and track snapshots so cross-assignment cannot bypass validation', () => {
    const cues = snapshotLyraAvCues([{ cueId: 'c1', start: 0, end: 2, text: 'Hello', speaker: 'Host' }]);
    const tracks = snapshotLyraAvTracks([{
      src: '/captions.vtt',
      kind: 'captions',
      srclang: 'en',
      label: 'English',
      default: true,
    }]);

    // Same-kind snapshots reuse identity.
    expect(snapshotLyraAvCues(cues) === cues).to.equal(true);
    expect(snapshotLyraAvTracks(tracks) === tracks).to.equal(true);
    expect(snapshotLyraAvCues(EMPTY_LYRA_AV_CUES) === EMPTY_LYRA_AV_CUES).to.equal(true);
    expect(snapshotLyraAvTracks(EMPTY_LYRA_AV_TRACKS) === EMPTY_LYRA_AV_TRACKS).to.equal(true);

    // Cross-assigning must revalidate instead of admitting wrong-shape entries.
    const tracksAsCues = snapshotLyraAvCues(tracks);
    expect(tracksAsCues).to.deep.equal([]);
    expect(tracksAsCues === (tracks as unknown)).to.equal(false);
    expect(hasSearchableLyraAvCues(tracksAsCues)).to.equal(false);

    const cuesAsTracks = snapshotLyraAvTracks(cues);
    expect(cuesAsTracks).to.deep.equal([]);
    expect(cuesAsTracks === (cues as unknown)).to.equal(false);

    // Even empty singletons stay segregated by kind.
    expect(snapshotLyraAvCues(EMPTY_LYRA_AV_TRACKS) === (EMPTY_LYRA_AV_TRACKS as unknown)).to.equal(false);
    expect(snapshotLyraAvTracks(EMPTY_LYRA_AV_CUES) === (EMPTY_LYRA_AV_CUES as unknown)).to.equal(false);
  });

  it('does not record cueId in seenIds when a later field getter throws on a hostile cue', () => {
    const hostileStart = {
      cueId: 'dup-1',
      text: 'Corrupt',
      get start(): number {
        throw new Error('start unavailable');
      },
    };
    const hostileEnd = {
      cueId: 'dup-2',
      text: 'Corrupt',
      start: 1,
      get end(): number {
        throw new Error('end unavailable');
      },
    };
    const hostileSpeaker = {
      cueId: 'dup-3',
      text: 'Corrupt',
      start: 2,
      end: 4,
      get speaker(): string {
        throw new Error('speaker unavailable');
      },
    };
    const valid1 = { cueId: 'dup-1', start: 0, text: 'Recovered 1' };
    const valid2 = { cueId: 'dup-2', start: 1, text: 'Recovered 2' };
    const valid3 = { cueId: 'dup-3', start: 2, text: 'Recovered 3', speaker: 'A' };
    const duplicate = { cueId: 'dup-1', start: 9, text: 'Later duplicate' };

    const cues = snapshotLyraAvCues([hostileStart, valid1, hostileEnd, valid2, hostileSpeaker, valid3, duplicate]);
    expect(cues).to.deep.equal([
      { cueId: 'dup-1', start: 0, text: 'Recovered 1' },
      { cueId: 'dup-2', start: 1, text: 'Recovered 2' },
      { cueId: 'dup-3', start: 2, text: 'Recovered 3', speaker: 'A' },
    ]);
    expect(cues.every((cue) => Object.isFrozen(cue))).to.equal(true);
  });
});

it('finds searchable text in a speaker name alone', () => {
  const cue = { cueId: 'c', start: 0, end: 1, text: ' ' };
  expect([hasSearchableLyraAvCues([cue]), hasSearchableLyraAvCues([{ ...cue, speaker: 'Ada' }])]).to.deep.equal([false, true]);
});
