import { expect } from '@open-wc/testing';
import { CHART_FIT_AXES_KEY, fitChartScaleToIncludedDatasets } from './chart-axis-fit.js';

type Range = { min: number; max: number };
const chart = { data: { datasets: [{}, { [CHART_FIT_AXES_KEY]: false }] } };

/** A linear scale that shows one included and one excluded dataset. */
function fit(included: Range, bounds: Partial<Range> = {}): [boolean, number, number] {
  const metas = [included, { min: -900, max: 900 }].map((range, index) => ({ index, controller: { getMinMax: () => range } }));
  const scale = {
    type: 'linear', min: -900, max: 900,
    getUserBounds: () => ({
      min: bounds.min ?? Number.POSITIVE_INFINITY, max: bounds.max ?? Number.NEGATIVE_INFINITY,
      minDefined: bounds.min !== undefined, maxDefined: bounds.max !== undefined,
    }),
    getMatchingVisibleMetas: () => metas,
  };
  return [fitChartScaleToIncludedDatasets(chart, scale), scale.min, scale.max];
}

it('fits only the included datasets and lets explicit bounds win', () => {
  const none = { min: Number.POSITIVE_INFINITY, max: Number.NEGATIVE_INFINITY };
  const cases: [Range, Partial<Range>, [boolean, number, number]][] = [
    [{ min: 2, max: 8 }, {}, [true, 2, 8]],
    [{ min: 2, max: 8 }, { min: 0 }, [true, 0, 8]],
    [{ min: 2, max: 8 }, { max: 20 }, [true, 2, 20]],
    [{ min: 2, max: 8 }, { min: 10 }, [true, 10, 10]],
    [{ min: 2, max: 8 }, { max: 1 }, [true, 1, 1]],
    [{ min: 2, max: 8 }, { min: 0, max: 20 }, [false, -900, 900]],
    [none, {}, [false, -900, 900]],
  ];
  for (const [included, bounds, expected] of cases) expect(fit(included, bounds), JSON.stringify(bounds)).to.deep.equal(expected);
});
