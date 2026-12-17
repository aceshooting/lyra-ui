function unquoteYamlScalar(value) {
  const trimmed = value.trim();
  if (trimmed.startsWith("'")) {
    if (!trimmed.endsWith("'") || trimmed.length < 2) {
      throw new Error(`Invalid single-quoted YAML scalar ${trimmed}.`);
    }
    const body = trimmed.slice(1, -1);
    if (body.replaceAll("''", '').includes("'")) {
      throw new Error(`Invalid single-quoted YAML scalar ${trimmed}.`);
    }
    return body.replaceAll("''", "'");
  }
  if (trimmed.startsWith('"')) {
    if (!trimmed.endsWith('"') || trimmed.length < 2) {
      throw new Error(`Invalid double-quoted YAML scalar ${trimmed}.`);
    }
    try {
      const parsed = JSON.parse(trimmed);
      if (typeof parsed !== 'string') throw new Error('not a string');
      return parsed;
    } catch {
      throw new Error(`Invalid quoted YAML scalar ${trimmed}.`);
    }
  }
  return trimmed;
}

function yamlMappingSeparator(source) {
  let quote;
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (quote === "'") {
      if (character === "'" && source[index + 1] === "'") {
        index += 1;
      } else if (character === "'") {
        quote = undefined;
      }
      continue;
    }
    if (quote === '"') {
      if (character === '\\') index += 1;
      else if (character === '"') quote = undefined;
      continue;
    }
    if (character === "'" || character === '"') {
      quote = character;
      continue;
    }
    if (character === ':' && (index + 1 === source.length || /\s/u.test(source[index + 1]))) {
      return index;
    }
  }
  if (quote) throw new Error(`Unterminated YAML quote in ${source}.`);
  return -1;
}

export function yamlEntry(line, lineNumber = 0) {
  if (line.includes('\t')) throw new Error(`pnpm lockfile line ${lineNumber} contains a tab.`);
  const indent = /^ */u.exec(line)[0].length;
  if (indent % 2 !== 0) {
    throw new Error(`pnpm lockfile line ${lineNumber} has noncanonical odd indentation.`);
  }
  const source = line.slice(indent);
  if (source === '' || source.startsWith('#') || source.startsWith('- ')) return undefined;
  const separator = yamlMappingSeparator(source);
  if (separator < 1) return undefined;
  const rawKey = source.slice(0, separator).trim();
  const rawValue = source.slice(separator + 1).trimStart();
  return {
    indent,
    key: unquoteYamlScalar(rawKey),
    lineNumber,
    rawKey,
    rawValue,
    value: rawValue === '' ? undefined : unquoteYamlScalar(rawValue),
  };
}

export function sectionEnd(lines, start) {
  for (let index = start + 1; index < lines.length; index += 1) {
    const entry = yamlEntry(lines[index], index + 1);
    if (entry?.indent === 0) return index;
  }
  return lines.length;
}

export function directSectionEntries(lines, start, end, indent, label) {
  const entries = new Map();
  for (let index = start + 1; index < end; index += 1) {
    const entry = yamlEntry(lines[index], index + 1);
    if (!entry || entry.indent !== indent) continue;
    if (entries.has(entry.key)) throw new Error(`pnpm lockfile has duplicate ${entry.key} ${label}.`);
    entries.set(entry.key, { ...entry, index });
  }
  return entries;
}

export function entryEnd(lines, start, boundary, indent) {
  for (let index = start + 1; index < boundary; index += 1) {
    const entry = yamlEntry(lines[index], index + 1);
    if (entry && entry.indent <= indent) return index;
    const rawIndent = /^ */u.exec(lines[index])[0].length;
    if (lines[index].trim() && rawIndent <= indent && lines[index].trim().startsWith('- ')) {
      return index;
    }
  }
  return boundary;
}

export function assertCanonicalStructuralKey(entry, expected, label) {
  if (entry.rawKey !== expected) {
    throw new Error(`${label} must use the canonical unquoted ${expected} structural key.`);
  }
}

function canonicalPnpmDataKey(value) {
  return value.startsWith('@') ? `'${value.replaceAll("'", "''")}'` : value;
}

export function assertCanonicalPnpmDataKey(entry, expected, label) {
  if (entry.rawKey !== canonicalPnpmDataKey(expected)) {
    throw new Error(`${label} must use the canonical pnpm key spelling for ${expected}.`);
  }
}

export function assertNoSequenceNodes(lines, start, end, label) {
  for (let index = start + 1; index < end; index += 1) {
    if (lines[index].trimStart().startsWith('- ')) {
      throw new Error(`${label} contains sequence structure outside the admitted mapping grammar.`);
    }
  }
}

export function assertScalarLeaf(lines, field, fieldEnd, label) {
  if (field.value === undefined) throw new Error(`${label} must be a scalar.`);
  for (let index = field.index + 1; index < fieldEnd; index += 1) {
    if (lines[index].trim()) throw new Error(`${label} has unexpected nested structure.`);
  }
}

function splitFlowEntries(source, label) {
  const entries = [];
  let quote;
  let start = 0;
  for (let index = 0; index <= source.length; index += 1) {
    const character = source[index];
    if (quote === "'") {
      if (character === "'" && source[index + 1] === "'") index += 1;
      else if (character === "'") quote = undefined;
      continue;
    }
    if (quote === '"') {
      if (character === '\\') index += 1;
      else if (character === '"') quote = undefined;
      continue;
    }
    if (character === "'" || character === '"') {
      quote = character;
      continue;
    }
    if (character === '{' || character === '}') {
      throw new Error(`${label} contains nested flow structure.`);
    }
    if (character === ',' || index === source.length) {
      const item = source.slice(start, index).trim();
      if (!item) throw new Error(`${label} contains an empty flow-map entry.`);
      entries.push(item);
      start = index + 1;
    }
  }
  if (quote) throw new Error(`${label} has an unterminated quoted value.`);
  return entries;
}

export function parseStrictFlowMap(rawValue, label) {
  if (!rawValue.startsWith('{') || !rawValue.endsWith('}')) {
    throw new Error(`${label} must be one canonical inline flow map.`);
  }
  const body = rawValue.slice(1, -1).trim();
  if (!body) return new Map();
  const result = new Map();
  for (const item of splitFlowEntries(body, label)) {
    const separator = yamlMappingSeparator(item);
    if (separator < 1) throw new Error(`${label} has a malformed flow-map entry.`);
    const rawKey = item.slice(0, separator).trim();
    const rawScalar = item.slice(separator + 1).trim();
    const key = unquoteYamlScalar(rawKey);
    if (result.has(key)) throw new Error(`${label} has duplicate ${key}.`);
    if (!rawScalar) throw new Error(`${label} ${key} is empty.`);
    result.set(key, { rawKey, rawScalar, value: unquoteYamlScalar(rawScalar) });
  }
  return result;
}
