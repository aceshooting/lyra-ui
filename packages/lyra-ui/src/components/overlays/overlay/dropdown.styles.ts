import { css } from 'lit';

export const styles = css`
  /* The contained menu list owns scrolling. A scrolling positioning shell prevents WebKit from
     hit-testing fixed submenus outside that shell, even while they remain visibly painted. */
  [part~='popup'] {
    display: flex;
    flex-direction: column;
    overflow: visible;
  }
  /* A synchronized width follows the trigger, past the default maximum of a popup. */
  :host([sync='width']) [part~='popup'],
  :host([sync='both']) [part~='popup'] {
    max-inline-size: min(
      var(--max-width, var(--lr-overlay-max-inline-size, 100vw)),
      var(--lr-positioner-available-inline-size, 100vw)
    );
  }
  /* Let the list shrink within the popup's height limit, with header/footer controls kept in
     view. This also overrides the generic popover's inner scroll container when an arrow is used. */
  [part~='popup'] [part~='content'] {
    display: flex;
    flex-direction: column;
    min-block-size: 0;
    overflow: visible;
    padding: var(--lr-dropdown-padding, var(--lr-space-xs));
  }
  [part~='menu'] {
    display: contents;
  }
`;
