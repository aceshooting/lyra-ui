import type { GemstoneKey } from '../theme/gemstones-data.js';
import type { LyraMessageKey } from './localization-types.js';

/** Localization catalog key for each gemstone. */
export const GEMSTONE_LABEL_KEYS: Readonly<Record<GemstoneKey, LyraMessageKey>> = {
  emerald: 'styleAccentEmerald',
  peridot: 'styleAccentPeridot',
  topaz: 'styleAccentTopaz',
  ruby: 'styleAccentRuby',
  tourmaline: 'styleAccentTourmaline',
  amethyst: 'styleAccentAmethyst',
  aquamarine: 'styleAccentAquamarine',
  sapphire: 'styleAccentSapphire',
  hematite: 'styleAccentHematite',
};
