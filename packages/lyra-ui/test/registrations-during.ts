/** The elements that are registered for the page while `run` works, for example by parts that load on demand. */
export async function registrationsDuring(run: () => Promise<unknown>): Promise<string[]> {
  const names: string[] = [];
  const { define } = customElements;
  customElements.define = (name, ...rest) => {
    names.push(name);
    define.call(customElements, name, ...rest);
  };
  try {
    await run();
  } finally {
    customElements.define = define;
  }
  return names.sort();
}
