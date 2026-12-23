import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-diagram-viewer.js';

const meta: Meta = {
  title: 'Document & File Viewers/Diagram Viewer',
  component: 'lr-diagram-viewer',
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj;

const FLOWCHART_CODE = `flowchart TD
  A[User Request] --> B{Authenticated?}
  B -->|Yes| C(Load Workspace)
  B -->|No| D[Show Sign In]
  C --> E(Render Dashboard)`;

const SEQUENCE_CODE = `sequenceDiagram
  participant Client as Web App
  participant API as Gateway
  participant DB as Storage
  Client->>API: POST /diagrams
  API->>DB: Save snapshot
  DB-->>API: 201 Created
  API-->>Client: Sanitized SVG
  Client->>Client: Cache result`;

export const Default: Story = {
  render: () => html`
    <lr-diagram-viewer
      label="Authentication flowchart"
      .code=${FLOWCHART_CODE}
    ></lr-diagram-viewer>
  `,
};

export const SequenceDiagram: Story = {
  render: () => html`
    <lr-diagram-viewer
      label="Diagram save sequence"
      format="sequence"
      .code=${SEQUENCE_CODE}
    ></lr-diagram-viewer>
  `,
};

export const HorizontalFlowchart: Story = {
  render: () => html`
    <lr-diagram-viewer
      label="Build pipeline"
      .code=${`flowchart LR
  Build[Compile] --> Test{Checks Pass?}
  Test -->|Yes| Pack(Bundle)
  Test -.->|No| Fix[Report Failure]`}
    ></lr-diagram-viewer>
  `,
};

export const SourceView: Story = {
  render: () => html`
    <lr-diagram-viewer
      label="Flowchart source view"
      show-source
      .code=${FLOWCHART_CODE}
    ></lr-diagram-viewer>
  `,
};

export const ErrorFallback: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Invalid diagram syntax fails closed with a localized error banner and displays the raw source fallback so the user is never stranded.',
      },
    },
  },
  render: () => html`
    <lr-diagram-viewer
      label="Malformed diagram"
      .code=${'not valid diagram syntax $$$'}
    ></lr-diagram-viewer>
  `,
};

export const SlottedScriptSource: Story = {
  render: () => html`
    <lr-diagram-viewer label="Slotted flowchart">
      <script type="text/plain">
        flowchart LR
          Draft[Draft] --> Review{Approved?}
          Review -->|Yes| Publish(Published)
      </script>
    </lr-diagram-viewer>
  `,
};

export const Narrow320: Story = {
  render: () => html`
    <div style="max-inline-size: 320px;">
      <lr-diagram-viewer
        label="Compact responsive diagram"
        .code=${FLOWCHART_CODE}
      ></lr-diagram-viewer>
    </div>
  `,
};
