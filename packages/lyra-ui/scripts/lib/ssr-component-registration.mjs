// These browser registration entries defer a child that must already be defined for a
// synchronous server render. The server wrappers preload those children.
const serverRegistrationNames = new Set(['lr-flow-canvas', 'lr-histogram', 'lr-lite-chart', 'lr-swatch-picker', 'lr-tool-call-block', 'lr-tool-result-view']);

export function ssrComponentRegistration(tag) {
  return serverRegistrationNames.has(tag) ? `src/ssr/${tag.slice(3)}.ts` : undefined;
}

export function ssrRegistrationSpecifier(component) {
  const wrapper = ssrComponentRegistration(component.tag);
  return wrapper
    ? `./${wrapper.slice('src/ssr/'.length).replace(/\.ts$/, '.js')}`
    : `../${component.registrationModule.slice('src/'.length).replace(/\.ts$/, '.js')}`;
}
