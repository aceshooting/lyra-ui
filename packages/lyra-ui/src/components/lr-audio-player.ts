export * from './media/audio-player/audio-player.class.js';
import { LyraAudioPlayer } from './media/audio-player/audio-player.class.js';
import { defineElement } from '../internal/prefix.js';

defineElement('audio-player', LyraAudioPlayer);
