import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-change-review.js';
import type { ChangeReviewFile, LyraChangeReview } from './change-review.class.js';
import { recordScaleMeasurement } from '../../../../test/scale-budgets.js';

it('mounts at most 200 files and 200 hunks from 1,000 single-hunk files', async () => {
  const files: ChangeReviewFile[] = Array.from({ length: 1000 }, (_, index) => ({
    id: `file-${index}`, path: `src/file-${index}.ts`, hunks: [{ id: 'hunk', before: 'a', after: 'b' }],
  }));
  const el = await fixture<LyraChangeReview>(html`<lr-change-review .files=${files}></lr-change-review>`);
  const mountedFiles = el.shadowRoot!.querySelectorAll('[part="file"]').length;
  const mountedHunks = el.shadowRoot!.querySelectorAll('[part="hunk"]').length;
  expect(mountedFiles).to.equal(200);
  expect(mountedHunks).to.equal(200);
  recordScaleMeasurement('lr-change-review', 'n=1000 files', { mountedFiles, mountedHunks });
});
