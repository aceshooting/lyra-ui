// policy-allow(component-dependency: lr-icon): code-block-core slots its copy glyph into the
// lean icon button. The schema viewer renders badges and empty states without icon buttons.
export * from './viewers/openapi-viewer/openapi-viewer.class.js';
export type {} from './lr-code-block-core.js';
export type {} from './lr-json-schema-viewer.js';
import { LyraOpenapiViewer } from './viewers/openapi-viewer/openapi-viewer.class.js';
import { defineElement } from '../internal/prefix.js';

defineElement('openapi-viewer', LyraOpenapiViewer);
