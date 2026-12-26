import '../components/lr-empty.js';
import { installFlowListModule } from '../components/data/flow-canvas/flow-lazy-bridges.js';
import * as list from '../components/data/flow-canvas/flow-list.js';

// A browser fetches the list on first use; a synchronous server template cannot wait for it.
installFlowListModule(list);

export * from '../components/lr-flow-canvas.js';
