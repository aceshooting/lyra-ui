import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-todo-list.js';

const meta: Meta = { title: 'Data Display/Todo List', component: 'lr-todo-list', tags: ['autodocs'] };
export default meta;

const items = [
  { text: 'Read the weekly brief', severity: 'info', href: '#brief' },
  { text: 'Review submissions', icon: 'calendar', severity: 'urgent', count: 3, action: 'review' },
  { text: 'File meeting notes', done: true },
];

export const Default: StoryObj = { render: () => html`<lr-todo-list .items=${items}></lr-todo-list>` };
export const ToggleEvent: StoryObj = { render: () => html`<lr-todo-list .items=${items} @lr-toggle=${(event: CustomEvent<{ expanded: boolean }>) => console.log('lr-toggle', event.detail.expanded)}></lr-todo-list>` };
export const Expanded: StoryObj = { render: () => html`<lr-todo-list open .items=${items}></lr-todo-list>` };
export const Empty: StoryObj = { render: () => html`<lr-todo-list><span slot="empty">Inbox clear</span></lr-todo-list>` };
