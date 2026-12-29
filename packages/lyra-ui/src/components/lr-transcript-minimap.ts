export * from './conversation/transcript-minimap/transcript-minimap.class.js';
import { LyraTranscriptMinimap } from './conversation/transcript-minimap/transcript-minimap.class.js';
import { defineElement } from '../internal/prefix.js';
import './lr-tooltip.js';

defineElement('transcript-minimap', LyraTranscriptMinimap);
