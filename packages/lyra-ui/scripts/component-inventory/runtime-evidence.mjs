import { UNSPECIFIED_PUBLIC_DOCUMENTATION, exactObjectKeys, sameJson } from './schema.mjs';

const UPSTREAM_RUNTIME_PACKAGES = Object.freeze({
  webawesome: '@awesome.me/webawesome',
  shoelace: '@shoelace-style/shoelace',
});

function runtimeEvidenceInvariant(condition, message) {
  if (!condition) throw new Error(message);
}

/**
 * Applies behavior observed from an exact reviewed upstream package only where its published
 * manifest is silent. Evidence is deliberately artifact-bound and path-enumerated: a package
 * update, a newly documented event contract, or a partial observation invalidates the record
 * instead of letting an old runtime assumption survive regeneration.
 */
export function applyRuntimeEventCancelabilityEvidence(
  components,
  evidence,
  { ecosystem, version } = {},
) {
  runtimeEvidenceInvariant(Array.isArray(components), 'runtime cancelability evidence needs normalized components');
  const augmented = structuredClone(components);
  if (evidence === undefined || evidence === null) return augmented;

  runtimeEvidenceInvariant(
    exactObjectKeys(evidence, ['source', 'coverage', 'events']),
    `${String(ecosystem)}: malformed runtime cancelability evidence envelope`,
  );
  runtimeEvidenceInvariant(
    exactObjectKeys(evidence.source, ['package', 'version', 'tarballIntegrity']),
    `${String(ecosystem)}: malformed runtime cancelability evidence source`,
  );
  const expectedPackage = UPSTREAM_RUNTIME_PACKAGES[ecosystem];
  runtimeEvidenceInvariant(
    typeof expectedPackage === 'string' && evidence.source.package === expectedPackage,
    `${String(ecosystem)}: runtime evidence package ${String(evidence.source.package)} does not match ${String(expectedPackage)}`,
  );
  runtimeEvidenceInvariant(
    evidence.source.version === version,
    `${String(ecosystem)}: runtime evidence version ${String(evidence.source.version)} does not match pin ${String(version)}`,
  );
  runtimeEvidenceInvariant(
    typeof evidence.source.tarballIntegrity === 'string' && evidence.source.tarballIntegrity.startsWith('sha512-'),
    `${String(ecosystem)}: runtime evidence needs a SHA-512 package integrity`,
  );
  runtimeEvidenceInvariant(
    evidence.coverage === 'all-public-transition-paths',
    `${String(ecosystem)}: runtime cancelability evidence must cover all public transition paths`,
  );
  runtimeEvidenceInvariant(
    Array.isArray(evidence.events) && evidence.events.length > 0,
    `${String(ecosystem)}: runtime cancelability evidence needs events`,
  );

  const byTag = new Map(augmented.map((component) => [component.tag, component]));
  const seen = new Set();
  for (const observation of evidence.events) {
    runtimeEvidenceInvariant(
      exactObjectKeys(observation, ['tag', 'event', 'cancelable', 'paths']),
      `${String(observation?.tag)}#${String(observation?.event)}: malformed runtime cancelability evidence`,
    );
    const key = `${observation.tag}#${observation.event}`;
    runtimeEvidenceInvariant(!seen.has(key), `duplicate runtime cancelability evidence ${key}`);
    seen.add(key);
    runtimeEvidenceInvariant(
      ['always', 'never', 'conditional'].includes(observation.cancelable),
      `${key}: runtime cancelability evidence has an invalid result`,
    );
    runtimeEvidenceInvariant(
      Array.isArray(observation.paths) &&
        observation.paths.length > 0 &&
        observation.paths.every((path) => typeof path === 'string' && Boolean(path.trim())) &&
        new Set(observation.paths).size === observation.paths.length,
      `${key}: runtime cancelability evidence needs reviewed public paths`,
    );

    const component = byTag.get(observation.tag);
    const event = component?.surface?.events?.find((entry) => entry.name === observation.event);
    runtimeEvidenceInvariant(event, `${key}: runtime cancelability evidence targets an unknown event`);
    runtimeEvidenceInvariant(
      event.cancelable === UNSPECIFIED_PUBLIC_DOCUMENTATION && !event.cancelabilityEvidence,
      `${key}: pinned runtime evidence is stale because the manifest now documents cancelability`,
    );
    event.cancelable = observation.cancelable;
    event.cancelabilityEvidence = 'pinned-runtime';
  }
  return augmented;
}

const METHOD_EDGE_MEASUREMENT_BASES = new Set([
  'ambient-page-viewport',
]);

const METHOD_EDGE_PARITY_EVIDENCE = Object.freeze({
  upstream: 'pinned-package-black-box',
  target: 'lyra-authored-contract-and-automated-tests',
});

const METHOD_EDGE_DIVERGENCE_FLAG =
  'method-edge-return-sentinel-divergence';

export function validMethodEdgeOutcome(outcome) {
  if (!outcome || typeof outcome !== 'object' || Array.isArray(outcome)) {
    return false;
  }
  if (outcome.kind === 'sentinel') {
    return (
      exactObjectKeys(outcome, ['kind', 'value']) &&
      (outcome.value === null ||
        typeof outcome.value === 'string' ||
        typeof outcome.value === 'boolean' ||
        (typeof outcome.value === 'number' && Number.isFinite(outcome.value)))
    );
  }
  return (
    outcome.kind === 'measurement' &&
    exactObjectKeys(outcome, ['kind', 'basis']) &&
    METHOD_EDGE_MEASUREMENT_BASES.has(outcome.basis)
  );
}

/**
 * Attaches exact-package black-box method-edge observations where the published manifest exposes
 * the callable shape but omits its return contract. Cases stay symbolic and declarative: they
 * record only public inputs and outcomes, never upstream implementation details. A documented
 * return, changed package pin, duplicate case, or renamed method invalidates the evidence.
 */
export function applyRuntimeMethodEdgeSemanticsEvidence(
  components,
  evidence,
  { ecosystem, version } = {},
) {
  runtimeEvidenceInvariant(
    Array.isArray(components),
    'runtime method-edge evidence needs normalized components',
  );
  const augmented = structuredClone(components);
  if (evidence === undefined || evidence === null) return augmented;

  runtimeEvidenceInvariant(
    exactObjectKeys(evidence, ['source', 'methods']),
    `${String(ecosystem)}: malformed runtime method-edge evidence envelope`,
  );
  runtimeEvidenceInvariant(
    exactObjectKeys(evidence.source, ['package', 'version', 'tarballIntegrity']),
    `${String(ecosystem)}: malformed runtime method-edge evidence source`,
  );
  const expectedPackage = UPSTREAM_RUNTIME_PACKAGES[ecosystem];
  runtimeEvidenceInvariant(
    typeof expectedPackage === 'string' &&
      evidence.source.package === expectedPackage,
    `${String(ecosystem)}: runtime method-edge evidence package ${String(
      evidence.source.package,
    )} does not match ${String(expectedPackage)}`,
  );
  runtimeEvidenceInvariant(
    evidence.source.version === version,
    `${String(ecosystem)}: runtime method-edge evidence version ${String(
      evidence.source.version,
    )} does not match pin ${String(version)}`,
  );
  runtimeEvidenceInvariant(
    typeof evidence.source.tarballIntegrity === 'string' &&
      evidence.source.tarballIntegrity.startsWith('sha512-'),
    `${String(ecosystem)}: runtime method-edge evidence needs a SHA-512 package integrity`,
  );
  runtimeEvidenceInvariant(
    Array.isArray(evidence.methods) && evidence.methods.length > 0,
    `${String(ecosystem)}: runtime method-edge evidence needs methods`,
  );

  const byTag = new Map(
    augmented.map((component) => [component.tag, component]),
  );
  const seenMethods = new Set();
  for (const observation of evidence.methods) {
    runtimeEvidenceInvariant(
      exactObjectKeys(observation, ['tag', 'method', 'cases']),
      `${String(observation?.tag)}#${String(
        observation?.method,
      )}: malformed runtime method-edge evidence`,
    );
    const key = `${observation.tag}#${observation.method}`;
    runtimeEvidenceInvariant(
      !seenMethods.has(key),
      `duplicate runtime method-edge evidence ${key}`,
    );
    seenMethods.add(key);

    const component = byTag.get(observation.tag);
    const method = component?.surface?.methods?.find(
      (entry) => entry.name === observation.method,
    );
    runtimeEvidenceInvariant(
      method,
      `${key}: runtime method-edge evidence targets an unknown method`,
    );
    runtimeEvidenceInvariant(
      (method.overloads ?? []).length > 0 &&
        (method.overloads ?? []).every(
          (overload) =>
            overload.returnType === UNSPECIFIED_PUBLIC_DOCUMENTATION,
        ) &&
        !method.edgeSemantics,
      `${key}: pinned method-edge evidence is stale because the manifest now documents its return`,
    );

    const caseNames = new Set();
    runtimeEvidenceInvariant(
      Array.isArray(observation.cases) &&
        observation.cases.length > 0 &&
        observation.cases.every((entry) => {
          if (
            !exactObjectKeys(entry, ['case', 'arguments', 'outcome']) ||
            typeof entry.case !== 'string' ||
            !entry.case.trim() ||
            caseNames.has(entry.case) ||
            !Array.isArray(entry.arguments) ||
            !entry.arguments.every(
              (argument) =>
                typeof argument === 'string' && Boolean(argument.trim()),
            ) ||
            !(method.overloads ?? []).some(
              (overload) =>
                (overload.parameters ?? []).length === entry.arguments.length,
            ) ||
            !validMethodEdgeOutcome(entry.outcome)
          ) {
            return false;
          }
          caseNames.add(entry.case);
          return true;
        }),
      `${key}: runtime method-edge evidence must cover unique named cases`,
    );
    method.edgeSemantics = {
      evidence: 'pinned-runtime',
      cases: structuredClone(observation.cases),
    };
  }
  return augmented;
}

/** Validates the migration-facing adjudication of artifact-bound method-edge observations. The
 * compact runtime contract no longer carries analyzer surfaces, so callers can omit `upstream`
 * and `target` to retain the schema/classification checks while the authored inventory performs
 * the additional evidence-to-surface comparison. */
export function validateMethodEdgeParity(
  mapping,
  { upstream, target } = {},
) {
  const findings = [];
  const label = mapping?.upstreamTag ?? '<unknown>';
  const methods = mapping?.parity?.methodEdges;
  const observed = (upstream?.methods ?? []).filter(
    (method) => method.edgeSemantics,
  );
  const observedByName = new Map(
    observed.map((method) => [method.name, method]),
  );
  const behaviorFlags = mapping?.parity?.behaviorReviewFlags;
  const hasDivergenceFlag =
    Array.isArray(behaviorFlags) &&
    behaviorFlags.includes(METHOD_EDGE_DIVERGENCE_FLAG);

  if (methods === undefined) {
    if (observed.length > 0) {
      findings.push(`${label}: missing method-edge parity review`);
    }
    if (hasDivergenceFlag) {
      findings.push(`${label}: stale method-edge divergence behavior flag`);
    }
    return findings;
  }
  if (!Array.isArray(methods) || methods.length === 0) {
    findings.push(`${label}: parity.methodEdges must be a non-empty array`);
    if (hasDivergenceFlag) {
      findings.push(`${label}: stale method-edge divergence behavior flag`);
    }
    return findings;
  }

  const seenMethods = new Set();
  let hasDifferentCase = false;
  for (const method of methods) {
    const validMethod =
      exactObjectKeys(method, [
        'method',
        'evidence',
        'cases',
        'rationale',
      ]) &&
      typeof method.method === 'string' &&
      Boolean(method.method.trim()) &&
      exactObjectKeys(method.evidence, ['upstream', 'target']) &&
      method.evidence.upstream === METHOD_EDGE_PARITY_EVIDENCE.upstream &&
      method.evidence.target === METHOD_EDGE_PARITY_EVIDENCE.target &&
      Array.isArray(method.cases) &&
      method.cases.length > 0 &&
      typeof method.rationale === 'string' &&
      Boolean(method.rationale.trim());
    if (!validMethod) {
      findings.push(`${label}: malformed method-edge parity review`);
      continue;
    }
    if (seenMethods.has(method.method)) {
      findings.push(
        `${label}: duplicate method-edge parity review ${method.method}`,
      );
    }
    seenMethods.add(method.method);

    const observedMethod = observedByName.get(method.method);
    if (upstream !== undefined && !observedMethod) {
      findings.push(
        `${label}#${method.method}: stale method-edge parity review`,
      );
    }
    if (
      target !== undefined &&
      !(target.methods ?? []).some((entry) => entry.name === method.method)
    ) {
      findings.push(
        `${label}#${method.method}: dangling method-edge parity target`,
      );
    }

    const observedCases = new Map(
      (observedMethod?.edgeSemantics?.cases ?? []).map((entry) => [
        entry.case,
        entry,
      ]),
    );
    const seenCases = new Set();
    for (const edgeCase of method.cases) {
      const validCase =
        exactObjectKeys(edgeCase, [
          'case',
          'arguments',
          'upstream',
          'target',
          'status',
        ]) &&
        typeof edgeCase.case === 'string' &&
        Boolean(edgeCase.case.trim()) &&
        Array.isArray(edgeCase.arguments) &&
        edgeCase.arguments.every(
          (argument) =>
            typeof argument === 'string' && Boolean(argument.trim()),
        ) &&
        validMethodEdgeOutcome(edgeCase.upstream) &&
        validMethodEdgeOutcome(edgeCase.target) &&
        (edgeCase.status === 'equivalent' ||
          edgeCase.status === 'different');
      if (!validCase) {
        findings.push(
          `${label}#${method.method}: malformed method-edge parity case`,
        );
        continue;
      }
      if (seenCases.has(edgeCase.case)) {
        findings.push(
          `${label}#${method.method}: duplicate method-edge parity case ${edgeCase.case}`,
        );
      }
      seenCases.add(edgeCase.case);
      const expectedStatus = sameJson(edgeCase.upstream, edgeCase.target)
        ? 'equivalent'
        : 'different';
      if (edgeCase.status !== expectedStatus) {
        findings.push(
          `${label}#${method.method}:${edgeCase.case}: stale method-edge parity status`,
        );
      }
      if (expectedStatus === 'different') hasDifferentCase = true;

      if (observedMethod) {
        const observedCase = observedCases.get(edgeCase.case);
        if (
          !observedCase ||
          !sameJson(observedCase.arguments, edgeCase.arguments) ||
          !sameJson(observedCase.outcome, edgeCase.upstream)
        ) {
          findings.push(
            `${label}#${method.method}:${edgeCase.case}: stored upstream method-edge observation is stale`,
          );
        }
      }
    }
    if (observedMethod) {
      for (const observedCase of observedMethod.edgeSemantics.cases ?? []) {
        if (!seenCases.has(observedCase.case)) {
          findings.push(
            `${label}#${method.method}:${observedCase.case}: missing method-edge parity case`,
          );
        }
      }
    }
  }
  if (upstream !== undefined) {
    for (const method of observed) {
      if (!seenMethods.has(method.name)) {
        findings.push(
          `${label}#${method.name}: missing method-edge parity review`,
        );
      }
    }
  }

  if (hasDifferentCase) {
    if (mapping.classification !== 'warning-required') {
      findings.push(
        `${label}: method-edge divergence requires warning-required classification`,
      );
    }
    if (!hasDivergenceFlag) {
      findings.push(
        `${label}: missing ${METHOD_EDGE_DIVERGENCE_FLAG} behavior flag`,
      );
    }
    const missingRationale = methods.some(
      (method) =>
        typeof mapping.rationale !== 'string' ||
        typeof method?.rationale !== 'string' ||
        !mapping.rationale.includes(method.rationale),
    );
    if (missingRationale) {
      findings.push(`${label}: mapping rationale omits method-edge divergence`);
    }
  } else if (hasDivergenceFlag) {
    findings.push(`${label}: stale method-edge divergence behavior flag`);
  }
  return findings;
}
