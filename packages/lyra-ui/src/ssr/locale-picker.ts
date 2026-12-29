import { setLocalePickerEndonyms } from '../components/forms/locale-picker/locale-picker-catalog.js';
import { LOCALE_ENDONYMS } from '../internal/locale-names.generated.js';

// A synchronous server render can need a pinned name even on a system with limited ICU data.
setLocalePickerEndonyms(LOCALE_ENDONYMS);

export * from '../components/lr-locale-picker.js';
