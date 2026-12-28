import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import type { LyraKanbanCard, LyraKanbanMoveDetail } from './kanban.class.js';
import '../../lr-kanban.js';

const meta: Meta = {
  title: 'Data Display/Kanban',
  component: 'lr-kanban',
  tags: ['autodocs'],
};

export default meta;

const columns = [
  { id: 'todo', label: 'To do', limit: 4 },
  { id: 'doing', label: 'In progress', limit: 2 },
  { id: 'review', label: 'Review', limit: 2 },
  { id: 'done', label: 'Done' },
];

const cards: LyraKanbanCard[] = [
  { id: 't1', column: 'todo', label: 'Draft release notes', description: 'Summarize the changes since the last release' },
  { id: 't2', column: 'todo', label: 'Audit color contrast' },
  { id: 't3', column: 'doing', label: 'Board keyboard model' },
  { id: 't4', column: 'doing', label: 'Pointer drag' },
  { id: 't5', column: 'doing', label: 'Windowed columns' },
  { id: 't6', column: 'review', label: 'Translations' },
  { id: 't7', column: 'done', label: 'Spec', disabled: true },
];

export const Default: StoryObj = {
  render: () => html`<lr-kanban label="Release board" .columns=${columns} .cards=${cards}></lr-kanban>`,
};

const lanes = [
  { id: 'web', label: 'Web' },
  { id: 'api', label: 'API' },
];

export const Swimlanes: StoryObj = {
  render: () => html`<lr-kanban label="Team board" .columns=${columns} .lanes=${lanes} .cards=${[
    { id: 'w1', column: 'todo', lane: 'web', label: 'Settings page' },
    { id: 'w2', column: 'doing', lane: 'web', label: 'Navigation rail' },
    { id: 'a1', column: 'todo', lane: 'api', label: 'Rate limits' },
    { id: 'a2', column: 'review', lane: 'api', label: 'Pagination cursor' },
    { id: 'a3', column: 'done', lane: 'api', label: 'Health endpoint' },
  ]}></lr-kanban>`,
};

export const EnforcedLimits: StoryObj = {
  render: () => html`<lr-kanban enforce-limits label="Strict board" .columns=${columns} .cards=${cards}></lr-kanban>`,
};

/** The host persists each move itself: the request is held, then applied once saved. */
export const HostControlled: StoryObj = {
  render: () => {
    const onRequest = (event: CustomEvent<LyraKanbanMoveDetail>): void => {
      event.preventDefault();
      const board = event.currentTarget as HTMLElement & { cards: readonly LyraKanbanCard[] };
      const { card, to } = event.detail;
      setTimeout(() => {
        const moved = board.cards.find((entry) => entry.id === card);
        if (!moved) return;
        const rest = board.cards.filter((entry) => entry !== moved);
        const next = rest.filter((entry) => entry.column === to.column)[to.index];
        rest.splice(next ? rest.indexOf(next) : rest.length, 0, { ...moved, column: to.column });
        board.cards = rest;
      }, 300);
    };
    return html`<lr-kanban label="Saved board" .columns=${columns} .cards=${cards}
      @lr-card-move-request=${onRequest}></lr-kanban>`;
  },
};

export const CustomCards: StoryObj = {
  render: () => html`<lr-kanban label="Custom cards" .columns=${columns} .cards=${cards}
    .renderCard=${(card: LyraKanbanCard, context: { index: number; total: number }) => html`
      <strong>${card.label}</strong>
      <small>${context.index + 1} / ${context.total}</small>`}></lr-kanban>`,
};

export const LongColumn: StoryObj = {
  render: () => html`<lr-kanban label="Backlog" virtualize-threshold="50" .columns=${columns}
    .cards=${Array.from({ length: 2000 }, (_, i) => ({ id: `b${i}`, column: 'todo', label: `Backlog item ${i + 1}` }))}></lr-kanban>`,
};

export const Narrow: StoryObj = {
  render: () => html`<div style="inline-size: 320px; max-inline-size: 100%">
    <lr-kanban label="Narrow board" .columns=${columns} .lanes=${lanes} .cards=${[
      { id: 'n1', column: 'todo', lane: 'web', label: 'A long card title that has to wrap inside a narrow column' },
      { id: 'n2', column: 'doing', lane: 'api', label: 'Second card' },
    ]}></lr-kanban></div>`,
};
