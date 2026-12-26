import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { enterForcedColors, setForcedColors } from '../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse, sendMouse, settlePointer } from '../../../test/wtr-mouse.js';
import '../lr-agent-run.js';
import '../lr-change-review.js';
import '../lr-commit-card.js';
import '../lr-permission-rules.js';
import '../lr-task-list.js';
import '../lr-test-results.js';
import '../lr-thinking-panel.js';
import type { LyraAgentRun } from '../lr-agent-run.js';
import type { LyraChangeReview } from '../lr-change-review.js';
import type { LyraCommitCard } from '../lr-commit-card.js';
import type { LyraPermissionRules } from '../lr-permission-rules.js';
import type { LyraTaskList } from '../lr-task-list.js';
import type { LyraTestResults } from '../lr-test-results.js';
import type { LyraThinkingPanel } from '../lr-thinking-panel.js';

async function assertHoverAndActiveOutlines(target: HTMLElement, label: string): Promise<void> {
  await hoverUntilMatched(target, `${label} never hovered`);
  await waitUntil(() => getComputedStyle(target).outlineStyle === 'solid', `${label} hover outline missing`);
  await sendMouse({ type: 'down' });
  try {
    await waitUntil(() => getComputedStyle(target).outlineStyle === 'double', `${label} active outline missing`);
  } finally {
    await sendMouse({ type: 'up' });
  }
  await settlePointer();
}

describe('agent-tools interactive forced-colors cues', () => {
  it('paints forced-colors hover, active, and disabled cues across agent-run, change-review, commit-card, permission-rules, task-list, test-results, and thinking-panel', async () => {
    if (!(await enterForcedColors())) return;
    try {
      const root = await fixture<HTMLDivElement>(html`<div style="display: grid; gap: 16px; padding: 16px;">
        <span id="gray" style="forced-color-adjust: none; color: GrayText;"></span>
        <lr-agent-run
          style="--lr-transition-interactive: none"
          .run=${{ id: 'r1', status: { kind: 'running' }, steps: [] }}
        ></lr-agent-run>
        <lr-change-review
          style="--lr-transition-interactive: none"
          .files=${[{ id: 'f1', path: 'src/a.ts', hunks: [{ id: 'h1', before: 'a', after: 'b' }] }]}
        ></lr-change-review>
        <lr-commit-card data-lr-theme-scope
          style="--lr-transition-fast: 0s"
          hash="abc1234"
          message="Refactor"
          files-expanded
          .files=${[{ path: 'src/a.ts', additions: 2, deletions: 1 }]}
        ></lr-commit-card>
        <lr-permission-rules
          style="--lr-transition-interactive: none"
          .rules=${[
            { id: 'read', label: 'Read', scope: 'data:read', decision: 'ask' },
          ]}
        ></lr-permission-rules>
        <lr-permission-rules
          id="perm-disabled"
          disabled
          .rules=${[
            { id: 'write', label: 'Write', scope: 'data:write', decision: 'deny' },
          ]}
        ></lr-permission-rules>
        <lr-task-list
          style="--lr-transition-interactive: none"
          .items=${[{ id: 't1', label: 'Step one', status: 'running' }]}
        ></lr-task-list>
        <lr-test-results
          style="--lr-transition-interactive: none"
          .suites=${[{ id: 's1', name: 'Suite', tests: [{ id: 'tc1', name: 'Passes', status: 'passed' }] }]}
        ></lr-test-results>
        <lr-thinking-panel
          expanded
          style="--lr-transition-interactive: none"
        >Thinking transcript content</lr-thinking-panel>
      </div>`);
      const gray = getComputedStyle(root.querySelector('#gray')!);

      const agentRun = root.querySelector<LyraAgentRun>('lr-agent-run')!;
      const changeReview = root.querySelector<LyraChangeReview>('lr-change-review')!;
      const commitCard = root.querySelector<LyraCommitCard>('lr-commit-card')!;
      const permRules = root.querySelector<LyraPermissionRules>('lr-permission-rules')!;
      const permDisabled = root.querySelector<LyraPermissionRules>('#perm-disabled')!;
      const taskList = root.querySelector<LyraTaskList>('lr-task-list')!;
      const testResults = root.querySelector<LyraTestResults>('lr-test-results')!;
      const thinkingPanel = root.querySelector<LyraThinkingPanel>('lr-thinking-panel')!;

      await Promise.all([
        agentRun.updateComplete,
        changeReview.updateComplete,
        commitCard.updateComplete,
        permRules.updateComplete,
        permDisabled.updateComplete,
        taskList.updateComplete,
        testResults.updateComplete,
        thinkingPanel.updateComplete,
      ]);

      await assertHoverAndActiveOutlines(
        agentRun.shadowRoot!.querySelector<HTMLElement>('[part="cancel-button"]')!,
        'agent-run cancel-button',
      );
      await assertHoverAndActiveOutlines(
        changeReview.shadowRoot!.querySelector<HTMLElement>('[part="file-header"]')!,
        'change-review file-header',
      );
      await assertHoverAndActiveOutlines(
        commitCard.shadowRoot!.querySelector<HTMLElement>('[part="file"]')!,
        'commit-card file',
      );
      await assertHoverAndActiveOutlines(
        commitCard.shadowRoot!.querySelector<HTMLElement>('[part="files-toggle"]')!,
        'commit-card files-toggle',
      );

      const decision = permRules.shadowRoot!.querySelector<HTMLSelectElement>('[part="decision"]')!;
      await hoverUntilMatched(decision, 'permission-rules decision never hovered');
      await waitUntil(() => getComputedStyle(decision).outlineStyle === 'solid', 'permission-rules hover outline missing');
      await resetMouse();

      const disabledDecision = permDisabled.shadowRoot!.querySelector<HTMLSelectElement>('[part="decision"]')!;
      expect(getComputedStyle(disabledDecision).color).to.equal(gray.color);
      expect(getComputedStyle(disabledDecision).opacity).to.equal('1');

      await assertHoverAndActiveOutlines(
        taskList.shadowRoot!.querySelector<HTMLElement>('button[part="header"]')!,
        'task-list header',
      );
      await assertHoverAndActiveOutlines(
        testResults.shadowRoot!.querySelector<HTMLElement>('[part="test-name"]')!,
        'test-results test-name',
      );
      await assertHoverAndActiveOutlines(
        thinkingPanel.shadowRoot!.querySelector<HTMLElement>('[part="header"]')!,
        'thinking-panel header',
      );
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });
});
