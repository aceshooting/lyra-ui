import { svg, type SVGTemplateResult } from 'lit';
import { iconFrame } from '../../internal/icons.js';

/** A robot head: an agent or a subagent. */
export function agentIcon(): SVGTemplateResult {
  return iconFrame(svg`<rect x="5" y="8" width="14" height="10" rx="2"></rect><circle cx="9.5" cy="13" r="1"></circle><circle cx="14.5" cy="13" r="1"></circle><path d="M12 8V5"></path><circle cx="12" cy="4" r="1"></circle>`);
}

/** Two sparkles: a language model or its reasoning. */
export function llmIcon(): SVGTemplateResult {
  return iconFrame(svg`<path d="M12 3l1.6 4.4L18 9l-4.4 1.6L12 15l-1.6-4.4L6 9l4.4-1.6z"></path><path d="M18.5 15l.7 1.9 1.9.7-1.9.7-.7 1.9-.7-1.9-1.9-.7 1.9-.7z"></path>`);
}

/** A wrench: a tool call. */
export function toolIcon(): SVGTemplateResult {
  return iconFrame(svg`<path d="M14.7 6.3a4 4 0 0 1-5.4 5.4L4 17l3 3 5.3-5.3a4 4 0 0 1 5.4-5.4l-2.3 2.3-2-2z"></path>`);
}
