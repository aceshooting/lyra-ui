// What check-usage reads from a template binding, and what it knows about names that a release removed.
import { directChildTokens, childSlot, markupEventName, markupMemberBinding } from './migration-rename-scan.mjs';
import { camelCase, kebabCase, openingTagBraceGroups, pairedMarkupTokens } from './migration-analysis.mjs';
import { packagedRuntime, readMigrationInventory, readRenameLedger } from './migration-contract.mjs';
import { formerNames } from './lyra-rename-ledger-entries.mjs';

const memberKey = (tag, kind, name) => `${tag}\0${kind}\0${name}`;
const sentence = (text) => (/[.!?]$/.test(text) ? text : `${text}.`);

/**
 * The names that earlier majors renamed or removed, from the same ledger as the migration tool:
 * `describe(tag, kind, name, isCurrent)` gives the text for a finding, or undefined for an unknown name.
 */
export function readRemovedNames() {
  const { profiles } = packagedRuntime ? readMigrationInventory().lyraRenames : readRenameLedger();
  const removed = new Map();
  const eventOwners = new Map();
  const slotOwners = new Set();
  const add = (tag, kind, name, record) => {
    removed.set(memberKey(tag, kind, name), record);
    if (kind === 'slot') slotOwners.add(tag);
    if (kind === 'event') eventOwners.set(name, [...(eventOwners.get(name) ?? []), tag]);
  };
  for (const profile of profiles) {
    for (const { tag, kind, from, to, polarity } of profile.renames) add(tag, kind, from, { to, inverted: polarity === 'inverted' });
    for (const { tag, event, replacement, summary } of profile.retiredEvents ?? []) add(tag, 'event', event, { to: replacement, summary });
    for (const entry of profile.propertyChanges ?? []) {
      // A grouped removal lists unrelated members under one affected property. Only
      // an individual rename identifies the replacement for the old binding.
      const former = formerNames(entry);
      const attributes = entry.attributes ?? [];
      for (const name of former) {
        add(entry.tag, 'property', name, { to: former.length === 1 ? entry.property : undefined, summary: entry.summary });
      }
      for (const name of attributes) {
        add(entry.tag, 'attribute', name, { to: attributes.length === 1 ? entry.attribute : undefined, summary: entry.summary });
      }
    }
    for (const { kind, tag, from, to, summary } of profile.globals ?? []) {
      if (kind === 'slot') add(tag, 'slot', from, { summary: `${summary} ${to}` });
    }
  }

  const describe = (tag, kind, name, isCurrent) => {
    let record = removed.get(memberKey(tag, kind, name));
    if (!record) return undefined;
    let { to, summary } = record;
    let inverted = Boolean(record.inverted);
    // A later major can rename or remove the replacement too.
    for (const seen = new Set([name]); to && !isCurrent(to) && !seen.has(to);) {
      seen.add(to);
      record = removed.get(memberKey(tag, kind, to));
      if (!record) return undefined;
      ({ to, summary } = record);
      inverted = inverted !== Boolean(record.inverted);
    }
    const use = to ? `Use "${to}" instead${inverted ? ', which has the opposite meaning' : ''}.` : '';
    return [use, summary && sentence(summary)].filter(Boolean).join(' ');
  };
  return {
    describe,
    slotOwners,
    /** The components that fired an event under this name in an earlier major. */
    formerOwnersOf: (event) => eventOwners.get(event) ?? [],
  };
}

/** Members that every element has, which the component manifest does not list. */
const DOM_MEMBERS = new Set([
  'children', 'classlist', 'classname', 'clientheight', 'clientwidth', 'contentrect', 'contentboxsize', 'borderboxsize',
  'dataset', 'devicepixelcontentboxsize', 'htmlfor', 'innerhtml', 'innertext', 'key', 'offsetheight', 'offsetwidth',
  'outerhtml', 'ref', 'scrollleft', 'scrolltop', 'shadowrootoptions', 'textcontent', 'this',
]);

/**
 * The event or member that an attribute binds in the syntax of a framework, or null for a plain attribute.
 * `kinds` lists what the name can reach; `mayBeForeign` marks a syntax that other code can claim as well.
 */
export function templateBinding(rawName, { bindsOnEvents, isJsx }) {
  if (isJsx && /^onLr[A-Z]/.test(rawName)) return { event: kebabCase(rawName.slice(2).replace(/Capture$/, '')) };
  if (bindsOnEvents || !/^on[^:]*$/.test(rawName)) {
    const event = markupEventName(rawName);
    if (event) return { event: event.name.toLowerCase() };
  }
  const member = markupMemberBinding({ rawName, value: null, valueKind: 'boolean' });
  if (!member?.offset || rawName.startsWith('?')) return null;
  const { form, name } = member;
  if (!/^[A-Za-z_$][\w$-]*$/.test(name)) return { ignored: true };
  const lower = name.toLowerCase();
  if (DOM_MEMBERS.has(lower) || /^aria[A-Z]/.test(name)) return { ignored: true };
  return {
    name,
    kinds: { property: form === 'attribute' ? null : camelCase(name), attribute: form === 'property' ? null : kebabCase(name) },
    // An Angular directive can have the input `[name]` on any element.
    mayBeForeign: /^\[(?!attr\.)/.test(rawName),
  };
}

/** Svelte's `{name}`, which sets the property like `name={name}`, with the offset of each. */
export function svelteShorthands(content, token) {
  return openingTagBraceGroups(content, token)
    .filter(({ body }) => /^[A-Za-z_$][\w$]*$/.test(body))
    .map(({ start, body }) => ({ rawName: body, offset: start }));
}

/** Gives the range between the opening and the closing tag of each element that has one. */
export function contentRanges(content, openings) {
  const closings = [...content.matchAll(/<\/(lr-[a-z][a-z0-9-]*)\s*>/giu)]
    .map((match) => ({ tag: match[1].toLowerCase(), start: match.index, closing: true }));
  const pairs = pairedMarkupTokens([...openings, ...closings].sort((left, right) => left.start - right.start));
  return new Map(openings.filter(({ start }) => pairs.has(start)).map(({ start, end }) => [start, [end + 1, pairs.get(start).start]]));
}

/** The named slots that direct children of an element fill, with the offset of each name. */
export function filledSlots(content, [start, end]) {
  return directChildTokens(content, start, end, () => false)
    .flatMap((child) => childSlot(content, child).names)
    .filter(({ value }) => value)
    .map(({ value, start: offset }) => ({ name: value, offset }));
}

/** The events that code creates itself: `new CustomEvent('lr-x')`, `emit('lr-x')` or `dispatch('lr-x')`. */
export function ownEventNames(text) {
  return [...text.matchAll(/\b(?:new\s+(?:Custom)?Event\s*(?:<[^()]{0,300}>)?|\$?emit|dispatch)\s*\(\s*(['"`])(lr-[a-z0-9-]+)\1/g)].map((match) => match[2]);
}

/** Whether content can hold elements that the source does not show: an expression, a slot or an unknown component. */
export function hasOpaqueContent(content, [start, end], isKnownTag) {
  const inner = content.slice(start, end);
  return /[{}]|<%|<slot[\s/>]|<[A-Z]/.test(inner) ||
    [...inner.matchAll(/<([a-z][\w.]*-[\w.-]*)/g)].some(([, tag]) => !isKnownTag(tag));
}
