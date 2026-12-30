export * from '#lyra-dev-warning';

/** Diagnostics must not reject a load whose failure has already been handled. */
export function diagnosticText(reason: unknown): string {
  try {
    return String(reason);
  } catch {
    return 'Unknown error';
  }
}
