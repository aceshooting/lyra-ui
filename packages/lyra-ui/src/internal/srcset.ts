function isAsciiWhitespace(ch: string): boolean {
  return ch === ' ' || ch === '\t' || ch === '\n' || ch === '\f' || ch === '\r';
}

/** HTML Living Standard srcset candidate scanner; preserves commas inside URLs such as `data:`
 *  URIs and CDN transform paths while respecting parenthesized descriptors. */
function scanSrcsetCandidates(srcset: string): Array<{ url: string; descriptors: string[] }> {
  const entries: Array<{ url: string; descriptors: string[] }> = [];
  const length = srcset.length;
  let pos = 0;

  while (pos < length) {
    while (pos < length && (isAsciiWhitespace(srcset[pos]!) || srcset[pos] === ',')) pos++;
    if (pos >= length) break;

    const urlStart = pos;
    while (pos < length && !isAsciiWhitespace(srcset[pos]!)) pos++;
    let url = srcset.slice(urlStart, pos);

    const descriptors: string[] = [];
    if (url.endsWith(',')) {
      let end = url.length;
      while (end > 0 && url[end - 1] === ',') end--;
      url = url.slice(0, end);
    } else {
      while (pos < length && isAsciiWhitespace(srcset[pos]!)) pos++;
      let inParens = false;
      let current = '';
      while (pos < length) {
        const ch = srcset[pos]!;
        if (inParens) {
          current += ch;
          if (ch === ')') inParens = false;
          pos++;
        } else if (isAsciiWhitespace(ch)) {
          if (current !== '') {
            descriptors.push(current);
            current = '';
          }
          pos++;
          while (pos < length && isAsciiWhitespace(srcset[pos]!)) pos++;
        } else if (ch === ',') {
          pos++;
          break;
        } else {
          if (ch === '(') inParens = true;
          current += ch;
          pos++;
        }
      }
      if (current !== '') descriptors.push(current);
    }

    if (url) entries.push({ url, descriptors });
  }
  return entries;
}

/** Largest-needed candidate of an `<img srcset>` list; blank when the list has no usable URL. */
export function chooseSrcsetCandidate(srcset: string, sizes: string, view: Window | null): string {
  const candidates: { url: string; width?: number; density?: number }[] = [];
  for (const { url, descriptors } of scanSrcsetCandidates(srcset)) {
    if (descriptors.length === 0) {
      candidates.push({ url, density: 1 });
      continue;
    }
    if (descriptors.length > 1) continue;
    const descriptor = descriptors[0]!;
    const widthMatch = /^(\d+)w$/.exec(descriptor);
    if (widthMatch) {
      const width = Number(widthMatch[1]);
      if (width > 0) candidates.push({ url, width });
      continue;
    }
    const densityMatch = /^(\d+(?:\.\d+)?|\.\d+)x$/.exec(descriptor);
    if (densityMatch) {
      const density = Number(densityMatch[1]);
      if (density > 0) candidates.push({ url, density });
    }
  }
  if (candidates.length === 0) return '';
  const ratio = view?.devicePixelRatio && Number.isFinite(view.devicePixelRatio) ? view.devicePixelRatio : 1;
  const viewport = view?.innerWidth && Number.isFinite(view.innerWidth) ? view.innerWidth : 1024;
  const length = /^\s*(\d+(?:\.\d+)?)(px|vw)\s*$/.exec(sizes);
  const cssWidth = length ? (length[2] === 'vw' ? (viewport * Number(length[1])) / 100 : Number(length[1])) : viewport;
  const sorted = [...candidates].sort(
    // Every candidate carries a width or a density.
    (a, b) => (a.width ?? a.density! * 1000) - (b.width ?? b.density! * 1000),
  );
  const hasWidths = sorted.some((candidate) => candidate.width !== undefined);
  const target = hasWidths ? cssWidth * ratio : ratio;
  const covering = sorted.find((candidate) => (hasWidths ? (candidate.width ?? 0) : candidate.density!) >= target);
  return (covering ?? sorted[sorted.length - 1]!).url;
}
