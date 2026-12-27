import '../all.js';
import { captureConsoleWarnings } from '../../test/expected-dev-warnings.js';

const { default: { components } } = await import(
  new URL('../../scripts/fixtures/component-inventory.json', import.meta.url).href
) as { default: { components: Array<{ tag: string }> } };

/** What makes a component look for its content in `adoptedCallback()`. */
const CONTENT: Readonly<Record<string, object>> = { 'lr-json-viewer': { data: [1] } };

// An error in a custom element callback goes to the window, where the runner fails the current test.
describe('an element that moves to another document before its first render', () => {
  let frame: HTMLIFrameElement;
  before(() => { document.body.append(frame = document.createElement('iframe')); });
  after(() => { frame.remove(); });

  for (const { tag } of components) {
    it(`does not throw: ${tag}`, async () => {
      await captureConsoleWarnings(async () => {
        const target = frame.contentDocument!;
        const create = (): Element => Object.assign(document.createElement(tag), CONTENT[tag]);
        target.adoptNode(create());
        const element = create();
        target.body.append(element);
        element.remove();
        await new Promise((resolve) => { setTimeout(resolve); });
      });
    });
  }
});
