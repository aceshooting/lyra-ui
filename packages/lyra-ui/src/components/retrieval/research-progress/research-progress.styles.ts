import { progressTrackPaint, progressIndicatorPaint } from '../../../internal/progress-track.styles.js';
import { blockHost, noticeText, panelListItem, plainFrameBase } from '../../../internal/layout-fragments.styles.js';
import { css } from 'lit';

export const styles = css`
  :host {
    ${blockHost}
  }

  [part='base'] {
    box-sizing: border-box;
    min-inline-size: 0;
    max-inline-size: 100%;
    padding: var(--lr-space-s);
    border: var(--lr-border-width-thin) solid var(--lr-color-border-subtle);
    border-radius: var(--lr-radius-container);
  }

  [part='label'] {
    margin-block: 0 var(--lr-space-s);
    font-size: var(--lr-font-size-lg);
    font-weight: var(--lr-font-weight-semibold);
    overflow-wrap: anywhere;
  }

  [part='progress'] {
    position: relative;
    box-sizing: border-box;
    display: flex;
    min-inline-size: 0;
    max-inline-size: 100%;
    min-block-size: var(--lr-icon-button-size);
    align-items: center;
    justify-content: center;
    overflow: hidden;
    --_progress-radius: var(--lr-radius-xs);
    --_progress-track-color: var(--lr-color-surface-raised);
    ${progressTrackPaint}
    color: var(--lr-color-text);
  }

  [part='progress']::before {
    position: absolute;
    inset-block: 0;
    inset-inline-start: 0;
    inline-size: calc(var(--_progress-value, 0) * 1%);
    --_lr-progress-indicator-variant-color: var(--lr-color-brand-quiet);
    ${progressIndicatorPaint}
    content: '';
  }

  [part='progress-label'] {
    position: relative;
    padding-inline: var(--lr-space-xs);
    font-size: var(--lr-font-size-sm);
  }

  [part='list'] {
    display: flex;
    min-inline-size: 0;
    max-inline-size: 100%;
    flex-direction: column;
    margin: var(--lr-space-s) 0 0;
    padding: 0;
    list-style: none;
  }

  [part='step'] {
    ${panelListItem}

    grid-template-columns: minmax(0, 1fr) minmax(0, auto);

  }

  [part='step-copy'] {
    display: flex;
    min-inline-size: 0;
    max-inline-size: 100%;
    flex-direction: column;
    gap: var(--lr-space-2xs);
  }

  [part='step-label'] {
    font-weight: var(--lr-font-weight-medium);
    overflow-wrap: anywhere;
  }

  [part='description'],
  [part='sources'],
  [part='status'] {
    max-inline-size: 100%;
    color: var(--lr-color-text-quiet);
    font-size: var(--lr-font-size-sm);
    overflow-wrap: anywhere;
  }

  [part='status'][data-status='running'] {
    color: var(--lr-color-brand);
    font-weight: var(--lr-font-weight-semibold);
  }
  [part='status'][data-status='failed'] {
    color: var(--lr-color-danger);
    font-weight: var(--lr-font-weight-semibold);
  }
  /* The shared track paint owns the forced-colors edge. The fill is restated here because a
     declaration block nested in a pseudo-element rule is not applied by every engine. The
     percentage sits over both, so it keeps its own system backplate. */
  @media (forced-colors: active) {
    [part='progress']::before {
      forced-color-adjust: none;
      background-color: Highlight;
    }
    [part='progress-label'] {
      background: Canvas;
      color: CanvasText;
    }
    [part='status'][data-status='running'],
    [part='status'][data-status='failed'] {
      color: CanvasText;
      text-decoration: underline;
    }
  }

  [part='limit'] {
    ${noticeText}
    overflow-wrap: anywhere;
  }
  :host(:is([size='2xs'], [size='xs'], [size='s'], [size='small'])) [part='base'] {
    padding: var(--lr-space-xs);
  }
  :host([frame='plain']) [part='base'] {
    ${plainFrameBase}
  }
`;
