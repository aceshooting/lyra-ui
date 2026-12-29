import { isServer } from 'lit';

const marker = (name: string): string => `data-lr-generated-${name}`;

/**
 * The value of the host attribute `name` that its author wrote, or `null` when there is none and
 * when the server generated the present one. Call it once per name, in the first update: it removes
 * the notes that {@link writeHostAttribute} left in server markup.
 */
export function readAuthoredHostAttribute(host: Element, name: string): string | null {
  const current = host.getAttribute(name);
  const authored = host.getAttribute(`${marker(name)}-author`);
  const generated = host.getAttribute(marker(name));
  if (authored !== null) host.removeAttribute(`${marker(name)}-author`);
  if (generated !== null) host.removeAttribute(marker(name));
  return current === generated ? authored : current;
}

/**
 * Writes a generated `text` to the host attribute `name`, or removes the attribute for `null`. The
 * server also notes the text and the `authored` value it replaces, so that hydration can tell a
 * generated text from an authored one with the same words.
 */
export function writeHostAttribute(host: Element, name: string, text: string | null, authored: string | null = null): void {
  if (host.getAttribute(name) === text) return;
  if (text === null) host.removeAttribute(name);
  else {
    host.setAttribute(name, text);
    if (isServer) {
      host.setAttribute(marker(name), text);
      if (authored !== null) host.setAttribute(`${marker(name)}-author`, authored);
    }
  }
}
