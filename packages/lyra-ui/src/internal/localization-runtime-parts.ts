/** One rich slot in {@link resolveLocalizedSlots} output. */
export interface LocalizedSlot {
  readonly slot: string;
}

/**
 * Returns the text around one rich localized interpolation. `interpolate` must resolve the
 * message through the normal localization values argument with its supplied marker as the rich
 * value. The marker is selected outside the translated template so repeated and omitted
 * placeholders remain well-defined without parsing a localization token by hand. Sentinel
 * selection is linear in the template with fixed auxiliary bounds; the marker is at most two
 * UTF-16 code units even for an adversarial template containing every one-unit candidate.
 */
export function resolveLocalizedParts(
  template: string,
  interpolate: (marker: string) => string,
): string[] {
  const marker = selectAbsentMarker(template);
  return interpolate(marker).split(marker);
}

/**
 * Like {@link resolveLocalizedParts} for several rich values: `interpolate` receives one distinct
 * marker per name and returns the localized message. The result is the message's text runs and
 * `{ slot }` entries in translated order; empty text runs are dropped, and a placeholder the
 * translation repeats or omits appears that many times.
 */
export function resolveLocalizedSlots(
  template: string,
  names: readonly string[],
  interpolate: (markers: Readonly<Record<string, string>>) => string,
): Array<string | LocalizedSlot> {
  const markers: Record<string, string> = Object.create(null) as Record<string, string>;
  const byMarker = new Map<string, string>();
  let seen = template;
  for (const name of names) {
    if (Object.prototype.hasOwnProperty.call(markers, name)) continue;
    const marker = selectAbsentMarker(seen);
    markers[name] = marker;
    byMarker.set(marker, name);
    seen += marker;
  }
  const text = interpolate(markers);
  const out: Array<string | LocalizedSlot> = [];
  let start = 0;
  for (;;) {
    let at = -1;
    let found = '';
    for (const marker of byMarker.keys()) {
      const index = text.indexOf(marker, start);
      if (index !== -1 && (at === -1 || index < at)) {
        at = index;
        found = marker;
      }
    }
    if (at === -1) break;
    if (at > start) out.push(text.slice(start, at));
    out.push({ slot: byMarker.get(found)! });
    start = at + found.length;
  }
  if (start < text.length) out.push(text.slice(start));
  return out;
}

function selectAbsentMarker(template: string): string {
  const privateUse = new Set<number>();
  for (let index = 0; index < template.length; index += 1) {
    const code = template.charCodeAt(index);
    if (code >= 0xe000 && code <= 0xf8ff) privateUse.add(code);
  }
  let marker = '';
  for (let code = 0xe000; code <= 0xf8ff; code += 1) {
    if (!privateUse.has(code)) {
      marker = String.fromCharCode(code);
      break;
    }
  }
  if (!marker) {
    // An input containing every BMP private-use code point is already at least 6,400 code units.
    // Find any absent code unit in one bounded table; if the input contains all 65,536, choose a
    // missing adjacent pair from the least-frequent first unit. Browser string-size ceilings make
    // a missing follower inevitable, while keeping the sentinel at one or two code units.
    const counts = new Uint32Array(65_536);
    for (let index = 0; index < template.length; index += 1) {
      const code = template.charCodeAt(index);
      counts[code] = counts[code]! + 1;
    }
    let leastCode = 0;
    let leastCount = Number.POSITIVE_INFINITY;
    for (let code = 0; code < counts.length; code += 1) {
      const count = counts[code]!;
      if (count === 0) {
        marker = String.fromCharCode(code);
        break;
      }
      if (count < leastCount) {
        leastCode = code;
        leastCount = count;
      }
    }
    if (!marker) {
      const followers = new Uint8Array(65_536);
      for (let index = 0; index + 1 < template.length; index += 1) {
        if (template.charCodeAt(index) === leastCode) {
          followers[template.charCodeAt(index + 1)] = 1;
        }
      }
      let follower = 0;
      while (follower < followers.length && followers[follower] !== 0)
        follower += 1;
      // A JavaScript string cannot contain all 2^32 ordered UTF-16 pairs in supported engines.
      marker = String.fromCharCode(
        leastCode,
        follower < followers.length ? follower : leastCode,
      );
    }
  }
  return marker;
}
