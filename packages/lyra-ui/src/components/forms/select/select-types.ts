import {
  literalSetConverter,
  optionalLiteralSetConverter,
} from '../../../internal/converters.js';
import type { PlaceSync } from '../../../internal/positioner.js';
import type { LyraAppearance } from '../../../internal/variants.js';
import type { LyraOption } from '../combobox/option.class.js';

/** Renders one selected option's chip in `multiple` mode. Whatever it returns replaces the
 *  built-in `[part='tag']` chip for that option, so a caller that wants the default styling
 *  hooks declares `part="tag"` on its own root node. A returned string renders as **text**,
 *  never as markup. */
export type LyraSelectTagRenderer = (
  option: LyraOption,
  index: number,
) => unknown;

/** Sentinel returned when no custom tag renderer applies for an option. */
export const NO_CUSTOM_TAG = Symbol('select-no-custom-tag');

/** Converter for `<lr-select>`'s reflected `appearance` attribute. */
export const SELECT_APPEARANCE = literalSetConverter<LyraAppearance>(
  ['accent', 'filled', 'outlined', 'filled-outlined', 'plain'],
  'outlined',
);

/** Converter for `<lr-select>`'s reflected `sync` popup-dimension attribute. */
export const SELECT_SYNC = optionalLiteralSetConverter<PlaceSync>([
  'width',
  'height',
  'both',
]);
