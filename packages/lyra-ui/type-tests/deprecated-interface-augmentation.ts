// An application can extend the deprecated name of an interface: it is the same declaration and no alias.
import type { GanttResource, LyraGanttResource } from '../src/components/lr-gantt.js';
import type { LyraTimeStripEdge, TimeStripEdge } from '../src/components/lr-time-strip.js';

declare module '../src/components/lr-gantt.js' {
  interface GanttResource { readonly applicationTeam?: string }
}
declare module '../src/components/lr-time-strip.js' {
  interface TimeStripEdge { readonly applicationNote?: string }
}

type Assert<T extends true> = T;
type Has<T, K extends string> = K extends keyof T ? true : false;
export type GanttKeeps = Assert<Has<GanttResource, 'name'>>;
export type GanttGains = Assert<Has<GanttResource & LyraGanttResource, 'applicationTeam'>>;
export type EdgeKeeps = Assert<Has<TimeStripEdge, 'start'>>;
export type EdgeGains = Assert<Has<TimeStripEdge & LyraTimeStripEdge, 'applicationNote'>>;
