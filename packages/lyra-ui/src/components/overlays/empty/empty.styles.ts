import { css } from 'lit';

export const styles = css`
  :host {
    display: flex;
  }
  [part='base'] {
    display: flex;
    flex-direction: column;
    align-items: center;
    min-inline-size: 0;
    max-inline-size: 100%;
    box-sizing: border-box;
    text-align: center;
    gap: var(--lr-empty-gap, var(--lr-space-s));
    padding: var(--lr-empty-padding, var(--lr-space-l));
    color: var(--lr-color-text-quiet);
    inline-size: 100%;
  }
  /* The compact density uses size s and the smaller tiers. */
  :host([size='2xs']) [part='base'],
  :host([size='xs']) [part='base'],
  :host([size='s']) [part='base'],
  :host([size='small']) [part='base'] {
    /* One custom property feeds both declarations from different fallback literals; 'center', the
       one realistic override, is valid for both align-items and text-align, so a consumer sets it
       once. */
    align-items: var(--lr-empty-compact-align, flex-start);
    text-align: var(--lr-empty-compact-align, start);
    padding: var(--lr-empty-compact-padding, var(--lr-space-xs));
    /* Same density-reduction convention as lr-file-input's compact rule, modelled on this one:
       the compact density must shrink every dimension the base rule sets for this part, not just
       padding, or the icon/heading/description gap stays pinned at the spacious default. */
    gap: var(--lr-empty-compact-gap, var(--lr-space-2xs));
  }
  [part='icon'] {
    font-size: var(--lr-empty-icon-size, var(--lr-font-size-3xl));
    line-height: var(--lr-line-height-none);
    /* The muted foreground role, not the border token: this is a glyph, not an edge. */
    color: var(--lr-empty-icon-color, var(--lr-color-text-quiet));
  }
  /* The compact density shrinks the illustration too, or a full-size glyph keeps the dense state
     nearly as tall as the spacious one. */
  :host([size='2xs']) [part='icon'],
  :host([size='xs']) [part='icon'],
  :host([size='s']) [part='icon'],
  :host([size='small']) [part='icon'] {
    font-size: var(--lr-empty-compact-icon-size, var(--lr-font-size-m));
  }
  [part='icon'][hidden] {
    display: none;
  }
  [part='heading'] {
    max-inline-size: 100%;
    overflow-wrap: anywhere;
    font-weight: var(--lr-empty-heading-font-weight, var(--lr-font-weight-semibold));
    /* No fallback: unset, the declaration is invalid at computed-value time and font-size
       inherits, as it did before this token existed. */
    font-size: var(--lr-empty-heading-font-size);
    color: var(--lr-empty-heading-color, var(--lr-color-text));
    margin: 0;
    /* Only focusHeading() focuses this non-interactive tabindex="-1" wrapper, as lr-page does its
       main landmark: the moved focus is announced, never painted. */
    outline: none;
  }
  [part='heading'][hidden] {
    display: none;
  }
  :host([size='2xs']) [part='heading'],
  :host([size='xs']) [part='heading'],
  :host([size='s']) [part='heading'],
  :host([size='small']) [part='heading'] {
    font-weight: var(--lr-empty-heading-font-weight, var(--lr-font-weight-normal));
    /* Deliberately no final fallback: unset, the declaration is invalid at computed-value time and
       font-size inherits, as it did before these tokens existed. A var(--lr-font-size-sm) fallback
       would shrink every compact heading that has not opted in. */
    font-size: var(--lr-empty-compact-font-size, var(--lr-empty-heading-font-size));
  }
  [part='description'] {
    max-inline-size: var(--lr-empty-description-max-inline-size, 100%);
    overflow-wrap: anywhere;
    font-size: var(--lr-empty-description-font-size, var(--lr-font-size-md-sm));
    line-height: var(--lr-empty-description-line-height, inherit);
    color: var(--lr-empty-description-color, var(--lr-color-text-quiet));
    margin: 0;
  }
  [part='description'][hidden] {
    display: none;
  }
  [part='actions'][hidden] {
    display: none;
  }
  [part='actions'] {
    min-inline-size: 0;
    max-inline-size: 100%;
    overflow-wrap: anywhere;
  }
`;
