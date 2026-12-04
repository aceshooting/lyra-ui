export * from './overlays/help/help.class.js';
// The full <lr-icon-button> entry, not its lean slot-only registration: a named `icon` renders
// through the trigger's nested <lr-icon>, which must be registered synchronously by this entry so
// the documented `icon="calendar"` paints from `lr-help.js` alone.
import './lr-icon-button.js';
import './lr-popover.js';
import { LyraHelp } from './overlays/help/help.class.js';
import { defineElement } from '../internal/prefix.js';

defineElement('help', LyraHelp);
