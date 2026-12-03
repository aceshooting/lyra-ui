import './lr-icon.js';
export * from './data/description-list/description-list.class.js';
import { LyraDescriptionList } from './data/description-list/description-list.class.js';
import { defineElement } from '../internal/prefix.js';
defineElement('description-list', LyraDescriptionList);
