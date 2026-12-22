import { expect } from '@open-wc/testing';
import {
  LYRA_APPEARANCE_VALUES,
  LYRA_FRAME_VALUES,
  LYRA_LABEL_DISPLAY_VALUES,
  LYRA_LABEL_PLACEMENT_VALUES,
  appearanceConverter,
  frameConverter,
  isDenseSize,
  labelDisplayConverter,
  labelPlacementConverter,
  optionalAppearanceConverter,
  requiredSizeConverter,
  sizeConverter,
  variantConverter,
} from './variants.js';
import {
  LYRA_ORIENTATION_VALUES,
  horizontalOrientationConverter,
  verticalOrientationConverter,
} from './shared-unions.js';
import { LYRA_HEADING_LEVEL_VALUES, headingLevelConverter } from './heading-level.js';
import { IMAGE_FIT_VALUES, imageFitConverter, normalizeImageZoom } from './image-view.js';
import {
  FLOATING_PLACEMENTS,
  optionalAutoSizeConverter,
  optionalPlaceSyncConverter,
  placementConverter,
} from './positioner.js';

describe('shared vocabulary converters', () => {
  it('caches and normalizes variant, appearance, frame, size, and label converters', () => {
    expect(sizeConverter('m') === requiredSizeConverter).to.equal(true);
    expect(sizeConverter('m') === sizeConverter('m')).to.equal(true);
    expect(sizeConverter('s').normalize('bogus')).to.equal('s');
    expect(sizeConverter('m').normalize('small')).to.equal('small');

    expect(isDenseSize('2xs')).to.equal(true);
    expect(isDenseSize('xs')).to.equal(true);
    expect(isDenseSize('s')).to.equal(true);
    expect(isDenseSize('small')).to.equal(true);
    expect(isDenseSize('m')).to.equal(false);
    expect(isDenseSize('medium')).to.equal(false);
    expect(isDenseSize('l')).to.equal(false);
    expect(isDenseSize(undefined)).to.equal(false);

    expect(LYRA_FRAME_VALUES).to.deep.equal(['card', 'plain']);
    expect(frameConverter.normalize('plain')).to.equal('plain');
    expect(frameConverter.normalize('unknown')).to.equal('card');

    expect(LYRA_APPEARANCE_VALUES).to.deep.equal(['accent', 'filled', 'outlined', 'filled-outlined', 'plain']);
    expect(appearanceConverter('filled') === appearanceConverter('filled')).to.equal(true);
    expect(appearanceConverter('filled').normalize('bogus')).to.equal('filled');
    expect(optionalAppearanceConverter.normalize('plain')).to.equal('plain');
    expect(optionalAppearanceConverter.normalize('bogus')).to.equal(undefined);

    expect(variantConverter('brand') === variantConverter('brand')).to.equal(true);
    expect(variantConverter('brand').normalize('bogus')).to.equal('brand');

    expect(LYRA_LABEL_DISPLAY_VALUES).to.deep.equal(['visible', 'hidden']);
    expect(labelDisplayConverter.normalize('hidden')).to.equal('hidden');
    expect(labelDisplayConverter.normalize('bogus')).to.equal('visible');

    expect(LYRA_LABEL_PLACEMENT_VALUES).to.deep.equal(['top', 'start']);
    expect(labelPlacementConverter.normalize('start')).to.equal('start');
    expect(labelPlacementConverter.normalize('bogus')).to.equal('top');
  });

  it('exposes shared orientation, heading-level, image-view, and floating-placement converters', () => {
    expect(LYRA_ORIENTATION_VALUES).to.deep.equal(['horizontal', 'vertical']);
    expect(horizontalOrientationConverter.normalize('bogus')).to.equal('horizontal');
    expect(verticalOrientationConverter.normalize('bogus')).to.equal('vertical');

    expect(LYRA_HEADING_LEVEL_VALUES).to.deep.equal(['1', '2', '3', '4', '5', '6', 'none']);
    expect(headingLevelConverter('2') === headingLevelConverter('2')).to.equal(true);
    expect(headingLevelConverter('2').normalize('bogus')).to.equal('2');
    expect(headingLevelConverter('3').normalize('none')).to.equal('none');

    expect(IMAGE_FIT_VALUES).to.deep.equal(['contain', 'width', 'actual']);
    expect(imageFitConverter.normalize('width')).to.equal('width');
    expect(imageFitConverter.normalize('bogus')).to.equal('contain');
    expect(normalizeImageZoom(10, 0.5, 4)).to.equal(4);
    expect(normalizeImageZoom(0.1, 0.5, 4)).to.equal(0.5);

    expect(FLOATING_PLACEMENTS.length).to.equal(12);
    expect(placementConverter('bottom-start') === placementConverter('bottom-start')).to.equal(true);
    expect(placementConverter('bottom-start').normalize('bogus')).to.equal('bottom-start');
    expect(placementConverter('top').normalize('right-end')).to.equal('right-end');

    expect(optionalPlaceSyncConverter.normalize('width')).to.equal('width');
    expect(optionalPlaceSyncConverter.normalize('bogus')).to.equal(undefined);
    expect(optionalAutoSizeConverter.normalize('both')).to.equal('both');
    expect(optionalAutoSizeConverter.normalize('bogus')).to.equal(undefined);
  });
});
