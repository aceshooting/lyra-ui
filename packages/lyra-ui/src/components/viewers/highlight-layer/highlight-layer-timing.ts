import { parseCssTime } from '../../../internal/css-motion-time.js';

/** Never empty: `split()` yields at least one entry, so a modular index below always lands. */
function cssList(value: string): string[] {
  return value.split(',').map((item) => item.trim());
}

/** @internal */
export function maxPairedAnimationEndMs(
  animationNames: string,
  animationDurations: string,
  animationDelays: string,
): number {
  const names = cssList(animationNames);
  const durations = cssList(animationDurations).map((value) => Math.max(0, parseCssTime(value)));
  const delays = cssList(animationDelays).map(parseCssTime);
  let latestEnd = 0;
  names.forEach((name, index) => {
    if (name.toLowerCase() === 'none') return;
    const duration = durations[index % durations.length]!;
    const delay = delays[index % delays.length]!;
    latestEnd = Math.max(latestEnd, duration + delay, 0);
  });
  return latestEnd;
}
