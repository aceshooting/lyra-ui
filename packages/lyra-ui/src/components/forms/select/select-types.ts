import {
  literalSetConverter,
  optionalLiteralSetConverter,
} from '../../../internal/converters.js';
import type { PlaceSync } from '../../../internal/positioner.js';
import type { LyraAppearance } from '../../../internal/variants.js';
import type { LyraOption } from '../combobox/option.class.js';

/** Custom chip renderer for `multiple` mode. */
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
