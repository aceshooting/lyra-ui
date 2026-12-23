export * from './data/flame-graph/flame-graph.class.js';
import { LyraFlameGraph } from './data/flame-graph/flame-graph.class.js';
import { defineElement } from '../internal/prefix.js';

defineElement('flame-graph', LyraFlameGraph);
