import { referenceText, tokenizeFormula, type FormulaToken } from './formula-tokens.js';
import { XLSX_LIMITS } from './limits.js';
import type { XlsxCellRefusalCode } from './types.js';

/** Functions added after the format was fixed. Files store them with a prefix, or a program shows `#NAME?`. */
const prefixed = new Set((
  'ACOT ACOTH AGGREGATE ARABIC BASE BETA.DIST BETA.INV BINOM.DIST BINOM.DIST.RANGE BINOM.INV BITAND BITLSHIFT BITOR BITRSHIFT BITXOR ' +
  'CEILING.MATH CEILING.PRECISE CHISQ.DIST CHISQ.DIST.RT CHISQ.INV CHISQ.INV.RT CHISQ.TEST COMBINA CONCAT CONFIDENCE.NORM CONFIDENCE.T ' +
  'COT COTH COVARIANCE.P COVARIANCE.S CSC CSCH DAYS DECIMAL ENCODEURL ERF.PRECISE ERFC.PRECISE EXPON.DIST F.DIST F.DIST.RT F.INV F.INV.RT ' +
  'F.TEST FILTERXML FLOOR.MATH FLOOR.PRECISE FORECAST.ETS FORECAST.ETS.CONFINT FORECAST.ETS.SEASONALITY FORECAST.ETS.STAT FORECAST.LINEAR ' +
  'FORMULATEXT GAMMA GAMMA.DIST GAMMA.INV GAMMALN.PRECISE GAUSS HYPGEOM.DIST IFNA IFS IMCOSH IMCOT IMCSC IMCSCH IMSEC IMSECH IMSINH IMTAN ' +
  'ISFORMULA ISOWEEKNUM LOGNORM.DIST LOGNORM.INV MAXIFS MINIFS MODE.SNGL MUNIT NEGBINOM.DIST NORM.DIST NORM.INV NORM.S.DIST NORM.S.INV ' +
  'NUMBERVALUE PDURATION PERCENTILE.EXC PERCENTILE.INC PERCENTRANK.EXC PERCENTRANK.INC PERMUTATIONA PHI POISSON.DIST QUARTILE.EXC ' +
  'QUARTILE.INC RANK.AVG RANK.EQ RRI SEC SECH SHEET SHEETS SKEW.P STDEV.P STDEV.S SWITCH T.DIST T.DIST.2T T.DIST.RT T.INV T.INV.2T T.TEST ' +
  'TEXTAFTER TEXTBEFORE TEXTJOIN UNICHAR UNICODE VALUETOTEXT VAR.P VAR.S WEIBULL.DIST XLOOKUP XMATCH XOR Z.TEST').split(' '));
/** Functions that contact a server, another program or a data connection, or run code. */
const unsafe = new Set(('CALL REGISTER REGISTER.ID RTD DDE EXEC EVALUATE SQL.REQUEST WEBSERVICE IMAGE STOCKHISTORY IMPORTCSV IMPORTTEXT ' +
  'TRANSLATE DETECTLANGUAGE COPILOT PY CUBEKPIMEMBER CUBEMEMBER CUBEMEMBERPROPERTY CUBERANKEDMEMBER CUBESET CUBESETCOUNT CUBEVALUE').split(' '));
/** Functions whose results fill other cells, or whose arguments are names of their own; both need more than a formula's text. */
const dynamic = new Set(('ANCHORARRAY ARRAYTOTEXT BYCOL BYROW CHOOSECOLS CHOOSEROWS DROP EXPAND FILTER GROUPBY HSTACK ISOMITTED LAMBDA LET ' +
  'MAKEARRAY MAP MODE.MULT PERCENTOF PIVOTBY RANDARRAY REDUCE REGEXEXTRACT REGEXREPLACE REGEXTEST SCAN SEQUENCE SINGLE SORT SORTBY TAKE ' +
  'TEXTSPLIT TOCOL TOROW TRIMRANGE UNIQUE VSTACK WRAPCOLS WRAPROWS').split(' '));
const storedPrefix = /^(_xlfn\.)?(_xlws\.)?/i;
const stackedPrefix = /^(?:_XLFN\.|_XLWS\.)+/;
const maxNesting = 64;

export type FormulaCheck = Readonly<{ ok: true; formula: string }> | Readonly<{ ok: false; code: XlsxCellRefusalCode }>;
const refused = (code: XlsxCellRefusalCode): FormulaCheck => ({ ok: false, code });

/**
 * Checks a typed formula, without its `=`, and returns the text to store. A formula that a spreadsheet program
 * could not read would make it repair the file, so everything doubtful is refused. `hasSheet` answers for the
 * worksheets of this workbook, whatever the letter case.
 */
export function checkFormula(input: string, hasSheet: (name: string) => boolean): FormulaCheck {
  const text = input.trim();
  if (!text || text.length > XLSX_LIMITS.formula || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|\p{Surrogate}/u.test(text)) return refused('invalid-formula');
  const tokens = tokenizeFormula(text);
  const policy = checkMeaning(text, tokens, hasSheet);
  if (policy) return refused(policy);
  if (!isComplete(text, tokens)) return refused('invalid-formula');
  const formula = tokens.map(token => {
    const qualifier = text.slice(token.start, token.body ?? token.start);
    if (token.kind === 'function') return qualifier + storedName(token.name!);
    if (token.reference) return qualifier + referenceText(token.reference);
    const own = text.slice(token.start, token.end);
    return token.kind === 'boolean' ? own.toUpperCase() : own;
  }).join('');
  return formula.length > XLSX_LIMITS.formula ? refused('invalid-formula') : { ok: true, formula };
}
function storedName(name: string): string {
  const match = /^(?:(_xlfn\.)?(_xlws\.)?)(.+)$/i.exec(name);
  const base = (match?.[3] ?? name).toUpperCase();
  const xlfn = match?.[1] ? '_xlfn.' : '', xlws = match?.[2] ? '_xlws.' : '';
  if (xlfn || xlws) return `${xlfn}${xlws}${base}`;
  return prefixed.has(base) ? `_xlfn.${base}` : base;
}

function previousNonSpace(tokens: readonly FormulaToken[], from: number): number {
  for (let at = from - 1; at >= 0; at--) if (tokens[at]!.kind !== 'space') return at;
  return -1;
}

function checkMeaning(text: string, tokens: readonly FormulaToken[], hasSheet: (name: string) => boolean): XlsxCellRefusalCode | null {
  let unsupported = false, invalid = false;
  for (const [index, token] of tokens.entries()) {
    const previous = tokens[index - 1];
    if (token.kind === 'bracket') {
      // `Table[Column]` follows a name; `[Book]Sheet!A1` stands alone.
      if (previous?.kind !== 'name') return 'unsafe-formula';
      unsupported = true;
    } else if (token.kind === 'unknown') {
      // A `|` or `!` outside a reference addresses another program.
      const own = text.slice(token.start, token.end);
      if (own.startsWith('|') || /^'[^]*[[\\]/.test(own)) return 'unsafe-formula';
      if (own === '@' || (own === '#' && previous?.kind === 'reference')) unsupported = true; else invalid = true;
    }
    if (token.sheet !== undefined) {
      if (/[[\]\\/|]/.test(token.sheet)) return 'unsafe-formula';
      const prev1 = previousNonSpace(tokens, index), prev2 = prev1 >= 0 ? previousNonSpace(tokens, prev1) : -1;
      if (token.sheet.includes(':')) unsupported = true;
      else if (prev1 >= 0 && tokens[prev1]!.kind === 'operator' && text[tokens[prev1]!.start] === ':' && prev2 >= 0 && tokens[prev2]!.kind === 'name') unsupported = true;
      else if (!hasSheet(token.sheet)) invalid = true;
    }
    if (token.kind === 'function') {
      const upper = token.name!.toUpperCase(), name = upper.replace(stackedPrefix, '');
      if (unsafe.has(name) || name.startsWith('_XLL.') || name.startsWith('_XLUDF.')) return 'unsafe-formula';
      if (dynamic.has(name) || token.sheet !== undefined) unsupported = true;
      else if (upper.replace(/^(?:_XLFN\.)?(?:_XLWS\.)?/, '') !== name) invalid = true;
    }
  }
  return unsupported ? 'unsupported-formula' : invalid ? 'invalid-formula' : null;
}

const operands = new Set(['text', 'number', 'boolean', 'error', 'reference', 'name']);
/** Whether operands, operators, separators and brackets alternate as a formula needs. */
function isComplete(text: string, tokens: readonly FormulaToken[]): boolean {
  const nesting: ('function' | 'group')[] = [];
  let wantsOperand = true, last = '';
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index]!, own = text.slice(token.start, token.end);
    if (token.kind === 'space') continue;
    if (operands.has(token.kind) || token.kind === 'function') {
      // Two operands side by side would be an intersection, which is rarely meant and easily a typing slip.
      if (!wantsOperand) return false;
      if (token.kind === 'function') {
        nesting.push('function');
        index++;
        last = 'open';
      } else { wantsOperand = false; last = 'operand'; }
    } else if (token.kind === 'open') {
      if (!wantsOperand) return false;
      nesting.push('group'); last = 'group';
    } else if (token.kind === 'close') {
      const opened = nesting.pop();
      // `F()` and `F(1,)` are complete; `()` and `(1+)` are not.
      if (!opened || (wantsOperand && !(opened === 'function' && (last === 'open' || last === 'comma')))) return false;
      wantsOperand = false; last = 'operand';
    } else if (token.kind === 'comma') {
      const inFunction = nesting.at(-1) === 'function';
      if (!nesting.length || (wantsOperand && !(inFunction && (last === 'open' || last === 'comma')))) return false;
      wantsOperand = true; last = inFunction ? 'comma' : 'union';
    } else if (token.kind === 'open-array') {
      const end = wantsOperand ? arrayEnd(text, tokens, index) : -1;
      if (end < 0) return false;
      index = end; wantsOperand = false; last = 'operand';
    } else if (token.kind === 'operator') {
      if (wantsOperand && own !== '+' && own !== '-') return false;
      if (own !== '%') { wantsOperand = true; last = 'operator'; }
    } else return false;
    if (nesting.length > maxNesting) return false;
  }
  return !wantsOperand && !nesting.length;
}
/** The closing token of an array constant such as `{1,"a";-2,TRUE}` with rows of equal length, or -1. */
function arrayEnd(text: string, tokens: readonly FormulaToken[], open: number): number {
  let width = -1, column = 0, value = false, signed = false;
  for (let index = open + 1; index < tokens.length; index++) {
    const token = tokens[index]!;
    if (token.kind === 'space') continue;
    if (token.kind === 'operator' && !value && !signed && /[+-]/.test(text[token.start]!)) signed = true;
    else if (['text', 'number', 'boolean', 'error'].includes(token.kind) && !value && (!signed || token.kind === 'number')) value = true;
    else if (value && (token.kind === 'comma' || token.kind === 'semicolon' || token.kind === 'close-array')) {
      column++; value = signed = false;
      if (token.kind === 'comma') continue;
      if (width >= 0 && width !== column) return -1;
      width = column; column = 0;
      if (token.kind === 'close-array') return index;
    } else return -1;
  }
  return -1;
}

/** A stored formula as a person writes it: without the prefix of a function this editor puts back when it saves. */
export function readableFormula(stored: string): string {
  if (!/_xl(?:fn|ws)\./i.test(stored)) return stored;
  return tokenizeFormula(stored).map(token => {
    const own = stored.slice(token.start, token.end);
    if (token.kind !== 'function') return own;
    const plain = own.replace(storedPrefix, '');
    return prefixed.has(plain.toUpperCase()) || dynamic.has(plain.toUpperCase()) ? plain : own;
  }).join('');
}
