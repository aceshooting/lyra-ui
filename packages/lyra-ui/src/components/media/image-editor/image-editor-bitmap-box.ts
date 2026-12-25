/** Size and origin of the painted bitmap in viewport CSS pixels, excluding letterbox bars. */
export function editorBitmapBox(canvas: HTMLCanvasElement) {
  const box = canvas.getBoundingClientRect();
  const view = canvas.ownerDocument.defaultView;
  if (!view || !box.width || !box.height || !canvas.width || !canvas.height)
    return { x: box.left, y: box.top, width: 0, height: 0 };
  const style = view.getComputedStyle(canvas);
  const px = (value: string) => parseFloat(value) || 0;
  const scaleX = canvas.offsetWidth ? box.width / canvas.offsetWidth : 1;
  const scaleY = canvas.offsetHeight ? box.height / canvas.offsetHeight : 1;
  const insetX = px(style.borderLeftWidth) + px(style.paddingLeft);
  const insetY = px(style.borderTopWidth) + px(style.paddingTop);
  const contentWidth = Math.max(0, box.width / scaleX - insetX - px(style.borderRightWidth) - px(style.paddingRight));
  const contentHeight = Math.max(0, box.height / scaleY - insetY - px(style.borderBottomWidth) - px(style.paddingBottom));
  let width = contentWidth, height = contentHeight;
  if (style.objectFit !== 'fill') {
    const horizontal = width / canvas.width, vertical = height / canvas.height;
    const scale = style.objectFit === 'none' ? 1 : style.objectFit === 'cover' ? Math.max(horizontal, vertical)
      : Math.min(horizontal, vertical, style.objectFit === 'scale-down' ? 1 : Infinity);
    width = canvas.width * scale;
    height = canvas.height * scale;
  }
  // Computed end-edge offsets can retain a percentage-plus-length calc, e.g. right 12px.
  const [x = '50%', y = '50%'] = style.objectPosition.match(/calc\([^)]*\)|[^\s]+/g) ?? [];
  const offset = (length: number, value: string) => {
    if (!value.startsWith('calc(')) return value.endsWith('%') ? length * px(value) / 100 : px(value);
    const terms = value.slice(5, -1).replaceAll(' ', '').matchAll(/[+-]?[\d.]+(?:px|%)/g);
    return Array.from(terms, match => match[0]).reduce((sum, term) => sum + (term.endsWith('%') ? length * px(term) / 100 : px(term)), 0);
  };
  return { x: box.left + (insetX + offset(contentWidth - width, x)) * scaleX,
    y: box.top + (insetY + offset(contentHeight - height, y)) * scaleY, width: width * scaleX, height: height * scaleY };
}
