export * from './viewers/diagram-viewer/diagram-viewer.class.js';
import { LyraDiagramViewer } from './viewers/diagram-viewer/diagram-viewer.class.js';
import { defineElement } from '../internal/prefix.js';

defineElement('diagram-viewer', LyraDiagramViewer);
