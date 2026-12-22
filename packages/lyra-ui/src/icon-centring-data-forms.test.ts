import { sweepIconCentring } from '../test/icon-centring.js';

// The data-grid, table and file-input stories import Storybook-only sheets and preview helpers, so
// their controls are covered by their own suites rather than this sweep.
sweepIconCentring('data and forms', 9, [
  () => import('./components/data/tree/tree-item.stories.js'),
  () => import('./components/data/tree/tree.stories.js'),
  () => import('./components/data/flow-controls/flow-controls.stories.js'),
  () => import('./components/data/pagination/pagination.stories.js'),
  () => import('./components/data/graph-query-builder/graph-query-builder.stories.js'),
  () => import('./components/forms/combobox/combobox.stories.js'),
  () => import('./components/forms/combobox/option.stories.js'),
  () => import('./components/forms/date-picker/date-input.stories.js'),
  () => import('./components/forms/date-picker/date-picker.stories.js'),
  () => import('./components/forms/emoji-picker/emoji-picker.stories.js'),
  () => import('./components/forms/input/input.stories.js'),
  () => import('./components/forms/input/native-time-input.stories.js'),
  () => import('./components/forms/input/number-input.stories.js'),
  () => import('./components/forms/input/time-input.stories.js'),
  () => import('./components/forms/period-picker/period-picker.stories.js'),
  () => import('./components/forms/select/select.stories.js'),
  () => import('./components/forms/token-input/token-input.stories.js'),
  () => import('./components/forms/color-picker/color-picker.stories.js'),
  () => import('./components/forms/button/button.stories.js'),
  () => import('./components/forms/icon-button/icon-button.stories.js'),
  () => import('./components/forms/checkbox/checkbox.stories.js'),
]);
