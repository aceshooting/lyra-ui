import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { DAY_MS, dayOfWeek } from '../../../internal/calendar-event-time.js';
import { TIME_SCALE_UNITS } from './time-scale.js';
import { minimumSpan, routeDependency, snapWall, stepWall, unitOffset, type GanttEdgeSide } from './gantt-layout.js';

const point = fc.record({ x: fc.integer({ min: 0, max: 200 }), y: fc.integer({ min: 0, max: 50 }).map(row => row + 0.5) });
const side = fc.constantFrom<GanttEdgeSide>('start', 'end');
const scale = fc.constantFrom(...TIME_SCALE_UNITS);
const wall = fc.integer({ min: 0, max: 20_000 * DAY_MS });

describe('gantt layout properties', () => {
  it('routes orthogonally from the from anchor to the to anchor', async () => {
    await fc.assert(fc.property(point, side, point, side, (from, fromSide, to, toSide) => {
      const route = routeDependency(from, fromSide, to, toSide, { rtl: false, width: 300 });
      expect(route[0]).to.deep.equal(from);
      expect(route[route.length - 1]).to.deep.equal(to);
      route.slice(1).forEach((current, index) => {
        const previous = route[index]!;
        expect(current.x === previous.x || current.y === previous.y).to.equal(true);
      });
    }), propertyRuns());
  });

  it('mirrors the LTR route under RTL', async () => {
    await fc.assert(fc.property(point, side, point, side, (from, fromSide, to, toSide) => {
      const ltr = routeDependency(from, fromSide, to, toSide, { rtl: false, width: 300 });
      const rtl = routeDependency(from, fromSide, to, toSide, { rtl: true, width: 300 });
      expect(rtl).to.deep.equal(ltr.map(entry => ({ x: 300 - entry.x, y: entry.y })));
    }), propertyRuns());
  });

  it('keeps geometry and snapping monotonic in time', async () => {
    await fc.assert(fc.property(wall, wall, scale, fc.boolean(), (a, b, unit, allDay) => {
      const [early, late] = a <= b ? [a, b] : [b, a];
      expect(unitOffset(early, 0, unit) <= unitOffset(late, 0, unit)).to.equal(true);
      expect(snapWall(early, unit, allDay) <= snapWall(late, unit, allDay)).to.equal(true);
      expect(stepWall(early, unit, allDay, 1) > snapWall(early, unit, allDay)).to.equal(true);
      expect(stepWall(early, unit, allDay, -1) < snapWall(early, unit, allDay)).to.equal(true);
      expect(minimumSpan(unit, allDay) > 0).to.equal(true);
      if (allDay) expect(snapWall(early, unit, true) % DAY_MS).to.equal(0);
    }), propertyRuns());
  });

  it('anchors quarter-scale snapping and stepping to the configured first day of week', async () => {
    await fc.assert(fc.property(wall, fc.integer({ min: 0, max: 6 }), fc.boolean(), (time, firstDay, allDay) => {
      const snapped = snapWall(time, 'quarter', allDay, firstDay);
      expect(snapped % DAY_MS).to.equal(0);
      expect(dayOfWeek(Math.floor(snapped / DAY_MS))).to.equal(firstDay);
      const next = stepWall(time, 'quarter', allDay, 1, firstDay);
      const prev = stepWall(time, 'quarter', allDay, -1, firstDay);
      expect(next - snapped).to.equal(7 * DAY_MS);
      expect(snapped - prev).to.equal(7 * DAY_MS);
      expect(dayOfWeek(Math.floor(next / DAY_MS))).to.equal(firstDay);
    }), propertyRuns());
  });
});
