/**
 * For a test that a page can run only once, because it loads modules or registers elements. A second
 * attempt would find them loaded, fail at the first check and hide why the first attempt failed, so
 * the test gets no retry, and enough time for several slow module loads instead.
 */
export function oncePerPage(test: Mocha.Context): void {
  test.retries(0);
  test.timeout(30_000);
}
