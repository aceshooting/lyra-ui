import type { LyraGenCatalog, LyraGenComponent, LyraGenNode } from '../types.js';
import { freeze } from '../catalog-core.js';
import { formComponents } from './forms.js';
import { conversationComponents } from './conversation.js';
import { dataComponents } from './data.js';
import { retrievalComponents } from './retrieval.js';
import { reviewedLiveBaseExamples, structuralComponents } from './live-base-roles.js';
import { withRoleIndex } from './role-index.js';
import { markCreatedCatalog, markSsrRole } from '../catalog-trust.js';
import { hasFieldBindings } from '../binding-kinds.js';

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
    const metadata = reviewedExamples[role];
    if (!metadata) throw new TypeError(`Missing reviewed example for ${role}`);
    const built: LyraGenComponent = { ...withRoleIndex({ [role]: component })[role]!, ...(hasFieldBindings(component) ? { fieldPurpose: 'general' as const } : {}), useWhen: metadata.useWhen, examples: [metadata.example] };
    builtInRoles[role] = SSR_ROLE_NAMES.has(role) ? markSsrRole(role, built) : built;
  }
  return markCreatedCatalog(freeze({ id: 'lyra-reviewed', version: '1', components: builtInRoles }));
})();
