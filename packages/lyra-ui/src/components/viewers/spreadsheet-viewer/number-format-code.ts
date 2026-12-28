/** The tokens of a number format code: without quoted literals, escaped and fill characters, and
 *  bracketed colors, conditions and locales. Elapsed-time brackets (`[h]`, `[mm]`, `[ss]`) stay. */
function formatTokens(code: string): string {
  return code
    .replace(/\x22[^\x22]*\x22/g, '')
    .replace(/[\\_*]./g, '')
    .replace(/\[(?![hms]+\])[^\]]*\]/gi, '')
    .replace(/general/gi, '');
}

/** @internal Whether a number format code displays a date or time. */
export function isDateFormatCode(code: string): boolean {
  return /[dmyhs]/i.test(formatTokens(code));
}

/** @internal Whether a number format code displays a time and no part of a date. An `m` beside hours or
 *  seconds, or in brackets, is a minute, and three or more are a month name. */
export function isTimeFormatCode(code: string): boolean {
  const tokens = formatTokens(code);
  return /[hs]|\[m+\]/i.test(tokens) && !/[dy]|mmm/i.test(tokens);
}

/** @internal A clock time as readers return it for the 1900 date system, on 31 December 1899. In the 1904
 *  system the same cell falls on that system's first day, 1 January 1904, which reads as a real date. */
export function clockTimeDate(date: Date): Date {
  const start = Date.UTC(1904, 0, 1);
  const time = date.getTime() - start;
  return time >= 0 && time < 86_400_000 ? new Date(Date.UTC(1899, 11, 31) + time) : date;
}
