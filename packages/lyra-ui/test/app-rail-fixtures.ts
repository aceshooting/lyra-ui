import { toRgba } from './color-contrast.js';
import { type LyraAppRail } from '../src/components/lr-app-rail.js';

// Deterministic matchMedia stand-in -- avoids depending on the real test
// browser's viewport width (which @web/test-runner gives no control over)
// for every test below. Both queries start unmatched (mode resolves to
// 'full'); tests that need a specific mode either force it via the `mode`
// property or invoke the component's own private matchMedia listener
// directly with a fabricated event -- see computeAppRailMode's doc for why
// the breakpoint-response logic is a separately-testable pure function.
export const normalizeColor = (value: string): string => {
  const [r, g, b, a] = toRgba(value);
  return a === 255 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${a / 255})`;
};

export type PrivateMediaListener = (e: { matches: boolean }) => void;

export function fireMobileChange(el: LyraAppRail, matches: boolean): void {
  (el as unknown as { onMobileChange: PrivateMediaListener }).onMobileChange({
    matches,
  });
}
