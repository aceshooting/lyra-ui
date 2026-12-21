
export interface MockResponseOptions {
  ok?: boolean;
  status?: number;
  contentLength?: number;
}

export function response(body: string, opts: MockResponseOptions = {}): Response {
  const { ok = true, status = ok ? 200 : 500, contentLength } = opts;
  return {
    ok,
    status,
    statusText: ok ? 'OK' : 'Error',
    text: () => Promise.resolve(body),
    headers: {
      get: (name: string) => (contentLength !== undefined && name.toLowerCase() === 'content-length' ? String(contentLength) : null),
    },
  } as unknown as Response;
}

export function abortError(): Error {
  const error = new Error('The operation was aborted.');
  error.name = 'AbortError';
  return error;
}
