import { executeServerCommand } from '@web/test-runner-commands';

export type ReducedMotionPreference = 'reduce' | 'no-preference';
export type ForcedColorsPreference = 'active' | 'none';
export type ColorSchemePreference = 'light' | 'dark' | 'no-preference';

export type ContrastPreference = 'more' | 'no-preference';

async function setMediaPreference(command: string, payload: unknown): Promise<void> {
  await executeServerCommand(command, payload);
}

export async function setReducedMotion(preference: ReducedMotionPreference): Promise<void> {
  await setMediaPreference('set-reduced-motion', preference);
}

export async function setForcedColors(preference: ForcedColorsPreference): Promise<void> {
  await setMediaPreference('set-forced-colors', preference);
}

/** Emulates the operating-system colour scheme (`prefers-color-scheme`) for the whole page. */
export async function setColorScheme(preference: ColorSchemePreference): Promise<void> {
  await setMediaPreference('set-color-scheme', preference);
}

/** Emulates the operating-system contrast preference (`prefers-contrast`) for the whole page. */
export async function setContrast(preference: ContrastPreference): Promise<void> {
  await setMediaPreference('set-contrast', preference);
}

/** Ends color transitions started by the mode switch, which would otherwise be measured half way. */
function finishTransitions(root: Document | ShadowRoot): void {
  for (const animation of root.getAnimations()) if (animation instanceof CSSTransition) animation.finish();
  for (const element of root.querySelectorAll('*')) if (element.shadowRoot) finishTransitions(element.shadowRoot);
}

/**
 * Turns on emulated forced colors and reports whether the engine honors it. On `false` the
 * emulation is already undone, so the caller skips; on `true` the caller must restore `'none'`.
 */
export async function enterForcedColors(): Promise<boolean> {
  try {
    await setForcedColors('active');
  } catch {
    return false;
  }
  if (matchMedia('(forced-colors: active)').matches) {
    finishTransitions(document);
    return true;
  }
  await setForcedColors('none');
  return false;
}
