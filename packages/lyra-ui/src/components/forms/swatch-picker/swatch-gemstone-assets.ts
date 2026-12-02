type SwatchGemstoneAssets = Pick<
  typeof import('../../../theme/gemstones.js'),
  'gemstoneGlyph' | 'gemstoneSelectedGlyphStyles'
>;

let assets: SwatchGemstoneAssets | undefined;
let pending: Promise<void> | undefined;

export function getSwatchGemstoneAssets(): SwatchGemstoneAssets | undefined {
  return assets;
}

/** Server registration provides the assets before Lit renders synchronously. */
export function setSwatchGemstoneAssets(value: SwatchGemstoneAssets): void {
  assets = value;
}

/** A missing decorative asset leaves ordinary swatches available and can retry on a later update. */
export function loadSwatchGemstoneAssets(): Promise<void> | undefined {
  if (assets) return undefined;
  return pending ??= import('../../../theme/gemstones.js')
    .then(setSwatchGemstoneAssets, () => undefined)
    .finally(() => { pending = undefined; });
}
