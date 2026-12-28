// Geometric bounding box of inline SVG markup (stroke excluded: a uniform stroke widens every side
// equally, so it never moves the centre). Curves and arcs are sampled, which is exact to well under
// a hundredth of a viewBox unit for the 24-unit icon set.

const SAMPLES = 96;
const numberPattern = /[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/giu;

function numbers(text) {
  return (text.match(numberPattern) ?? []).map(Number);
}

function attributes(source) {
  const attrs = {};
  for (const match of source.matchAll(/([a-z][a-z0-9-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/giu)) {
    attrs[match[1]] = match[2] ?? match[3];
  }
  return attrs;
}

const pathToken = /[a-z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/iuy;
const pathSeparator = /[\s,]*/uy;
const pathFlag = /[01]/uy;

/** Path commands and numbers. An arc's two flags are one digit each, so `0110` is `0`, `1`, `10`. */
function pathTokens(d) {
  const tokens = [];
  let command = '';
  let argument = 0;
  let index = 0;
  while (index < d.length) {
    pathSeparator.lastIndex = index;
    pathSeparator.exec(d);
    index = pathSeparator.lastIndex;
    if (index >= d.length) break;
    const isFlag = /^a$/iu.test(command) && (argument % 7 === 3 || argument % 7 === 4);
    const pattern = isFlag ? pathFlag : pathToken;
    pattern.lastIndex = index;
    const token = pattern.exec(d)?.[0];
    if (token === undefined) throw new Error(`unreadable path data at offset ${index} in ${d}`);
    index = pattern.lastIndex;
    tokens.push(token);
    if (/^[a-z]$/iu.test(token)) {
      command = token;
      argument = 0;
    } else argument += 1;
  }
  return tokens;
}

/** Splits path data into absolute points along every segment. */
function pathPoints(d) {
  const points = [];
  const tokens = pathTokens(d);
  let index = 0;
  let command = '';
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  let lastControl = null;
  let lastQuadratic = null;
  const take = () => Number(tokens[index++]);
  const isNumber = () => index < tokens.length && !/^[a-z]$/iu.test(tokens[index]);
  const bezier = (p0, p1, p2, p3) => {
    for (let i = 1; i <= SAMPLES; i += 1) {
      const t = i / SAMPLES;
      const u = 1 - t;
      points.push([
        u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
        u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
      ]);
    }
  };
  const quadratic = (q, end) => {
    const third = (from) => [from[0] + (2 / 3) * (q[0] - from[0]), from[1] + (2 / 3) * (q[1] - from[1])];
    bezier([x, y], third([x, y]), third(end), end);
    [x, y] = end;
    lastControl = null;
    lastQuadratic = q;
  };
  const arc = (rx, ry, rotation, largeArc, sweep, x2, y2) => {
    // SVG omits an arc whose endpoints coincide; its centre would be undefined.
    if (x === x2 && y === y2) return;
    // SVG implementation notes F.6.5: endpoint to centre parameterisation.
    const phi = (rotation * Math.PI) / 180;
    const cos = Math.cos(phi);
    const sin = Math.sin(phi);
    const dx = (x - x2) / 2;
    const dy = (y - y2) / 2;
    const x1p = cos * dx + sin * dy;
    const y1p = -sin * dx + cos * dy;
    rx = Math.abs(rx);
    ry = Math.abs(ry);
    if (rx === 0 || ry === 0) { points.push([x2, y2]); return; }
    const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
    if (lambda > 1) { rx *= Math.sqrt(lambda); ry *= Math.sqrt(lambda); }
    const numerator = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
    const denominator = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
    const factor = (largeArc === sweep ? -1 : 1) * Math.sqrt(Math.max(0, numerator / denominator));
    const cxp = (factor * rx * y1p) / ry;
    const cyp = (-factor * ry * x1p) / rx;
    const cx = cos * cxp - sin * cyp + (x + x2) / 2;
    const cy = sin * cxp + cos * cyp + (y + y2) / 2;
    const angle = (ux, uy, vx, vy) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    const theta1 = angle(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
    let delta = angle((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
    if (!sweep && delta > 0) delta -= 2 * Math.PI;
    if (sweep && delta < 0) delta += 2 * Math.PI;
    for (let i = 1; i <= SAMPLES; i += 1) {
      const theta = theta1 + (delta * i) / SAMPLES;
      points.push([
        cx + rx * Math.cos(theta) * cos - ry * Math.sin(theta) * sin,
        cy + rx * Math.cos(theta) * sin + ry * Math.sin(theta) * cos,
      ]);
    }
  };
  while (index < tokens.length) {
    if (!isNumber()) command = tokens[index++];
    const relative = command === command.toLowerCase();
    const ox = relative ? x : 0;
    const oy = relative ? y : 0;
    if (!/^[qt]$/iu.test(command)) lastQuadratic = null;
    switch (command.toUpperCase()) {
      case 'M':
        x = ox + take(); y = oy + take(); startX = x; startY = y; points.push([x, y]);
        command = relative ? 'l' : 'L'; lastControl = null; break;
      case 'L': x = ox + take(); y = oy + take(); points.push([x, y]); lastControl = null; break;
      case 'H': x = (relative ? x : 0) + take(); points.push([x, y]); lastControl = null; break;
      case 'V': y = (relative ? y : 0) + take(); points.push([x, y]); lastControl = null; break;
      case 'C': {
        const c1 = [ox + take(), oy + take()];
        const c2 = [ox + take(), oy + take()];
        const end = [ox + take(), oy + take()];
        bezier([x, y], c1, c2, end); [x, y] = end; lastControl = c2; break;
      }
      case 'S': {
        const c1 = lastControl ? [2 * x - lastControl[0], 2 * y - lastControl[1]] : [x, y];
        const c2 = [ox + take(), oy + take()];
        const end = [ox + take(), oy + take()];
        bezier([x, y], c1, c2, end); [x, y] = end; lastControl = c2; break;
      }
      case 'Q': {
        const q = [ox + take(), oy + take()];
        const end = [ox + take(), oy + take()];
        quadratic(q, end); break;
      }
      case 'T': {
        const q = lastQuadratic ? [2 * x - lastQuadratic[0], 2 * y - lastQuadratic[1]] : [x, y];
        quadratic(q, [ox + take(), oy + take()]); break;
      }
      case 'A': {
        const rx = take(); const ry = take(); const rotation = take(); const large = take(); const sweep = take();
        const x2 = ox + take(); const y2 = oy + take();
        arc(rx, ry, rotation, large, sweep, x2, y2); x = x2; y = y2; lastControl = null; break;
      }
      case 'Z': command = ''; x = startX; y = startY; points.push([x, y]); lastControl = null; break;
      default: throw new Error(`unsupported path command ${command} in ${d}`);
    }
  }
  return points;
}

/** Every point of one shape element's geometry. */
function shapePoints(tag, source) {
  const a = attributes(source);
  const n = (name) => Number(a[name] ?? 0);
  switch (tag) {
    case 'path': return pathPoints(a.d ?? '');
    case 'line': return [[n('x1'), n('y1')], [n('x2'), n('y2')]];
    case 'polyline':
    case 'polygon': {
      const values = numbers(a.points ?? '');
      const points = [];
      for (let i = 0; i + 1 < values.length; i += 2) points.push([values[i], values[i + 1]]);
      return points;
    }
    case 'circle': return [[n('cx') - n('r'), n('cy') - n('r')], [n('cx') + n('r'), n('cy') + n('r')]];
    case 'ellipse': return [[n('cx') - n('rx'), n('cy') - n('ry')], [n('cx') + n('rx'), n('cy') + n('ry')]];
    case 'rect': return [[n('x'), n('y')], [n('x') + n('width'), n('y') + n('height')]];
    default: return [];
  }
}

/** Bounding box `{ minX, minY, maxX, maxY, cx, cy }` of the shapes in `markup`. */
export function inkBox(markup) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const match of markup.matchAll(/<(path|line|polyline|polygon|circle|ellipse|rect)\b([^>]*)>/giu)) {
    for (const [px, py] of shapePoints(match[1].toLowerCase(), match[2])) {
      minX = Math.min(minX, px); maxX = Math.max(maxX, px);
      minY = Math.min(minY, py); maxY = Math.max(maxY, py);
    }
  }
  return { minX, minY, maxX, maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2 };
}
