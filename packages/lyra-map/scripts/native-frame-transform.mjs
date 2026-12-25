import { createHash } from 'node:crypto';
import { isAbsolute, resolve } from 'node:path';
import { serializeJavaScript } from './code-serialization.mjs';
import { replaceExact } from './transform-utils.mjs';

const pins = Object.freeze({
  painter: '634a5265e39acd7e760097f2d81a0710fef5ba030214f6322eec2a2aad3908b5',
  drawCustom: '4256baa320f7ff7773038fbecba682edb937d83be016f763d0907ffc61524296'
});
const digest = value => createHash('sha256').update(value).digest('hex');
const paths = Object.freeze({ painter: 'render/painter.ts', drawCustom: 'webgl/draw/draw_custom.ts' });

/** An additional capability check after the build's ordinary upstream integrity checks. */
export function nativeFrameSourcesMatch(value) {
  try {
    return typeof value?.painter === 'string' && typeof value?.drawCustom === 'string' &&
      digest(value.painter) === pins.painter && digest(value.drawCustom) === pins.drawCustom;
  } catch { return false; }
}

const replaceOne = (source, before, after) => replaceExact(source, before, after, 1, 'Native frame source anchor');

/** Creates an isolated native phase transform that imports only the dormant hook slot. */
export function createNativeFramePlugin({ enabled = false, hookId, upstreamRoot } = {}) {
  if (typeof enabled !== 'boolean' || typeof hookId !== 'string' || !isAbsolute(hookId) ||
      typeof upstreamRoot !== 'string' || !isAbsolute(upstreamRoot)) throw new TypeError('Invalid native frame transform options.');
  const hook = resolve(hookId), sourceRoot = resolve(upstreamRoot, 'src');
  const ids = new Map(Object.entries(paths).map(([name, relative]) => [resolve(sourceRoot, relative), name]));
  const changed = new Map();
  return Object.freeze({
    name: 'native-frame-authority',
    changed,
    transform(original, id) {
      const name = ids.get(id);
      if (!enabled || !name) return undefined;
      if (typeof original !== 'string' || digest(original) !== pins[name]) throw new Error('Native frame source differs from its capability pin.');
      let code = original;
      if (name === 'painter') {
        code = replaceOne(code, '        this.lineAtlas = style.lineAtlas;',
          `        const nativeHooks = nativeFrameHooks();
        const nativeCompletionFrame = nativeHooks?.hasNativeFrameDemand(this.context.gl) ?
            nativeHooks.beginNativePainter(frameRenderContext, style, Boolean(this.renderToTexture)) : undefined;
        let nativeCompletionSealed = false;
        try {
        this.lineAtlas = style.lineAtlas;`);
        code = replaceOne(code,
          '        this.context.setDefault();\n    }\n\n    /**\n     * Invalidates cached terrain depth',
          `        this.context.setDefault();
        // A final fog pass over draped layers changes the framebuffer after custom rendering.
        if (nativeCompletionFrame !== undefined && (fogLayerIndex < 0 || fogDrawn)) {
            nativeCompletionSealed = nativeHooks.sealNativeFrame(nativeCompletionFrame);
        }
        } finally {
            if (nativeCompletionFrame !== undefined) nativeHooks.finishNativePainter(frameRenderContext, nativeCompletionFrame, nativeCompletionSealed);
        }
    }

    /**
     * Invalidates cached terrain depth`);
        code = `import { nativeFrameHooks } from ${serializeJavaScript(hook)};\n` + code;
      } else {
        code = replaceOne(code, '        implementation.render(context.gl, customLayerArgs);',
          `        const nativeHooks = nativeFrameHooks();
        const nativeCompletionFrame = nativeHooks?.hasNativeFrameDemand(context.gl) ? nativeHooks.nativeFrameFor(frameRenderContext) : undefined;
        if (nativeCompletionFrame === undefined) {
            implementation.render(context.gl, customLayerArgs);
        } else {
            const nativeCompletionRender = implementation.render;
            let nativeCompletionScope;
            try {
                nativeCompletionScope = nativeHooks.enterNativeCustomRender(nativeCompletionFrame, implementation, nativeCompletionRender,
                    customLayerArgs, { pass: frameRenderContext.currentPass, currentLayer: frameRenderContext.currentLayer });
            } catch {
                nativeHooks.abortNativeFrame(nativeCompletionFrame);
            }
            let nativeCompletionReturned = false;
            try {
                Reflect.apply(nativeCompletionRender, implementation, [context.gl, customLayerArgs]);
                nativeCompletionReturned = true;
            } finally {
                nativeHooks.leaveNativeCustomRender(nativeCompletionScope, nativeCompletionReturned);
            }
        }`);
        code = `import { nativeFrameHooks } from ${serializeJavaScript(hook)};\n` + code;
      }
      changed.set(paths[name], { original: Buffer.byteLength(original), transformed: Buffer.byteLength(code) });
      return { code };
    }
  });
}
