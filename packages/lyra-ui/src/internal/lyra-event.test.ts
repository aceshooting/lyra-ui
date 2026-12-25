import { expect } from '@open-wc/testing';
import { LyraEvent } from './lyra-event.js';

it('recognizes library events, and only their own name for a named event', () => {
  class NamedEvent extends LyraEvent<null> { static override readonly eventName = 'lr-named'; }
  const plain = new Event('lr-named');
  const cases: readonly (readonly [Event, boolean, boolean])[] = [
    [new LyraEvent('lr-named', null), true, true],
    [new LyraEvent('lr-other', null), true, false],
    [new NamedEvent('lr-named', null), true, true],
    [plain, false, false],
  ];
  for (const [event, library, named] of cases) {
    expect([event instanceof LyraEvent, event instanceof NamedEvent], event.type).to.deep.equal([library, named]);
  }
});
