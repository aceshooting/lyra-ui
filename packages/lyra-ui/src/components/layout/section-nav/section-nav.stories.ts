import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '../../lr-section-nav.js';

const meta: Meta = { title: 'Layout/Section Nav', component: 'lr-section-nav', tags: ['autodocs'] };
export default meta;

export const ReadingSections: StoryObj = {
  render: () => html`<article style="display:grid;grid-template-rows:auto minmax(0,1fr);block-size:20rem">
    <lr-section-nav for="reading-sections" label="Report sections"></lr-section-nav>
    <div id="reading-sections" style="overflow:auto;padding:var(--lr-space-xs, 0.25rem);scroll-padding-block-start:var(--lr-space-xs, 0.25rem)">
      <section id="summary" style="min-block-size:18rem"><h2>Summary</h2><p>Quarterly report highlights.</p></section>
      <details id="methods"><summary>Methods</summary><p>Sources and definitions.</p></details>
      <section id="results" style="min-block-size:18rem"><h2>Results</h2><p>Quarterly comparisons.</p></section>
    </div>
  </article>`,
};
