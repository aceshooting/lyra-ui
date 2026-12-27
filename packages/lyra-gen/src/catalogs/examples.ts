import type { LyraGenCatalog, LyraGenComponent, LyraGenNode } from '../types.js';
import { freeze } from '../catalog-core.js';
import { dataComponents } from './data.js';
import { liveFormComponents, reviewedLiveBaseExamples, structuralComponents } from './live-base-roles.js';
import { withRoleIndex } from './role-index.js';
import { markCreatedCatalog, markSsrRole } from '../catalog-trust.js';
import { hasFieldBindings } from '../binding-kinds.js';
import { appearance, boolean, choice, count, documentation, frame, label, named, size, string, variant } from './shared.js';

const formComponents: Readonly<Record<string, LyraGenComponent>> = /* @__PURE__ */ (() => ({
  form: { tag: 'form', properties: { ariaLabel: label }, children: true, events: ['submit'], accessibleName: { required: true, properties: ['ariaLabel'] }, description: 'A named form with native validation and submission.' },
  button: { tag: 'lr-button', properties: { accessibleLabel: label, disabled: boolean, loading: boolean, type: choice('button', 'submit', 'reset'), size, variant, appearance }, hostState: ['loading'], text: true, interactive: true, accessibleName: { required: true, properties: ['accessibleLabel'], text: true }, events: ['click'], load: () => import('@aceshooting/lyra-ui/components/lr-button.js'), documentation: documentation('lr-button') },
  input: { tag: 'lr-input', properties: { label, accessibleLabel: label, hint: string(512), errorText: string(512), value: string(), placeholder: string(256), type: { ...choice('text', 'search', 'email', 'number'), default: 'text' }, name: string(128), required: boolean, disabled: boolean, readonly: boolean, minlength: count(4096), maxlength: count(4096), size }, hostState: ['errorText'], interactive: true, accessibleName: named, bindings: { value: { event: 'lr-input', property: 'value' } }, load: () => import('@aceshooting/lyra-ui/components/lr-input.js'), documentation: documentation('lr-input') },
  textarea: { tag: 'lr-textarea', properties: { label, accessibleLabel: label, hint: string(512), errorText: string(512), value: string(), placeholder: string(256), name: string(128), required: boolean, disabled: boolean, readonly: boolean, maxlength: count(4096), rows: count(12, 1), resize: choice('none', 'vertical', 'auto'), size }, hostState: ['errorText'], interactive: true, accessibleName: named, bindings: { value: { event: 'lr-input', property: 'value' } }, load: () => import('@aceshooting/lyra-ui/components/lr-textarea.js'), documentation: documentation('lr-textarea') },
  select: liveFormComponents['select']!,
  option: liveFormComponents['option']!,
  checkbox: { tag: 'lr-checkbox', properties: { checked: boolean, disabled: boolean, required: boolean, name: string(128), value: string(256), hint: string(512), size }, text: true, interactive: true, accessibleName: { required: true, text: true }, bindings: { checked: { event: 'lr-change', property: 'checked' } }, load: () => import('@aceshooting/lyra-ui/components/lr-checkbox.js'), documentation: documentation('lr-checkbox') },
  switch: liveFormComponents['switch']!,
  slider: liveFormComponents['slider']!,
}))();

const conversationComponents: Readonly<Record<string, LyraGenComponent>> = /* @__PURE__ */ (() => ({
  'chat-viewport': { tag: 'lr-chat-viewport', properties: { accessibleLabel: label, follow: boolean, live: choice('off', 'polite', 'assertive') }, initialProperties: ['follow'], children: ['chat-message'], slots: [''], accessibleName: { required: true, properties: ['accessibleLabel'] }, load: () => import('@aceshooting/lyra-ui/components/lr-chat-viewport.js'), documentation: documentation('lr-chat-viewport') },
  'chat-message': { tag: 'lr-chat-message', properties: { messageRole: { ...choice('user', 'assistant', 'system'), default: 'assistant' }, status: { ...choice('sending', 'sent', 'failed', 'streaming'), default: 'sent' }, messageId: string(128), collapsible: boolean, collapsed: boolean }, initialProperties: ['collapsed'], children: true, slots: ['', 'badges', 'actions', 'attachments', 'failure'], text: true, events: ['lr-message-retry'], load: () => import('@aceshooting/lyra-ui/components/lr-chat-message.js'), documentation: documentation('lr-chat-message') },
  'chat-composer': { tag: 'lr-chat-composer', properties: { accessibleLabel: label, value: string(), placeholder: string(256), status: { ...choice('idle', 'sending', 'streaming'), default: 'idle' }, disabled: boolean, readOnly: boolean, maxLength: count(4096), minRows: count(8, 1), maxRows: count(12, 1) }, elementProperties: { readOnly: 'readonly', maxLength: 'maxlength' }, required: ['accessibleLabel'], interactive: true, accessibleName: { required: true, properties: ['accessibleLabel'] }, events: ['lr-submit'], bindings: { value: { event: 'lr-input', property: 'value' } }, load: () => import('@aceshooting/lyra-ui/components/lr-chat-composer.js'), documentation: documentation('lr-chat-composer') },
}))();

const retrievalComponents: Readonly<Record<string, LyraGenComponent>> = /* @__PURE__ */ (() => ({
  citation: { tag: 'lr-citation-badge', properties: { sourceId: string(128), index: count(10000, 1), label }, required: ['sourceId', 'label'], interactive: true, accessibleName: { required: true, properties: ['label'] }, events: ['lr-citation-activate'], load: () => import('@aceshooting/lyra-ui/components/lr-citation-badge.js'), documentation: documentation('lr-citation-badge') },
  'source-card': { tag: 'lr-source-card', properties: { sourceId: string(128), heading: label, disabled: boolean, frame, size }, required: ['sourceId', 'heading'], children: ['text'], optionalChildren: ['text'], slots: ['excerpt', 'full'], interactive: true, accessibleName: { required: true, properties: ['heading'] }, events: ['lr-open'], load: () => import('@aceshooting/lyra-ui/components/lr-source-card.js'), documentation: documentation('lr-source-card') },
  'source-list': { tag: 'lr-source-list', properties: { label, expanded: boolean, sourceCount: count(100), frame, size }, initialProperties: ['expanded'], children: ['source-card'], slots: [''], load: () => import('@aceshooting/lyra-ui/components/lr-source-list.js'), documentation: documentation('lr-source-list') },
  search: { tag: 'lr-retrieval-search', properties: { accessibleLabel: label, label, query: string(1024), placeholder: string(256), loading: boolean, empty: boolean, errorText: string(512), withoutMode: boolean, size }, hostState: ['loading', 'empty', 'errorText'], interactive: true, accessibleName: { required: true, properties: ['label', 'accessibleLabel'] }, events: ['lr-search'], bindings: { query: { event: 'lr-input', property: 'query' } }, load: () => import('@aceshooting/lyra-ui/components/lr-retrieval-search.js'), documentation: documentation('lr-retrieval-search') },
}))();

const SSR_ROLE_NAMES: ReadonlySet<string> = new Set(['stack', 'row', 'text', 'heading', 'form', 'input', 'textarea', 'select', 'option', 'checkbox', 'switch', 'button', 'table']);

/** Small original examples are validated against the same runtime contract as generated views. */
export const reviewedExamples: Readonly<Record<string, { readonly useWhen: string; readonly example: LyraGenNode }>> = {
  stack: reviewedLiveBaseExamples['stack']!,
  row: reviewedLiveBaseExamples['row']!,
  text: reviewedLiveBaseExamples['text']!,
  heading: reviewedLiveBaseExamples['heading']!,
  card: reviewedLiveBaseExamples['card']!,
  badge: reviewedLiveBaseExamples['badge']!,
  alert: reviewedLiveBaseExamples['alert']!,
  empty: reviewedLiveBaseExamples['empty']!,
  skeleton: reviewedLiveBaseExamples['skeleton']!,
  stat: reviewedLiveBaseExamples['stat']!,
  form: { useWhen: 'Group host-approved fields under native validation and explicit submission.', example: { id: 'preferences', type: 'form', props: { ariaLabel: 'Display preferences' }, children: [{ id: 'help', type: 'text', text: 'Fields require host authorization.' }] } },
  button: { useWhen: 'Offer an explicitly named host action or a form submit/reset control.', example: { id: 'apply', type: 'button', props: { type: 'button', variant: 'brand' }, text: 'Apply filters' } },
  input: { useWhen: 'Collect one host-approved short text, search, email or numeric field.', example: { id: 'query', type: 'input', props: { label: 'Search terms', type: 'search', value: '' } } },
  textarea: { useWhen: 'Collect host-approved multiline plain text.', example: { id: 'notes', type: 'textarea', props: { label: 'Notes', rows: 3, value: '' } } },
  select: reviewedLiveBaseExamples['select']!,
  option: reviewedLiveBaseExamples['option']!,
  checkbox: { useWhen: 'Collect an independent host-approved yes/no choice.', example: { id: 'archived', type: 'checkbox', props: { checked: false }, text: 'Include archived records' } },
  switch: reviewedLiveBaseExamples['switch']!,
  slider: reviewedLiveBaseExamples['slider']!,
  'chat-viewport': { useWhen: 'Present a labelled transcript of role-based messages.', example: { id: 'transcript', type: 'chat-viewport', props: { accessibleLabel: 'Conversation' }, children: [{ id: 'reply', type: 'chat-message', props: { messageRole: 'assistant' }, text: 'The report is ready.' }] } },
  'chat-message': { useWhen: 'Present one user, assistant or system message in a transcript.', example: { id: 'reply', type: 'chat-message', props: { messageRole: 'assistant', status: 'sent' }, text: 'The report is ready.' } },
  'chat-composer': { useWhen: 'Collect a host-approved message for a declared submit action.', example: { id: 'composer', type: 'chat-composer', props: { accessibleLabel: 'Message', value: '', maxLength: 4096 } } },
  table: reviewedLiveBaseExamples['table']!,
  chart: reviewedLiveBaseExamples['chart']!,
  citation: { useWhen: 'Refer to a source ID that the host resolves and authorizes.', example: { id: 'citation', type: 'citation', props: { sourceId: 'source-1', index: 1, label: 'Source 1' } } },
  'source-card': { useWhen: 'Present a host-resolved source with a short plain-text excerpt.', example: { id: 'source', type: 'source-card', props: { sourceId: 'source-1', heading: 'Public report' }, children: [{ id: 'excerpt', type: 'text', slot: 'excerpt', text: 'A short excerpt from the report.' }] } },
  'source-list': { useWhen: 'Group host-resolved sources attached to one response.', example: { id: 'sources', type: 'source-list', props: { label: 'Sources', sourceCount: 1 }, children: [{ id: 'source', type: 'source-card', props: { sourceId: 'source-1', heading: 'Public report' } }] } },
  search: { useWhen: 'Collect a host-approved query for a declared retrieval action.', example: { id: 'search', type: 'search', props: { accessibleLabel: 'Search sources', query: '' } } },
};

/** The emitted-artifact check validates this immutable library-owned catalog before packaging. */
export const initialCatalog: LyraGenCatalog = /* @__PURE__ */ (() => {
  const builtInRoles: Record<string, LyraGenComponent> = Object.create(null) as Record<string, LyraGenComponent>;
  for (const [role, component] of Object.entries({ ...structuralComponents, ...formComponents, ...conversationComponents, ...dataComponents, ...retrievalComponents })) {
    const metadata = reviewedExamples[role]!;
    const built: LyraGenComponent = { ...withRoleIndex({ [role]: component })[role]!, ...(hasFieldBindings(component) ? { fieldPurpose: 'general' as const } : {}), useWhen: metadata.useWhen, examples: [metadata.example] };
    builtInRoles[role] = SSR_ROLE_NAMES.has(role) ? markSsrRole(role, built) : built;
  }
  return markCreatedCatalog(freeze({ id: 'lyra-reviewed', version: '1', components: builtInRoles }));
})();
