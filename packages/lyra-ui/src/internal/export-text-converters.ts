import type { ComplexAttributeConverter } from 'lit';

/** Field separator a component forwards to its embedded `<lr-export-button>`. */
type ExportDelimiter = ',' | ';' | '\t' | 'auto';
/** Decimal mark a component forwards to its embedded `<lr-export-button>`. */
type ExportDecimal = '.' | ',' | 'auto';
/** Row terminator a component forwards to its embedded `<lr-export-button>`. */
type ExportLineEnding = '\n' | '\r\n';

/** Attribute converter for a forwarded CSV delimiter: `tab` (or a tab character), `;`, `auto`,
 *  anything else `,` -- the same reading `<lr-export-button delimiter>` applies. */
export const exportDelimiterConverter: ComplexAttributeConverter<ExportDelimiter> = {
  fromAttribute: (value) => {
    const raw = value ?? '';
    if (raw === '\t') return '\t';
    const v = raw.trim().toLowerCase();
    if (v === 'tab') return '\t';
    return v === ';' || v === 'auto' ? v : ',';
  },
};

/** Attribute converter for a CSV decimal mark: `.`, `,` or `auto` (any ASCII case, trimmed);
 *  blank, removed or anything else is unset -- the reading `<lr-export-button decimal>` applies. */
export const exportDecimalConverter: ComplexAttributeConverter<ExportDecimal | undefined> = {
  fromAttribute: (value) => {
    const v = (value ?? '').trim().toLowerCase();
    return v === '.' || v === ',' || v === 'auto' ? v : undefined;
  },
};

/** Attribute converter for a forwarded CSV row terminator: `lf` (or a line feed) is `\n`,
 *  anything else CRLF -- the same reading `<lr-export-button line-ending>` applies. */
export const exportLineEndingConverter: ComplexAttributeConverter<ExportLineEnding> = {
  fromAttribute: (value) => {
    const raw = value ?? '';
    if (raw === '\n') return '\n';
    return raw.trim().toLowerCase() === 'lf' ? '\n' : '\r\n';
  },
};
