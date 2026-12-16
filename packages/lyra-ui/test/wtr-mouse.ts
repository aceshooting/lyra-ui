import { executeServerCommand } from '@web/test-runner-commands';

type MouseButton = 'left' | 'middle' | 'right';

export type MouseCommand =
  | { type: 'move'; position: [number, number] }
  | { type: 'click'; position: [number, number]; button?: MouseButton }
  | { type: 'down'; button?: MouseButton }
  | { type: 'up'; button?: MouseButton };

export interface WheelCommand {
  readonly deltaX: number;
  readonly deltaY?: number;
}

async function executeMouseCommand(
  command: 'send-mouse' | 'send-wheel',
  payload: MouseCommand | WheelCommand
): Promise<void> {
  await executeServerCommand(command, payload);
}

const heldMouseButtons = new Set<MouseButton>();
let pendingMouseAction: Promise<void> = Promise.resolve();

/** Keep native pointer actions ordered and each reset atomic, including after a failed command. */
function queueMouseAction(action: () => Promise<void>): Promise<void> {
  const result = pendingMouseAction.then(action);
  pendingMouseAction = result.catch(() => undefined);
  return result;
}

/**
 * The send-mouse command accepts only whole-pixel positions and rejects any fractional one. A point
 * derived from layout (a centre, a fraction of a track, an edge inset) is fractional whenever the box
 * is, which can depend on fonts, zoom or a transition caught mid-flight, so round every position
 * here rather than at each call site. Rounding moves a point by at most half a pixel, so aim a point
 * at least one pixel inside its target's edges. A non-finite coordinate stays non-finite and is
 * still rejected.
 */
function wholePixelCommand(command: MouseCommand): MouseCommand {
  if (command.type !== 'move' && command.type !== 'click') return command;
  const [x, y] = command.position;
  return { ...command, position: [Math.round(x), Math.round(y)] };
}

export function sendMouse(input: MouseCommand): Promise<void> {
  const command = wholePixelCommand(input);
  return queueMouseAction(async () => {
    const button = 'button' in command ? command.button ?? 'left' : 'left';
    // A transport failure can arrive after native down. Retain cleanup ownership until a
    // successful release or completed click confirms that the button is no longer held.
    if (command.type === 'down' || command.type === 'click') heldMouseButtons.add(button);
    await executeMouseCommand('send-mouse', command);
    if (command.type === 'up' || command.type === 'click') heldMouseButtons.delete(button);
  });
}

/** Sends a native wheel input through the active browser session. */
export function sendWheel({ deltaX, deltaY = 0 }: WheelCommand): Promise<void> {
  return queueMouseAction(() => executeMouseCommand('send-wheel', { deltaX, deltaY }));
}

/** Release held buttons without synthesizing an idle middle release, which can paste a selection. */
export function resetMouse(): Promise<void> {
  return queueMouseAction(async () => {
    for (const button of heldMouseButtons) {
      await executeMouseCommand('send-mouse', { type: 'up', button });
      heldMouseButtons.delete(button);
    }
    await executeMouseCommand('send-mouse', { type: 'move', position: [0, 0] });
  });
}

/**
 * Hover `target`, then wait until the browser has actually applied `:hover` to it.
 *
 * `sendMouse()`'s promise resolves once the synthesized pointer command completes, which does not
 * guarantee the browser went on to process the resulting native pointer event and update `:hover`
 * matching -- and a late layout settle can move the target out from under an already-dispatched
 * position. So re-read the rect and re-dispatch until `:hover` matches, rather than reading a
 * hover-dependent computed style straight after one move. Single-shot moves can lose the hover
 * state under a busy multi-page browser run even when the same test passes in isolation.
 *
 * Callers stay responsible for `resetMouse()` (a `finally` block) and for asserting the RENDERED
 * result afterwards: `:hover` matching alone proves the pointer arrived, never that the stylesheet
 * rule reached the element.
 */
export async function hoverUntilMatched(
  target: Element,
  message: string,
  point: (rect: DOMRect) => [number, number] = (rect) => [
    rect.left + rect.width / 2,
    rect.top + rect.height / 2,
  ],
  attempts = 4,
  perAttemptMs = 1200,
): Promise<void> {
  const settle = (milliseconds: number): Promise<void> =>
    new Promise((resolve) => {
      setTimeout(resolve, milliseconds);
    });

  await resetMouse();
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (attempt > 0) {
      await resetMouse();
    }
    target.scrollIntoView({ block: 'center', inline: 'center' });
    await settle(0);
    const [x, y] = point(target.getBoundingClientRect());
    await sendMouse({ type: 'move', position: [Math.round(x), Math.round(y)] });
    const deadline = Date.now() + perAttemptMs;
    while (!target.matches(':hover') && Date.now() < deadline) {
      await settle(20);
    }
    if (target.matches(':hover')) return;
  }
  throw new Error(message);
}

/**
 * Yields until the browser has had two frames to process an already-dispatched pointer event and
 * recompute style.
 *
 * Use it before asserting that a pointer interaction changed NOTHING -- a disabled control that
 * must not tint, a locked surface that must not drag. Such an assertion cannot poll: there is no
 * state to wait for, and a plain synchronous read passes vacuously, because "the press has not been
 * processed yet" and "the press was correctly inert" are indistinguishable. Two frames turns it
 * into a real assertion. For the opposite case -- state that MUST change -- poll with `waitUntil`
 * instead, and land the pointer with `hoverUntilMatched()` first.
 */
export function settlePointer(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });
}
