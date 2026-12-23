import { css } from 'lit';

export const styles = css`
  :host {
    display: inline-flex;
    max-inline-size: 100%;
    vertical-align: middle;
  }

  [part='base'] {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    max-inline-size: 100%;
    min-inline-size: 0;
  }

  [part='svg'] {
    display: block;
    max-inline-size: 100%;
    block-size: auto;
    /* Barcodes are physically left-to-right optical symbols; keep bar order and digit
       progression physical LTR even inside an RTL document so scanners read them reliably. */
    direction: ltr;
    color: var(--_lr-barcode-fill, var(--lr-barcode-fill, var(--lr-color-text)));
    background-color: var(--_lr-barcode-bg, var(--lr-barcode-bg, transparent));
  }

  [part='bars'] {
    fill: currentColor;
  }

  [part='text'] {
    fill: currentColor;
    font-family: var(--lr-font-mono);
    direction: ltr;
    unicode-bidi: isolate;
  }

  [part='empty'],
  [part='error'] {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    max-inline-size: 100%;
    padding-block: var(--lr-space-xs);
    padding-inline: var(--lr-space-s);
    overflow-wrap: anywhere;
    font-size: var(--lr-font-size-sm);
    line-height: var(--lr-line-height-normal);
    text-align: start;
  }

  [part='empty'] {
    color: var(--lr-color-text-quiet);
  }

  [part='error'] {
    color: var(--lr-color-danger);
  }

  @media (forced-colors: active) {
    [part='svg'] {
      forced-color-adjust: none;
      background-color: Canvas;
      color: CanvasText;
    }

    [part='bars'],
    [part='text'] {
      fill: CanvasText;
    }

    [part='empty'],
    [part='error'] {
      color: CanvasText;
    }
  }
`;
