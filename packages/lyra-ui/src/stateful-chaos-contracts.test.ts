import * as fc from 'fast-check';
import { expect, fixture, html } from '@open-wc/testing';
import { PROPERTY_SEED } from '../test/property-options.js';
import { styleMap } from './internal/style-map.js';

import './components/lr-select.js';
import './components/lr-combobox.js';
import './components/lr-dialog.js';
import './components/lr-table.js';
import './components/lr-virtual-list.js';
import './components/lr-date-picker.js';
import './components/lr-tab-group.js';
import './components/lr-tab.js';
import './components/lr-tab-panel.js';
import './components/lr-tree.js';

import type { LyraSelect } from './components/lr-select.js';
import type { LyraCombobox } from './components/lr-combobox.js';
import type { LyraDialog } from './components/lr-dialog.js';
import type { LyraTable, TableColumn } from './components/lr-table.js';
import type { LyraVirtualList } from './components/lr-virtual-list.js';
import type { LyraDatePicker, LyraDatePickerView } from './components/lr-date-picker.js';
import type { LyraTabGroup, LyraTabGroupPlacement } from './components/lr-tab-group.js';
import type { LyraTab } from './components/lr-tab.js';
import type { LyraTree, LyraTreeNodeData, TreeSelection } from './components/lr-tree.js';

const CHAOS_RUNS = 10;
const MAX_COMMANDS = 14;

function chaosOptions(seedOffset: number): {
  readonly seed: number;
  readonly numRuns: number;
  readonly includeErrorInReport: true;
} {
  return {
    seed: PROPERTY_SEED + seedOffset,
    numRuns: CHAOS_RUNS,
    includeErrorInReport: true,
  };
}

// ---------------------------------------------------------------------------
// 1. lr-select & 2. lr-combobox (form-associated popup controls)
// ---------------------------------------------------------------------------

interface PopupFormModel {
  connected: boolean;
  fieldsetDisabled: boolean;
  open: boolean;
  value: string;
  readonly defaultValue: string;
}

interface PopupFormReal<T extends LyraSelect | LyraCombobox> {
  readonly form: HTMLFormElement;
  readonly fieldset: HTMLFieldSetElement;
  readonly el: T;
}

type PopupFormCommand<T extends LyraSelect | LyraCombobox> = fc.AsyncCommand<PopupFormModel, PopupFormReal<T>>;

function popupFormCommands<T extends LyraSelect | LyraCombobox>(
  values: readonly string[],
): fc.Arbitrary<Iterable<PopupFormCommand<T>>> {
  const openCmd: fc.Arbitrary<PopupFormCommand<T>> = fc.constant({
    check: () => true,
    async run(m, r) {
      await r.el.show();
      await r.el.updateComplete;
      if (m.connected && !m.fieldsetDisabled) {
        m.open = true;
        expect(r.el.open).to.equal(true, 'show() while connected and enabled opens popup');
      } else {
        m.open = false;
        expect(r.el.open).to.equal(false, 'show() while detached or fieldset-disabled must stay closed');
      }
    },
    toString: () => 'open',
  });

  const closeCmd: fc.Arbitrary<PopupFormCommand<T>> = fc.constant({
    check: () => true,
    async run(m, r) {
      await r.el.hide();
      await r.el.updateComplete;
      m.open = false;
      expect(r.el.open).to.equal(false, 'hide() closes popup');
    },
    toString: () => 'close',
  });

  const setValueCmd: fc.Arbitrary<PopupFormCommand<T>> = fc.constantFrom(...values).map((nextValue) => ({
    check: () => true,
    async run(m, r) {
      r.el.value = nextValue;
      await r.el.updateComplete;
      m.value = nextValue;
      expect(r.el.value).to.equal(nextValue, 'programmatic value write persists');
    },
    toString: () => `setValue(${JSON.stringify(nextValue)})`,
  }));

  const resetCmd: fc.Arbitrary<PopupFormCommand<T>> = fc.constant({
    check: (m) => m.connected,
    async run(m, r) {
      r.form.reset();
      await r.el.updateComplete;
      m.value = m.defaultValue;
      expect(r.el.value).to.equal(m.defaultValue, 'form.reset() restores defaultValue');
    },
    toString: () => 'formReset',
  });

  const toggleFieldsetDisabledCmd: fc.Arbitrary<PopupFormCommand<T>> = fc.constant({
    check: () => true,
    async run(m, r) {
      m.fieldsetDisabled = !m.fieldsetDisabled;
      r.fieldset.disabled = m.fieldsetDisabled;
      if (m.connected) {
        expect(r.el.matches(':disabled')).to.equal(
          m.fieldsetDisabled,
          'same-task :disabled must track ancestor <fieldset disabled>',
        );
        if (m.fieldsetDisabled) {
          expect(r.el.willValidate).to.equal(false, 'same-task willValidate must be false when fieldset-disabled');
        }
      }
      await r.el.updateComplete;
      if (m.connected && m.fieldsetDisabled) {
        m.open = false;
        expect(r.el.open).to.equal(false, 'fieldset-disabled control must close open popup');
        expect(r.el.effectiveDisabled).to.equal(true, 'effectiveDisabled reflects fieldset-disabled');
      }
    },
    toString: () => 'toggleFieldsetDisabled',
  });

  const disconnectReconnectCmd: fc.Arbitrary<PopupFormCommand<T>> = fc.constant({
    check: () => true,
    async run(m, r) {
      if (m.connected) {
        r.el.remove();
        m.connected = false;
        m.open = false;
        expect(r.el.open).to.equal(false, 'disconnecting must reset transient open state');
      }
      r.fieldset.appendChild(r.el);
      m.connected = true;
      await r.el.updateComplete;
      expect(r.el.isConnected).to.equal(true);
      expect(r.el.open).to.equal(false, 'reconnect must not resurrect stale open popup');
      expect(r.el.value).to.equal(m.value, 'reconnect preserves control value');
    },
    toString: () => 'disconnectReconnect',
  });

  return fc.commands(
    [openCmd, closeCmd, setValueCmd, resetCmd, toggleFieldsetDisabledCmd, disconnectReconnectCmd],
    { maxCommands: MAX_COMMANDS },
  );
}

// ---------------------------------------------------------------------------
// 3. lr-dialog
// ---------------------------------------------------------------------------

interface DialogModel {
  connected: boolean;
  open: boolean;
  lightDismiss: boolean;
}

interface DialogReal {
  readonly container: HTMLDivElement;
  readonly el: LyraDialog;
}

function dialogCommands(): fc.Arbitrary<Iterable<fc.AsyncCommand<DialogModel, DialogReal>>> {
  const showCmd: fc.Arbitrary<fc.AsyncCommand<DialogModel, DialogReal>> = fc.constant({
    check: (m) => m.connected,
    async run(m, r) {
      await r.el.show();
      await r.el.updateComplete;
      m.open = true;
      expect(r.el.open).to.equal(true, 'dialog.show() sets open=true');
      const panel = r.el.shadowRoot?.querySelector('[role="dialog"]');
      expect(panel !== null).to.equal(true, 'dialog renders [role="dialog"] panel while open');
    },
    toString: () => 'show',
  });

  const hideCmd: fc.Arbitrary<fc.AsyncCommand<DialogModel, DialogReal>> = fc.constant({
    check: () => true,
    async run(m, r) {
      await r.el.hide();
      await r.el.updateComplete;
      m.open = false;
      expect(r.el.open).to.equal(false, 'dialog.hide() sets open=false');
    },
    toString: () => 'hide',
  });

  const toggleLightDismissCmd: fc.Arbitrary<fc.AsyncCommand<DialogModel, DialogReal>> = fc.constant({
    check: (m) => !m.open,
    async run(m, r) {
      m.lightDismiss = !m.lightDismiss;
      r.el.lightDismiss = m.lightDismiss;
      await r.el.updateComplete;
      expect(r.el.lightDismiss).to.equal(m.lightDismiss);
    },
    toString: () => 'toggleLightDismiss',
  });

  const disconnectReconnectCmd: fc.Arbitrary<fc.AsyncCommand<DialogModel, DialogReal>> = fc.constant({
    check: () => true,
    async run(m, r) {
      if (m.connected) {
        r.el.remove();
        m.connected = false;
      }
      r.container.appendChild(r.el);
      m.connected = true;
      await r.el.updateComplete;
      m.open = r.el.open;
      expect(r.el.isConnected).to.equal(true);
      expect(r.el.shadowRoot !== null).to.equal(true, 'dialog shadow root remains intact after reconnect');
    },
    toString: () => 'disconnectReconnect',
  });

  return fc.commands([showCmd, hideCmd, toggleLightDismissCmd, disconnectReconnectCmd], { maxCommands: MAX_COMMANDS });
}

// ---------------------------------------------------------------------------
// 4. lr-table
// ---------------------------------------------------------------------------

interface TableRow {
  readonly id: string;
  readonly name: string;
  readonly score: number;
}

const TABLE_COLUMNS: readonly TableColumn<TableRow>[] = [
  { key: 'name', label: 'Name', sortable: true, cell: (row) => row.name },
  { key: 'score', label: 'Score', sortable: true, cell: (row) => String(row.score) },
];

function makeTableRows(count: number): TableRow[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `row-${index}`,
    name: index % 2 === 0 ? `Alpha ${index}` : `Beta ${index}`,
    score: (index * 37) % 100,
  }));
}

interface TableModel {
  rowCount: number;
  pageSize: number;
}

interface TableReal {
  readonly container: HTMLDivElement;
  readonly el: LyraTable<TableRow, string>;
}

function tableCommands(): fc.Arbitrary<Iterable<fc.AsyncCommand<TableModel, TableReal>>> {
  const replaceRowsCmd: fc.Arbitrary<fc.AsyncCommand<TableModel, TableReal>> = fc
    .constantFrom(0, 1, 5, 12)
    .map((count) => ({
      check: () => true,
      async run(m, r) {
        r.el.rows = makeTableRows(count);
        await r.el.updateComplete;
        m.rowCount = count;
        expect(r.el.viewRows.length).to.be.at.most(count);
        expect(r.el.page).to.be.at.least(1);
      },
      toString: () => `replaceRows(${count})`,
    }));

  const sortCmd: fc.Arbitrary<fc.AsyncCommand<TableModel, TableReal>> = fc
    .tuple(fc.constantFrom('name', 'score', ''), fc.constantFrom('asc' as const, 'desc' as const))
    .map(([sortKey, sortDir]) => ({
      check: () => true,
      async run(m, r) {
        r.el.sortKey = sortKey;
        r.el.sortDir = sortDir;
        await r.el.updateComplete;
        expect(r.el.viewRows.length).to.be.at.most(m.rowCount);
      },
      toString: () => `sort(${sortKey},${sortDir})`,
    }));

  const filterCmd: fc.Arbitrary<fc.AsyncCommand<TableModel, TableReal>> = fc
    .constantFrom('', 'Alpha', 'Beta', 'no-match')
    .map((query) => ({
      check: () => true,
      async run(m, r) {
        r.el.filterText = query;
        await r.el.updateComplete;
        expect(r.el.viewRows.length).to.be.at.most(m.rowCount);
        if (query === 'no-match') expect(r.el.viewRows.length).to.equal(0);
      },
      toString: () => `filter(${JSON.stringify(query)})`,
    }));

  const selectCmd: fc.Arbitrary<fc.AsyncCommand<TableModel, TableReal>> = fc
    .constantFrom<readonly string[]>([], ['row-0'], ['row-0', 'row-4', 'missing-row'])
    .map((keys) => ({
      check: () => true,
      async run(_m, r) {
        r.el.selectedRowKeys = new Set(keys);
        await r.el.updateComplete;
        expect(r.el.page).to.be.at.least(1);
      },
      toString: () => `select(${keys.join(',')})`,
    }));

  const pageCmd: fc.Arbitrary<fc.AsyncCommand<TableModel, TableReal>> = fc.constantFrom(1, 2, 5).map((page) => ({
    check: () => true,
    async run(m, r) {
      r.el.page = page;
      await r.el.updateComplete;
      expect(r.el.viewRows.length).to.be.at.most(m.rowCount);
    },
    toString: () => `page(${page})`,
  }));

  const disconnectReconnectCmd: fc.Arbitrary<fc.AsyncCommand<TableModel, TableReal>> = fc.constant({
    check: () => true,
    async run(m, r) {
      r.el.remove();
      r.container.appendChild(r.el);
      await r.el.updateComplete;
      expect(r.el.isConnected).to.equal(true);
      expect(r.el.viewRows.length).to.be.at.most(m.rowCount);
    },
    toString: () => 'disconnectReconnect',
  });

  return fc.commands(
    [replaceRowsCmd, sortCmd, filterCmd, selectCmd, pageCmd, disconnectReconnectCmd],
    { maxCommands: MAX_COMMANDS },
  );
}

// ---------------------------------------------------------------------------
// 5. lr-virtual-list
// ---------------------------------------------------------------------------

interface VirtualListModel {
  itemCount: number;
  loading: boolean;
}

interface VirtualListReal {
  readonly container: HTMLDivElement;
  readonly el: LyraVirtualList<string>;
}

function virtualListCommands(): fc.Arbitrary<Iterable<fc.AsyncCommand<VirtualListModel, VirtualListReal>>> {
  const replaceItemsCmd: fc.Arbitrary<fc.AsyncCommand<VirtualListModel, VirtualListReal>> = fc
    .constantFrom(0, 1, 20, 150)
    .map((count) => ({
      check: () => true,
      async run(m, r) {
        r.el.items = Array.from({ length: count }, (_, index) => `Item ${index}`);
        await r.el.updateComplete;
        m.itemCount = count;
        expect(r.el.renderedRows.length).to.be.at.most(count);
      },
      toString: () => `replaceItems(${count})`,
    }));

  const scrollCmd: fc.Arbitrary<fc.AsyncCommand<VirtualListModel, VirtualListReal>> = fc
    .constantFrom(0, 10, 80, 500)
    .map((index) => ({
      check: () => true,
      async run(m, r) {
        r.el.scrollToIndex(index);
        await r.el.updateComplete;
        expect(r.el.renderedRows.length).to.be.at.most(m.itemCount);
      },
      toString: () => `scrollToIndex(${index})`,
    }));

  const toggleLoadingCmd: fc.Arbitrary<fc.AsyncCommand<VirtualListModel, VirtualListReal>> = fc.constant({
    check: () => true,
    async run(m, r) {
      m.loading = !m.loading;
      r.el.loading = m.loading;
      await r.el.updateComplete;
      expect(r.el.loading).to.equal(m.loading);
    },
    toString: () => 'toggleLoading',
  });

  const disconnectReconnectCmd: fc.Arbitrary<fc.AsyncCommand<VirtualListModel, VirtualListReal>> = fc.constant({
    check: () => true,
    async run(m, r) {
      r.el.remove();
      r.container.appendChild(r.el);
      await r.el.updateComplete;
      expect(r.el.isConnected).to.equal(true);
      expect(r.el.renderedRows.length).to.be.at.most(m.itemCount);
    },
    toString: () => 'disconnectReconnect',
  });

  return fc.commands([replaceItemsCmd, scrollCmd, toggleLoadingCmd, disconnectReconnectCmd], {
    maxCommands: MAX_COMMANDS,
  });
}

// ---------------------------------------------------------------------------
// 6. lr-date-picker
// ---------------------------------------------------------------------------

interface DatePickerModel {
  value: string;
  view: LyraDatePickerView;
  disabled: boolean;
}

interface DatePickerReal {
  readonly container: HTMLDivElement;
  readonly el: LyraDatePicker;
}

function datePickerCommands(): fc.Arbitrary<Iterable<fc.AsyncCommand<DatePickerModel, DatePickerReal>>> {
  const setValueCmd: fc.Arbitrary<fc.AsyncCommand<DatePickerModel, DatePickerReal>> = fc
    .constantFrom('2025-03-15', '2026-07-04', '')
    .map((iso) => ({
      check: () => true,
      async run(m, r) {
        r.el.value = iso;
        await r.el.updateComplete;
        m.value = iso;
        expect(r.el.value).to.equal(iso);
      },
      toString: () => `setValue(${JSON.stringify(iso)})`,
    }));

  const clearCmd: fc.Arbitrary<fc.AsyncCommand<DatePickerModel, DatePickerReal>> = fc.constant({
    check: () => true,
    async run(m, r) {
      r.el.clear();
      await r.el.updateComplete;
      if (!m.disabled) m.value = '';
      expect(r.el.value).to.equal(m.value, 'clear() clears only when enabled and is a no-op when disabled');
    },
    toString: () => 'clear',
  });

  const switchViewCmd: fc.Arbitrary<fc.AsyncCommand<DatePickerModel, DatePickerReal>> = fc
    .constantFrom<LyraDatePickerView>('days', 'months', 'years')
    .map((view) => ({
      check: () => true,
      async run(m, r) {
        r.el.view = view;
        await r.el.updateComplete;
        m.view = view;
        expect(r.el.view).to.equal(view);
      },
      toString: () => `switchView(${view})`,
    }));

  const goToDateCmd: fc.Arbitrary<fc.AsyncCommand<DatePickerModel, DatePickerReal>> = fc
    .constantFrom('2024-02-29', '2027-11-10')
    .map((iso) => ({
      check: () => true,
      async run(_m, r) {
        r.el.goToDate(iso);
        await r.el.updateComplete;
        expect(r.el.shadowRoot !== null).to.equal(true);
      },
      toString: () => `goToDate(${iso})`,
    }));

  const toggleDisabledCmd: fc.Arbitrary<fc.AsyncCommand<DatePickerModel, DatePickerReal>> = fc.constant({
    check: () => true,
    async run(m, r) {
      m.disabled = !m.disabled;
      r.el.disabled = m.disabled;
      await r.el.updateComplete;
      expect(r.el.disabled).to.equal(m.disabled);
    },
    toString: () => 'toggleDisabled',
  });

  const disconnectReconnectCmd: fc.Arbitrary<fc.AsyncCommand<DatePickerModel, DatePickerReal>> = fc.constant({
    check: () => true,
    async run(m, r) {
      r.el.remove();
      r.container.appendChild(r.el);
      await r.el.updateComplete;
      expect(r.el.isConnected).to.equal(true);
      expect(r.el.value).to.equal(m.value);
    },
    toString: () => 'disconnectReconnect',
  });

  return fc.commands(
    [setValueCmd, clearCmd, switchViewCmd, goToDateCmd, toggleDisabledCmd, disconnectReconnectCmd],
    { maxCommands: MAX_COMMANDS },
  );
}

// ---------------------------------------------------------------------------
// 7. lr-tab-group
// ---------------------------------------------------------------------------

interface TabGroupModel {
  placement: LyraTabGroupPlacement;
  readonly disabledTabs: Set<string>;
}

interface TabGroupReal {
  readonly container: HTMLDivElement;
  readonly el: LyraTabGroup;
  readonly tabs: readonly LyraTab[];
}

const TAB_NAMES = ['overview', 'details', 'metrics', 'settings'] as const;

function tabGroupCommands(): fc.Arbitrary<Iterable<fc.AsyncCommand<TabGroupModel, TabGroupReal>>> {
  const showTabCmd: fc.Arbitrary<fc.AsyncCommand<TabGroupModel, TabGroupReal>> = fc
    .constantFrom(...TAB_NAMES)
    .map((panelName) => ({
      check: () => true,
      async run(m, r) {
        r.el.show(panelName);
        await r.el.updateComplete;
        if (!m.disabledTabs.has(panelName)) {
          expect(r.el.active).to.equal(panelName, `show(${panelName}) activates enabled tab`);
        }
      },
      toString: () => `show(${panelName})`,
    }));

  const toggleDisabledCmd: fc.Arbitrary<fc.AsyncCommand<TabGroupModel, TabGroupReal>> = fc
    .constantFrom(1, 2, 3)
    .map((index) => ({
      check: () => true,
      async run(m, r) {
        const name = TAB_NAMES[index]!;
        const tab = r.tabs[index]!;
        if (m.disabledTabs.has(name)) {
          m.disabledTabs.delete(name);
          tab.disabled = false;
        } else {
          m.disabledTabs.add(name);
          tab.disabled = true;
        }
        await tab.updateComplete;
        await r.el.updateComplete;
        expect(r.el.shadowRoot !== null).to.equal(true);
      },
      toString: () => `toggleDisabled(${index})`,
    }));

  const placementCmd: fc.Arbitrary<fc.AsyncCommand<TabGroupModel, TabGroupReal>> = fc
    .constantFrom<LyraTabGroupPlacement>('top', 'bottom', 'start', 'end')
    .map((placement) => ({
      check: () => true,
      async run(m, r) {
        m.placement = placement;
        r.el.placement = placement;
        await r.el.updateComplete;
        expect(r.el.placement).to.equal(placement);
      },
      toString: () => `placement(${placement})`,
    }));

  const disconnectReconnectCmd: fc.Arbitrary<fc.AsyncCommand<TabGroupModel, TabGroupReal>> = fc.constant({
    check: () => true,
    async run(_m, r) {
      r.el.remove();
      r.container.appendChild(r.el);
      await r.el.updateComplete;
      expect(r.el.isConnected).to.equal(true);
      expect(TAB_NAMES.includes(r.el.active as (typeof TAB_NAMES)[number])).to.equal(true);
    },
    toString: () => 'disconnectReconnect',
  });

  return fc.commands([showTabCmd, toggleDisabledCmd, placementCmd, disconnectReconnectCmd], {
    maxCommands: MAX_COMMANDS,
  });
}

// ---------------------------------------------------------------------------
// 8. lr-tree
// ---------------------------------------------------------------------------

function makeTreeNodes(branchCount: number): LyraTreeNodeData[] {
  return Array.from({ length: branchCount }, (_, index) => ({
    id: `branch-${index}`,
    label: `Branch ${index}`,
    children: [
      { id: `leaf-${index}-a`, label: `Leaf ${index}A` },
      { id: `leaf-${index}-b`, label: `Leaf ${index}B` },
    ],
  }));
}

interface TreeModel {
  totalNodes: number;
  selection: TreeSelection;
}

interface TreeReal {
  readonly container: HTMLDivElement;
  readonly el: LyraTree;
}

function treeCommands(): fc.Arbitrary<Iterable<fc.AsyncCommand<TreeModel, TreeReal>>> {
  const expandAllCmd: fc.Arbitrary<fc.AsyncCommand<TreeModel, TreeReal>> = fc.constant({
    check: () => true,
    async run(m, r) {
      await r.el.expandAll();
      await r.el.updateComplete;
      expect(r.el.selectedItems.length).to.be.at.most(m.totalNodes);
    },
    toString: () => 'expandAll',
  });

  const collapseAllCmd: fc.Arbitrary<fc.AsyncCommand<TreeModel, TreeReal>> = fc.constant({
    check: () => true,
    async run(m, r) {
      await r.el.collapseAll();
      await r.el.updateComplete;
      expect(r.el.selectedItems.length).to.be.at.most(m.totalNodes);
    },
    toString: () => 'collapseAll',
  });

  const selectionCmd: fc.Arbitrary<fc.AsyncCommand<TreeModel, TreeReal>> = fc
    .constantFrom<TreeSelection>('single', 'multiple', 'leaf')
    .map((selection) => ({
      check: () => true,
      async run(m, r) {
        m.selection = selection;
        r.el.selection = selection;
        await r.el.updateComplete;
        expect(r.el.selection).to.equal(selection);
        expect(r.el.selectedItems.length).to.be.at.most(m.totalNodes);
      },
      toString: () => `selection(${selection})`,
    }));

  const replaceDataCmd: fc.Arbitrary<fc.AsyncCommand<TreeModel, TreeReal>> = fc
    .constantFrom(0, 1, 3)
    .map((branches) => ({
      check: () => true,
      async run(m, r) {
        r.el.data = makeTreeNodes(branches);
        await r.el.updateComplete;
        m.totalNodes = branches * 3;
        expect(r.el.selectedItems.length).to.be.at.most(m.totalNodes);
      },
      toString: () => `replaceData(${branches})`,
    }));

  const disconnectReconnectCmd: fc.Arbitrary<fc.AsyncCommand<TreeModel, TreeReal>> = fc.constant({
    check: () => true,
    async run(m, r) {
      r.el.remove();
      r.container.appendChild(r.el);
      await r.el.updateComplete;
      expect(r.el.isConnected).to.equal(true);
      expect(r.el.selectedItems.length).to.be.at.most(m.totalNodes);
    },
    toString: () => 'disconnectReconnect',
  });

  return fc.commands(
    [expandAllCmd, collapseAllCmd, selectionCmd, replaceDataCmd, disconnectReconnectCmd],
    { maxCommands: MAX_COMMANDS },
  );
}

// ---------------------------------------------------------------------------
// Suite registration
// ---------------------------------------------------------------------------

describe('stateful chaos contracts (fast-check asyncModelRun)', () => {
  it('lr-select preserves open/close/reset/fieldset-disable/reconnect invariants', async function () {
    this.timeout(30_000);
    await fc.assert(
      fc.asyncProperty(popupFormCommands<LyraSelect>(['', 'alpha', 'beta', 'gamma']), async (cmds) => {
        const form = await fixture<HTMLFormElement>(html`
          <form>
            <fieldset>
              <lr-select label="Choice" default-value="alpha" value="alpha">
                <lr-option value="alpha">Alpha</lr-option>
                <lr-option value="beta">Beta</lr-option>
                <lr-option value="gamma">Gamma</lr-option>
              </lr-select>
            </fieldset>
          </form>
        `);
        const fieldset = form.querySelector<HTMLFieldSetElement>('fieldset')!;
        const el = form.querySelector<LyraSelect>('lr-select')!;
        await el.updateComplete;
        try {
          await fc.asyncModelRun(
            () => ({
              model: { connected: true, fieldsetDisabled: false, open: false, value: 'alpha', defaultValue: 'alpha' },
              real: { form, fieldset, el },
            }),
            cmds,
          );
        } finally {
          await el.hide();
          form.remove();
        }
      }),
      chaosOptions(1),
    );
  });

  it('lr-combobox preserves open/close/reset/fieldset-disable/reconnect invariants', async function () {
    this.timeout(30_000);
    await fc.assert(
      fc.asyncProperty(popupFormCommands<LyraCombobox>(['', 'alpha', 'beta', 'gamma']), async (cmds) => {
        const form = await fixture<HTMLFormElement>(html`
          <form>
            <fieldset>
              <lr-combobox label="Search" default-value="alpha" value="alpha">
                <lr-option value="alpha">Alpha</lr-option>
                <lr-option value="beta">Beta</lr-option>
                <lr-option value="gamma">Gamma</lr-option>
              </lr-combobox>
            </fieldset>
          </form>
        `);
        const fieldset = form.querySelector<HTMLFieldSetElement>('fieldset')!;
        const el = form.querySelector<LyraCombobox>('lr-combobox')!;
        await el.updateComplete;
        try {
          await fc.asyncModelRun(
            () => ({
              model: { connected: true, fieldsetDisabled: false, open: false, value: 'alpha', defaultValue: 'alpha' },
              real: { form, fieldset, el },
            }),
            cmds,
          );
        } finally {
          await el.hide();
          form.remove();
        }
      }),
      chaosOptions(2),
    );
  });

  it('lr-dialog preserves show/hide/modal/reconnect invariants', async function () {
    this.timeout(30_000);
    await fc.assert(
      fc.asyncProperty(dialogCommands(), async (cmds) => {
        const container = await fixture<HTMLDivElement>(html`
          <div>
            <lr-dialog label="Chaos dialog">Body content</lr-dialog>
          </div>
        `);
        const el = container.querySelector<LyraDialog>('lr-dialog')!;
        await el.updateComplete;
        try {
          await fc.asyncModelRun(
            () => ({
              model: { connected: true, open: false, lightDismiss: false },
              real: { container, el },
            }),
            cmds,
          );
        } finally {
          await el.hide();
          container.remove();
        }
      }),
      chaosOptions(3),
    );
  });

  it('lr-table preserves sort/filter/select/page/shrink/reconnect invariants', async function () {
    this.timeout(30_000);
    await fc.assert(
      fc.asyncProperty(tableCommands(), async (cmds) => {
        const container = await fixture<HTMLDivElement>(html`
          <div>
            <lr-table aria-label="Chaos table" selection-mode="multiple" page-size="4"></lr-table>
          </div>
        `);
        const el = container.querySelector<LyraTable<TableRow, string>>('lr-table')!;
        el.columns = TABLE_COLUMNS;
        el.rowKey = (row) => row.id;
        el.rows = makeTableRows(8);
        await el.updateComplete;
        try {
          await fc.asyncModelRun(
            () => ({
              model: { rowCount: 8, pageSize: 4 },
              real: { container, el },
            }),
            cmds,
          );
        } finally {
          container.remove();
        }
      }),
      chaosOptions(4),
    );
  });

  it('lr-virtual-list preserves item shrink/grow/scroll/loading/reconnect invariants', async function () {
    this.timeout(30_000);
    await fc.assert(
      fc.asyncProperty(virtualListCommands(), async (cmds) => {
        const container = await fixture<HTMLDivElement>(html`
          <div style=${styleMap({ height: '200px', display: 'block' })}>
            <lr-virtual-list aria-label="Chaos list" row-height="32"></lr-virtual-list>
          </div>
        `);
        const el = container.querySelector<LyraVirtualList<string>>('lr-virtual-list')!;
        el.renderItem = (item: string) => html`<div>${item}</div>`;
        el.items = Array.from({ length: 40 }, (_, index) => `Item ${index}`);
        await el.updateComplete;
        try {
          await fc.asyncModelRun(
            () => ({
              model: { itemCount: 40, loading: false },
              real: { container, el },
            }),
            cmds,
          );
        } finally {
          container.remove();
        }
      }),
      chaosOptions(5),
    );
  });

  it('lr-date-picker preserves value/clear/view/disabled/reconnect invariants', async function () {
    this.timeout(30_000);
    await fc.assert(
      fc.asyncProperty(datePickerCommands(), async (cmds) => {
        const container = await fixture<HTMLDivElement>(html`
          <div>
            <lr-date-picker value="2025-03-15"></lr-date-picker>
          </div>
        `);
        const el = container.querySelector<LyraDatePicker>('lr-date-picker')!;
        await el.updateComplete;
        try {
          await fc.asyncModelRun(
            () => ({
              model: { value: '2025-03-15', view: 'days' as const, disabled: false },
              real: { container, el },
            }),
            cmds,
          );
        } finally {
          container.remove();
        }
      }),
      chaosOptions(6),
    );
  });

  it('lr-tab-group preserves active tab/disable/placement/reconnect invariants', async function () {
    this.timeout(30_000);
    await fc.assert(
      fc.asyncProperty(tabGroupCommands(), async (cmds) => {
        const container = await fixture<HTMLDivElement>(html`
          <div>
            <lr-tab-group label="Chaos tabs" active="overview">
              <lr-tab slot="nav" panel="overview">Overview</lr-tab>
              <lr-tab slot="nav" panel="details">Details</lr-tab>
              <lr-tab slot="nav" panel="metrics">Metrics</lr-tab>
              <lr-tab slot="nav" panel="settings">Settings</lr-tab>
              <lr-tab-panel name="overview">Overview content</lr-tab-panel>
              <lr-tab-panel name="details">Details content</lr-tab-panel>
              <lr-tab-panel name="metrics">Metrics content</lr-tab-panel>
              <lr-tab-panel name="settings">Settings content</lr-tab-panel>
            </lr-tab-group>
          </div>
        `);
        const el = container.querySelector<LyraTabGroup>('lr-tab-group')!;
        const tabs = [...container.querySelectorAll<LyraTab>('lr-tab')];
        await el.updateComplete;
        try {
          await fc.asyncModelRun(
            () => ({
              model: { placement: 'top' as const, disabledTabs: new Set<string>() },
              real: { container, el, tabs },
            }),
            cmds,
          );
        } finally {
          container.remove();
        }
      }),
      chaosOptions(7),
    );
  });

  it('lr-tree preserves expandAll/collapseAll/selection/data-replace/reconnect invariants', async function () {
    this.timeout(30_000);
    await fc.assert(
      fc.asyncProperty(treeCommands(), async (cmds) => {
        const container = await fixture<HTMLDivElement>(html`
          <div>
            <lr-tree label="Chaos tree"></lr-tree>
          </div>
        `);
        const el = container.querySelector<LyraTree>('lr-tree')!;
        el.data = makeTreeNodes(2);
        await el.updateComplete;
        try {
          await fc.asyncModelRun(
            () => ({
              model: { totalNodes: 6, selection: 'single' as const },
              real: { container, el },
            }),
            cmds,
          );
        } finally {
          container.remove();
        }
      }),
      chaosOptions(8),
    );
  });
});
