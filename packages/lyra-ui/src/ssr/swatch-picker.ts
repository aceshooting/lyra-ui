import { LyraSwatchPicker } from '../components/lr-swatch-picker.js';
import { setSwatchGemstoneAssets } from '../components/forms/swatch-picker/swatch-gemstone-assets.js';
import { gemstoneGlyph, gemstoneSelectedGlyphStyles } from '../theme/gemstones.js';

setSwatchGemstoneAssets({ gemstoneGlyph, gemstoneSelectedGlyphStyles });
// Ensure Lit finalizes its static styles even in a server registry that reads no attributes.
void LyraSwatchPicker.observedAttributes;
LyraSwatchPicker.elementStyles = [...LyraSwatchPicker.elementStyles, gemstoneSelectedGlyphStyles];

export * from '../components/lr-swatch-picker.js';
