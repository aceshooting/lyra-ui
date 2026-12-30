import { svg, type SVGTemplateResult } from 'lit';
import { ifDefined } from 'lit/directives/if-defined.js';
import { PALETTE_ICON_PATH, REFRESH_ICON_PATH, SEARCH_ICON_PATH } from './icon-paths.js';

/**
 * Shared inline-SVG icon set.
 *
 * Every icon shares one 24x24 viewBox and one stroke-width so the whole set
 * reads as one visual language; each renders at `1em` so it inherits the
 * caller's own font-size instead of imposing a fixed pixel size. None bakes
 * in a direction/rotation — callers needing "up"/"left"/"open" etc. rotate
 * the *wrapping part element* via CSS `transform: rotate(...)`, not the svg.
 */

const STROKE_WIDTH = '1.75';
const VIEW_BOX = '0 0 24 24';

/**
 * The library's decorative inline-SVG frame: a 24-unit viewBox, 1.75 stroke, `1em` square, hidden
 * from assistive technology. Wraps `paths`; an optional `part` names the svg element itself.
 */
export function iconFrame(paths: SVGTemplateResult, part?: string): SVGTemplateResult {
  // Flush: icons sit in slots and buttons that can inherit a preserving `white-space`.
  return svg`<svg
      part=${ifDefined(part)}
      width="1em"
      height="1em"
      viewBox=${VIEW_BOX}
      fill="none"
      stroke="currentColor"
      stroke-width=${STROKE_WIDTH}
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      focusable="false"
    >${paths}</svg>`;
}

/** A single right-pointing chevron. Rotate the wrapping element for other directions. */
export function chevronIcon(): SVGTemplateResult {
  return iconFrame(svg`<polyline points="9 6 15 12 9 18"></polyline>`);
}

/** A downward arrow into a tray. */
export function downloadIcon(): SVGTemplateResult {
  return iconFrame(svg`<path d="M12 2.5v12 M7 10.5l5 5 5-5 M4 17.5v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"></path>`);
}

/** Paired vertical chevrons indicate a sortable column with no active direction. */
export function sortIcon(): SVGTemplateResult {
  return iconFrame(svg`<polyline points="8 8 12 4 16 8"></polyline><polyline points="8 16 12 20 16 16"></polyline>`);
}

/** An "x" close/clear glyph. */
export function closeIcon(): SVGTemplateResult {
  return iconFrame(svg`
    <line x1="18" y1="6" x2="6" y2="18"></line>
    <line x1="6" y1="6" x2="18" y2="18"></line>
  `);
}

/** A sun, for a light colour scheme. */
export function sunIcon(): SVGTemplateResult {
  return iconFrame(svg`
    <circle cx="12" cy="12" r="4"></circle>
    <path d="M12 2v2 M12 20v2 M4.93 4.93l1.41 1.41 M17.66 17.66l1.41 1.41 M2 12h2 M20 12h2 M4.93 19.07l1.41-1.41 M17.66 6.34l1.41-1.41"></path>
  `);
}

/** A crescent moon, for a dark colour scheme. */
export function moonIcon(): SVGTemplateResult {
  return iconFrame(svg`<path d="M19.68 14.82A8 8 0 1 1 9.18 4.32a6.5 6.5 0 0 0 10.5 10.5z"></path>`);
}

/** A display on a stand, for following the operating system's setting. */
export function monitorIcon(): SVGTemplateResult {
  return iconFrame(svg`<rect x="3" y="4" width="18" height="12" rx="2"></rect><path d="M8 20h8 M12 16v4"></path>`);
}

/** A paint palette, for appearance and design settings. */
export function paletteIcon(): SVGTemplateResult {
  return iconFrame(svg`<path d=${PALETTE_ICON_PATH}></path>`);
}

/** A three-bar "hamburger" glyph, for navigation and menu toggles. */
export function menuIcon(): SVGTemplateResult {
  return iconFrame(svg`
    <line x1="4" y1="7" x2="20" y2="7"></line>
    <line x1="4" y1="12" x2="20" y2="12"></line>
    <line x1="4" y1="17" x2="20" y2="17"></line>
  `);
}

/** Three dots in a row, for a button that shows what did not fit. */
export function moreIcon(): SVGTemplateResult {
  return iconFrame(svg`
    <circle cx="5" cy="12" r="1"></circle>
    <circle cx="12" cy="12" r="1"></circle>
    <circle cx="19" cy="12" r="1"></circle>
  `);
}

/** A right-pointing play triangle. */
export function playIcon(): SVGTemplateResult {
  return iconFrame(svg`<polygon points="5 4 19 12 5 20 5 4"></polygon>`);
}

/** Two vertical pause bars. */
export function pauseIcon(): SVGTemplateResult {
  return iconFrame(svg`
    <rect x="6" y="4" width="4" height="16" rx="1"></rect>
    <rect x="14" y="4" width="4" height="16" rx="1"></rect>
  `);
}

/** Two circular arrows, for a refresh/"show another" action. */
export function refreshIcon(): SVGTemplateResult {
  return iconFrame(svg`<path d=${REFRESH_ICON_PATH}></path>`);
}

/** A calendar/date glyph, for date-input's open-calendar toggle. */
export function calendarIcon(): SVGTemplateResult {
  return iconFrame(svg`
    <rect x="3" y="5" width="18" height="16" rx="2"></rect>
    <line x1="16" y1="3" x2="16" y2="7"></line>
    <line x1="8" y1="3" x2="8" y2="7"></line>
    <line x1="3" y1="10" x2="21" y2="10"></line>
  `);
}

/** A generic file/document glyph. */
export function fileIcon(): SVGTemplateResult {
  return iconFrame(svg`<path d="M6 2h8l6 6v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z"></path><polyline points="14 2 14 8 20 8"></polyline>`);
}

/** A folder glyph. */
export function folderIcon(): SVGTemplateResult {
  return iconFrame(svg`<path d="M3 6.5a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"></path>`);
}

/** A four-corner "expand to fullscreen" glyph. */
export function expandIcon(): SVGTemplateResult {
  return iconFrame(svg`
    <polyline points="15 3 21 3 21 9"></polyline>
    <polyline points="9 21 3 21 3 15"></polyline>
    <line x1="21" y1="3" x2="14" y2="10"></line>
    <line x1="3" y1="21" x2="10" y2="14"></line>
  `);
}

/** A three-quarter-arc spinner glyph. Rotate the wrapping part element via CSS animation for a loading state. */
export function spinnerIcon(): SVGTemplateResult {
  return iconFrame(svg`<path d="M21 12a9 9 0 1 1-9-9"></path>`);
}

/** An open-eye glyph, for a password field's "show" toggle. */
export function eyeIcon(): SVGTemplateResult {
  return iconFrame(svg`
    <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7Z"></path>
    <circle cx="12" cy="12" r="3"></circle>
  `);
}

/** A slashed-eye glyph, for a password field's "hide" toggle. */
export function eyeOffIcon(): SVGTemplateResult {
  return iconFrame(svg`
    <path d="M17.94 17.94A10.94 10.94 0 0 1 12 19c-7 0-11-7-11-7a18.5 18.5 0 0 1 4.22-5.06"></path>
    <path d="M9.9 4.24A10.4 10.4 0 0 1 12 4c7 0 11 7 11 7a18.5 18.5 0 0 1-2.16 3.19"></path>
    <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"></path>
    <line x1="1" y1="1" x2="23" y2="23"></line>
  `);
}

/** An arrow along the reading line, with its head on one side. */
export function arrowIcon(direction: 'left' | 'right'): SVGTemplateResult {
  const head = direction === 'left' ? '10 6 4 12 10 18' : '14 6 20 12 14 18';
  return iconFrame(svg`<line x1="4" y1="12" x2="20" y2="12"></line><polyline points=${head}></polyline>`);
}

/** An arrow with a head on both sides, for a relation without a direction. */
export function arrowBothIcon(): SVGTemplateResult {
  return iconFrame(svg`<line x1="3" y1="12" x2="21" y2="12"></line><polyline points="8 7 3 12 8 17"></polyline><polyline points="16 7 21 12 16 17"></polyline>`);
}

/** The delete key: a tag pointing back, with a cross. */
export function backspaceIcon(): SVGTemplateResult {
  return iconFrame(svg`<polygon points="22 5 9 5 2 12 9 19 22 19"></polygon><path d="M12.5 9.5l5 5 M17.5 9.5l-5 5"></path>`);
}

/** Six dots, for a handle that drags a row. */
export function gripIcon(): SVGTemplateResult {
  return iconFrame(svg`
    <circle cx="9" cy="6" r="1"></circle>
    <circle cx="9" cy="12" r="1"></circle>
    <circle cx="9" cy="18" r="1"></circle>
    <circle cx="15" cy="6" r="1"></circle>
    <circle cx="15" cy="12" r="1"></circle>
    <circle cx="15" cy="18" r="1"></circle>
  `);
}

/** A pinned conversation glyph. */
export function pinIcon(): SVGTemplateResult {
  return iconFrame(svg`
    <path d="M12 16.5v5"></path>
    <path d="M9 2.5h6l1 6 3 3v2H5v-2l3-3Z"></path>
  `);
}

/** An archive box glyph. */
export function archiveIcon(): SVGTemplateResult {
  return iconFrame(svg`
    <rect x="3" y="4" width="18" height="4" rx="1"></rect>
    <path d="M5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8"></path>
    <line x1="10" y1="13" x2="14" y2="13"></line>
  `);
}

/** A trash bin glyph. */
export function trashIcon(): SVGTemplateResult {
  return iconFrame(svg`
    <path d="M4 6.5h16"></path>
    <path d="M10 10.5v6"></path>
    <path d="M14 10.5v6"></path>
    <path d="M6 6.5l1 14h10l1-14"></path>
    <path d="M9 6.5V3.5h6v3"></path>
  `);
}

/** A pencil glyph. */
export function pencilIcon(): SVGTemplateResult {
  return iconFrame(svg`<path d="M12 20.56h9"></path><path d="M16.5 4.06a2.121 2.121 0 0 1 3 3L7 19.56l-4 1 1-4Z"></path>`);
}

/** A paper-plane send glyph. */
export function sendIcon(): SVGTemplateResult {
  return iconFrame(svg`<line x1="22" y1="2" x2="11" y2="13"></line><polygon points="22 2 15 22 11 13 2 9 22 2"></polygon>`);
}

/** A circular regenerate glyph. */
export function regenerateIcon(): SVGTemplateResult {
  return iconFrame(svg`
    <polyline points="23 4 23 10 17 10"></polyline>
    <polyline points="1 20 1 14 7 14"></polyline>
    <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path>
  `);
}

/** A retry glyph. */
export function retryIcon(): SVGTemplateResult {
  return iconFrame(svg`<polyline points="2 4 2 10 8 10"></polyline><path d="M4.51 15a9 9 0 1 0 2.13-9.36L2 10"></path>`);
}

/** A clockwise circular arrow: rotate a quarter turn. The mirror of {@link retryIcon}. */
export function rotateIcon(): SVGTemplateResult {
  return iconFrame(svg`<polyline points="22 4 22 10 16 10"></polyline><path d="M19.49 15a9 9 0 1 1-2.12-9.36L22 10"></path>`);
}

/** A filled square stop glyph. */
export function stopIcon(): SVGTemplateResult {
  return svg`
    <svg
      width="1em"
      height="1em"
      viewBox=${VIEW_BOX}
      fill="currentColor"
      stroke="none"
      aria-hidden="true"
      focusable="false"
    ><rect x="6" y="6" width="12" height="12" rx="1.5"></rect></svg>
  `;
}

/** A conversation feedback thumb, with `filled` reserved for the pressed state. */
export function thumbIcon(direction: 'up' | 'down', filled: boolean): SVGTemplateResult {
  const cuff = direction === 'up'
    ? 'M7.74 11v9a1 1 0 0 1-1 1H4.74a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1h3Z'
    : 'M18.26 13V4a1 1 0 0 0-1-1h-2a1 1 0 0 0-1 1v8h4Z';
  const hand = direction === 'up'
    ? 'M7.74 11l3.5-7A2 2 0 0 1 12.74 3a1 1 0 0 1 1 1v6h4.5a2 2 0 0 1 2 2.3l-1.2 7A2 2 0 0 1 17.04 21H9.74a2 2 0 0 1-2-2v-8Z'
    : 'M18.26 13l-3.5 7A2 2 0 0 1 13.26 21a1 1 0 0 1-1-1v-6H7.76a2 2 0 0 1-2-2.3l1.2-7A2 2 0 0 1 8.96 3H16.26a2 2 0 0 1 2 2v8Z';
  return svg`
    <svg
      width="1em"
      height="1em"
      viewBox=${VIEW_BOX}
      fill=${filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      stroke-width=${STROKE_WIDTH}
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      focusable="false"
    ><path d=${cuff}></path><path d=${hand}></path></svg>
  `;
}

/** A confirmation checkmark; the library's one "done" glyph (copy confirmation, checked state). */
export function checkIcon(): SVGTemplateResult {
  return iconFrame(svg`<polyline points="5 12.5 10 17.5 19 6.5"></polyline>`);
}

/** A generic two-rectangle "copy" glyph. */
export function copyIcon(): SVGTemplateResult {
  return iconFrame(svg`<rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>`);
}

/** A circle with a clock hand: a step that has not started. */
export function statusPendingIcon(): SVGTemplateResult {
  return iconFrame(svg`<circle cx="12" cy="12" r="9"></circle><polyline points="12 7 12 12 15 14"></polyline>`);
}

/** A three-quarter arc, spun by each component's running-status CSS animation; a full circle would not convey rotation. */
export function statusRunningIcon(): SVGTemplateResult {
  return iconFrame(svg`<path d="M21 12a9 9 0 1 1-9-9"></path>`);
}

/** A circle with a checkmark: succeeded or approved. */
export function statusSuccessIcon(): SVGTemplateResult {
  return iconFrame(svg`<circle cx="12" cy="12" r="9"></circle><polyline points="8 12.5 11 15.5 16 9.5"></polyline>`);
}

/** A circle with a cross: failed or denied by the user. */
export function statusErrorIcon(): SVGTemplateResult {
  return iconFrame(svg`
    <circle cx="12" cy="12" r="9"></circle>
    <line x1="9" y1="9" x2="15" y2="15"></line>
    <line x1="15" y1="9" x2="9" y2="15"></line>
  `);
}

/** A circle with a diagonal slash: blocked by policy rather than failed at run time. */
export function statusDeniedIcon(): SVGTemplateResult {
  return iconFrame(svg`<circle cx="12" cy="12" r="9"></circle><line x1="6" y1="18" x2="18" y2="6"></line>`);
}

/** A circle with a level dash: stopped short, neither succeeded nor failed. */
export function statusIncompleteIcon(): SVGTemplateResult {
  return iconFrame(svg`<circle cx="12" cy="12" r="9"></circle><line x1="8" y1="12" x2="16" y2="12"></line>`);
}

/** A magnifier, for search fields. */
export function searchIcon(): SVGTemplateResult {
  return iconFrame(svg`<path d=${SEARCH_ICON_PATH}></path>`);
}

/** A question mark in a circle, for a help or explanation disclosure. */
export function helpIcon(): SVGTemplateResult {
  return iconFrame(svg`<circle cx="12" cy="12" r="9"></circle><path d="M9.6 9.3a2.5 2.5 0 0 1 4.85.85c0 1.65-2.45 2.2-2.45 3.6"></path><path d="M12 16.9v.01"></path>`);
}

/** An exclamation mark in a circle: a failure state legible without relying on colour. */
export function errorCircleIcon(): SVGTemplateResult {
  return iconFrame(svg`<circle cx="12" cy="12" r="9"></circle><path d="M12 7.25v5.5"></path><path d="M12 16.4v.01"></path>`);
}

/** An exclamation mark in a triangle, for a warning or failed-action state. */
export function warningIcon(): SVGTemplateResult {
  return iconFrame(svg`<path d="M12 3 2 21h20L12 3Z M12 9v5 M12 17h.01"></path>`);
}

/** A plus sign, for zoom-in and add actions. */
export function plusIcon(): SVGTemplateResult {
  return iconFrame(svg`<line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line>`);
}

/** A minus sign, for zoom-out and remove actions. */
export function minusIcon(): SVGTemplateResult {
  return iconFrame(svg`<line x1="5" y1="12" x2="19" y2="12"></line>`);
}

/** Four corner brackets, for a "fit to view" action. */
export function fitIcon(): SVGTemplateResult {
  return iconFrame(svg`
    <polyline points="9 3 3 3 3 9"></polyline>
    <polyline points="15 3 21 3 21 9"></polyline>
    <polyline points="3 15 3 21 9 21"></polyline>
    <polyline points="21 15 21 21 15 21"></polyline>
  `);
}

/** A closed padlock. */
export function lockClosedIcon(): SVGTemplateResult {
  return iconFrame(svg`<rect x="4" y="11.5" width="16" height="9" rx="2"></rect><path d="M8 11.5V7.5a4 4 0 0 1 8 0v4"></path>`);
}

/** An open padlock. */
export function lockOpenIcon(): SVGTemplateResult {
  return iconFrame(svg`<rect x="4" y="11.45" width="16" height="9" rx="2"></rect><path d="M8 11.45V7.45a4 4 0 0 1 7.4-2"></path>`);
}
