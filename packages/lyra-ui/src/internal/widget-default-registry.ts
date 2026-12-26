import { tag } from './prefix.js';
import { createWidgetTypeRegistry, isWidgetTypeRegistry, type LyraWidgetTypeDefinition, type LyraWidgetTypeRegistry } from './widget-type-registry.js';

/** Immutable registry used by a renderer unless its instance receives an explicit override. */
export const DEFAULT_WIDGET_TYPE_REGISTRY = createWidgetTypeRegistry([
  [
    'card',
    { tag: tag('card'), interaction: 'none', props: { appearance: 'string' } },
  ],
  [
    'badge',
    { tag: tag('badge'), interaction: 'none', props: { variant: 'string' } },
  ],
  [
    'button',
    {
      tag: tag('button'),
      props: {
        variant: 'string',
        appearance: 'string',
        size: 'string',
        disabled: 'boolean',
        loading: 'boolean',
      },
      interaction: 'control',
      action: { event: 'click' },
    },
  ],
  [
    'stat',
    {
      tag: tag('stat'),
      interaction: 'none',
      props: {
        label: 'string',
        value: 'string',
        unit: 'string',
        variant: 'string',
        caption: 'string',
        sub: 'string',
      },
    },
  ],
  [
    'result-card',
    {
      tag: tag('result-card'),
      interaction: 'none',
      props: { title: 'string' },
    },
  ],
  [
    'result-field',
    {
      tag: tag('result-field'),
      interaction: 'none',
      props: { label: 'string', value: 'string' },
    },
  ],
  [
    'markdown',
    {
      tag: tag('markdown'),
      interaction: 'none',
      props: { content: 'string' },
      forcedProps: { withoutImages: true },
    },
  ],
  [
    'image',
    {
      tag: tag('media-card'),
      interaction: 'none',
      props: { src: 'string', alt: 'string', filename: 'string' },
      forcedProps: { kind: 'image' },
    },
  ],
]);

const imageFreeRegistries = new WeakMap<LyraWidgetTypeRegistry, LyraWidgetTypeRegistry>();

/** What `definition` must force so that its element cannot load an image, or `undefined`. */
function imageFreeProps(definition: LyraWidgetTypeDefinition): Readonly<Record<string, unknown>> | undefined {
  if (definition.tag === tag('markdown') || definition.tag === tag('markdown-core')) return { withoutImages: true };
  // A media card without a source keeps its name and never requests the image. A kind that is not
  // forced comes from the message, so it counts as an image.
  const kind = definition.forcedProps?.['kind'];
  return definition.tag === tag('media-card') && kind !== 'video' && kind !== 'file' ? { src: '' } : undefined;
}

/** `registry` whose `lr-markdown`, `lr-markdown-core` and `lr-media-card` types cannot load an image,
 *  cached per registry. */
export function widgetRegistryWithoutImages(registry: LyraWidgetTypeRegistry): LyraWidgetTypeRegistry {
  if (!isWidgetTypeRegistry(registry)) return registry;
  let imageFree = imageFreeRegistries.get(registry);
  if (!imageFree) {
    imageFree = createWidgetTypeRegistry([...registry].map(([type, definition]) => {
      const forced = imageFreeProps(definition);
      return [type, forced ? { ...definition, forcedProps: { ...definition.forcedProps, ...forced } } : definition] as const;
    }));
    imageFreeRegistries.set(registry, imageFree);
  }
  return imageFree;
}
