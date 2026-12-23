import { expect } from '@open-wc/testing';
import { buildTimePickerGridIndex, projectTimePickerColumns, type ProjectTimeColumnsParams } from './time-picker-grid.js';

const project = (overrides: Partial<ProjectTimeColumnsParams>) => {
  const params = {
    order: ['hour', 'minute', 'dayPeriod'], selection: [null, null, null], twelveHour: true,
    step: 900, min: '09:00', max: '11:00', defaultValue: '', value: '', ...overrides,
  } as Omit<ProjectTimeColumnsParams, 'getGridIndex'>;
  return projectTimePickerColumns({
    ...params, getGridIndex: () => buildTimePickerGridIndex(params.step, params.min, params.max, params.defaultValue),
  });
};

it('offers every hour and period of the grid when the picked minute is on none of them', () => {
  const twelve = project({ selection: [null, 17, null] });
  expect([twelve.get('hour'), twelve.get('dayPeriod')]).to.deep.equal([[9, 10, 11], ['am']]);
  const full = project({ order: ['hour', 'minute'], selection: [null, 17], twelveHour: false });
  expect(full.get('hour')).to.deep.equal([9, 10, 11]);
});

it('offers all sixty seconds of an hour whose every second is on the grid', () => {
  const columns = project({ order: ['hour', 'minute', 'second'], selection: [9, null, null], twelveHour: false, step: 1 });
  expect(columns.get('second')).to.deep.equal(Array.from({ length: 60 }, (_, second) => second));
});
