/**
 * Lets a scripted map engine mount without WebGL2 or a visibility gate: `getContext('webgl2')`
 * answers with an empty context and `IntersectionObserver` is absent. Both globals are captured here,
 * not when the module loads, and the returned function puts their exact descriptors back.
 */
export function installMapEnvironment(): () => void {
  const canvas = HTMLCanvasElement.prototype;
  const observer = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver');
  const context = Object.getOwnPropertyDescriptor(canvas, 'getContext');
  const getContext = canvas.getContext;
  Object.defineProperty(window, 'IntersectionObserver', { configurable: true, writable: true, value: undefined });
  Object.defineProperty(canvas, 'getContext', {
    configurable: true,
    writable: true,
    value(this: HTMLCanvasElement, id: string, ...rest: unknown[]) {
      return id === 'webgl2' ? {} : getContext.call(this, id as never, ...(rest as []));
    },
  });
  return () => {
    if (observer) Object.defineProperty(window, 'IntersectionObserver', observer);
    else Reflect.deleteProperty(window, 'IntersectionObserver');
    if (context) Object.defineProperty(canvas, 'getContext', context);
  };
}
