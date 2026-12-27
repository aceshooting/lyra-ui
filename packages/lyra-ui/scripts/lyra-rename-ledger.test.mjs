#!/usr/bin/env node

// The Lyra-to-Lyra rename ledger, its projection, and the `--origin=lyra-v21` profile of the
// migration CLI. Every rewrite category is proven here against synthetic components
// (scripts/fixtures/lyra-renames/components.json) whose deprecated aliases and policy records
// mirror what a real v22 rename must ship; the checked-in ledger's own entries are exercised
// against the real inventory by lyra-v21.input.html.

import './lyra-rename-ledger-published-profiles-test-cases.mjs';
import './lyra-rename-ledger-module-reviews-test-cases.mjs';
import './lyra-rename-ledger-validation-test-cases.mjs';
import './lyra-rename-ledger-projection-test-cases.mjs';
import './lyra-rename-ledger-syntax-test-cases.mjs';
import './lyra-rename-ledger-cli-test-cases.mjs';
import './lyra-rename-ledger-retired-events-test-cases.mjs';
import './lyra-rename-ledger-globals-test-cases.mjs';
import './lyra-rename-ledger-v38-test-cases.mjs';
import './lyra-rename-ledger-conflict-forms-test-cases.mjs';
