import { EVENT_NAME_RE } from './event-contract-graph.mjs';

export const sorted = (values) => [...values].sort((a, b) => a.localeCompare(b));
const setDifference = (left, right) => sorted(left).filter((value) => !right.has(value));

const PROSE_BUBBLE_CONTEXT_RE = /\b(?:bubble|bubbles|bubbling|re-emit|re-emits|reemit|reemits|forward|forwards|forwarding|propagate|propagates|propagating)\b/iu;
const PROSE_BUBBLE_NON_CLAIM_RE =
  /\b(?:stopped?\s+from\s+(?:bubbling|propagating)|prevent(?:s|ed)?\s+from\s+(?:bubbling|propagating)|(?:does|do)\s+not\s+(?:bubble|propagate|re-?emit|forward)|never\s+(?:bubbles?|propagates?|re-?emits?|forwards?)|not\s+(?:bubbled|propagated|re-?emitted|forwarded)|stays?\s+inside|contained\s+inside|listener\s+for|listens?\s+(?:for|to)|subscribes?\s+to|bubbling\s+through\s+the\s+outer)\b/iu;

/**
 * Extracts `<prefix>-*` event names claimed as bubbled/forwarded/re-emitted in narrative prose
 * sentences (excluding containment/negation statements, listener descriptions, and outer-element
 * descriptions). Shared by both `check-event-contracts.mjs` and `generate-event-types.mjs`.
 */
export function proseBubbledEventsFromProse(text, prefix = 'lr') {
  const events = new Set();
  if (typeof text !== 'string' || !text) return events;
  const pattern = new RegExp(`\`(${prefix}-[a-z0-9]+(?:-[a-z0-9]+)*)\``, 'gu');
  for (const paragraph of text.split(/\n\s*\n/u)) {
    const normalized = paragraph.replace(/\s+/gu, ' ').trim();
    if (!normalized) continue;
    for (const sentence of normalized.split(/(?<=[.!?])\s+/u)) {
      if (!PROSE_BUBBLE_CONTEXT_RE.test(sentence)) continue;
      if (PROSE_BUBBLE_NON_CLAIM_RE.test(sentence)) continue;
      for (const match of sentence.matchAll(pattern)) {
        events.add(match[1]);
      }
    }
  }
  return events;
}

function maskFencedCode(text) {
  let fenceCharacter;
  let fenceLength = 0;

  return text
    .split('\n')
    .map((line) => {
      const marker = line.match(/^\s{0,3}(`{3,}|~{3,})/)?.[1];
      if (!fenceCharacter) {
        if (!marker) return line;
        fenceCharacter = marker[0];
        fenceLength = marker.length;
        return ' '.repeat(line.length);
      }

      const trimmed = line.trimStart();
      const run = trimmed.match(fenceCharacter === '`' ? /^`+/ : /^~+/)?.[0];
      if (
        run &&
        run.length >= fenceLength &&
        trimmed.slice(run.length).trim() === ''
      ) {
        fenceCharacter = undefined;
        fenceLength = 0;
      }
      return ' '.repeat(line.length);
    })
    .join('\n');
}

function codeSpans(text) {
  const source = maskFencedCode(text);
  const spans = [];
  const isEscaped = (index) => {
    let slashes = 0;
    for (let cursor = index - 1; cursor >= 0 && source[cursor] === '\\'; cursor -= 1) {
      slashes += 1;
    }
    return slashes % 2 === 1;
  };

  for (let start = 0; start < source.length; start += 1) {
    if (source[start] !== '`' || isEscaped(start)) continue;
    let openerEnd = start + 1;
    while (source[openerEnd] === '`') openerEnd += 1;
    const delimiterLength = openerEnd - start;

    for (let cursor = openerEnd; cursor < source.length; cursor += 1) {
      if (source[cursor] !== '`' || isEscaped(cursor)) continue;
      let closerEnd = cursor + 1;
      while (source[closerEnd] === '`') closerEnd += 1;
      if (closerEnd - cursor !== delimiterLength) {
        cursor = closerEnd - 1;
        continue;
      }

      let value = source.slice(openerEnd, cursor).replace(/\r?\n/g, ' ');
      if (
        value.startsWith(' ') &&
        value.endsWith(' ') &&
        value.trim().length > 0
      ) {
        value = value.slice(1, -1);
      }
      spans.push({ value: value.trim(), start });
      start = closerEnd - 1;
      break;
    }
  }

  return spans;
}

function eventNamesFromCodeSpans(text) {
  const events = new Set();
  for (const span of codeSpans(text)) {
    const candidate = span.value;
    if (EVENT_NAME_RE.test(candidate)) events.add(candidate);
  }
  return events;
}

function declaredEventNamesFromBlock(text) {
  const events = new Set();
  const firstContentOffset = text.search(/\S/);
  let continuationOpen = false;
  let sawEventLikeSpan = false;
  for (const span of codeSpans(text)) {
    const candidate = span.value;
    if (!EVENT_NAME_RE.test(candidate)) continue;
    const startsEventList = !sawEventLikeSpan;
    sawEventLikeSpan = true;
    const lineStart = text.lastIndexOf('\n', span.start - 1) + 1;
    const before = text.slice(lineStart, span.start);
    const previousLines = text.slice(0, lineStart).trimEnd();
    const previousLine = previousLines.slice(previousLines.lastIndexOf('\n') + 1);
    const startsBlock = before.trim() === '' && span.start === firstContentOffset;
    const startsListOrTableRow = /^\s*[-|]\s*$/.test(before);
    const continuesWrappedList =
      continuationOpen &&
      before.trim() === '' &&
      /(?:[,;:/]|\b(?:and|or|plus|then))\s*$/.test(previousLine);
    const continuesInlineList =
      continuationOpen &&
      /(?:[,;:/.]\s*|\b(?:and|or|plus|then)\s+)$/.test(before);
    if (
      startsEventList ||
      startsBlock ||
      startsListOrTableRow ||
      continuesWrappedList ||
      continuesInlineList
    ) {
      events.add(candidate);
      continuationOpen = true;
    } else {
      // An event-shaped code span in explanatory prose (often an `lr-*` child tag) ends the
      // declaration chain. A later "or `lr-*`" in that prose must not become a phantom event.
      continuationOpen = false;
    }
  }
  return events;
}

/**
 * Extracts the Markdown bodies of explicit authored Events blocks. Names elsewhere in a component
 * section can be tags, properties, slots, examples, or prose and do not satisfy this contract.
 */
function authoredEventBlocks(sectionText) {
  const lines = sectionText.split('\n');
  const blocks = [];

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const heading = line.match(/^(\s*)(#{3,6})\s+Events\s*$/i);
    const inline = line.match(/\*\*Events:\*\*/i);
    if (!heading && !inline) continue;

    const collected = [];
    if (inline) {
      const afterLabel = line.slice(inline.index + inline[0].length);
      if (/^\s*none\b/i.test(afterLabel)) continue;
      collected.push(afterLabel);
    }

    const headingDepth = heading?.[2].length;
    let sawContent = collected.some((value) => value.trim() !== '');
    for (let cursor = index + 1; cursor < lines.length; cursor += 1) {
      const next = lines[cursor];
      if (next.trim() === '') {
        if (sawContent) break;
        collected.push(next);
        continue;
      }
      const nextHeading = next.match(/^\s*(#{2,6})\s+/);
      if (nextHeading && (!headingDepth || nextHeading[1].length <= headingDepth)) break;

      const nextApiLabel = next.match(/^\s*\*\*([^*]+):\*\*/);
      if (nextApiLabel && !/^Events$/i.test(nextApiLabel[1].trim())) break;

      // A compact authored section can put the next API label on the same line. Keep only the
      // event-side prefix in that case.
      const laterApiLabel = next.match(/\s+\*\*[^*]+:\*\*/);
      if (laterApiLabel) {
        collected.push(next.slice(0, laterApiLabel.index));
        break;
      }
      collected.push(next);
      sawContent = true;
    }
    blocks.push(collected.join('\n'));
  }
  return blocks;
}

export function eventNamesFromAuthoredSection(sectionText) {
  const events = new Set();
  for (const block of authoredEventBlocks(sectionText)) {
    for (const event of declaredEventNamesFromBlock(block)) events.add(event);
  }
  return events;
}

function mentionedEventNamesFromAuthoredSection(sectionText) {
  const events = new Set();
  for (const block of authoredEventBlocks(sectionText)) {
    for (const event of eventNamesFromCodeSpans(block)) events.add(event);
  }
  return events;
}

export function splitAuthoredEventSections(text, file = 'llms/family.md') {
  const lines = text.split('\n');
  const sections = [];
  let fenced = false;
  let current;

  for (const line of lines) {
    if (/^\s*```/.test(line)) fenced = !fenced;
    if (!fenced && /^##\s+/.test(line)) {
      current = { file, title: line.replace(/^##\s+/, '').trim(), lines: [line], tags: [] };
      sections.push(current);
      continue;
    }
    if (!current) continue;
    current.lines.push(line);
    if (!fenced && /^#{3,6}\s+/.test(line)) {
      current.tags.push(...(line.match(/lr-[a-z0-9-]+/g) ?? []));
    }
  }

  return sections.map((section) => {
    const sectionText = section.lines.join('\n');
    return {
      file: section.file,
      title: section.title,
      tags: [
        ...new Set([
          ...(section.title.match(/lr-[a-z0-9-]+/g) ?? []),
          ...section.tags,
        ]),
      ],
      events: eventNamesFromAuthoredSection(sectionText),
      mentionedEvents: mentionedEventNamesFromAuthoredSection(sectionText),
    };
  });
}

function finding(code, event, message) {
  return { code, event, message };
}

function canonicalTypeText(value) {
  const source = String(value ?? '').trim();
  let result = '';
  let quote;
  let escaped = false;
  for (const character of source) {
    if (quote) {
      result += character;
      if (escaped) escaped = false;
      else if (character === '\\') escaped = true;
      else if (character === quote) quote = undefined;
      continue;
    }
    if (character === "'" || character === '"' || character === '`') {
      quote = character;
      result += character;
    } else if (!/\s/u.test(character)) {
      result += character;
    }
  }
  return result;
}

function unquotedTypeText(value) {
  const source = String(value ?? '');
  let result = '';
  let quote;
  let escaped = false;
  for (const character of source) {
    if (quote) {
      if (escaped) escaped = false;
      else if (character === '\\') escaped = true;
      else if (character === quote) quote = undefined;
      result += ' ';
      continue;
    }
    if (character === "'" || character === '"' || character === '`') {
      quote = character;
      result += ' ';
    } else {
      result += character;
    }
  }
  return result;
}

const typeContainsAny = (value) =>
  /\bany\b(?!\s*\??\s*(?::|\())/u.test(unquotedTypeText(value));
const isBareCustomEventType = (value) => canonicalTypeText(value) === 'CustomEvent';
export const isImplicitAnyEventType = (value) =>
  typeContainsAny(value) || isBareCustomEventType(value);

function stripBalancedOuterParentheses(type) {
  let text = String(type ?? '').trim();
  while (text.startsWith('(') && text.endsWith(')')) {
    let depth = 0;
    let quote;
    let closesAtEnd = false;
    for (let index = 0; index < text.length; index += 1) {
      const character = text[index];
      if (quote) {
        if (character === quote && text[index - 1] !== '\\') quote = undefined;
        continue;
      }
      if (character === "'" || character === '"' || character === '`') quote = character;
      else if (character === '(') depth += 1;
      else if (character === ')' && --depth === 0) {
        closesAtEnd = index === text.length - 1;
        break;
      }
    }
    if (!closesAtEnd) break;
    text = text.slice(1, -1).trim();
  }
  return text;
}

function splitTopLevelTypeUnion(type) {
  const text = stripBalancedOuterParentheses(type);
  const members = [];
  let start = 0;
  let depth = 0;
  let quote;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (quote) {
      if (character === quote && text[index - 1] !== '\\') quote = undefined;
      continue;
    }
    if (character === "'" || character === '"' || character === '`') quote = character;
    else if ('([{<'.includes(character)) depth += 1;
    else if ([')', ']', '}', '>'].includes(character)) depth = Math.max(0, depth - 1);
    else if (character === '|' && depth === 0) {
      members.push(text.slice(start, index).trim());
      start = index + 1;
    }
  }
  members.push(text.slice(start).trim());
  return members.filter(Boolean);
}

function customEventDetailType(type) {
  const text = stripBalancedOuterParentheses(type);
  const opening = /^CustomEvent\s*</u.exec(text);
  if (!opening) return undefined;
  const start = opening[0].lastIndexOf('<');
  let depth = 0;
  let quote;
  for (let index = start; index < text.length; index += 1) {
    const character = text[index];
    if (quote) {
      if (character === quote && text[index - 1] !== '\\') quote = undefined;
      continue;
    }
    if (character === "'" || character === '"' || character === '`') quote = character;
    else if (character === '<') depth += 1;
    else if (character === '>' && --depth === 0) {
      return text.slice(index + 1).trim() === ''
        ? text.slice(start + 1, index).trim()
        : undefined;
    }
  }
  return undefined;
}

export function isUnknownEventType(type) {
  const text = stripBalancedOuterParentheses(type);
  if (splitTopLevelTypeUnion(text).includes('unknown')) return true;
  const detail = customEventDetailType(text);
  return detail !== undefined && splitTopLevelTypeUnion(detail).includes('unknown');
}

/**
 * Pure set comparison used by both the repository scan and the fixture self-test.
 */
export function findEventContractDrift({ components, authoredSections }) {
  const findings = [];
  const byTag = new Map(components.map((component) => [component.tag, component]));

  for (const component of components) {
    const {
      tag,
      className,
      sourceFile,
      eventMapName,
      directEventMapEvents,
      effectiveEventMapEvents,
      directEventMapTypes = new Map(),
      effectiveEventMapTypes = new Map(),
      jsdocEvents,
      jsdocProseBubbledEvents = new Set(),
      jsdocEventTypes = new Map(),
      jsdocEventCancelability = new Map(),
      cemEvents,
      cemEventTypes = new Map(),
      cemEventCancelability = new Map(),
      runtimeEventCancelability = new Map(),
      unresolvedRuntimeEmitCalls = 0,
    } = component;
    const mapLabel = eventMapName ? `\`${eventMapName}\`` : `${className}'s effective EventMap`;

    for (const event of setDifference(directEventMapEvents, jsdocEvents)) {
      findings.push(
        finding(
          'eventmap-event-missing-jsdoc',
          event,
          `${sourceFile}: ${mapLabel} declares \`${event}\`, but ${tag}'s class JSDoc has no matching ` +
            `\`@event ${event}\`; update the JSDoc directly above \`${className}\`.`,
        ),
      );
    }
    for (const event of setDifference(directEventMapEvents, cemEvents)) {
      findings.push(
        finding(
          'eventmap-event-missing-cem',
          event,
          `${sourceFile}: ${mapLabel} declares \`${event}\`, but ${tag}'s custom-elements.json entry ` +
            'does not; align the class JSDoc, then run `pnpm manifest`.',
        ),
      );
    }
    for (const event of setDifference(jsdocEvents, effectiveEventMapEvents)) {
      findings.push(
        finding(
          'jsdoc-event-untyped',
          event,
          `${sourceFile}: ${tag}'s class JSDoc advertises \`${event}\`, but its effective EventMap ` +
            `does not; add the event to ${mapLabel} or remove the stale @event.`,
        ),
      );
    }
    for (const event of setDifference(cemEvents, effectiveEventMapEvents)) {
      findings.push(
        finding(
          'cem-event-untyped',
          event,
          `${sourceFile}: ${tag}'s custom-elements.json entry advertises \`${event}\`, but its ` +
            `effective EventMap does not; add the type or regenerate the manifest after correcting JSDoc.`,
        ),
      );
    }
    for (const event of setDifference(jsdocEvents, cemEvents)) {
      findings.push(
        finding(
          'jsdoc-event-missing-cem',
          event,
          `${sourceFile}: ${tag}'s class JSDoc declares \`${event}\`, but custom-elements.json does ` +
            'not; run `pnpm manifest` and commit the generated result.',
        ),
      );
    }
    for (const event of setDifference(cemEvents, jsdocEvents)) {
      findings.push(
        finding(
          'cem-event-missing-jsdoc',
          event,
          `${sourceFile}: ${tag}'s custom-elements.json entry declares \`${event}\`, but the ` +
            'effective class JSDoc does not; correct the source JSDoc or regenerate a stale manifest.',
        ),
      );
    }
    for (const event of sorted(jsdocProseBubbledEvents)) {
      if (effectiveEventMapEvents.has(event) && jsdocEvents.has(event)) continue;
      findings.push(
        finding(
          'jsdoc-prose-event-undeclared',
          event,
          `${sourceFile}: ${tag}'s class JSDoc prose claims to bubble \`${event}\`, but ` +
            `${!jsdocEvents.has(event) ? 'has no `@event` tag' : `its effective EventMap omits \`${event}\``}; ` +
            'declare the event on both the EventMap and class `@event` JSDoc.',
        ),
      );
    }

    for (const [event, type] of directEventMapTypes) {
      if (isImplicitAnyEventType(type)) {
        findings.push(
          finding(
            'eventmap-event-type-any',
            event,
            `${sourceFile}: ${mapLabel} types \`${event}\` as \`${type}\`; replace \`any\` with a ` +
              'concrete event/detail schema.',
          ),
        );
      } else if (isUnknownEventType(type)) {
        findings.push(
          finding(
            'eventmap-event-type-unknown',
            event,
            `${sourceFile}: ${mapLabel} types \`${event}\` as \`${type}\`; replace top-level ` +
              '`unknown` with a concrete event/detail schema.',
          ),
        );
      }
    }

    for (const [surface, types, anyCode, mismatchCode, label] of [
      ['JSDoc', jsdocEventTypes, 'jsdoc-event-type-any', 'jsdoc-event-type-mismatch', 'class JSDoc'],
      ['CEM', cemEventTypes, 'cem-event-type-any', 'cem-event-type-mismatch', 'custom-elements.json'],
    ]) {
      for (const [event, type] of types) {
        if (isImplicitAnyEventType(type)) {
          findings.push(
            finding(
              anyCode,
              event,
              `${sourceFile}: ${tag}'s ${label} types \`${event}\` as \`${type}\`; public event ` +
                'metadata cannot use `any`.',
            ),
          );
          continue;
        }
        if (isUnknownEventType(type)) {
          findings.push(
            finding(
              anyCode.replace(/-any$/u, '-unknown'),
              event,
              `${sourceFile}: ${tag}'s ${label} types \`${event}\` as \`${type}\`; public event ` +
                'metadata cannot use top-level `unknown`.',
            ),
          );
          continue;
        }
        const expected = effectiveEventMapTypes.get(event);
        if (
          !expected ||
          isImplicitAnyEventType(expected) ||
          isUnknownEventType(expected)
        ) {
          continue;
        }
        if (canonicalTypeText(type) === canonicalTypeText(expected)) continue;
        findings.push(
          finding(
            mismatchCode,
            event,
            `${sourceFile}: ${tag}'s ${surface} type for \`${event}\` is \`${type}\`, but ` +
              `${mapLabel} declares \`${expected}\`; align the public detail schema.`,
          ),
        );
      }
    }

    if (unresolvedRuntimeEmitCalls > 0) {
      findings.push(
        finding(
          'runtime-event-name-unresolved',
          '<dynamic>',
          `${sourceFile}: ${tag} has ${unresolvedRuntimeEmitCalls} \`this.emit()\` call${
            unresolvedRuntimeEmitCalls === 1 ? '' : 's'
          } whose event name cannot be resolved statically; use a literal, literal union, or a ` +
            'helper whose call sites supply literal event names.',
        ),
      );
    }

    for (const [event, runtime] of runtimeEventCancelability) {
      if (!effectiveEventMapEvents.has(event)) {
        findings.push(
          finding(
            'runtime-event-untyped',
            event,
            `${sourceFile}: ${tag} emits \`${event}\` at runtime, but its effective EventMap does ` +
              'not declare that event.',
          ),
        );
      }
      if (!jsdocEvents.has(event)) {
        findings.push(
          finding(
            'runtime-event-missing-jsdoc',
            event,
            `${sourceFile}: ${tag} emits \`${event}\` at runtime, but its effective class JSDoc ` +
              'does not advertise that event.',
          ),
        );
      }
      if (!cemEvents.has(event)) {
        findings.push(
          finding(
            'runtime-event-missing-cem',
            event,
            `${sourceFile}: ${tag} emits \`${event}\` at runtime, but custom-elements.json does ` +
              'not advertise that event.',
          ),
        );
      }
      if (runtime === 'unresolved') {
        findings.push(
          finding(
            'runtime-event-cancelability-unresolved',
            event,
            `${sourceFile}: ${tag} emits \`${event}\` with an EventInit whose \`cancelable\` value ` +
              'cannot be resolved statically; use an object literal or an explicitly constrained type.',
          ),
        );
        continue;
      }
      for (const [documented, code, label] of [
        [jsdocEventCancelability, 'jsdoc-event-cancelability-mismatch', 'class JSDoc'],
        [cemEventCancelability, 'cem-event-cancelability-mismatch', 'custom-elements.json'],
      ]) {
        const advertised = documented.get(event);
        if (advertised === undefined || advertised === runtime) continue;
        findings.push(
          finding(
            code,
            event,
            `${sourceFile}: ${tag}'s ${label} describes \`${event}\` as ${advertised}, but ` +
              `runtime \`this.emit()\` paths are ${runtime}; align the public contract with the dispatch options.`,
          ),
        );
      }
    }
  }

  const documentedTags = new Set();
  for (const section of authoredSections) {
    const sectionComponents = section.tags.map((tag) => byTag.get(tag)).filter(Boolean);
    if (sectionComponents.length === 0) continue;
    for (const component of sectionComponents) documentedTags.add(component.tag);

    const expected = new Set(
      sectionComponents.flatMap((component) => [...component.cemEvents]),
    );
    const mentionedEvents = section.mentionedEvents ?? section.events;
    for (const event of setDifference(expected, mentionedEvents)) {
      findings.push(
        finding(
          'cem-event-missing-authored',
          event,
          `${section.file} (${section.title}): custom-elements.json advertises \`${event}\`, but ` +
            'the authored Events contract does not; add it to this component section.',
        ),
      );
    }
    for (const event of setDifference(section.events, expected)) {
      findings.push(
        finding(
          'authored-event-missing-cem',
          event,
          `${section.file} (${section.title}): the authored Events contract advertises \`${event}\`, ` +
            'but no tag in this section exposes it in custom-elements.json; correct the prose or source contract.',
        ),
      );
    }
  }

  for (const component of components) {
    if (documentedTags.has(component.tag)) continue;
    for (const event of sorted(component.cemEvents)) {
      findings.push(
        finding(
          'cem-event-missing-authored',
          event,
          `${component.sourceFile}: ${component.tag} exposes \`${event}\`, but no authored component ` +
            'section covers that tag; add it under the matching llms/<family>/ directory.',
        ),
      );
    }
  }

  return findings.sort(
    (a, b) =>
      a.message.localeCompare(b.message) ||
      a.code.localeCompare(b.code) ||
      a.event.localeCompare(b.event),
  );
}
