// The generated framework prop types are a union of an object type with many string literals:
// `{'begin-at-zero'?: ...; ...} | 'area' | 'beginAtZero' | ...`. Adding one component property
// widens BOTH halves at once -- the object gains an optional attribute key and the union gains a
// literal. `isTypeWidening` required every old atom to survive verbatim, so the mutated object atom
// looked like a removal and the whole type read as breaking. That single gap accounted for the 39
// `:type` majors and the 39 `:contract` majors in the 10.0.1 -> 11.0.0 diff.
export function typeSnapshot(value) {
  return {
    packageName: '@aceshooting/lyra-ui',
    version: '1.0.0',
    entries: {
      'named-export:Sample:type': {
        surface: 'named-export',
        semantic: 'type',
        value,
        label: 'named-export:Sample',
      },
    },
    contracts: {},
    dependencies: {},
  };
}

// Fingerprint granularity redesign. The edge digest embeds each endpoint's CONTRACT hash, so adding
// a member to any reachable declaration rewrites the fingerprint while leaving the edge COUNT
// unchanged -- which the count comparison could only call `major`. That was the whole remaining
// false-positive class: 24 of 24 majors on an additive change. The snapshot now also retains a
// per-declaration `reachable` map (identity -> contract id), interned exactly like the digest, so a
// changed fingerprint can be explained declaration by declaration and each one classified on its
// own merits through `declarationContractBump`.
export function reachableSnapshot(digest, definition, contracts) {
  return {
    packageName: '@aceshooting/lyra-ui',
    version: '1.0.0',
    entries: {
      'named-export:LyraSample:dependencies': {
        surface: 'named-export',
        semantic: 'dependency-contract-ref',
        value: digest,
        label: 'named-export:LyraSample reachable declaration contract',
      },
    },
    contracts,
    dependencies: { [digest]: definition },
  };
}

export const memberEntry = (value) => ({ surface: 'named-export', semantic: 'type', value, label: 'm' });
