export * from './data/tile-map/tile-map.class.js';
import { LyraTileMap } from './data/tile-map/tile-map.class.js';
import { defineElement } from '../internal/prefix.js';
defineElement('tile-map', LyraTileMap);
