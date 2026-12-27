/** The anchors a Markdown page offers for its headings, as GitHub and npm derive them. */
export function headingAnchors(text) {
  const anchors = new Set();
  const used = new Map();
  for (const match of text.matchAll(/^#{1,6}\s+(.+?)\s*#*$/gmu)) {
    // Construct an identifier from permitted code points; this is not HTML sanitization.
    // Complete tag spans contribute no text, while an unmatched opener is ordinary punctuation.
    // Angle brackets in inline code delimit examples such as <locale>, not HTML tags.
    const heading = match[1].toLowerCase().replace(/`[^`\n]+`/gu, code => code.replace(/[<>]/gu, ''));
    const identifier = [];
    let canCloseTag = true;
    for (let index = 0; index < heading.length;) {
      const character = String.fromCodePoint(heading.codePointAt(index));
      if (character === '<' && canCloseTag) {
        const end = heading.indexOf('>', index + 1);
        if (end >= 0) {
          index = end + 1;
          continue;
        }
        canCloseTag = false;
      }
      if (/^[\p{L}\p{N}_ -]$/u.test(character)) identifier.push(character);
      index += character.length;
    }
    const base = identifier.join('').trim().replaceAll(' ', '-');
    const count = used.get(base) ?? 0;
    used.set(base, count + 1);
    anchors.add(`${base}${count ? `-${count}` : ''}`);
  }
  return anchors;
}
