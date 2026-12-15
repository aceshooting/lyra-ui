import { expect } from '@open-wc/testing';
import type { ReactiveController, ReactiveControllerHost } from 'lit';
import {
  SeparatorDragController,
  separatorArrowDirection,
  separatorDelta,
} from './separator-drag.js';

const pointer = (type: string, init: PointerEventInit = {}): PointerEvent =>
  new PointerEvent(type, { pointerId: 1, bubbles: true, clientX: 0, clientY: 0, ...init });
const key = (name: string, init: KeyboardEventInit = {}): KeyboardEvent => new KeyboardEvent('keydown', { key: name, ...init });

function controllerFixture(): {
  controller: SeparatorDragController;
  moves: number[];
  ends: string[];
  handle: HTMLElement;
  host: ReactiveController[];
} {
  const hostControllers: ReactiveController[] = [];
  const host = { addController: (controller: ReactiveController) => hostControllers.push(controller) } as unknown as ReactiveControllerHost;
  const moves: number[] = [];
  const ends: string[] = [];
  const controller = new SeparatorDragController(host, (event) => moves.push(event.clientX), (event) => ends.push(event.type));
  const handle = document.body.appendChild(document.createElement('div'));
  return { controller, moves, ends, handle, host: hostControllers };
}

describe('separator drag helpers', () => {
  it('mirrors the inline delta under RTL only', () => {
    const event = pointer('pointermove', { clientX: 130, clientY: 40 });
    expect(separatorDelta(100, event, 'inline', false)).to.equal(30);
    expect(separatorDelta(100, event, 'inline', true)).to.equal(-30);
    expect(separatorDelta(10, event, 'block', true)).to.equal(30);
  });

  it('maps arrows to the logical direction and bails on modifiers', () => {
    expect(separatorArrowDirection(key('ArrowRight'), 'inline', false)).to.equal(1);
    expect(separatorArrowDirection(key('ArrowRight'), 'inline', true)).to.equal(-1);
    expect(separatorArrowDirection(key('ArrowUp'), 'block', true)).to.equal(-1);
    expect(separatorArrowDirection(key('ArrowLeft'), 'block', false)).to.equal(0);
    for (const init of [{ altKey: true }, { ctrlKey: true }, { metaKey: true }]) {
      expect(separatorArrowDirection(key('ArrowRight', init), 'inline', false), JSON.stringify(init)).to.equal(0);
    }
  });
});

describe('SeparatorDragController', () => {
  it('routes moves and one end for a started pointer, then stops listening', () => {
    const { controller, moves, ends, handle } = controllerFixture();
    expect(controller.start(pointer('pointerdown'), handle)).to.equal(true);
    window.dispatchEvent(pointer('pointermove', { clientX: 5 }));
    window.dispatchEvent(pointer('pointermove', { clientX: 9, pointerId: 2 }));
    window.dispatchEvent(pointer('pointerup'));
    window.dispatchEvent(pointer('pointermove', { clientX: 7 }));
    window.dispatchEvent(pointer('pointerup'));
    handle.remove();
    expect(moves).to.deep.equal([5]);
    expect(ends).to.deep.equal(['pointerup']);
  });

  it('refuses a second start for the same pointer', () => {
    const { controller, handle } = controllerFixture();
    expect(controller.start(pointer('pointerdown'), handle)).to.equal(true);
    expect(controller.start(pointer('pointerdown'), handle)).to.equal(false);
    controller.cancelAll();
    handle.remove();
  });

  it('tears the window listeners down when the host disconnects', () => {
    const { controller, moves, ends, handle } = controllerFixture();
    controller.start(pointer('pointerdown'), handle);
    controller.hostDisconnected();
    window.dispatchEvent(pointer('pointermove', { clientX: 5 }));
    window.dispatchEvent(pointer('pointercancel'));
    handle.remove();
    expect(moves).to.deep.equal([]);
    expect(ends).to.deep.equal([]);
  });

  it('survives a pointer that cannot be captured', () => {
    const { controller, ends, handle } = controllerFixture();
    expect(controller.start(pointer('pointerdown', { pointerId: 987 }), handle)).to.equal(true);
    window.dispatchEvent(pointer('pointercancel', { pointerId: 987 }));
    handle.remove();
    expect(ends).to.deep.equal(['pointercancel']);
  });

  it('refuses to start a drag on a disconnected handle', () => {
    const { controller, moves, ends, handle } = controllerFixture();
    handle.remove();
    expect(controller.start(pointer('pointerdown'), handle)).to.equal(false);
    window.dispatchEvent(pointer('pointermove', { clientX: 5 }));
    window.dispatchEvent(pointer('pointerup'));
    expect(moves).to.deep.equal([]);
    expect(ends).to.deep.equal([]);
  });

  it('releases listeners and capture before invoking onEnd, even when onEnd throws or re-enters', () => {
    const host = { addController() {} } as unknown as ReactiveControllerHost;
    const moves: number[] = [];
    const handle = document.body.appendChild(document.createElement('div'));
    let released = 0;
    const originalHas = handle.hasPointerCapture;
    const originalRelease = handle.releasePointerCapture;
    handle.hasPointerCapture = () => true;
    handle.releasePointerCapture = () => { released += 1; };

    let shouldThrow = true;
    const controller = new SeparatorDragController(
      host,
      (event) => moves.push(event.clientX),
      () => {
        if (shouldThrow) throw new Error('consumer settle failed');
      },
    );

    try {
      expect(controller.start(pointer('pointerdown', { pointerId: 7 }), handle)).to.equal(true);
      const originalError = window.onerror;
      const originalConsoleError = console.error;
      const errors: unknown[] = [];
      window.onerror = (_msg, _src, _line, _col, err) => {
        errors.push(err);
        return true;
      };
      // The runner logs every uncaught listener error. Keep only this injected one out of the strict
      // console, and forward everything else.
      console.error = (...args: unknown[]) => {
        if (args[0] instanceof Error && args[0].message === 'consumer settle failed') return;
        originalConsoleError(...args);
      };
      try {
        window.dispatchEvent(pointer('pointerup', { pointerId: 7 }));
      } finally {
        window.onerror = originalError;
        console.error = originalConsoleError;
      }
      expect(errors.map((error) => (error as Error).message)).to.deep.equal(['consumer settle failed']);
      expect(released, 'capture must be released even when onEnd throws').to.equal(1);
      // Window listeners were removed, so further moves do not fire and the pointerId can start again.
      window.dispatchEvent(pointer('pointermove', { pointerId: 7, clientX: 42 }));
      expect(moves).to.deep.equal([]);

      // Re-entering start() for the same pointerId inside onEnd must survive (not be torn down afterward).
      shouldThrow = false;
      let reentered = false;
      const reentrantMoves: number[] = [];
      const reentrant = new SeparatorDragController(
        host,
        (event) => reentrantMoves.push(event.clientX),
        () => {
          if (!reentered) {
            reentered = true;
            expect(reentrant.start(pointer('pointerdown', { pointerId: 9 }), handle)).to.equal(true);
          }
        },
      );
      expect(reentrant.start(pointer('pointerdown', { pointerId: 9 }), handle)).to.equal(true);
      window.dispatchEvent(pointer('pointerup', { pointerId: 9 }));
      window.dispatchEvent(pointer('pointermove', { pointerId: 9, clientX: 99 }));
      expect(reentrantMoves).to.deep.equal([99]);
      reentrant.cancelAll();
    } finally {
      handle.hasPointerCapture = originalHas;
      handle.releasePointerCapture = originalRelease;
      handle.remove();
    }
  });
});
