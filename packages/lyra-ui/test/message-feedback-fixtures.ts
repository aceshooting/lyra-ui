import { expect } from "@open-wc/testing";

export const reasons = [
  { id: "wrong", label: "Factually wrong" },
  { id: "unhelpful", label: "Not helpful" },
];

export function expectFeedbackSubmission(
  detail: {
    readonly rating: unknown;
    readonly reasonIds: readonly string[];
    readonly comment: unknown;
    readonly submissionId: unknown;
  },
  expected: {
    readonly rating: unknown;
    readonly reasonIds: readonly string[];
    readonly comment: unknown;
  }
): void {
  expect(detail.rating).to.equal(expected.rating);
  expect(detail.reasonIds).to.deep.equal(expected.reasonIds);
  expect(detail.comment).to.equal(expected.comment);
  expect(typeof detail.submissionId).to.equal('string');
  expect((detail.submissionId as string).trim().length).to.be.greaterThan(0);
}
