import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { enterForcedColors, setColorScheme, setForcedColors } from '../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../test/wtr-mouse.js';
import { agentActionButtonStyles } from '../components/agent-tools/agent-action-button.styles.js';
import { formControlPresetButton } from './form-control/preset-button.styles.js';
import { hierarchySourceStyles } from './hierarchy-source-view.styles.js';
import { iconActionStyles, outlinedActionStyles } from './icon-action.styles.js';
import '../components/lr-stepper.js';
import '../components/lr-tree.js';
import '../components/lr-tree-item.js';
import '../components/lr-select.js';
import '../components/lr-option.js';
import '../components/lr-combobox.js';
import '../components/lr-export-button.js';
import '../components/lr-tool-call-chip.js';
import '../components/lr-segmented.js';
import '../components/lr-tab-group.js';
import '../components/lr-tab.js';
import '../components/lr-tab-panel.js';
import '../components/lr-app-rail-item.js';
import '../components/lr-conversation-item.js';
import '../components/lr-push-to-talk.js';
import '../components/lr-log-viewer.js';
import '../components/lr-key-value-input.js';
import '../components/lr-dialog.js';
import '../components/lr-tour.js';
import '../components/lr-tool-approval-dialog.js';
import type { LyraStepper } from '../components/lr-stepper.js';
import type { LyraTree } from '../components/lr-tree.js';
import type { LyraTreeItem } from '../components/lr-tree-item.js';
import type { LyraSelect } from '../components/lr-select.js';
import type { LyraCombobox } from '../components/lr-combobox.js';
import type { LyraExportButton } from '../components/lr-export-button.js';
import type { LyraToolCallChip } from '../components/lr-tool-call-chip.js';
import type { LyraSegmented } from '../components/lr-segmented.js';
import type { LyraTabGroup } from '../components/lr-tab-group.js';
import type { LyraAppRailItem } from '../components/lr-app-rail-item.js';
import type { LyraConversationItem } from '../components/lr-conversation-item.js';
import type { LyraPushToTalk } from '../components/lr-push-to-talk.js';
import type { LyraLogViewer } from '../components/lr-log-viewer.js';
import type { LyraKeyValueInput } from '../components/lr-key-value-input.js';
import type { LyraDialog } from '../components/lr-dialog.js';
import type { LyraTour } from '../components/lr-tour.js';
import type { LyraToolApprovalDialog } from '../components/lr-tool-approval-dialog.js';

interface SystemProbes {
  readonly highlightBg: string;
  readonly highlightText: string;
  readonly canvasBg: string;
  readonly canvasText: string;
  readonly grayText: string;
}

function readProbes(root: ParentNode): SystemProbes {
  const hl = getComputedStyle(root.querySelector('#probe-hl')!);
  const canvas = getComputedStyle(root.querySelector('#probe-canvas')!);
  const gray = getComputedStyle(root.querySelector('#probe-gray')!);
  return {
    highlightBg: hl.backgroundColor,
    highlightText: hl.color,
    canvasBg: canvas.backgroundColor,
    canvasText: canvas.color,
    grayText: gray.color,
  };
}

const probeMarkup = html`
  <span id="probe-hl" style="forced-color-adjust: none; background-color: Highlight; color: HighlightText"></span>
  <span id="probe-canvas" style="forced-color-adjust: none; background-color: Canvas; color: CanvasText"></span>
  <span id="probe-gray" style="forced-color-adjust: none; background-color: Canvas; color: GrayText"></span>
`;

describe('systemic forced-colors contrast, descendant reset, and disabled exclusion', () => {
  it('applies forced-color-adjust: none with Highlight/HighlightText on shared icon, outlined, agent-action, and tool-call-chip states', async () => {
    if (!(await enterForcedColors())) return;
    try {
      await setColorScheme('dark');
      const root = await fixture<HTMLDivElement>(html`
        <div style="--lr-transition-interactive: none; --lr-border-width-thin: 1px; --lr-icon-button-size: 32px; display: flex; gap: 12px; padding: 16px;">
          ${probeMarkup}
          <style>
            ${iconActionStyles('.icon-act').cssText}
            ${outlinedActionStyles('.out-act').cssText}
            ${agentActionButtonStyles.cssText}
          </style>
          <button type="button" class="icon-act" id="icon-btn">X</button>
          <button type="button" class="out-act" id="out-btn">Refresh</button>
          <button type="button" data-agent-action="brand" id="brand-btn">Run</button>
          <button type="button" data-agent-action aria-pressed="true" id="pressed-btn">Pinned</button>
          <lr-tool-call-chip id="chip" name="lookup" status="success" style="--lr-transition-interactive: none"></lr-tool-call-chip>
        </div>
      `);

      const probes = readProbes(root);
      const supportsAdjust = CSS.supports('forced-color-adjust', 'none');

      for (const id of ['#brand-btn', '#pressed-btn']) {
        const el = root.querySelector<HTMLElement>(id)!;
        const style = getComputedStyle(el);
        expect(style.backgroundColor, `${id} bg`).to.equal(probes.highlightBg);
        expect(style.color, `${id} color`).to.equal(probes.highlightText);
        if (supportsAdjust) expect(style.forcedColorAdjust, `${id} adjust`).to.equal('none');
      }

      for (const id of ['#icon-btn', '#out-btn']) {
        const btn = root.querySelector<HTMLButtonElement>(id)!;
        await hoverUntilMatched(btn, `${id} never hovered`);
        await waitUntil(() => getComputedStyle(btn).backgroundColor === probes.highlightBg, `${id} hover fill`);
        expect(getComputedStyle(btn).color, `${id} hover color`).to.equal(probes.highlightText);
        if (supportsAdjust) expect(getComputedStyle(btn).forcedColorAdjust, `${id} hover adjust`).to.equal('none');

        await sendMouse({ type: 'down' });
        await waitUntil(() => btn.matches(':active'), `${id} never active`);
        expect(getComputedStyle(btn).backgroundColor, `${id} active fill`).to.equal(probes.highlightBg);
        expect(getComputedStyle(btn).color, `${id} active color`).to.equal(probes.highlightText);
        if (supportsAdjust) expect(getComputedStyle(btn).forcedColorAdjust, `${id} active adjust`).to.equal('none');
        await sendMouse({ type: 'up' });
        await settlePointer();
      }

      const chip = root.querySelector<LyraToolCallChip>('#chip')!;
      await chip.updateComplete;
      const chipBase = chip.shadowRoot!.querySelector<HTMLButtonElement>('[part="base"]')!;
      await hoverUntilMatched(chipBase, 'tool-call-chip never hovered');
      await sendMouse({ type: 'down' });
      await waitUntil(() => chipBase.matches(':active'), 'tool-call-chip never active');
      expect(getComputedStyle(chipBase).backgroundColor, 'chip active bg').to.equal(probes.highlightBg);
      expect(getComputedStyle(chipBase).color, 'chip active color').to.equal(probes.highlightText);
      if (supportsAdjust) expect(getComputedStyle(chipBase).forcedColorAdjust, 'chip active adjust').to.equal('none');
      await sendMouse({ type: 'up' });
    } finally {
      await resetMouse();
      await setColorScheme('no-preference');
      await setForcedColors('none');
    }
  });

  it('resets descendant colors inside forced-color-adjust: none Highlight parents across stepper, tree-item, select, combobox, export-button, and hierarchy-source-view', async () => {
    if (!(await enterForcedColors())) return;
    try {
      await setColorScheme('dark');
      const root = await fixture<HTMLDivElement>(html`
        <div data-lr-theme-scope style="--lr-transition-interactive: none; --lr-transition-fast: 0s; --lr-border-width-thin: 1px; display: grid; gap: 16px; padding: 16px;">
          ${probeMarkup}
          <style>
            ${hierarchySourceStyles.cssText}
          </style>
          <lr-stepper
            id="stepper"
            .steps=${[
              { stepId: 'a', label: 'Start', state: 'completed' },
              { stepId: 'b', label: 'Current', state: 'current' },
            ]}
          ></lr-stepper>
          <lr-tree
            id="tree-sel"
            label="Selected nodes"
            selection="single"
            .data=${[{
              id: 'n1',
              label: 'Selected node',
              description: 'Details',
              selected: true,
              badges: [{ text: 'New', tone: 'brand' as const }],
            }]}
          ></lr-tree>
          <lr-select id="sel" value="ghost" with-unknown-option open>
            <lr-option value="a">Alpha</lr-option>
          </lr-select>
          <lr-combobox id="cb" value="ghost" with-unknown-option open>
            <lr-option value="a">Alpha</lr-option>
          </lr-combobox>
          <lr-export-button
            id="exp"
            .formats=${[
              { formatId: 'csv', label: 'CSV', description: 'Comma-separated values' },
              { formatId: 'json', label: 'JSON', description: 'Structured records' },
            ]}
          ></lr-export-button>
          <div class="source-tree">
            <div part="source-row" aria-selected="true" id="hier-row">
              <button type="button" part="source-toggle" id="hier-toggle">+</button>
              <span part="source-label" id="hier-label">Node</span>
            </div>
          </div>
        </div>
      `);

      const probes = readProbes(root);
      const stepper = root.querySelector<LyraStepper>('#stepper')!;
      const treeSelHost = root.querySelector<LyraTree>('#tree-sel')!;
      const select = root.querySelector<LyraSelect>('#sel')!;
      const combobox = root.querySelector<LyraCombobox>('#cb')!;
      const exportBtn = root.querySelector<LyraExportButton>('#exp')!;
      await Promise.all([
        stepper.updateComplete,
        treeSelHost.updateComplete,
        select.updateComplete,
        combobox.updateComplete,
        exportBtn.updateComplete,
      ]);
      await waitUntil(
        () => treeSelHost.querySelector<LyraTreeItem>('lr-tree-item[aria-selected="true"]') !== null,
        'selected tree-item never rendered',
      );
      const treeSel = treeSelHost.querySelector<LyraTreeItem>('lr-tree-item[aria-selected="true"]')!;
      await treeSel.updateComplete;

      // Stepper current step index badge paints Canvas/CanvasText, not raw brand RGB.
      const currentStep = stepper.shadowRoot!.querySelector<HTMLElement>('[part="step"][aria-current="step"]')!;
      const stepIndex = currentStep.querySelector<HTMLElement>('[part="step-index"]')!;
      expect(getComputedStyle(currentStep).backgroundColor).to.equal(probes.highlightBg);
      expect(getComputedStyle(stepIndex).backgroundColor).to.equal(probes.canvasBg);
      expect(getComputedStyle(stepIndex).color).to.equal(probes.canvasText);

      // Selected tree-item resets description to HighlightText and brand badge to Canvas/CanvasText.
      const treeItemSurface = treeSel.shadowRoot!.querySelector<HTMLElement>('[part~="item"]')!;
      const treeDesc = treeSel.shadowRoot!.querySelector<HTMLElement>('[part="description"]')!;
      const treeBadge = treeSel.shadowRoot!.querySelector<HTMLElement>('[part="badge"]')!;
      expect(getComputedStyle(treeItemSurface).backgroundColor).to.equal(probes.highlightBg);
      expect(getComputedStyle(treeDesc).color).to.equal(probes.highlightText);
      expect(getComputedStyle(treeBadge).backgroundColor).to.equal(probes.canvasBg);
      expect(getComputedStyle(treeBadge).color).to.equal(probes.canvasText);

      // Select open listbox unknown-value selected option resets option-badge to Canvas/CanvasText.
      const selectBadge = select.shadowRoot!.querySelector<HTMLElement>('[part="option"][aria-selected="true"] [part="option-badge"]')!;
      expect(getComputedStyle(selectBadge).backgroundColor).to.equal(probes.canvasBg);
      expect(getComputedStyle(selectBadge).color).to.equal(probes.canvasText);

      // Combobox open listbox unknown-value selected option resets option-badge to Canvas/CanvasText.
      const comboboxBadge = combobox.shadowRoot!.querySelector<HTMLElement>('[part="option"][aria-selected="true"] [part="option-badge"]')!;
      expect(getComputedStyle(comboboxBadge).backgroundColor).to.equal(probes.canvasBg);
      expect(getComputedStyle(comboboxBadge).color).to.equal(probes.canvasText);

      // Export button hovered menu-item resets format-description to HighlightText.
      exportBtn.open = true;
      await exportBtn.updateComplete;
      const menuItem = exportBtn.shadowRoot!.querySelector<HTMLButtonElement>('[part="menu-item"]')!;
      const formatDesc = menuItem.querySelector<HTMLElement>('[part="format-description"]')!;
      await hoverUntilMatched(menuItem, 'export-button menu-item never hovered');
      await waitUntil(() => getComputedStyle(menuItem).backgroundColor === probes.highlightBg, 'menu-item hover fill');
      expect(getComputedStyle(formatDesc).color).to.equal(probes.highlightText);

      // Shared hierarchySourceStyles selected row resets toggle & label to HighlightText.
      expect(getComputedStyle(root.querySelector('#hier-row')!).backgroundColor).to.equal(probes.highlightBg);
      expect(getComputedStyle(root.querySelector('#hier-toggle')!).color).to.equal(probes.highlightText);
      expect(getComputedStyle(root.querySelector('#hier-label')!).color).to.equal(probes.highlightText);
    } finally {
      await resetMouse();
      await setColorScheme('no-preference');
      await setForcedColors('none');
    }
  });

  it('excludes disabled selected, checked, current, and pressed controls from Highlight and paints GrayText at full opacity', async () => {
    if (!(await enterForcedColors())) return;
    try {
      await setColorScheme('dark');
      const root = await fixture<HTMLDivElement>(html`
        <div style="--lr-transition-interactive: none; --lr-border-width-thin: 1px; display: grid; gap: 12px; padding: 16px;">
          ${probeMarkup}
          <style>
            ${agentActionButtonStyles.cssText}
            ${hierarchySourceStyles.cssText}
            ${formControlPresetButton.cssText}
          </style>
          <lr-tree
            id="tree-dis"
            label="Disabled nodes"
            selection="single"
            .data=${[{
              id: 'd1',
              label: 'Locked',
              description: 'Muted',
              selected: true,
              disabled: true,
              badges: [{ text: 'Lock', tone: 'brand' as const }],
            }]}
          ></lr-tree>
          <lr-segmented
            id="seg"
            value="a"
            .items=${[{ value: 'a', label: 'Alpha', disabled: true }, { value: 'b', label: 'Beta' }]}
          ></lr-segmented>
          <lr-tab-group id="tabs" label="Sections">
            <lr-tab panel="p1" active disabled>Locked Tab</lr-tab>
            <lr-tab-panel name="p1">Panel 1</lr-tab-panel>
          </lr-tab-group>
          <lr-app-rail-item id="rail-pill" current disabled>Pill Item</lr-app-rail-item>
          <lr-app-rail-item id="rail-row" highlight="row" current disabled>Row Item</lr-app-rail-item>
          <lr-conversation-item id="conv" active disabled label="Thread" excerpt="Preview"></lr-conversation-item>
          <lr-push-to-talk id="ptt" disabled data-state="recording"></lr-push-to-talk>
          <button type="button" data-agent-action="brand" disabled id="dis-brand">Run</button>
          <button type="button" data-agent-action aria-pressed="true" disabled id="dis-pressed">Pinned</button>
          <button type="button" part="preset-button" data-active disabled id="dis-preset">7d</button>
          <div class="source-tree">
            <div part="source-row" aria-selected="true" aria-disabled="true" id="dis-hier">Locked row</div>
          </div>
        </div>
      `);

      const probes = readProbes(root);
      const treeDisHost = root.querySelector<LyraTree>('#tree-dis')!;
      const seg = root.querySelector<LyraSegmented>('#seg')!;
      const tabs = root.querySelector<LyraTabGroup>('#tabs')!;
      const railPill = root.querySelector<LyraAppRailItem>('#rail-pill')!;
      const railRow = root.querySelector<LyraAppRailItem>('#rail-row')!;
      const conv = root.querySelector<LyraConversationItem>('#conv')!;
      const ptt = root.querySelector<LyraPushToTalk>('#ptt')!;
      await Promise.all([
        treeDisHost.updateComplete,
        seg.updateComplete,
        tabs.updateComplete,
        railPill.updateComplete,
        railRow.updateComplete,
        conv.updateComplete,
        ptt.updateComplete,
      ]);
      await waitUntil(
        () => treeDisHost.querySelector<LyraTreeItem>('lr-tree-item[aria-disabled="true"]') !== null,
        'disabled tree-item never rendered',
      );
      const treeDis = treeDisHost.querySelector<LyraTreeItem>('lr-tree-item[aria-disabled="true"]')!;
      await treeDis.updateComplete;
      await waitUntil(
        () => tabs.shadowRoot!.querySelector('[part="tab"][aria-disabled="true"]') !== null,
        'disabled tab never rendered',
      );

      const checkDisabled = (el: HTMLElement, label: string) => {
        const style = getComputedStyle(el);
        expect(style.backgroundColor, `${label} must not paint Highlight`).to.not.equal(probes.highlightBg);
        expect(style.color, `${label} must paint GrayText`).to.equal(probes.grayText);
        expect(style.opacity, `${label} must keep full opacity`).to.equal('1');
      };

      checkDisabled(treeDis.shadowRoot!.querySelector<HTMLElement>('[part~="item"]')!, 'disabled selected tree-item');
      checkDisabled(treeDis.shadowRoot!.querySelector<HTMLElement>('[part="badge"]')!, 'disabled selected tree-item badge');
      checkDisabled(seg.shadowRoot!.querySelector<HTMLElement>('[part="segment"][aria-disabled="true"]')!, 'disabled checked segment');
      checkDisabled(tabs.shadowRoot!.querySelector<HTMLElement>('[part="tab"][aria-disabled="true"]')!, 'disabled active tab');
      checkDisabled(railPill.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!, 'disabled current rail-item pill');
      checkDisabled(railRow.shadowRoot!.querySelector<HTMLElement>('[part="row"]')!, 'disabled current rail-item row');
      checkDisabled(conv.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!, 'disabled active conversation-item');
      checkDisabled(ptt.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!, 'disabled recording push-to-talk');
      checkDisabled(root.querySelector<HTMLElement>('#dis-brand')!, 'disabled brand agent-action');
      checkDisabled(root.querySelector<HTMLElement>('#dis-pressed')!, 'disabled pressed agent-action');
      checkDisabled(root.querySelector<HTMLElement>('#dis-preset')!, 'disabled active preset-button');
      checkDisabled(root.querySelector<HTMLElement>('#dis-hier')!, 'disabled selected hierarchy row');
    } finally {
      await setColorScheme('no-preference');
      await setForcedColors('none');
    }
  });

  it('preserves forced-colors contrast, adjust opt-outs, descendant resets, and disabled exclusion across log-viewer, key-value-input, dialog, tour, and tool-approval-dialog', async () => {
    if (!(await enterForcedColors())) return;
    try {
      await setColorScheme('dark');
      const root = await fixture<HTMLDivElement>(html`
        <div data-lr-theme-scope style="--lr-transition-interactive: none; --lr-transition-fast: 0s; --lr-duration-base: 0ms; --lr-border-width-thin: 1px; display: grid; gap: 12px; padding: 16px;">
          ${probeMarkup}
          <lr-log-viewer
            id="lv"
            search="Boot"
            .entries=${[{ level: 'info', message: 'Boot completed', fields: { pid: 42 } }]}
          ></lr-log-viewer>
          <lr-log-viewer id="lv-empty" .entries=${[]}></lr-log-viewer>
          <lr-key-value-input
            id="kv"
            allow-secret
            .entries=${[{ key: 'API_KEY', value: 'secret-token', secret: true }]}
          ></lr-key-value-input>
          <lr-dialog id="dlg" label="Confirm">Dialog body</lr-dialog>
          <button id="tour-target" type="button">Tour target</button>
          <lr-tour
            id="tour"
            .steps=${[
              { stepId: 'one', target: '#tour-target', heading: 'Step 1', content: 'Intro' },
              { stepId: 'two', target: '#tour-target', heading: 'Step 2', content: 'Next' },
            ]}
          ></lr-tour>
          <lr-tool-approval-dialog
            id="tad"
            tool-name="run"
            .arguments=${{ cmd: 'ls' }}
          ></lr-tool-approval-dialog>
        </div>
      `);

      const probes = readProbes(root);
      const supportsAdjust = CSS.supports('forced-color-adjust', 'none');
      const lv = root.querySelector<LyraLogViewer>('#lv')!;
      const lvEmpty = root.querySelector<LyraLogViewer>('#lv-empty')!;
      const kv = root.querySelector<LyraKeyValueInput>('#kv')!;
      const dlg = root.querySelector<LyraDialog>('#dlg')!;
      const tour = root.querySelector<LyraTour>('#tour')!;
      const tad = root.querySelector<LyraToolApprovalDialog>('#tad')!;
      await Promise.all([
        lv.updateComplete,
        lvEmpty.updateComplete,
        kv.updateComplete,
        dlg.updateComplete,
        tour.updateComplete,
        tad.updateComplete,
      ]);

      // Log viewer: active level filter + descendant level-count, active match, hovered expand-button, disabled export.
      const infoFilter = lv.shadowRoot!.querySelector<HTMLButtonElement>('[part~="level-filter-info"]')!;
      infoFilter.click();
      await lv.updateComplete;
      const activeFilterStyle = getComputedStyle(infoFilter);
      expect(activeFilterStyle.backgroundColor, 'log-viewer active level filter bg').to.equal(probes.highlightBg);
      expect(activeFilterStyle.color, 'log-viewer active level filter color').to.equal(probes.highlightText);
      if (supportsAdjust) expect(activeFilterStyle.forcedColorAdjust, 'log-viewer active level filter adjust').to.equal('none');
      const levelCount = infoFilter.querySelector<HTMLElement>('[part="level-count"]')!;
      expect(getComputedStyle(levelCount).color, 'log-viewer active level-count color').to.equal(probes.highlightText);

      const activeMatch = lv.shadowRoot!.querySelector<HTMLElement>('[part~="match-active"]')!;
      const matchStyle = getComputedStyle(activeMatch);
      expect(matchStyle.backgroundColor, 'log-viewer active match bg').to.equal(probes.highlightBg);
      expect(matchStyle.color, 'log-viewer active match color').to.equal(probes.highlightText);
      if (supportsAdjust) expect(matchStyle.forcedColorAdjust, 'log-viewer active match adjust').to.equal('none');

      const expandBtn = lv.shadowRoot!.querySelector<HTMLButtonElement>('[part="expand-button"]')!;
      await hoverUntilMatched(expandBtn, 'log-viewer expand-button never hovered');
      await waitUntil(() => getComputedStyle(expandBtn).backgroundColor === probes.highlightBg, 'expand-button hover fill');
      expect(getComputedStyle(expandBtn).color, 'expand-button hover color').to.equal(probes.highlightText);
      if (supportsAdjust) expect(getComputedStyle(expandBtn).forcedColorAdjust, 'expand-button hover adjust').to.equal('none');
      const expandIcon = expandBtn.querySelector<HTMLElement>('[part="expand-icon"]')!;
      expect(getComputedStyle(expandIcon).color, 'expand-icon hover color').to.equal(probes.highlightText);
      await resetMouse();

      const disabledExport = lvEmpty.shadowRoot!.querySelector<HTMLButtonElement>('[part="export-button"]')!;
      expect(disabledExport.disabled).to.equal(true);
      expect(getComputedStyle(disabledExport).color, 'disabled export color').to.equal(probes.grayText);
      expect(getComputedStyle(disabledExport).backgroundColor, 'disabled export bg').to.not.equal(probes.highlightBg);
      expect(getComputedStyle(disabledExport).opacity, 'disabled export opacity').to.equal('1');

      // Key-value input: pressed secret button paints Highlight when enabled, GrayText when disabled.
      const secretBtn = kv.shadowRoot!.querySelector<HTMLButtonElement>('[part="secret-button"]')!;
      secretBtn.click();
      await kv.updateComplete;
      expect(secretBtn.getAttribute('aria-pressed')).to.equal('true');
      expect(getComputedStyle(secretBtn).backgroundColor, 'enabled pressed secret-button bg').to.equal(probes.highlightBg);
      expect(getComputedStyle(secretBtn).color, 'enabled pressed secret-button color').to.equal(probes.highlightText);
      if (supportsAdjust) expect(getComputedStyle(secretBtn).forcedColorAdjust, 'secret-button adjust').to.equal('none');
      kv.disabled = true;
      await kv.updateComplete;
      expect(secretBtn.disabled).to.equal(true);
      expect(getComputedStyle(secretBtn).backgroundColor, 'disabled pressed secret-button must not paint Highlight').to.not.equal(probes.highlightBg);
      expect(getComputedStyle(secretBtn).color, 'disabled pressed secret-button color').to.equal(probes.grayText);
      expect(getComputedStyle(secretBtn).opacity, 'disabled pressed secret-button opacity').to.equal('1');

      // Dialog: panel uses Canvas/CanvasText and disabled close-button never paints Highlight on hover.
      dlg.open = true;
      await dlg.updateComplete;
      const dlgPanel = dlg.shadowRoot!.querySelector<HTMLElement>('[part~="panel"]')!;
      expect(getComputedStyle(dlgPanel).backgroundColor, 'dialog panel bg').to.equal(probes.canvasBg);
      expect(getComputedStyle(dlgPanel).color, 'dialog panel color').to.equal(probes.canvasText);
      const closeBtn = dlg.shadowRoot!.querySelector<HTMLButtonElement>('[part~="close-button"]')!;
      closeBtn.disabled = true;
      await hoverUntilMatched(closeBtn, 'disabled dialog close-button never hovered');
      expect(getComputedStyle(closeBtn).backgroundColor, 'disabled close-button must not paint Highlight').to.not.equal(probes.highlightBg);
      await resetMouse();
      dlg.open = false;
      await dlg.updateComplete;

      // Tour: current progress-dot opts out of forced-color-adjust with Highlight fill.
      tour.start();
      await tour.updateComplete;
      const currentDot = tour.shadowRoot!.querySelector<HTMLElement>('[part="progress-dot"][data-current]')!;
      expect(getComputedStyle(currentDot).backgroundColor, 'tour current progress-dot bg').to.equal(probes.highlightBg);
      if (supportsAdjust) expect(getComputedStyle(currentDot).forcedColorAdjust, 'tour current progress-dot adjust').to.equal('none');
      tour.end('api');
      await tour.updateComplete;

      // Tool approval dialog: panel paints Canvas/CanvasText with CanvasText border in forced colors.
      tad.open = true;
      await tad.updateComplete;
      const tadPanel = tad.shadowRoot!.querySelector<HTMLElement>('[part="panel"]')!;
      expect(getComputedStyle(tadPanel).backgroundColor, 'tool-approval-dialog panel bg').to.equal(probes.canvasBg);
      expect(getComputedStyle(tadPanel).color, 'tool-approval-dialog panel color').to.equal(probes.canvasText);
      expect(getComputedStyle(tadPanel).borderTopColor, 'tool-approval-dialog panel border').to.equal(probes.canvasText);
      tad.open = false;
      await tad.updateComplete;
    } finally {
      await resetMouse();
      await setColorScheme('no-preference');
      await setForcedColors('none');
    }
  });
});
