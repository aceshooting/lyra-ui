import type { LyraGenComponent, LyraGenNode, LyraGenSchema } from '../types.js';
import { literalAdapter } from '../literal-adapter.js';
import { numberFormat, numberFormatProblems, numberFormatProperties, statFormatProperties } from './number-format.js';
import { appearance, boolean, choice, deltaPercent, documentation, frame, goodDirection, label, number, size, string, variant } from './shared.js';

/** Reviewed examples for the structural, data and live-dashboard-eligible form roles. */
export const reviewedLiveBaseExamples: Readonly<Record<string, { readonly useWhen: string; readonly example: LyraGenNode }>> = {
  stack: { useWhen: 'Present a sequence of related content sections.', example: { id: 'group', type: 'stack', children: [{ id: 'intro', type: 'text', text: 'Quarterly report' }] } },
  row: { useWhen: 'Place a short group of related controls or labels together.', example: { id: 'actions', type: 'row', children: [{ id: 'save', type: 'button', text: 'Save' }] } },
  text: { useWhen: 'Show plain prose or a short explanation.', example: { id: 'explanation', type: 'text', text: 'Choose a period to compare.' } },
  heading: { useWhen: 'Introduce a section under the host page heading.', example: { id: 'section', type: 'heading', text: 'Recent activity' } },
  card: { useWhen: 'Group related information in one bounded surface.', example: { id: 'summary', type: 'card', children: [{ id: 'body', type: 'text', text: 'Three tasks remain.' }] } },
  badge: { useWhen: 'Show a short textual status without relying on color.', example: { id: 'status', type: 'badge', props: { variant: 'success' }, text: 'Complete' } },
  alert: { useWhen: 'Explain a relevant status or recoverable problem.', example: { id: 'notice', type: 'alert', props: { variant: 'warning' }, text: 'The selected period has partial data.' } },
  empty: { useWhen: 'Explain why a valid result currently contains no records.', example: { id: 'empty', type: 'empty', props: { heading: 'No matching records', description: 'Try a different period.' } } },
  skeleton: { useWhen: 'Reserve space during a bounded loading operation.', example: { id: 'loading', type: 'skeleton', props: { label: 'Loading summary', shape: 'rect', effect: 'none' } } },
  stat: { useWhen: 'Highlight one named metric with a value, unit and optional trend delta. Give value as a number (with an optional format) and the reader\'s locale formats it; text only for values that are not numbers.', example: { id: 'total', type: 'stat', props: { label: 'Open tasks', value: 12, caption: 'This week', deltaPercent: -8, goodDirection: 'down' } } },
  select: { useWhen: 'Choose one value from a short explicit option list.', example: { id: 'period', type: 'select', props: { label: 'Period', value: 'week' }, children: [{ id: 'week', type: 'option', props: { value: 'week', label: 'This week' } }] } },
  option: { useWhen: 'Provide one labelled value inside a select.', example: { id: 'week', type: 'option', props: { value: 'week', label: 'This week' } } },
  switch: { useWhen: 'Enable or disable one host-approved setting.', example: { id: 'reminders', type: 'switch', props: { checked: false }, text: 'Enable reminders' } },
  slider: { useWhen: 'Choose a host-approved numeric value over an explicit finite range.', example: { id: 'threshold', type: 'slider', props: { label: 'Threshold', min: 0, max: 100, step: 1, value: 50 } } },
  table: { useWhen: 'Compare typed records in up to 16 labelled columns and 200 rows.', example: { id: 'inventory', type: 'table', props: { caption: 'Inventory', columns: [{ key: 'c0', label: 'Item' }, { key: 'c1', label: 'Count' }], rows: [{ c0: 'Apples', c1: 12 }, { c0: 'Pears', c1: null }] } } },
  chart: { useWhen: 'Compare up to 8 numeric series over 200 categories, preserving null gaps.', example: { id: 'orders', type: 'chart', props: { label: 'Orders by day', type: 'bar', labels: ['Mon', 'Tue'], datasets: [{ label: 'Orders', data: [12, null] }], withDataTable: true } } },
};

/** Structural and status roles shared by `initialCatalog` and the lean `liveDashboardCatalog`. */
export const structuralComponents: Readonly<Record<string, LyraGenComponent>> = /* @__PURE__ */ (() => ({
  stack: { tag: 'div', properties: {}, children: true, description: 'Group related content vertically.' },
  row: { tag: 'div', properties: {}, children: true, description: 'Group a short row of related content; the renderer controls responsive wrapping.' },
  text: { tag: 'p', properties: {}, text: true, description: 'Plain text, never interpreted as HTML.' },
  heading: { tag: 'h2', properties: {}, text: true, accessibleName: { required: true, text: true } },
  card: { tag: 'lr-card', properties: { appearance }, children: true, slots: ['', 'header', 'footer', 'actions'], load: () => import('@aceshooting/lyra-ui/components/lr-card.js'), documentation: documentation('lr-card') },
  badge: { tag: 'lr-badge', properties: { variant, appearance, size, pill: boolean }, text: true, load: () => import('@aceshooting/lyra-ui/components/lr-badge.js'), documentation: documentation('lr-badge') },
  alert: { tag: 'lr-alert', properties: { variant, open: boolean, closable: boolean }, initialProperties: ['open'], prepareProperties: literalAdapter(props => ({ open: true, ...props })), text: true, children: ['text', 'button'], optionalChildren: ['text', 'button'], slots: [''], load: () => import('@aceshooting/lyra-ui/components/lr-alert.js'), documentation: documentation('lr-alert') },
  empty: { tag: 'lr-empty', properties: { heading: label, description: string(1024), size }, required: ['heading'], children: ['button'], optionalChildren: ['button'], slots: ['actions'], load: () => import('@aceshooting/lyra-ui/components/lr-empty.js'), documentation: documentation('lr-empty') },
  skeleton: { tag: 'lr-skeleton', properties: { label, shape: choice('rect', 'circle', 'text'), effect: choice('none', 'pulse', 'sheen') }, load: () => import('@aceshooting/lyra-ui/components/lr-skeleton.js'), documentation: documentation('lr-skeleton') },
  stat: { tag: 'lr-stat', hostProperties: ['exactValue'], prepareProperties: statFormatProperties, validateProperties: numberFormatProblems, properties: { label, value: { anyOf: [string(256), number] } as LyraGenSchema, format: numberFormat, unit: string(64), caption: string(512), variant, frame, deltaPercent, goodDirection }, required: ['label', 'value'], load: () => import('@aceshooting/lyra-ui/components/lr-stat.js'), documentation: documentation('lr-stat') },
}))();

/** Form-control roles shared between `formComponents` and the lean `liveDashboardCatalog`. */
export const liveFormComponents: Readonly<Record<string, LyraGenComponent>> = /* @__PURE__ */ (() => ({
  select: { tag: 'lr-select', properties: { label, hint: string(512), errorText: string(512), value: string(256), placeholder: string(256), name: string(128), required: boolean, disabled: boolean, clearable: boolean, size }, hostState: ['errorText'], children: ['option'], slots: [''], interactive: true, accessibleName: { required: true, properties: ['label'] }, bindings: { value: { event: 'lr-change', property: 'value' } }, load: () => import('@aceshooting/lyra-ui/components/lr-select.js'), documentation: documentation('lr-select') },
  option: { tag: 'lr-option', properties: { value: string(256), label, disabled: boolean }, required: ['value'], text: true, load: () => import('@aceshooting/lyra-ui/components/lr-option.js'), documentation: documentation('lr-option') },
  switch: { tag: 'lr-switch', properties: { checked: boolean, disabled: boolean, name: string(128), value: string(256), hint: string(512), size }, text: true, interactive: true, accessibleName: { required: true, text: true }, bindings: { checked: { event: 'lr-change', property: 'checked' } }, load: () => import('@aceshooting/lyra-ui/components/lr-switch.js'), documentation: documentation('lr-switch') },
  slider: { tag: 'lr-slider', properties: { label, hint: string(512), min: number, max: number, step: { type: 'number', minimum: 0.000001, maximum: 1e12 }, value: number, disabled: boolean, size, withValue: boolean, valueDisplay: choice('numeric', 'formatted'), valuePlacement: choice('inline', 'label'), withTooltip: boolean, tooltipPlacement: choice('top', 'right', 'bottom', 'left'), format: numberFormat }, interactive: true, accessibleName: { required: true, properties: ['label'] }, bindings: { value: { event: 'lr-input', property: 'value' } }, hostProperties: ['valueFormatter'], prepareProperties: numberFormatProperties, validateProperties: numberFormatProblems, load: () => import('@aceshooting/lyra-ui/components/lr-slider.js'), documentation: documentation('lr-slider') },
}))();
