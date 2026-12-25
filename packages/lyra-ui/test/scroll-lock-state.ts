/** The inline `overflow` a scroll lock left on the page: on the root element, else on the body. */
export function pageOverflow(doc: Document = document): string {
  return doc.documentElement.style.overflow || doc.body.style.overflow;
}
