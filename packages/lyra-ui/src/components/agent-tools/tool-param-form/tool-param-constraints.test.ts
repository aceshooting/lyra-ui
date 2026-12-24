import { expect } from '@open-wc/testing';
import { toolParamChoices, toolParamConstraintFailure, validToolParamConstraints } from './tool-param-constraints.js';
import type { ToolParamFormProperty } from './tool-param-types.js';

describe('tool param schema memoization', () => {
  const property = { type: 'string', enum: ['a', 'b'], enumNames: ['A', 'B'] } as unknown as ToolParamFormProperty;

  it('derives a field\'s choices once and hands out the same frozen list', () => {
    const first = toolParamChoices(property);
    expect(first === toolParamChoices(property)).to.equal(true);
    expect(Object.isFrozen(first)).to.equal(true);
    expect(first!.map((choice) => choice.label)).to.deep.equal(['A', 'B']);
  });

  it('returns the same validity verdict for a field on every call', () => {
    const bad = { type: 'string', minLength: 5, maxLength: 2 } as unknown as ToolParamFormProperty;
    expect(validToolParamConstraints(property)).to.equal(true);
    expect(validToolParamConstraints(property)).to.equal(true);
    expect(validToolParamConstraints(bad)).to.equal(false);
    expect(validToolParamConstraints(bad)).to.equal(false);
  });

  it('keeps no choices for a field without any', () => {
    const plain = { type: 'string' } as unknown as ToolParamFormProperty;
    expect(toolParamChoices(plain)).to.equal(undefined);
    expect(toolParamChoices(plain)).to.equal(undefined);
  });

  it('validates date-time timezone offsets, rejects non-string enum constraints, and ignores non-array enumNames', () => {
    const dt: ToolParamFormProperty = { type: 'string', format: 'date-time' };
    expect(toolParamConstraintFailure(dt, '2026-01-02T03:04:05Z')).to.equal(undefined);
    expect(toolParamConstraintFailure(dt, '2026-01-02T03:04:05+23:59')).to.equal(undefined);
    expect(toolParamConstraintFailure(dt, '2026-01-02T03:04:05+24:00')).to.equal('format');
    expect(toolParamConstraintFailure(dt, '2026-01-02T03:04:05-12:60')).to.equal('format');

    const numericEnum = { type: 'number', enum: ['1', '2'] } as unknown as ToolParamFormProperty;
    expect(validToolParamConstraints(numericEnum)).to.equal(false);

    const badEnumNames = { type: 'string', enum: ['a', 'b'], enumNames: 'AB' } as unknown as ToolParamFormProperty;
    expect(toolParamChoices(badEnumNames)!.map((choice) => choice.label)).to.deep.equal(['a', 'b']);
  });

  it('rejects an empty string enum array while accepting a non-empty one', () => {
    const emptyEnum: ToolParamFormProperty = { type: 'string', enum: [] };
    const singleEnum: ToolParamFormProperty = { type: 'string', enum: ['a'] };
    expect(validToolParamConstraints(emptyEnum)).to.equal(false);
    expect(validToolParamConstraints(singleEnum)).to.equal(true);
  });

  it('rejects overlong patterns, and still validates a pattern evicted from the compiled cache', () => {
    const pattern = (source: string) => validToolParamConstraints({ type: 'string', pattern: source });
    expect(pattern('a'.repeat(513))).to.equal(false);
    for (let index = 0; index < 260; index += 1) expect(pattern(`^evict-${index}$`)).to.equal(true);
    expect(toolParamConstraintFailure({ type: 'string', pattern: '^evict-0$' }, 'other')).to.not.equal(undefined);
    expect(toolParamConstraintFailure({ type: 'string', pattern: '^evict-0$' }, 'evict-0')).to.equal(undefined);
  });

  it('rejects malformed object shapes, misplaced object keywords and duplicate choices', () => {
    const verdict = (field: unknown) => validToolParamConstraints(field as ToolParamFormProperty);
    expect([
      verdict({}),
      verdict({ type: 'string', properties: {} }),
      verdict({ type: 'string', required: [] }),
      verdict({ type: 'object' }),
      verdict({ type: 'object', properties: {}, required: 'a' }),
      verdict({ type: 'object', properties: {}, required: [1] }),
      verdict({ type: 'array', items: { type: 'string', enum: ['a', 'a'] } }),
    ]).to.deep.equal([false, false, false, false, false, false, false]);
    expect(verdict({ type: 'object', properties: {}, required: ['a'] })).to.equal(true);
    expect(verdict({ type: 'array', items: { type: 'string', enum: ['a', 'b'] } })).to.equal(true);
  });
});
