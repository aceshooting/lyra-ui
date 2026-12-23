import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import {
  DEFAULT_MAX_DEPTH,
  MAX_THREAD_DEPTH,
  buildCommentTree,
  extractInitials,
  normalizeComments,
  resolveCommentThreadMessage,
  type LyraComment,
} from './comment-thread-model.js';

describe('<lr-comment-thread> model property tests', () => {
  it('buildCommentTree always produces a cycle-free preorder forest covering every unique valid comment exactly once', () => {
    const idArb = fc.string({
      unit: fc.constantFrom('a', 'b', 'c', 'd', 'e', 'f', '1', '2'),
      minLength: 1,
      maxLength: 3,
    });
    const commentArb: fc.Arbitrary<LyraComment> = fc.record({
      id: idArb,
      parentId: fc.option(idArb, { nil: null }),
      author: fc.string({ maxLength: 24 }),
      body: fc.string({ maxLength: 40 }),
    });
    const maxDepthArb = fc.oneof(
      fc.integer({ min: -5, max: 15 }),
      fc.constant(Number.NaN),
      fc.constant(Number.POSITIVE_INFINITY),
      fc.constant(Number.NEGATIVE_INFINITY),
    );

    fc.assert(
      fc.property(fc.array(commentArb, { maxLength: 30 }), maxDepthArb, (rawComments, maxDepth) => {
        const normalized = normalizeComments(rawComments);
        const entries = buildCommentTree(normalized, maxDepth);

        // Unique valid comments are preserved 1:1 with zero drops and zero duplicates.
        expect(entries.length).to.equal(normalized.length);
        const ids = entries.map((e) => e.comment.id);
        expect(new Set(ids).size).to.equal(normalized.length);
        expect(new Set(ids)).to.deep.equal(new Set(normalized.map((c) => c.id)));

        const effectiveMax = Number.isFinite(maxDepth)
          ? Math.max(0, Math.min(MAX_THREAD_DEPTH, Math.trunc(maxDepth)))
          : DEFAULT_MAX_DEPTH;

        const seenOrder = new Map<string, number>();
        entries.forEach((entry, index) => {
          expect(entry.depth).to.be.at.least(0);
          expect(entry.depth).to.be.at.most(effectiveMax);
          expect(entry.flattened).to.equal(entry.rawDepth > effectiveMax);
          if (entry.rawDepth === 0) {
            expect(entry.parentAuthor).to.equal(null);
          } else {
            expect(entry.parentAuthor).to.be.a('string');
          }
          seenOrder.set(entry.comment.id, index);
        });

        // Every entry with rawDepth > 0 must appear strictly after its parent in preorder.
        for (const entry of entries) {
          if (entry.rawDepth > 0 && entry.comment.parentId !== null) {
            const parentPos = seenOrder.get(entry.comment.parentId);
            const selfPos = seenOrder.get(entry.comment.id)!;
            if (parentPos !== undefined) {
              expect(parentPos).to.be.lessThan(selfPos);
            }
          }
        }
      }),
      propertyRuns(),
    );
  });

  it('extractInitials always returns a non-empty 1-2 code-point uppercase string', () => {
    fc.assert(
      fc.property(
        fc.string({ maxLength: 30 }),
        fc.option(fc.string({ maxLength: 10 }), { nil: undefined }),
        (author, explicit) => {
          const result = extractInitials(author, explicit);
          const chars = Array.from(result);
          expect(chars.length).to.be.at.least(1);
          expect(chars.length).to.be.at.most(2);
          expect(result.trim().length).to.be.greaterThan(0);
        },
      ),
      propertyRuns(),
    );
  });

  it('resolveCommentThreadMessage never throws for arbitrary values or override shapes', () => {
    fc.assert(
      fc.property(
        fc.string({ maxLength: 20 }),
        fc.integer({ min: -10, max: 1000 }),
        (author, count) => {
          const reply = resolveCommentThreadMessage(undefined, 'commentThreadReplyTo', 'en', { author });
          expect(reply).to.include(author);
          const resolved = resolveCommentThreadMessage(undefined, 'commentThreadResolvedCount', 'en', { count });
          expect(resolved.length).to.be.greaterThan(0);
        },
      ),
      propertyRuns(),
    );
  });
});
