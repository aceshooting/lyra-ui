/**
 * What the declarations of a picture can refer to. Which declaration wins is not decided: every one counts, and an
 * inherited reference ends only when all that is written for the property is `none`, a color or a plain `url(#id)`.
 * Everything else counts as the most expensive reference of the picture.
 */

export const INHERITED_REFERENCES = ['fill', 'stroke', 'marker-start', 'marker-mid', 'marker-end'] as const;
export type InheritedReference = typeof INHERITED_REFERENCES[number];
/** What a property sets; the shorthand sets every marker. */
const SETS: Readonly<Record<string, readonly InheritedReference[]>> = {
  fill: ['fill'], stroke: ['stroke'], marker: ['marker-start', 'marker-mid', 'marker-end'],
  'marker-start': ['marker-start'], 'marker-mid': ['marker-mid'], 'marker-end': ['marker-end'],
};

/** `end`: refers to nothing. `inherit`: the value of the parent. `keep`: a color, or nothing at all. `unknown`: anything. */
export type ReferenceMeaning = { readonly id: string } | 'end' | 'inherit' | 'keep' | 'unknown';

/** A declaration as written, without comments. The property is empty when the text is not a declaration. */
export type StyleDeclaration = readonly [property: string, value: string];

export interface StyleEffect {
  /** Every value that is written for an inherited property. */
  readonly values: ReadonlyMap<InheritedReference, readonly ReferenceMeaning[]>;
  /** The ids that other properties refer to, once for each time. */
  readonly urls: readonly string[];
  /** The points of a `d` declaration; infinite when they are written elsewhere. */
  readonly vertices: number;
  /** Whether any property may refer to any part of the picture. */
  readonly unknown: boolean;
}

export const NO_EFFECT: StyleEffect = { values: new Map(), urls: [], vertices: 0, unknown: false };
export const UNKNOWN_EFFECT: StyleEffect = { ...NO_EFFECT, vertices: Infinity, unknown: true };

const NAMED_COLORS = new Set((
  'aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue '
  + 'blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue '
  + 'darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid '
  + 'darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink '
  + 'deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold '
  + 'goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush '
  + 'lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey '
  + 'lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime '
  + 'limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen '
  + 'mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin '
  + 'navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise '
  + 'palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue '
  + 'saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow '
  + 'springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen'
).split(' '));
const SYSTEM_COLORS = new Set(('activetext buttonborder buttonface buttontext canvas canvastext field fieldtext graytext highlight '
  + 'highlighttext linktext mark marktext selecteditem selecteditemtext visitedtext window windowtext').split(' '));

/** Properties that never refer to a part of the picture, whatever their value is. */
const HARMLESS_PROPERTIES = new Set((
  'alignment-baseline baseline-shift color color-interpolation color-interpolation-filters color-profile color-rendering cursor cx cy direction '
  + 'display dominant-baseline fill-opacity fill-rule clip-rule flood-color flood-opacity font font-family font-feature-settings '
  + 'font-kerning font-size font-size-adjust font-stretch font-style font-synthesis font-variant font-variant-alternates '
  + 'font-variant-caps font-variant-east-asian font-variant-ligatures font-variant-numeric font-variant-position '
  + 'font-variation-settings font-weight glyph-orientation-horizontal glyph-orientation-vertical height image-rendering '
  + 'isolation letter-spacing lighting-color line-height mix-blend-mode opacity overflow paint-order pointer-events r rx ry '
  + 'shape-rendering stop-color stop-opacity stroke-dasharray stroke-dashoffset stroke-linecap stroke-linejoin '
  + 'stroke-miterlimit stroke-opacity stroke-width text-align text-anchor text-decoration text-indent text-orientation '
  + 'text-rendering text-transform transform transform-box transform-origin unicode-bidi vector-effect visibility white-space '
  + 'width word-spacing writing-mode x y'
).split(' '));
/** Functions that compute their value from what stands in their brackets. */
const PLAIN_FUNCTIONS = new Set((
  'rgb rgba hsl hsla hwb lab lch oklab oklch blur brightness contrast drop-shadow grayscale hue-rotate invert opacity saturate '
  + 'sepia circle ellipse inset polygon path rect xywh calc min max clamp matrix matrix3d rotate scale scalex scaley skew skewx '
  + 'skewy translate translatex translatey linear-gradient radial-gradient cubic-bezier steps format local'
).split(' '));

const NUMBER_TOKEN = /[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g;
const PATH_VERTEX_TOKEN = /[Zz]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g;
// Ids of letters, digits and few signs; with quotes also spaces and brackets. Browsers read every such `url()` alike.
const ID = '[\\w.:%/+@$&,\\u00a1-\\uffff-]+', QUOTED = ID.replace('/', '/()'), LOCAL_URL = `url\\([ \\t\\n\\r\\f]*(?:\\x27#(${QUOTED}(?: +${QUOTED})*)\\x27|\\x22#(${QUOTED}(?: +${QUOTED})*)\\x22|#(${ID}))[ \\t\\n\\r\\f]*\\)`;
const ONE_LOCAL_URL = new RegExp(`^${LOCAL_URL}$`, 'i');
// In quotes every other sign is part of the id too. This only finds addresses and ends no inherited reference.
const TEXT = '[^\\x00-\\x08\\n-\\x1f\\\\\\x7f-\\x9f', FOUND_URL = `url\\([ \\t\\n\\r\\f]*(?:\\x27#(${TEXT}\\x27]+)\\x27|\\x22#(${TEXT}\\x22]+)\\x22|#(${ID}))[ \\t\\n\\r\\f]*\\)`;
const LOCAL_URL_OR_STRING = new RegExp(`(?<![\\w\\u0080-\\uffff-])${FOUND_URL}|\\x27[^\\x27]*\\x27|\\x22[^\\x22]*\\x22`, 'gi');
const FUNCTION_NAME = /([\w\u0080-\uffff-]*)\(/g;
const WIDE_KEYWORD = /(?:^|[^\w\u0080-\uffff-])(?:inherit|unset|revert|revert-layer)(?![\w\u0080-\uffff-])/i;
const PATH_VALUE = /^path\([ \t\n\r\f]*(?:(?:evenodd|nonzero)[ \t\n\r\f]*,[ \t\n\r\f]*)?(\x27[^\x27]*\x27|\x22[^\x22]*\x22)[ \t\n\r\f]*\)$/i;

/** Lower-cases ASCII letters only, as CSS does: a Kelvin sign is not a `k`. */
export function asciiLower(value: string): string {
  return value.replace(/[A-Z]+/g, letters => letters.toLowerCase());
}

export function trimCss(value: string): string {
  let start = 0, end = value.length;
  while (start < end && ' \t\n\r\f'.includes(value[start]!)) start++;
  while (end > start && ' \t\n\r\f'.includes(value[end - 1]!)) end--;
  return value.slice(start, end);
}

function countTokens(pattern: RegExp, value: string): number {
  let count = 0;
  pattern.lastIndex = 0;
  while (pattern.exec(value)) count++;
  return count;
}

export const pathVertices = (d: string): number => Math.max(2, countTokens(PATH_VERTEX_TOKEN, d));
export const pointVertices = (points: string): number => Math.max(2, Math.ceil(countTokens(NUMBER_TOKEN, points) / 2) + 1);

/** The meaning of a value of an inherited property, without `!important`. */
export function referenceMeaning(property: InheritedReference, raw: string): ReferenceMeaning {
  const value = trimCss(raw), url = ONE_LOCAL_URL.exec(value), word = asciiLower(value);
  if (url) return { id: (url[1] ?? url[2] ?? url[3])! };
  if (word === 'none' || word === 'initial') return 'end';
  if (word === 'inherit' || word === 'unset') return 'inherit';
  if (!word) return 'keep';
  if (property !== 'fill' && property !== 'stroke') return 'unknown';
  if (word === 'transparent' || word === 'currentcolor' || NAMED_COLORS.has(word) || /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(word)) return 'end';
  // An invalid color changes nothing, so these do not end an inherited reference.
  return SYSTEM_COLORS.has(word) || /^(?:#[0-9a-f]*|(?:rgb|hsl)a?\([\d.,%/ \t\n\r\f+-]*\))$/.test(word) ? 'keep' : 'unknown';
}

/** The ids that the value of another property refers to; null when it can name its target elsewhere. */
function valueTargets(property: string, value: string): readonly string[] | null {
  const ids: string[] = [];
  const rest = value.replace(LOCAL_URL_OR_STRING, (_token, single?: string, double?: string, bare?: string) => {
    const id = single ?? double ?? bare;
    if (id) ids.push(id);
    return ' ';
  });
  if (HARMLESS_PROPERTIES.has(property)) return ids;
  if (rest.includes('\\') || WIDE_KEYWORD.test(rest)) return null;
  for (const [, name] of rest.matchAll(FUNCTION_NAME)) if (!PLAIN_FUNCTIONS.has(asciiLower(name!))) return null;
  return ids;
}

/** What a list of declarations can do. None of them replaces another one, whatever their order and importance. */
export function styleEffect(declarations: readonly StyleDeclaration[] | null): StyleEffect {
  if (!declarations) return UNKNOWN_EFFECT;
  if (!declarations.length) return NO_EFFECT;
  const values = new Map<InheritedReference, ReferenceMeaning[]>(), urls: string[] = [];
  let vertices = 0;
  for (const [name, text] of declarations) {
    if (name.startsWith('--')) continue;
    const value = trimCss(trimCss(text).replace(/![ \t\n\r\f]*important$/i, ''));
    if (Object.hasOwn(SETS, name)) {
      for (const property of SETS[name]!) {
        const known = values.get(property), meaning = referenceMeaning(property, value);
        if (known) known.push(meaning); else values.set(property, [meaning]);
      }
    } else if (name === 'd') {
      const path = PATH_VALUE.exec(value);
      if (path) vertices = Math.max(vertices, pathVertices(path[1]!));
      else if (asciiLower(value) !== 'none') vertices = Infinity;
    } else {
      const targets = name && name !== 'all' ? valueTargets(name, value) : null;
      if (!targets) return UNKNOWN_EFFECT;
      for (const id of targets) urls.push(id);
    }
  }
  return { values, urls, vertices, unknown: false };
}
