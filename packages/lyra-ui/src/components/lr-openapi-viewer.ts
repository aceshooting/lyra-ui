// policy-allow(component-dependency: lr-icon): code-block-core slots its copy glyph into the
// lean icon button. The schema viewer renders badges and empty states without icon buttons.
export * from './viewers/openapi-viewer/openapi-viewer.class.js';
import { LyraOpenapiViewer } from './viewers/openapi-viewer/openapi-viewer.class.js';
import { defineElement } from '../internal/prefix.js';
import './lr-code-block-core.js';
import './lr-json-schema-viewer.js';

defineElement('openapi-viewer', LyraOpenapiViewer);
