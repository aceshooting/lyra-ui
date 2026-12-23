export type { AnchorResultDetail, TextSelectDetail } from '../internal/document-anchors.js';
export type { LyraViewerDiagnosticEventDetail } from './viewers/viewer-diagnostics.js';
export type { LyraSearchChangeDetail, LyraTextViewerTargetEventMap } from '../internal/text-viewer-target.js';
export * from './viewers/geojson-view/geojson-viewer.class.js';
import { LyraGeoJsonViewer } from './viewers/geojson-view/geojson-viewer.class.js';
import { defineLazyChildren } from '../internal/lazy-children.js';
import { defineElement } from '../internal/prefix.js';
export type {} from './lr-map.js';
export type {} from './lr-json-viewer.js';
export type {} from './lr-skeleton.js';
import './viewers/geojson-view/geojson-viewer-register.js';

defineLazyChildren('geojson-viewer', {
  skeleton: () => import('./lr-skeleton.js'),
});
defineElement('geojson-viewer', LyraGeoJsonViewer);
