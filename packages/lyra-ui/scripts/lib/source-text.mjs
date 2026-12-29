const REGEX_PRECEDING_KEYWORD =
  /(?:^|[^\w$.])(?:return|typeof|instanceof|in|of|new|delete|void|throw|case|do|else|yield|await|default)$/u;

/**
 * Whether a `/` after `code` (the source before it, comments already blanked) starts a regular
 * expression rather than a division. `)` and `}` read as the end of an operand.
 */
function regexCanFollow(code) {
  const before = code.trimEnd();
  if (before === '') return true;
  const last = before.at(-1);
  if (/[\w$]/u.test(last)) return REGEX_PRECEDING_KEYWORD.test(before);
  if (/[)\]}'"`.]/u.test(last)) return false;
  if (before.endsWith('++') || before.endsWith('--')) return false;
  // A TypeScript non-null assertion (`value! / 2`) ends an operand; a negation does not.
  if (last === '!') return !/[\w$)\]]$/u.test(before.slice(0, -1));
  return true;
}

/**
 * Offset just past the regular expression literal starting at `start`, or -1 when the `/` there is
 * not one. `code` is the source up to `start` with its comments blanked.
 */
function regexLiteralEnd(source, start, code = source.slice(0, start)) {
  if (source[start] !== '/' || source[start + 1] === '/' || source[start + 1] === '*') return -1;
  if (!regexCanFollow(code)) return -1;
  let inClass = false;
  for (let i = start + 1; i < source.length; i++) {
    const c = source[i];
    if (c === '\n' || c === '\r') return -1;
    if (c === '\\') i++;
    else if (c === '[') inClass = true;
    else if (c === ']') inClass = false;
    else if (c === '/' && !inClass) {
      let end = i + 1;
      while (/[a-z]/iu.test(source[end] ?? '')) end++;
      return end;
    }
  }
  return -1;
}

/** Blank JavaScript comments without shifting any source offset or newline. */
export function stripJsComments(source) {
  const out = source.split('');
  let state = 'code';
  const templateStack = [];
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    const pair = source.slice(i, i + 2);
    if (state === 'code') {
      if (pair === '//') {
        state = 'line';
        out[i] = ' ';
      } else if (pair === '/*') {
        // Step past the `*` too, so it cannot double as the closing half of `/*/`.
        state = 'block';
        out[i] = ' ';
        out[i + 1] = ' ';
        i++;
      } else if (c === '/') {
        // A bounded window keeps this linear; whitespace longer than it just reads as a regex start.
        const end = regexLiteralEnd(source, i, out.slice(Math.max(0, i - 256), i).join(''));
        if (end > 0) i = end - 1;
      } else if (c === "'") state = 'single';
      else if (c === '"') state = 'double';
      else if (c === '`') state = 'template';
      else if (c === '{' && templateStack.length > 0) templateStack[templateStack.length - 1]++;
      else if (c === '}' && templateStack.length > 0) {
        if (--templateStack[templateStack.length - 1] === 0) {
          templateStack.pop();
          state = 'template';
        }
      }
    } else if (state === 'line') {
      if (c === '\n') state = 'code';
      else out[i] = ' ';
    } else if (state === 'block') {
      if (pair === '*/') {
        state = 'code';
        out[i] = ' ';
        out[i + 1] = ' ';
        i++;
      } else if (c !== '\n') out[i] = ' ';
    } else if (state === 'single' || state === 'double') {
      if (c === '\\') i++;
      else if ((state === 'single' && c === "'") || (state === 'double' && c === '"')) state = 'code';
    } else if (state === 'template') {
      if (c === '\\') i++;
      else if (pair === '${') {
        templateStack.push(1);
        state = 'code';
        i++;
      } else if (c === '`') state = 'code';
    }
  }
  return out.join('');
}

/** Check the exact marker grammar on the flagged line or its adjacent comment block. */
export function isSuppressed(rawLines, strippedLines, flaggedLine, ruleId) {
  const marker = `policy-allow(${ruleId}):`;
  if (rawLines[flaggedLine - 1]?.includes(marker)) return true;
  for (let i = flaggedLine - 2; i >= 0; i--) {
    const isCommentLine = rawLines[i].trim() !== '' && strippedLines[i].trim() === '';
    if (!isCommentLine) return false;
    if (rawLines[i].includes(marker)) return true;
  }
  return false;
}

export function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
