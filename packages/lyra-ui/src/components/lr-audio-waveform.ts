export * from './media/audio-waveform/audio-waveform.class.js';
import { LyraAudioWaveform } from './media/audio-waveform/audio-waveform.class.js';
import { defineElement } from '../internal/prefix.js';

defineElement('audio-waveform', LyraAudioWaveform);
