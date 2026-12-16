// The shipped flags are plain drawings: shapes, gradients and groups. Anything else in an SVG can
// run script, load a resource or animate, so the check is an allowlist and not a list of known attacks.
const ELEMENTS = new Set([
  'svg', 'g', 'defs', 'title', 'desc', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon',
  'linearGradient', 'radialGradient', 'stop', 'clipPath', 'mask', 'use', 'symbol',
]);
const COMMENT = /<!--[\s\S]*?(?:-->|$)/gu;
const DECLARATION = /^\s*<\?xml(?:\s[^<>?]*)?\?>/u;
const TAG = /<(\/?)([^\s/>]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/gu;
const ATTRIBUTE = /([^\s=/]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/gu;
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const XLINK_NAMESPACE = 'http://www.w3.org/1999/xlink';

/**
 * Reasons an SVG is not a passive drawing; empty when it is one. Entity references and markup
 * declarations are refused outright, so no encoded value can hide from the attribute checks.
 */
export function activeSvgContent(svg) {
  const findings = new Set();
  const text = svg.replace(DECLARATION, '').replace(COMMENT, '');
  if (/<[!?]/u.test(text)) findings.add('markup declaration or processing instruction');
  if (text.includes('&')) findings.add('entity reference');
  const rest = text.replace(TAG, (_tag, closing, name, attributes) => {
    if (!ELEMENTS.has(name)) findings.add(`<${name}> element`);
    if (closing) return '';
    const unread = attributes.replace(ATTRIBUTE, (_attribute, key, double, single) => {
      const value = double ?? single;
      const local = key.slice(key.indexOf(':') + 1).toLowerCase();
      if (key === 'xmlns' || key.startsWith('xmlns:')) {
        if (value !== SVG_NAMESPACE && value !== XLINK_NAMESPACE) findings.add(`${key} namespace`);
      } else if (local.startsWith('on')) findings.add(`${key} handler`);
      else if (local === 'href' || local === 'src' || local === 'base') {
        if (!value.startsWith('#')) findings.add(`${key} reference outside the document`);
      } else if (value.includes('\\') || /url\(\s*(?!#)/iu.test(value) || /@import|expression\(/iu.test(value)) {
        findings.add(`${key} reference outside the document`);
      }
      return '';
    });
    if (unread.replace(/\/\s*$/u, '').trim()) findings.add(`malformed <${name}> attributes`);
    return '';
  });
  if (rest.includes('<')) findings.add('malformed markup');
  return [...findings];
}
