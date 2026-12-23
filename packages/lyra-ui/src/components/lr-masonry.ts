export * from './layout/masonry/masonry.class.js';
import { LyraMasonry } from './layout/masonry/masonry.class.js';
import { defineElement } from '../internal/prefix.js';

defineElement('masonry', LyraMasonry);
