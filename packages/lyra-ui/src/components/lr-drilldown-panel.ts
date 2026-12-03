// policy-allow(component-dependency: lr-icon): The composed tab group reaches the lean icon button only through its drawer, which slots the close SVG.
export * from './layout/drilldown-panel/drilldown-panel.class.js';
import { LyraDrilldownPanel } from './layout/drilldown-panel/drilldown-panel.class.js';
import { defineElement } from '../internal/prefix.js';
import './lr-breadcrumb.js';
import './lr-breadcrumb-item.js';
import './lr-tab-group.js';
import './lr-tab.js';
import './lr-tab-panel.js';
import './lr-button.js';
import './lr-empty.js';
defineElement('drilldown-panel', LyraDrilldownPanel);
