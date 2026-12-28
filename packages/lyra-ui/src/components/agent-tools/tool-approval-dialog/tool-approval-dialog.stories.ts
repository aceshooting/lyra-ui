import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { ref } from 'lit/directives/ref.js';
import '../../lr-tool-approval-dialog.js';
import type { LyraToolApprovalDialog } from '../../lr-tool-approval-dialog.js';

const meta: Meta = {
  title: 'ToolApprovalDialog',
  component: 'lr-tool-approval-dialog',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'A human-in-the-loop gate for a single proposed tool call: approve, deny, or edit its arguments first. Initial focus lands on Deny (not Approve) since approving is the consequential action here. Backdrop dismissal is opt-in through lightDismiss; Escape remains available by default.',
      },
    },
  },
};
export default meta;
type Story = StoryObj;

const SEARCH_ARGS = {
  query: 'latest solar inverter efficiency benchmarks 2026',
  max_results: 5,
  region: 'us',
};

function openDialog(e: Event): void {
  const trigger = e.currentTarget as HTMLElement;
  const dialog = trigger.parentElement!.querySelector('lr-tool-approval-dialog') as LyraToolApprovalDialog;
  dialog.show();
}

export const Default: Story = {
  render: () => html`
    <div>
      <button @click=${openDialog}>Propose web_search call</button>
      <lr-tool-approval-dialog proposal-key="run-1:call-1" tool-name="web_search" .args=${SEARCH_ARGS}></lr-tool-approval-dialog>
    </div>
  `,
};

export const LightDismiss: Story = {
  name: 'Opt-in backdrop dismissal',
  render: () => html`
    <div>
      <button @click=${openDialog}>Propose light-dismissible call</button>
      <lr-tool-approval-dialog
        light-dismiss
        tool-name="web_search"
        .args=${SEARCH_ARGS}
      ></lr-tool-approval-dialog>
    </div>
  `,
};

export const OpenInitially: Story = {
  render: (_args, context) => html`
    <lr-tool-approval-dialog .open=${context.viewMode !== 'docs'} tool-name="web_search" .args=${SEARCH_ARGS}></lr-tool-approval-dialog>
  `,
};

export const NotEditable: Story = {
  name: 'Not editable',
  render: (_args, context) => html`
    <lr-tool-approval-dialog
      .open=${context.viewMode !== 'docs'}
      tool-name="delete_file"
      .args=${{ path: '/workspace/report-draft.md' }}
      readonly
    ></lr-tool-approval-dialog>
  `,
};

export const NestedArguments: Story = {
  render: (_args, context) => html`
    <lr-tool-approval-dialog
      .open=${context.viewMode !== 'docs'}
      tool-name="run_python"
      .args=${{
        code: 'print("hello")',
        env: { PYTHONPATH: '/workspace', TIMEOUT_S: 30 },
        allow_network: false,
        packages: ['numpy', 'pandas'],
      }}
    ></lr-tool-approval-dialog>
  `,
};

export const WithFooterContent: Story = {
  name: 'With supplementary footer content',
  render: () => html`
    <div>
      <button @click=${openDialog}>Propose send_email call</button>
      <lr-tool-approval-dialog
        tool-name="send_email"
        .args=${{ to: 'ops@example.com', subject: 'Nightly build failed', body: 'See attached log.' }}
      >
        <label slot="footer" style="display:flex;align-items:center;gap:0.375rem;font-size:0.8125rem;">
          <input type="checkbox" />
          Remember for this tool
        </label>
      </lr-tool-approval-dialog>
    </div>
  `,
};

export const Narrow320px: Story = {
  name: 'Narrow (320px)',
  render: (_args, context) => html`
    <div style="max-width:320px;border:1px dashed var(--lr-color-border);padding:8px;">
      <lr-tool-approval-dialog
        .open=${context.viewMode !== 'docs'}
        tool-name="web_search"
        .args=${SEARCH_ARGS}
        style="position:relative;inset:auto;display:flex;"
      ></lr-tool-approval-dialog>
    </div>
  `,
};

export const NarrowWithLongLabels: Story = {
  name: 'Narrow (320px) with long translated action labels',
  render: (_args, context) => html`
    <div style="max-width:320px;border:1px dashed var(--lr-color-border);padding:8px;">
      <lr-tool-approval-dialog
        .open=${context.viewMode !== 'docs'}
        tool-name="web_search"
        .args=${SEARCH_ARGS}
        .strings=${{
          deny: 'Refuser cette action',
          edit: "Modifier les arguments",
          approve: 'Approuver cette action',
        }}
        style="position:relative;inset:auto;display:flex;"
      ></lr-tool-approval-dialog>
    </div>
  `,
};

export const Events: Story = {
  render: () => html`
    <div>
      <button @click=${openDialog}>Propose web_search call</button>
      <lr-tool-approval-dialog
        tool-name="web_search"
        .args=${SEARCH_ARGS}
        @lr-approve-request=${(e: CustomEvent<{ args: unknown }>) => {
          const out = document.getElementById('tool-approval-dialog-log');
          if (out) out.textContent = `lr-approve-request: args=${JSON.stringify(e.detail.args)}`;
        }}
        @lr-deny-request=${() => {
          const out = document.getElementById('tool-approval-dialog-log');
          if (out) out.textContent = 'lr-deny-request';
        }}
        @lr-close=${(e: CustomEvent<{ reason: string }>) => {
          const out = document.getElementById('tool-approval-dialog-close-log');
          if (out) out.textContent = `lr-close: ${e.detail.reason}`;
        }}
      ></lr-tool-approval-dialog>
      <p id="tool-approval-dialog-log">No decision yet.</p>
      <p id="tool-approval-dialog-close-log">No close yet.</p>
    </div>
  `,
};

export const AsyncPendingApproval: Story = {
  name: 'Async pending decision',
  render: () => html`
    <div>
      <button @click=${openDialog}>Propose send_email call</button>
      <lr-tool-approval-dialog
        tool-name="send_email"
        .args=${{ to: 'ops@example.com', subject: 'Nightly build failed' }}
        @lr-approve-request=${(e: CustomEvent) => {
          e.preventDefault();
          const dialog = (e.currentTarget as HTMLElement) as LyraToolApprovalDialog;
          setTimeout(() => dialog.close('approve'), 1500);
        }}
      ></lr-tool-approval-dialog>
    </div>
  `,
};

export const PendingApprovalChrome: Story = {
  name: 'Pending approval keeps Edit disabled',
  parameters: {
    docs: {
      description: {
        story:
          'While an approval is pending, Edit is genuinely disabled and keeps its disabled appearance under hover/press instead of relighting with the brand interaction tint. Opening the dialog clears `pendingAction`, so the story sets it afterwards and clears it after ten seconds.',
      },
    },
  },
  render: (_args, context) => html`
    <lr-tool-approval-dialog
      .open=${context.viewMode !== 'docs'}
      tool-name="send_email"
      .args=${{ to: 'ops@example.com', subject: 'Nightly build failed' }}
      ${ref((element) => {
        const dialog = element as LyraToolApprovalDialog | undefined;
        void dialog?.updateComplete.then(() => {
          dialog.pendingAction = 'approve';
          setTimeout(() => { dialog.pendingAction = null; }, 10_000);
        });
      })}
    ></lr-tool-approval-dialog>
  `,
};

export const RetintedInvalidEditorBorder: Story = {
  name: 'Retinted invalid editor border',
  parameters: {
    docs: {
      description: {
        story:
          '`--lr-tool-approval-dialog-invalid-border-color` retints only an invalid raw-JSON editor border, and that semantic tone remains authoritative while hovered. After opening this example, choose "Show invalid editor"; returning the draft to valid JSON restores the regular `--lr-color-border`.',
      },
    },
  },
  render: () => {
    const showInvalidEditor = async (event: Event): Promise<void> => {
      const dialog = (event.currentTarget as HTMLElement)
        .parentElement!
        .querySelector('lr-tool-approval-dialog') as LyraToolApprovalDialog;
      dialog.open = true;
      await dialog.updateComplete;
      const edit = dialog.shadowRoot!.querySelector<HTMLButtonElement>('[part="edit-button"]');
      if (!edit) return;
      edit.click();
      await dialog.updateComplete;
      const editor = dialog.shadowRoot!.querySelector<HTMLTextAreaElement>('[part="args-editor"]');
      if (!editor) return;
      editor.value = '{ not valid json';
      editor.dispatchEvent(new Event('input'));
    };
    return html`
      <div>
        <button @click=${showInvalidEditor}>Show invalid editor</button>
        <lr-tool-approval-dialog
          style="--lr-tool-approval-dialog-invalid-border-color: var(--lr-color-warning)"
          tool-name="web_search"
          .args=${SEARCH_ARGS}
        ></lr-tool-approval-dialog>
      </div>
    `;
  },
};


/** The tool dialog is a sibling of the native modal and retains its authored slot ownership. */
export const AboveNativeModal: Story = {
  render: () => html`
    <div>
      <button @click=${(event: Event) => {
        (event.currentTarget as HTMLElement).parentElement!.querySelector('dialog')!.showModal();
      }}>Open native dialog</button>
      <dialog>
        <p>A native modal can open this tool dialog while remaining underneath it.</p>
        <button @click=${(event: Event) => {
          const native = (event.currentTarget as HTMLElement).closest('dialog')!;
          (native.parentElement!.querySelector('lr-tool-approval-dialog') as LyraToolApprovalDialog).show();
        }}>Open tool dialog</button>
        <button @click=${(event: Event) => (event.currentTarget as HTMLElement).closest('dialog')!.close()}>Close native dialog</button>
      </dialog>
      <lr-tool-approval-dialog tool-name="read_document">
        <button slot="footer" @click=${(event: Event) => {
          ((event.currentTarget as HTMLElement).parentElement as LyraToolApprovalDialog).close();
        }}>Done</button>
      </lr-tool-approval-dialog>
    </div>
  `,
};

export const DisabledReview: Story = {
  render: (_args, context) => html`<lr-tool-approval-dialog .open=${context.viewMode !== 'docs'}
    disabled heading-level="3" tool-name="web_search" .args=${SEARCH_ARGS}></lr-tool-approval-dialog>`,
};
