import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-widget-renderer.js';
import type { LyraWidgetRenderer } from './widget-renderer.class.js';
import { createWidgetDocument } from './resolve.js';

const DEFAULT_WIDGET_TAGS = [
  'lr-card',
  'lr-badge',
  'lr-button',
  'lr-stat',
  'lr-result-card',
  'lr-result-field',
  'lr-media-card',
  'lr-markdown',
] as const;

describe('lr-widget-renderer lazy default widgets', () => {
  it('loads no built-in mapped widget tags for empty or built-in-only documents and upgrades each on first use', async () => {
    const el = await fixture<LyraWidgetRenderer>(
      html`<lr-widget-renderer
        .document=${createWidgetDocument({
          type: 'col',
          children: [{ type: 'text', props: { value: 'Plain text only' } }],
        })}
      ></lr-widget-renderer>`,
    );
    for (const tagName of DEFAULT_WIDGET_TAGS) {
      expect(customElements.get(tagName), `${tagName} should not load eagerly`).to.equal(undefined);
    }

    el.document = createWidgetDocument({
      type: 'col',
      children: [
        {
          type: 'card',
          id: 'c1',
          children: [
            { type: 'badge', id: 'b1', children: ['New'] },
            { type: 'button', id: 'btn1', children: ['Go'] },
            { type: 'stat', id: 's1', props: { label: 'Total', value: '12' } },
            { type: 'result-card', id: 'rc1', children: [{ type: 'result-field', id: 'rf1', props: { label: 'Key', value: 'Val' } }] },
            { type: 'image', id: 'mc1', props: { src: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', alt: 'Media' } },
            { type: 'markdown', id: 'md1', props: { content: '**Bold**' } },
          ],
        },
      ],
    });
    await el.updateComplete;

    for (const tagName of DEFAULT_WIDGET_TAGS) {
      const Ctor = customElements.get(tagName);
      expect(Ctor, `${tagName} must be defined after updateComplete`).to.not.equal(undefined);
      const rendered = el.shadowRoot!.querySelector(tagName);
      expect(Boolean(rendered && Ctor && rendered instanceof Ctor), `${tagName} must be upgraded`).to.equal(true);
    }
  });
});
