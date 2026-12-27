import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import type { ReactiveControllerHost } from 'lit';
import {
  CollapseBreakpointController,
  OrientationBreakpointController,
} from './orientation-breakpoint.js';
import {
  RelativeBreakpointUnitObserver,
  relativeBreakpointUnit,
} from './relative-breakpoint-unit-observer.js';

/** A minimal ReactiveControllerHost backed by a real element, so the controller
 *  can resolve `em` against a genuine computed font size. Mirrors
 *  anchored-validity.test.ts's `{ addController: () => {} }` stub host. */
async function makeHost(style = ''): Promise<ReactiveControllerHost & Element> {
  const el = (await fixture(html`<div style="${style}"></div>`)) as HTMLElement;
  return Object.assign(el, {
    addController() {},
    removeController() {},
    requestUpdate() {},
    updateComplete: Promise.resolve(true),
  }) as unknown as ReactiveControllerHost & Element;
}

/** A `window.matchMedia` stand-in whose `(max-width: <n>px)` queries are evaluated against a
 *  mutable pretend viewport width, so a test can cross a breakpoint on demand. The real viewport
 *  can't be resized from inside the test page, and the detach/reattach case specifically needs the
 *  crossing to happen while the controller has no `change` listener attached — nothing a real
 *  `MediaQueryList` can be made to do here. Only bare `px` queries are understood, which is what
 *  `arm()` serializes for these tests. Restore in a `finally`. */
function installMatchMediaStub(
  initialWidth: number,
  owner: Window = window,
): {
  setWidth(width: number): void;
  queryCount(): number;
  listenerCount(): number;
  firstListener(queryIndex: number): ((event: MediaQueryListEvent) => void) | undefined;
  queries(): string[];
  restore(): void;
} {
  const original = owner.matchMedia;
  let width = initialWidth;
  const lists: Array<{ media: string; max: number; listeners: Set<(e: MediaQueryListEvent) => void> }> = [];

  owner.matchMedia = ((query: string) => {
    const match = /\(max-width:\s*([\d.]+)px\)/.exec(query);
    const max = match ? Number.parseFloat(match[1]!) : Number.NaN;
    const entry = { media: query, max, listeners: new Set<(e: MediaQueryListEvent) => void>() };
    lists.push(entry);
    return {
      media: query,
      get matches() {
        return width <= max;
      },
      addEventListener: (_type: string, fn: (e: MediaQueryListEvent) => void) => entry.listeners.add(fn),
      removeEventListener: (_type: string, fn: (e: MediaQueryListEvent) => void) => entry.listeners.delete(fn),
    } as unknown as MediaQueryList;
  }) as typeof window.matchMedia;

  return {
    setWidth(next: number): void {
      const before = lists.map((entry) => width <= entry.max);
      width = next;
      lists.forEach((entry, i) => {
        const matches = width <= entry.max;
        if (matches === before[i]) return;
        for (const fn of [...entry.listeners]) fn({ matches, media: entry.media } as MediaQueryListEvent);
      });
    },
    queryCount(): number {
      return lists.length;
    },
    listenerCount(): number {
      return lists.reduce((count, entry) => count + entry.listeners.size, 0);
    },
    firstListener(queryIndex: number): ((event: MediaQueryListEvent) => void) | undefined {
      return [...(lists[queryIndex]?.listeners ?? [])][0];
    },
    queries(): string[] {
      return lists.map(({ media }) => media);
    },
    restore(): void {
      owner.matchMedia = original;
    },
  };
}

describe('OrientationBreakpointController', () => {
  it('is inert until configured', async () => {
    const c = new OrientationBreakpointController(await makeHost(), () => {});
    expect(c.resolved).to.equal(undefined);
    expect(c.active).to.be.false;
    expect(c.containerObservationEnabled).to.be.false;
    expect(c.isBelow(0)).to.be.false;
  });

  it('compares container width strictly below the breakpoint', async () => {
    const c = new OrientationBreakpointController(await makeHost(), () => {});
    c.configure(500, 'container');
    expect(c.resolved).to.equal(500);
    expect(c.active).to.be.true;
    expect(c.containerObservationEnabled).to.be.true;
    expect(c.isBelow(499)).to.be.true;
    expect(c.isBelow(500), 'strict <, so equal is NOT below').to.be.false;
    expect(c.isBelow(501)).to.be.false;
  });

  it('resolves a rem breakpoint against the root font size', async () => {
    const root = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
    const c = new OrientationBreakpointController(await makeHost(), () => {});
    c.configure('10rem', 'container');
    expect(c.resolved).to.be.closeTo(10 * root, 0.001);
  });

  it('resolves an em breakpoint against the host element font size', async () => {
    const c = new OrientationBreakpointController(await makeHost('font-size: 20px'), () => {});
    c.configure('3em', 'container');
    expect(c.resolved).to.be.closeTo(60, 0.001);
  });

  it('treats an unresolvable breakpoint as fully unset', async () => {
    const c = new OrientationBreakpointController(await makeHost(), () => {});
    c.configure('80vw', 'container');
    expect(c.resolved).to.equal(undefined);
    expect(c.active).to.be.false;
    expect(c.containerObservationEnabled).to.be.false;
    expect(c.isBelow(0)).to.be.false;
  });

  it('arms no container observation under viewport basis', async () => {
    const c = new OrientationBreakpointController(await makeHost(), () => {});
    c.configure('99999px', 'viewport');
    expect(c.containerObservationEnabled).to.be.false;
  });

  it('reports below under viewport basis when an absurdly large query matches', async () => {
    const c = new OrientationBreakpointController(await makeHost(), () => {});
    c.configure('99999px', 'viewport');
    expect(c.isBelow(0)).to.be.true;
    expect(c.isBelow(1e9), 'container width is irrelevant under viewport basis').to.be.true;
  });

  it('reports not-below under viewport basis when an absurdly small query never matches', async () => {
    const c = new OrientationBreakpointController(await makeHost(), () => {});
    c.configure('1px', 'viewport');
    expect(c.isBelow(0)).to.be.false;
  });

  it('serializes a bare number to px for the media query', async () => {
    const c = new OrientationBreakpointController(await makeHost(), () => {});
    c.configure(99999, 'viewport');
    expect(c.isBelow(0)).to.be.true;
  });

  it('serializes a bare numeric string to px for the media query', async () => {
    const below = new OrientationBreakpointController(await makeHost(), () => {});
    below.configure('99999', 'viewport');
    expect(below.resolved).to.equal(99999);
    expect(below.isBelow(0)).to.be.true;

    const notBelow = new OrientationBreakpointController(await makeHost(), () => {});
    notBelow.configure('1', 'viewport');
    expect(notBelow.resolved).to.equal(1);
    expect(notBelow.isBelow(0)).to.be.false;
  });

  it('is active for an em breakpoint under viewport basis, driven by the media query rather than resolved', async () => {
    const below = new OrientationBreakpointController(await makeHost('font-size: 20px'), () => {});
    below.configure('99999em', 'viewport');
    expect(below.active).to.be.true;
    expect(below.containerObservationEnabled, 'still false under viewport basis').to.be.false;
    expect(below.isBelow(0)).to.be.true;

    const notBelow = new OrientationBreakpointController(await makeHost('font-size: 20px'), () => {});
    notBelow.configure('1em', 'viewport');
    expect(notBelow.active).to.be.true;
    expect(notBelow.isBelow(0)).to.be.false;
  });

  it('stays inactive under viewport basis for a value matchMedia grammar rejects', async () => {
    for (const raw of ['', 'auto', '80vw', Number.NaN] as const) {
      const c = new OrientationBreakpointController(await makeHost(), () => {});
      c.configure(raw, 'viewport');
      expect(c.active, `active for ${JSON.stringify(raw)}`).to.be.false;
      expect(c.containerObservationEnabled, `containerObservationEnabled for ${JSON.stringify(raw)}`).to.be.false;
      expect(c.isBelow(0), `isBelow for ${JSON.stringify(raw)}`).to.be.false;
    }
  });

  it('re-arms against the new query when reconfigured', async () => {
    const c = new OrientationBreakpointController(await makeHost(), () => {});
    c.configure('1px', 'viewport');
    expect(c.isBelow(0)).to.be.false;
    c.configure('99999px', 'viewport');
    expect(c.isBelow(0), 'a stale MediaQueryList would keep this false').to.be.true;
  });

  it('notifies once per viewport crossing and ignores a queued stale query callback', async () => {
    const media = installMatchMediaStub(1_000);
    const host = await makeHost();
    let fired = 0;
    const c = new OrientationBreakpointController(host, () => {
      fired += 1;
    });
    try {
      c.configure('600px', 'viewport');
      const staleListener = media.firstListener(0);
      expect(staleListener).to.be.a('function');

      // A matching event without a state transition must not produce a duplicate change.
      staleListener!({ matches: false } as MediaQueryListEvent);
      expect(fired).to.equal(0);

      media.setWidth(500);
      expect(c.isBelow(0)).to.be.true;
      expect(fired).to.equal(1);

      // Reconfiguration removes the old listener. A change event that was already queued for that
      // old MediaQueryList must not overwrite or announce the newly armed query's state.
      c.configure('700px', 'viewport');
      staleListener!({ matches: false } as MediaQueryListEvent);
      expect(c.isBelow(0)).to.be.true;
      expect(fired).to.equal(1);

      media.setWidth(900);
      expect(c.isBelow(0)).to.be.false;
      expect(fired).to.equal(2);
    } finally {
      c.hostDisconnected();
      media.restore();
    }
  });

  it('keeps a viewport breakpoint inactive in practice when its owner realm lacks matchMedia', async () => {
    const host = await makeHost();
    const owner = host.ownerDocument.defaultView as unknown as { matchMedia?: typeof window.matchMedia };
    const originalMatchMedia = owner.matchMedia;
    let fired = 0;
    const c = new OrientationBreakpointController(host, () => {
      fired += 1;
    });
    try {
      owner.matchMedia = undefined;
      c.configure('600px', 'viewport');
      expect(c.active, 'the authored viewport length remains syntactically valid').to.be.true;
      expect(c.isBelow(0), 'without a browser query there is no viewport crossing to report').to.be.false;
      expect(fired).to.equal(0);
    } finally {
      c.hostDisconnected();
      owner.matchMedia = originalMatchMedia;
    }
  });

  it('switches to width comparison when the basis changes to container', async () => {
    const c = new OrientationBreakpointController(await makeHost(), () => {});
    c.configure('99999px', 'viewport');
    expect(c.isBelow(1e9)).to.be.true;
    c.configure('99999px', 'container');
    expect(c.isBelow(1e9), 'container basis must consult the width again').to.be.false;
    expect(c.isBelow(10)).to.be.true;
  });

  it('re-arms after a disconnect/reconnect cycle without announcing an unchanged state', async () => {
    let fired = 0;
    const c = new OrientationBreakpointController(await makeHost(), () => {
      fired += 1;
    });
    c.configure('99999px', 'viewport');
    c.hostDisconnected();
    c.hostConnected();
    expect(c.isBelow(0)).to.be.true;
    expect(fired, 'the query still matches, so nothing transitioned').to.equal(0);
  });

  it('announces a crossing that happened while detached', async () => {
    const media = installMatchMediaStub(1000);
    try {
      let fired = 0;
      const c = new OrientationBreakpointController(await makeHost(), () => {
        fired += 1;
      });
      c.configure('600px', 'viewport');
      expect(c.isBelow(0), '1000px viewport is above a 600px breakpoint').to.be.false;

      c.hostDisconnected();
      media.setWidth(500);
      expect(fired, 'the listener is torn down while detached, so nothing can be observed').to.equal(0);

      c.hostConnected();
      expect(c.isBelow(0), 'the reconnected state must be current, not stale').to.be.true;
      expect(fired, 'the reconnect must announce the crossing it slept through').to.equal(1);
    } finally {
      media.restore();
    }
  });

  it('announces a crossing back the other way while detached', async () => {
    const media = installMatchMediaStub(500);
    try {
      let fired = 0;
      const c = new OrientationBreakpointController(await makeHost(), () => {
        fired += 1;
      });
      c.configure('600px', 'viewport');
      expect(c.isBelow(0)).to.be.true;

      c.hostDisconnected();
      media.setWidth(1000);
      c.hostConnected();
      expect(c.isBelow(0)).to.be.false;
      expect(fired).to.equal(1);
    } finally {
      media.restore();
    }
  });

  it('fires nothing on the first hostConnected(), before any configure()', async () => {
    // Lit connects controllers before the host's first update, so this runs while the basis is
    // still the `'container'` default and no breakpoint has been authored. An unconditional
    // announcement here would reach the host before its first render and let it emit a mount-time
    // transition event that never happened.
    let fired = 0;
    const c = new OrientationBreakpointController(await makeHost(), () => {
      fired += 1;
    });
    c.hostConnected();
    expect(fired).to.equal(0);
    expect(c.isBelow(0)).to.be.false;
  });

  it('binds to the host owner window and re-arms in the new realm after adoption', async () => {
    const frame = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
    const frameDocument = frame.contentDocument;
    const frameWindow = frame.contentWindow;
    if (!frameDocument || !frameWindow) throw new Error('The iframe realm was unavailable.');
    const ambient = installMatchMediaStub(1000);
    const destination = installMatchMediaStub(500, frameWindow);
    const host = Object.assign(frameDocument.createElement('div'), {
      addController() {},
      removeController() {},
      requestUpdate() {},
      updateComplete: Promise.resolve(true),
    }) as unknown as ReactiveControllerHost & Element;
    frameDocument.body.append(host);

    try {
      const c = new OrientationBreakpointController(host, () => {});
      c.configure('600px', 'viewport');
      expect(destination.queryCount()).to.equal(1);
      expect(destination.listenerCount()).to.equal(1);
      expect(ambient.queryCount(), 'the ambient realm must stay inert').to.equal(0);
      expect(c.isBelow(0)).to.be.true;

      c.hostDisconnected();
      expect(destination.listenerCount()).to.equal(0);
      document.adoptNode(host);
      document.body.append(host);
      c.hostConnected();
      expect(ambient.queryCount()).to.equal(1);
      expect(ambient.listenerCount()).to.equal(1);
      expect(c.isBelow(0)).to.be.false;
    } finally {
      host.remove();
      destination.restore();
      ambient.restore();
      frame.remove();
    }
  });

  it('does not re-arm from a detached configure and uses the latest query once reconnected', async () => {
    const media = installMatchMediaStub(500);
    const host = await makeHost();
    try {
      const c = new OrientationBreakpointController(host, () => {});
      c.configure('600px', 'viewport');
      expect(c.isBelow(0)).to.be.true;
      expect(media.queryCount()).to.equal(1);

      c.hostDisconnected();
      host.remove();
      c.configure('700px', 'viewport');
      expect(media.queryCount(), 'detached configuration must not bind a query').to.equal(1);
      expect(media.listenerCount()).to.equal(0);
      expect(c.isBelow(0), 'the last connected state remains stable while detached').to.be.true;

      document.body.append(host);
      c.hostConnected();
      expect(media.queryCount()).to.equal(2);
      expect(media.queries()[1]).to.equal('(max-width: 700px)');
      expect(media.listenerCount()).to.equal(1);
    } finally {
      host.remove();
      media.restore();
    }
  });
});

describe('CollapseBreakpointController', () => {
  it('reclassifies once per viewport band crossing and ignores a queued stale callback', async () => {
    const media = installMatchMediaStub(1_000);
    const host = await makeHost();
    let fired = 0;
    const c = new CollapseBreakpointController(host, () => {
      fired += 1;
    });
    try {
      c.configure('600px', '300px', 'viewport');
      const staleListener = media.firstListener(0);
      expect(staleListener).to.be.a('function');
      expect(c.classify(Number.POSITIVE_INFINITY)).to.equal('wide');

      media.setWidth(500);
      expect(c.classify(Number.POSITIVE_INFINITY)).to.equal('rail');
      expect(fired).to.equal(1);

      media.setWidth(200);
      expect(c.classify(Number.POSITIVE_INFINITY)).to.equal('floating');
      expect(fired).to.equal(2);

      // Both query listeners observe this transition, but they must coalesce to one band change.
      media.setWidth(1_000);
      expect(c.classify(Number.POSITIVE_INFINITY)).to.equal('wide');
      expect(fired).to.equal(3);

      c.configure('700px', '200px', 'viewport');
      staleListener!({ matches: false } as MediaQueryListEvent);
      expect(c.classify(Number.POSITIVE_INFINITY)).to.equal('wide');
      expect(fired).to.equal(3);
    } finally {
      c.hostDisconnected();
      media.restore();
    }
  });

  it('uses documented fallback query lengths for invalid and non-positive viewport thresholds', async () => {
    const media = installMatchMediaStub(1_000);
    const host = await makeHost();
    const c = new CollapseBreakpointController(host, () => {});
    try {
      c.configure('not-a-length', -1, 'viewport');
      expect(media.queries()).to.deep.equal([
        '(max-width: 640px)',
        '(max-width: 0px)',
      ]);
      expect(c.classify(Number.POSITIVE_INFINITY)).to.equal('wide');
    } finally {
      c.hostDisconnected();
      media.restore();
    }
  });

  it('keeps the wide band when a viewport owner realm lacks matchMedia', async () => {
    const host = await makeHost();
    const owner = host.ownerDocument.defaultView as unknown as { matchMedia?: typeof window.matchMedia };
    const originalMatchMedia = owner.matchMedia;
    const c = new CollapseBreakpointController(host, () => {});
    try {
      owner.matchMedia = undefined;
      c.configure('600px', '300px', 'viewport');
      expect(c.classify(0), 'viewport basis must not accidentally fall back to container measurement').to.equal(
        'wide',
      );
    } finally {
      c.hostDisconnected();
      owner.matchMedia = originalMatchMedia;
    }
  });

  it('binds both queries to the host owner window and replaces them after adoption', async () => {
    const frame = (await fixture(html`<iframe></iframe>`)) as HTMLIFrameElement;
    const frameDocument = frame.contentDocument;
    const frameWindow = frame.contentWindow;
    if (!frameDocument || !frameWindow) throw new Error('The iframe realm was unavailable.');
    const ambient = installMatchMediaStub(1000);
    const destination = installMatchMediaStub(500, frameWindow);
    const host = Object.assign(frameDocument.createElement('div'), {
      addController() {},
      removeController() {},
      requestUpdate() {},
      updateComplete: Promise.resolve(true),
    }) as unknown as ReactiveControllerHost & Element;
    frameDocument.body.append(host);

    try {
      const c = new CollapseBreakpointController(host, () => {});
      c.configure('600px', '300px', 'viewport');
      expect(destination.queryCount()).to.equal(2);
      expect(destination.listenerCount()).to.equal(2);
      expect(ambient.queryCount()).to.equal(0);
      expect(c.classify(Number.POSITIVE_INFINITY)).to.equal('rail');

      c.hostDisconnected();
      expect(destination.listenerCount()).to.equal(0);
      document.adoptNode(host);
      document.body.append(host);
      c.hostConnected();
      expect(ambient.queryCount()).to.equal(2);
      expect(ambient.listenerCount()).to.equal(2);
      expect(c.classify(Number.POSITIVE_INFINITY)).to.equal('wide');
    } finally {
      host.remove();
      destination.restore();
      ambient.restore();
      frame.remove();
    }
  });

  it('keeps its connected band and arms no queries during detached reconfiguration', async () => {
    const media = installMatchMediaStub(500);
    const host = await makeHost();
    try {
      const c = new CollapseBreakpointController(host, () => {});
      c.configure('600px', '300px', 'viewport');
      expect(c.classify(1000)).to.equal('rail');
      expect(media.queryCount()).to.equal(2);

      c.hostDisconnected();
      host.remove();
      c.configure('700px', '200px', 'viewport');
      expect(media.queryCount()).to.equal(2);
      expect(media.listenerCount()).to.equal(0);
      expect(c.classify(1000)).to.equal('rail');

      document.body.append(host);
      c.hostConnected();
      expect(media.queryCount()).to.equal(4);
      expect(media.queries().slice(-2)).to.deep.equal([
        '(max-width: 700px)',
        '(max-width: 200px)',
      ]);
      expect(media.listenerCount()).to.equal(2);
    } finally {
      host.remove();
      media.restore();
    }
  });
});

describe('OrientationBreakpointController with a foreign basis', () => {
  it('treats it as container basis in both the comparison and the observation', async () => {
    const orientation = new OrientationBreakpointController(await makeHost(), () => {});
    orientation.configure(500, 'page' as never);
    expect([orientation.containerObservationEnabled, orientation.isBelow(400), orientation.isBelow(600)]).to.deep.equal([true, true, false]);
  });
});

describe('RelativeBreakpointUnitObserver and relativeBreakpointUnit', () => {
  afterEach(() => {
    document.documentElement.style.fontSize = '';
  });

  it('extracts relative breakpoint units and ignores static lengths', () => {
    expect(relativeBreakpointUnit('40rem')).to.equal('rem');
    expect(relativeBreakpointUnit(' 20EM ')).to.equal('em');
    expect(relativeBreakpointUnit('50vw')).to.equal('vw');
    expect(relativeBreakpointUnit('100vh')).to.equal('vh');
    expect(relativeBreakpointUnit('400px')).to.equal(undefined);
    expect(relativeBreakpointUnit(400)).to.equal(undefined);
    expect(relativeBreakpointUnit(undefined)).to.equal(undefined);
  });

  it('notifies when root rem or host em font sizes change and removes probes on reconfigure/disconnect', async () => {
    document.documentElement.style.fontSize = '16px';
    const host = await makeHost('width: 400px; font-size: 16px');
    let changes = 0;
    const observer = new RelativeBreakpointUnitObserver(host, () => {
      changes += 1;
    });
    const baselineBodyChildren = document.body.children.length;

    observer.configure('400px');
    expect(document.body.children.length).to.equal(baselineBodyChildren);

    observer.configure('30rem');
    expect(document.body.children.length).to.equal(baselineBodyChildren + 1);
    await nextFrame();
    await nextFrame();
    expect(changes).to.equal(0);

    document.documentElement.style.fontSize = '24px';
    await waitUntil(() => changes === 1);

    observer.configure('25em');
    expect(document.body.children.length).to.equal(baselineBodyChildren);
    await nextFrame();
    await nextFrame();
    expect(changes).to.equal(1);

    (host as unknown as HTMLElement).style.fontSize = '24px';
    await waitUntil(() => changes === 2);

    observer.hostDisconnected();
    expect(document.body.children.length).to.equal(baselineBodyChildren);
    expect(host.children.length).to.equal(0);
  });
});

describe('RelativeBreakpointUnitObserver lifecycle', () => {
  it('listens for viewport resizes only while a viewport unit is configured on a connected host', async () => {
    const host = await makeHost();
    let changes = 0;
    const observer = new RelativeBreakpointUnitObserver(host, () => { changes += 1; });
    const resize = (): number => { changes = 0; window.dispatchEvent(new Event('resize')); return changes; };
    observer.configure('50vw');
    observer.configure('40vh');
    expect(resize()).to.equal(1);
    observer.configure('2em', '3rem');
    observer.configure('2em', '3rem');
    expect(resize()).to.equal(0);
    observer.configure('50vw', '1rem', '1em');
    observer.hostConnected();
    observer.hostDisconnected();
    expect(resize()).to.equal(0);
    observer.hostConnected();
    const parent = host.parentNode!;
    host.remove();
    expect(resize()).to.equal(0);
    observer.configure('50vw', '1rem');
    parent.append(host);
    expect(resize()).to.equal(0);
    observer.hostDisconnected();
  });
});

it('RelativeBreakpointUnitObserver keeps its ResizeObserver while the units stay the same', async () => {
  const Original = window.ResizeObserver;
  let constructed = 0;
  window.ResizeObserver = class extends Original {
    constructor(callback: ResizeObserverCallback) { super(callback); constructed += 1; }
  };
  try {
    for (const unit of ['40rem', '40em']) {
      const observer = new RelativeBreakpointUnitObserver(await makeHost(), () => {});
      observer.configure(unit);
      const before = constructed;
      expect(before).to.be.greaterThan(0);
      for (let index = 0; index < 5; index += 1) observer.configure(unit);
      expect(constructed, unit).to.equal(before);
      observer.hostDisconnected();
    }
  } finally {
    window.ResizeObserver = Original;
  }
});
