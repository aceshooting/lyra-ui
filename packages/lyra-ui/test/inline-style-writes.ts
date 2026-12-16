/**
 * Records every DOM write a `style-src` Content-Security-Policy without `'unsafe-inline'` blocks
 * or reports while `run()` executes: a non-empty `style` attribute written through
 * setAttribute(NS), a created `<style>` element, and HTML parsed through innerHTML/outerHTML/
 * insertAdjacentHTML whose text carries a `style` attribute or a `<style>` element (Lit parses
 * every new template through `template.innerHTML`, so a static template style attribute shows up
 * here the first time that template renders in the page). CSSOM writes (`element.style.x`,
 * `setProperty()`, `cssText`, constructed stylesheets) are allowed by such a policy and are not
 * recorded, even though they reflect into the `style` attribute.
 */
export async function recordInlineStyleWrites(run: () => unknown): Promise<string[]> {
  const writes: string[] = [];
  const describe = (target: Element | ShadowRoot): string => {
    if ('host' in target && target.nodeType === 11) return `#shadow-root of ${describe(target.host)}`;
    const element = target as Element;
    const part = element.getAttribute('part');
    return `<${element.localName}${part ? ` part="${part}"` : ''}>`;
  };
  // A slash separates attributes as whitespace does (`<div/style="...">`), but only inside a tag:
  // a URL path such as `/style=1` is not an attribute.
  const markupStyles = (text: string) =>
    /<style[\s>/]/iu.test(text) || /(?:[\s"']|<[a-z][^\s/>]*\/+)style\s*=/iu.test(text);

  const elementProto = Element.prototype;
  const documentProto = Document.prototype;
  const setAttribute = elementProto.setAttribute;
  const setAttributeNS = elementProto.setAttributeNS;
  const insertAdjacentHTML = elementProto.insertAdjacentHTML;
  const createElement = documentProto.createElement;
  const createElementNS = documentProto.createElementNS;
  const innerHTML = Object.getOwnPropertyDescriptor(elementProto, 'innerHTML')!;
  const outerHTML = Object.getOwnPropertyDescriptor(elementProto, 'outerHTML')!;
  const shadowInnerHTML = Object.getOwnPropertyDescriptor(ShadowRoot.prototype, 'innerHTML');

  elementProto.setAttribute = function (this: Element, name: string, value: string) {
    if (name.toLowerCase() === 'style' && String(value).trim()) writes.push(`setAttribute style on ${describe(this)}: ${value}`);
    return setAttribute.call(this, name, value);
  };
  elementProto.setAttributeNS = function (this: Element, namespace: string | null, name: string, value: string) {
    if (name.toLowerCase() === 'style' && String(value).trim()) writes.push(`setAttributeNS style on ${describe(this)}: ${value}`);
    return setAttributeNS.call(this, namespace, name, value);
  };
  elementProto.insertAdjacentHTML = function (this: Element, position: InsertPosition, text: string) {
    if (markupStyles(text)) writes.push(`insertAdjacentHTML on ${describe(this)}: ${text.slice(0, 120)}`);
    return insertAdjacentHTML.call(this, position, text);
  };
  documentProto.createElement = function (this: Document, name: string, options?: ElementCreationOptions) {
    if (name.toLowerCase() === 'style') writes.push('createElement(style)');
    return createElement.call(this, name, options);
  } as typeof documentProto.createElement;
  documentProto.createElementNS = function (this: Document, namespace: string | null, name: string, options?: ElementCreationOptions) {
    if (name.toLowerCase() === 'style' || name.toLowerCase().endsWith(':style')) writes.push('createElementNS(style)');
    return createElementNS.call(this, namespace, name, options);
  } as typeof documentProto.createElementNS;
  const watchMarkup = (target: object, descriptor: PropertyDescriptor, label: string) => {
    Object.defineProperty(target, label, {
      ...descriptor,
      set(this: Element | ShadowRoot, text: string) {
        // Lit renames bound attributes to `name$lit$` while it prepares a template.
        if (markupStyles(String(text).replaceAll(/style\$lit\$/giu, ''))) writes.push(`${label} on ${describe(this)}: ${String(text).slice(0, 120)}`);
        descriptor.set!.call(this, text);
      },
    });
  };
  watchMarkup(elementProto, innerHTML, 'innerHTML');
  watchMarkup(elementProto, outerHTML, 'outerHTML');
  if (shadowInnerHTML) watchMarkup(ShadowRoot.prototype, shadowInnerHTML, 'innerHTML');

  try {
    await run();
  } finally {
    elementProto.setAttribute = setAttribute;
    elementProto.setAttributeNS = setAttributeNS;
    elementProto.insertAdjacentHTML = insertAdjacentHTML;
    documentProto.createElement = createElement;
    documentProto.createElementNS = createElementNS;
    Object.defineProperty(elementProto, 'innerHTML', innerHTML);
    Object.defineProperty(elementProto, 'outerHTML', outerHTML);
    if (shadowInnerHTML) Object.defineProperty(ShadowRoot.prototype, 'innerHTML', shadowInnerHTML);
  }
  return writes;
}
