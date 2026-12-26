import { replaceExact } from './transform-utils.mjs';

/** Adds metadata validation to the pinned resource loaders before their results reach rendering. */
const tileValidation = `
const _lyraTileControlPattern = /[\\u0000-\\u001f\\u007f]/u;
const _lyraTileSchemePattern = /^([a-z][a-z0-9+.-]*):/iu;
const _lyraBlockedTileSchemes = new Set(['javascript', 'vbscript', 'file', 'data', 'blob', 'about', 'mailto', 'tel', 'sms', 'ws', 'wss', 'ftp']);
const _lyraInlineRasterDataPattern = /^data:image\\/(png|jpeg|webp|avif);base64,[A-Za-z0-9+/=]+$/iu;
function _lyraMetadataObject(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function _lyraValidTileUrl(url, allowInlineRasterData) {
    if (typeof url !== 'string') return false;
    const trimmed = url.trim();
    if (!trimmed || _lyraTileControlPattern.test(url) || trimmed.includes('\\\\')) return false;
    if (allowInlineRasterData && _lyraInlineRasterDataPattern.test(trimmed)) return trimmed.length <= 2 * 1024 * 1024;
    if (trimmed.length > 8192) return false;
    // Only a plain name is a placeholder: other braces stay in the address, where they could hide a user name or host.
    const probe = trimmed.replace(/\\{[\\w-]+\\}/g, '0');
    const schemeMatch = _lyraTileSchemePattern.exec(trimmed);
    if (schemeMatch) {
        const scheme = schemeMatch[1].toLowerCase();
        if (_lyraBlockedTileSchemes.has(scheme)) return false;
        if (scheme === 'http' || scheme === 'https') {
            if (!/^https?:\\/\\//iu.test(trimmed)) return false;
            try {
                const parsed = new URL(probe);
                return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.username === '' && parsed.password === '';
            } catch {
                return false;
            }
        }
        // Whether the scheme can load is known per tile: transformRequest may rewrite it, or a protocol may be added later.
        return trimmed.slice(scheme.length).startsWith('://');
    }
    try {
        const parsed = new URL(probe, 'https://lyra.invalid/');
        return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.username === '' && parsed.password === '';
    } catch {
        return false;
    }
}
// Bounds may pass the world edge by rounding or an antimeridian notation such as 190; the engine clamps them.
function _lyraValidateTileMetadata(value, type, layers, inlineTiles) {
    const fail = field => { throw new Error('Invalid TileJSON ' + field); };
    const allowInlineRasterData = inlineTiles && (type === 'raster' || type === 'raster-dem');
    if (!Array.isArray(value.tiles) || value.tiles.length === 0 || value.tiles.length > 64 ||
        Array.from(value.tiles).some(url => !_lyraValidTileUrl(url, allowInlineRasterData))) fail('tiles');
    for (const field of ['minzoom', 'maxzoom', 'tileSize']) {
        if (value[field] !== undefined && (typeof value[field] !== 'number' || !Number.isFinite(value[field]) ||
            (field !== 'tileSize' && (value[field] < 0 || value[field] > 30)))) fail(field);
    }
    if (value.tileSize !== undefined && (value.tileSize <= 0 || (type === 'vector' && value.tileSize !== 512))) fail('tileSize');
    if ((value.minzoom ?? 0) > (value.maxzoom ?? 22)) fail('zoom range');
    if (value.scheme !== undefined && !['xyz', 'tms'].includes(value.scheme)) fail('scheme');
    if (value.encoding !== undefined) {
        const encodings = type === 'vector' ? ['mvt', 'mlt'] : type === 'raster-dem' ? ['mapbox', 'terrarium', 'custom'] : undefined;
        if (encodings && !encodings.includes(value.encoding)) fail('encoding');
    }
    if (value.attribution !== undefined && typeof value.attribution !== 'string') fail('attribution');
    if (value.bounds !== undefined && (!Array.isArray(value.bounds) || value.bounds.length !== 4 ||
        Array.from(value.bounds).some(number => typeof number !== 'number' || !Number.isFinite(number)) ||
        value.bounds.some((number, index) => Math.abs(number) > (index % 2 ? 90.5 : 360)) ||
        value.bounds[1] > value.bounds[3])) fail('bounds');
    if (layers !== undefined && (!Array.isArray(layers) || layers.length > 2048 ||
        Array.from(layers).some(layer => !_lyraMetadataObject(layer) || typeof layer.id !== 'string'))) fail('vector_layers');
}
`;

const spriteValidation = `
function _lyraSpriteObject(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function _lyraValidateSpriteEntry(value, width, height, id) {
    const fail = field => { throw new Error('Invalid sprite metadata for ' + id + ': ' + field); };
    if (!_lyraSpriteObject(value)) fail('entry');
    for (const field of ['x', 'y', 'width', 'height']) {
        if (!Number.isSafeInteger(value[field]) || value[field] < (field === 'width' || field === 'height' ? 1 : 0)) fail(field);
    }
    if (value.width > width - value.x || value.height > height - value.y) fail('image bounds');
    if (value.pixelRatio !== undefined && (typeof value.pixelRatio !== 'number' || !Number.isFinite(value.pixelRatio) || value.pixelRatio <= 0)) fail('pixelRatio');
    if (value.sdf !== undefined && typeof value.sdf !== 'boolean') fail('sdf');
    for (const [field, size] of [['stretchX', value.width], ['stretchY', value.height]]) {
        const stretches = value[field];
        if (stretches === undefined) continue;
        if (!Array.isArray(stretches) || stretches.length > 64) fail(field);
        let last = 0;
        for (const pair of stretches) {
            if (!Array.isArray(pair) || pair.length !== 2 || Array.from(pair).some(number => typeof number !== 'number' || !Number.isFinite(number)) ||
                pair[0] < last || pair[1] < pair[0] || pair[1] > size) fail(field);
            last = pair[1];
        }
    }
    if (value.content !== undefined) {
        const content = value.content;
        if (!Array.isArray(content) || content.length !== 4 || Array.from(content).some(number => typeof number !== 'number' || !Number.isFinite(number)) ||
            content[0] < 0 || content[1] < 0 || content[2] < content[0] || content[3] < content[1] ||
            content[2] > value.width || content[3] > value.height) fail('content');
    }
    for (const field of ['textFitWidth', 'textFitHeight']) {
        if (value[field] !== undefined && !['stretchOrShrink', 'stretchOnly', 'proportional'].includes(value[field])) fail(field);
    }
}
`;

/** Exact anchors fail closed if a pinned loader changes. */
export function transformMetadata(code, relativePath) {
  if (!['source/load_tilejson.ts', 'style/load_sprite.ts'].includes(relativePath)) return undefined;
  const replace = (before, after) => {
    code = replaceExact(code, before, after, 1, `Metadata transform anchor in ${relativePath}`);
  };
  if (relativePath === 'source/load_tilejson.ts') {
    replace(
      '        tileJSON = response.data;',
      "        tileJSON = response.data;\n        if (!_lyraMetadataObject(tileJSON)) throw new Error('Invalid TileJSON object');"
    );
    replace(
      '    validateNumbers(result);',
      '    _lyraValidateTileMetadata(result, options.type, tileJSON.vector_layers, Boolean(options.tiles));\n    validateNumbers(result);'
    );
    return code + tileValidation;
  }
  replace(
    '        const context = browser.getImageCanvasContext(image);',
    '        let context;\n        try {\n            context = browser.getImageCanvasContext(image);\n        } finally {\n            if (typeof ImageBitmap !== \'undefined\' && image instanceof ImageBitmap) image.close();\n        }'
  );
  replace(
    '        const json = (await jsonsMap[spriteName]).data;',
    "        const json = (await jsonsMap[spriteName]).data;\n        if (!_lyraSpriteObject(json)) throw new Error('Invalid sprite metadata object');\n        const spriteIds = Object.keys(json);\n        if (spriteIds.length > 16384) throw new Error('Invalid sprite metadata: too many entries');\n        for (const id of spriteIds) _lyraValidateSpriteEntry(json[id], context.canvas.width, context.canvas.height, id);"
  );
  replace(
    '        for (const id in json) {',
    '        for (const id of spriteIds) {'
  );
  replace(
    'const {width, height, x, y, sdf, pixelRatio, stretchX, stretchY, content, textFitWidth, textFitHeight} = json[id];',
    'const {width, height, x, y, sdf = false, pixelRatio = 1, stretchX, stretchY, content, textFitWidth, textFitHeight} = json[id];'
  );
  return code + spriteValidation;
}
