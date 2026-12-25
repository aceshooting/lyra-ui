/** Character sets of metafile fonts whose bytes are not Western text, by their Windows number. */
const ENCODINGS: Readonly<Record<number, string>> = {
  77: 'macintosh', 128: 'shift_jis', 129: 'euc-kr', 134: 'gbk', 136: 'big5', 161: 'windows-1253', 162: 'windows-1254',
  163: 'windows-1258', 177: 'windows-1255', 178: 'windows-1256', 186: 'windows-1257', 204: 'windows-1251',
  222: 'windows-874', 238: 'windows-1250',
};
const WESTERN = 'windows-1252';

/** The Symbol font's characters from 0x20 to 0x7f, then from 0xa0 to 0xff. */
const SYMBOLS = [
  ' !∀#∃%&∋()∗+,−./0123456789:;<=>?≅ΑΒΧΔΕΦΓΗΙϑΚΛΜΝΟΠΘΡΣΤΥςΩΞΨΖ[∴]⊥_‾αβχδεφγηιϕκλμνοπθρστυϖωξψζ{|}∼ ',
  '€ϒ′≤⁄∞ƒ♣♦♥♠↔←↑→↓°±″≥×∝∂•÷≠≡≈…⏐⎯↵ℵℑℜ℘⊗⊕∅∩∪⊃⊇⊄⊂⊆∈∉∠∇®©™∏√⋅¬∧∨⇔⇐⇑⇒⇓◊⟨®©™∑⎛⎜⎝⎡⎢⎣⎧⎨⎩⎪ ⟩∫⌠⎮⌡⎞⎟⎠⎤⎥⎦⎫⎬⎭ ',
] as const;

const decoders = new Map<string, TextDecoder>();

/** The encoding of a font's byte text; `symbol` for the Symbol font and its equation variant. */
export function fontEncoding(charset: number, face: string): string {
  return /^(?:euclid )?symbol\b/i.test(face) ? 'symbol' : ENCODINGS[charset] ?? WESTERN;
}

/** Text in a Symbol font names glyph positions, sometimes moved into the private range at U+F000. */
export function symbolText(text: string): string {
  return text.replace(/[\x20-\x7f\xa0-\xff\uf020-\uf07f\uf0a0-\uf0ff]/g, (character) => {
    const code = character.charCodeAt(0) & 0xff;
    return code < 0x80 ? SYMBOLS[0][code - 0x20]! : SYMBOLS[1][code - 0xa0]!;
  });
}

export function decodeFontText(encoding: string, bytes: Uint8Array): string {
  // Western text keeps the Symbol font's positions, which avoid the range where the two differ.
  if (encoding === 'symbol') return symbolText(decodeFontText(WESTERN, bytes));
  let decoder = decoders.get(encoding);
  if (!decoder) {
    decoder = new TextDecoder(encoding);
    decoders.set(encoding, decoder);
  }
  return decoder.decode(bytes);
}

/** The distance per character, from one per byte: the first of two bytes carries the character's. */
export function characterAdvances(encoding: string, bytes: Uint8Array, advances: readonly number[]): readonly number[] {
  if (!['shift_jis', 'euc-kr', 'gbk', 'big5'].includes(encoding)) return advances;
  const joined: number[] = [];
  for (let index = 0; index < advances.length; index += 1) {
    const byte = bytes[index]!;
    // Shift JIS has single-byte letters between its two ranges of first bytes.
    const pair = byte > 0x80 && !(encoding === 'shift_jis' && byte >= 0xa0 && byte < 0xe0);
    joined.push(advances[index]! + (pair ? advances[index + 1] ?? 0 : 0));
    if (pair) index += 1;
  }
  return joined;
}
