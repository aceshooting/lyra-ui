import { nextId } from '../../../internal/a11y.js';
import { DAY_MS, MINUTE_MS, wallDay, type ZoneOffset } from '../../../internal/calendar-event-time.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import { isRepeatedActivationKey, shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { OwnedTimeout } from '../../../internal/owned-timer.js';
import { armClickSuppression, capturePointer, consumeSuppressedClick } from '../../../internal/pointer-capture.js';
import { PointerDragSession } from '../../../internal/pointer-drag-session.js';
import {
  proposalOfSchedulerItem,
  rebaseSchedulerPreview,
  schedulerCreateSpan,
  schedulerPointAt,
  schedulerProposalTimes,
  schedulerTimedDayIndexes,
  type SchedulerChangeKind,
  type SchedulerColumnRect,
  type SchedulerGesture,
  type SchedulerItem,
  type SchedulerPreview,
  type SchedulerProposal,
} from './scheduler-model.js';

export interface SchedulerEditingHost extends HTMLElement {
  readonly editable: boolean;
  readonly renderRoot: ParentNode;
}

/** The scheduler's private members that editing uses. The proposal stays with the scheduler, which
 *  draws it and emits its request. */
export interface SchedulerEditingAccess {
  readonly preview: () => SchedulerPreview | undefined;
  readonly setPreview: (preview: SchedulerPreview | undefined) => void;
  readonly request: (proposal: SchedulerProposal) => void;
  /** The record that new data has for `previous`. */
  readonly currentItem: (previous: SchedulerItem) => SchedulerItem | undefined;
  readonly displayItem: (key: string) => SchedulerItem | undefined;
  readonly visibleDays: () => number[];
  /** Shows `day` in the collapsed layout. */
  readonly showDay: (day: number | undefined) => void;
  readonly focusEvent: (key: string, dayIndex: number) => void;
  readonly range: () => [number, number];
  readonly slotMinutes: () => number;
  readonly offset: () => ZoneOffset;
  readonly isRtl: () => boolean;
  readonly itemTime: (item: SchedulerItem) => string;
  readonly localize: (key: 'schedulerCancelled' | 'schedulerPickedUp', values?: { title: string }) => string;
  readonly announce: (message: string) => void;
}

/** Creates, moves and resizes events, by pointer drag and by keyboard pick-up. */
export class SchedulerEditing {
  private readonly focusCheck: OwnedTimeout;
  private readonly drag = new PointerDragSession<SchedulerGesture>((gesture, event) => this.updateDrag(gesture, event));
  private readonly dragClickKey = nextId('scheduler-drag');
  private disarmDragClick?: () => void;
  /** The click that ends a drag selects nothing, here or in a listener above the scheduler. */
  readonly dragClick = {
    capture: true,
    handleEvent: (event: Event): void => { consumeSuppressedClick(event, this.dragClickKey); },
  };

  constructor(private readonly host: SchedulerEditingHost, private readonly access: SchedulerEditingAccess) {
    this.focusCheck = new OwnedTimeout(host);
  }

  private get preview(): SchedulerPreview | undefined { return this.access.preview(); }
  private set preview(value: SchedulerPreview | undefined) { this.access.setPreview(value); }

  /** Whether an event or a slot is pressed, dragged or picked up. A press that is no drag yet has
   *  no preview. */
  get active(): boolean { return Boolean(this.preview || this.drag.press); }

  disconnect(): void {
    this.focusCheck.cancel();
    this.disarmDragClick?.();
    this.disarmDragClick = undefined;
    this.drag.end();
    this.preview = undefined;
  }

  cancelPreview(announce: boolean): void {
    this.preview = undefined;
    this.drag.end();
    if (announce) this.access.announce(this.access.localize('schedulerCancelled'));
  }

  /** New data during a drag or keyboard pick-up: follow the source or its unique caller ID and
   *  apply the change to its new placement, or abandon the gesture when the event is gone. */
  rebindProposal(): void {
    const current = this.preview?.item ?? this.drag.press?.item;
    if (!current) return;
    const fresh = this.access.currentItem(current);
    if (!fresh) {
      this.cancelPreview(true);
      return;
    }
    const { preview } = this;
    if (preview?.item) {
      const days = this.access.visibleDays();
      const rebased = rebaseSchedulerPreview(preview, this.proposalOf(preview.item, preview.kind),
        this.proposalOf(fresh, preview.kind), days, this.access.range(), this.access.slotMinutes());
      if (!rebased) {
        this.cancelPreview(true);
        return;
      }
      if (rebased.focusDay !== preview.focusDay) this.access.showDay(days[rebased.focusDay!]);
      this.preview = rebased;
    }
    if (this.drag.press?.item) this.drag.press = { ...this.drag.press, item: fresh };
    if (this.preview?.grabbed) this.access.focusEvent(fresh.key, this.preview.focusDay!);
  }

  pickUp(item: SchedulerItem, dayIndex: number): void {
    const placement = this.proposalOf(item, 'move');
    this.preview = { ...placement, grabbed: true, origin: { start: placement.start, end: placement.end }, focusDay: dayIndex };
    this.access.announce(this.access.localize('schedulerPickedUp', { title: item.title }));
    this.access.focusEvent(item.key, dayIndex);
  }

  onGrabbedKeyDown(event: KeyboardEvent, item: SchedulerItem): void {
    const preview = this.preview!;
    if (event.key === 'Escape') {
      event.preventDefault();
      this.cancelPreview(true);
      this.access.focusEvent(item.key, preview.focusDay!);
      return;
    }
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      if (isRepeatedActivationKey(event)) return;
      const origin = preview.origin!;
      if (origin.start === preview.start && origin.end === preview.end) {
        this.cancelPreview(false);
      } else {
        this.access.request({ ...preview, kind: origin.start === preview.start ? 'resize' : 'move' });
      }
      this.access.focusEvent(item.key, preview.focusDay!);
      return;
    }
    const rtl = this.access.isRtl();
    const slot = this.access.slotMinutes() * MINUTE_MS;
    const days = this.access.visibleDays();
    let { start, end } = preview;
    let focusDay = preview.focusDay!;
    switch (event.key) {
      case 'ArrowUp':
      case 'ArrowDown': {
        if (preview.allDay) { event.preventDefault(); return; }
        const delta = event.key === 'ArrowUp' ? -slot : slot;
        if (event.shiftKey) end = Math.max(end + delta, start + slot);
        else { start += delta; end += delta; }
        // The held event must stay drawn: a step past the visible hours or days would unmount the
        // focused segment and drop the pick-up, so the boundary holds it in place instead.
        const shownOn = this.timedDayIndexes(start, end, days);
        if (!shownOn.length) { event.preventDefault(); return; }
        // Focus follows the moved event onto another day (across midnight), which the collapsed
        // layout then shows.
        if (!shownOn.includes(focusDay)) {
          const startDay = days.indexOf(wallDay(start));
          focusDay = shownOn.includes(startDay) ? startDay : shownOn[0]!;
          this.access.showDay(days[focusDay]);
        }
        break;
      }
      case 'ArrowLeft':
      case 'ArrowRight': {
        const step = (event.key === 'ArrowRight') !== rtl ? 1 : -1;
        const current = preview.allDay ? start : wallDay(start);
        // The start may lie outside the visible days, so take the nearest visible day in that direction.
        const next = step > 0 ? days.find(day => day > current) : days.filter(day => day < current).at(-1);
        if (next === undefined) { event.preventDefault(); return; }
        const delta = next - current;
        if (preview.allDay) { start += delta; end += delta; }
        else { start += delta * DAY_MS; end += delta * DAY_MS; }
        // Focus follows the moved segment's day.
        focusDay = days.indexOf((days[focusDay] ?? current) + delta);
        if (focusDay === -1) focusDay = days.indexOf(next);
        this.access.showDay(days[focusDay]);
        break;
      }
      default: return;
    }
    event.preventDefault();
    this.preview = { ...preview, start, end, focusDay };
    const shown = { ...item, ...schedulerProposalTimes(this.preview, this.access.offset(), this.access.slotMinutes()) };
    this.access.announce(this.access.itemTime(shown));
    this.access.focusEvent(item.key, focusDay);
  }

  onEventFocusOut(): void {
    if (!this.preview?.grabbed) return;
    this.focusCheck.schedule(0, () => {
      const active = this.host.shadowRoot?.activeElement as HTMLElement | null | undefined;
      if (this.preview?.grabbed && active?.dataset['eventKey'] !== this.preview.item?.key) this.cancelPreview(true);
    });
  }

  private columnRects(): SchedulerColumnRect[] {
    return [...this.host.renderRoot.querySelectorAll<HTMLElement>('[part~="day-column"]')]
      .map(column => ({ column, rect: column.getBoundingClientRect() }))
      .filter(({ rect }) => rect.width > 0)
      .map(({ column, rect }) => ({ day: Number(column.dataset['day']), left: rect.left, right: rect.right, top: rect.top, height: rect.height }));
  }

  private pointAt(columns: readonly SchedulerColumnRect[], x: number, y: number): { day: number; minute: number } {
    return schedulerPointAt(columns, x, y, this.access.range());
  }

  readonly onPointerDown = (event: PointerEvent): void => {
    if (!this.host.editable || event.button !== 0 || this.drag.press || this.preview?.grabbed) return;
    const path = event.composedPath();
    let kind: SchedulerChangeKind = 'create';
    let key: string | undefined;
    let dayElement: HTMLElement | undefined;
    for (const node of path) {
      if (node === event.currentTarget) break;
      if (!isElementNode(node) || !('dataset' in node)) continue;
      const element = node as HTMLElement;
      if (element.dataset['resize'] !== undefined && !key) kind = 'resize';
      if (element.dataset['eventKey'] !== undefined && !key) { key = element.dataset['eventKey']; if (kind !== 'resize') kind = 'move'; }
      if (element.dataset['day'] !== undefined && !dayElement) dayElement = element;
    }
    if (!dayElement && !key) return;
    // A touch press on an event scrolls the grid instead of dragging it; tap still selects.
    if (key && event.pointerType === 'touch') return;
    const item = key ? this.access.displayItem(key) : undefined;
    if (key && (!item || key.startsWith('new:'))) return;
    const columns = this.columnRects();
    if (!columns.length) return;
    const { day, minute } = this.pointAt(columns, event.clientX, event.clientY);
    const element = event.currentTarget as HTMLElement;
    this.drag.press = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, element, kind, item, day, minute, moved: false };
    // An empty slot has no click to lose, so its press need not wait for the drag distance.
    if (kind === 'create') {
      capturePointer(element, event.pointerId);
      event.preventDefault();
      this.updateCreatePreview(this.drag.press, minute);
    }
  };

  private updateCreatePreview(gesture: SchedulerGesture, minute: number): void {
    const { start, end } = schedulerCreateSpan(gesture.day, gesture.minute, minute, this.access.slotMinutes(), this.access.range());
    if (this.preview?.start !== start || this.preview.end !== end) this.preview = { kind: 'create', allDay: false, start, end };
  }

  readonly onPointerMove = (event: PointerEvent): void => {
    this.drag.move(event);
  };

  readonly onPointerLeave = (event: PointerEvent): void => {
    this.drag.leave(event);
  };

  private updateDrag(gesture: SchedulerGesture, event: PointerEvent): void {
    const columns = this.columnRects();
    if (!columns.length) return;
    const point = this.pointAt(columns, event.clientX, event.clientY);
    if (gesture.kind === 'create') { this.updateCreatePreview(gesture, point.minute); return; }
    const item = gesture.item!;
    const original = this.proposalOf(item, gesture.kind);
    const slot = this.access.slotMinutes() * MINUTE_MS;
    let { start, end } = original;
    if (item.allDay) {
      const delta = point.day - gesture.day;
      start += delta; end += delta;
    } else if (gesture.kind === 'move') {
      const pressed = gesture.day * DAY_MS + gesture.minute * MINUTE_MS;
      const now = point.day * DAY_MS + point.minute * MINUTE_MS;
      const delta = Math.round((now - pressed) / slot) * slot;
      start += delta; end += delta;
    } else {
      const wall = point.day * DAY_MS + Math.round(point.minute / this.access.slotMinutes()) * slot;
      end = Math.max(wall, start + slot);
    }
    if (this.preview?.start !== start || this.preview.end !== end) this.preview = { ...original, start, end };
  }

  readonly onPointerUp = (event: PointerEvent): void => {
    const gesture = this.drag.release(event);
    if (!gesture) return;
    const preview = this.preview;
    if (gesture.kind !== 'create' && !gesture.moved) { this.preview = undefined; return; }
    const view = this.host.ownerDocument.defaultView;
    if (gesture.moved && view) this.disarmDragClick = armClickSuppression(view, this.dragClickKey);
    if (!preview) return;
    if (gesture.item) {
      const original = this.proposalOf(gesture.item, gesture.kind);
      if (original.start === preview.start && original.end === preview.end) { this.preview = undefined; return; }
    }
    this.access.request(preview);
  };

  readonly onPointerCancel = (event: PointerEvent): void => {
    if (this.drag.owns(event)) this.cancelPreview(false);
  };

  readonly onHostKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' && this.drag.press && !shouldIgnoreNavigationKey(event)) {
      event.preventDefault();
      this.cancelPreview(true);
    }
  };

  private timedDayIndexes(start: number, end: number, days: readonly number[]): number[] {
    return schedulerTimedDayIndexes(start, end, days, this.access.range());
  }

  private proposalOf(item: SchedulerItem, kind: SchedulerChangeKind): SchedulerProposal {
    return proposalOfSchedulerItem(item, kind, this.access.offset(), this.access.slotMinutes());
  }
}
