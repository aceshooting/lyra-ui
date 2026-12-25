import { findUnexpectedDiagnostics } from './docs-diagnostics.mjs';
import { buildStorybookDocsAuditPlan } from './storybook-contracts.mjs';

const requestedDocsAuditConcurrency = Number(process.env.STORYBOOK_DOCS_AUDIT_CONCURRENCY ?? 4);
const docsAuditConcurrency = Math.min(
  8,
  Math.max(
    1,
    Number.isFinite(requestedDocsAuditConcurrency) ? Math.trunc(requestedDocsAuditConcurrency) : 4,
  ),
);

export async function auditComponentDocs(context, baseUrl, entries) {
  const work = buildStorybookDocsAuditPlan(entries);
  const failures = [];
  let cursor = 0;

  async function worker() {
    while (true) {
      const index = cursor;
      cursor += 1;
      if (index >= work.length) break;

      // Isolate navigation and diagnostics per page while sharing the asset cache.
      const auditPage = await context.newPage();
      const { entry: ownedDoc, matrices } = work[index];
      const { entry, expectedTag } = ownedDoc;
      const diagnostics = { console: [], pageErrors: [], requests: [], responses: [], navigations: [] };
      const onPageError = (error) => diagnostics.pageErrors.push(String(error));
      const onConsole = (message) => {
        if (message.type() === 'warning' || message.type() === 'error') {
          diagnostics.console.push({
            type: message.type(),
            text: message.text(),
            url: message.location().url,
          });
        }
      };
      const onRequestFailed = (request) =>
        diagnostics.requests.push({
          url: request.url(),
          error: request.failure()?.errorText ?? 'unknown error',
        });
      const onResponse = (response) => {
        if (response.status() >= 400) {
          diagnostics.responses.push({ url: response.url(), status: response.status() });
        }
      };
      auditPage.on('pageerror', onPageError);
      auditPage.on('console', onConsole);
      auditPage.on('requestfailed', onRequestFailed);
      auditPage.on('response', onResponse);

      try {
        await auditPage.setViewportSize({ width: matrices[0].width, height: matrices[0].height });
        await auditPage.goto(
          `${baseUrl}/iframe.html?id=${encodeURIComponent(entry.id)}&viewMode=docs&globals=theme:dark;direction:ltr`,
          { waitUntil: 'domcontentloaded', timeout: 20_000 },
        );
        try {
          await auditPage.waitForSelector('.sbdocs-wrapper', { timeout: 15_000 });
        } catch (error) {
          throw new Error(`${entry.id} docs iframe did not mount: ${error instanceof Error ? error.message : String(error)}`);
        }
        // The docs wrapper mounts before its lazy primary story.
        await auditPage.waitForFunction(
          (tag) => Boolean(document.querySelector('.docs-story')?.querySelector(tag)),
          expectedTag,
          { timeout: 15_000 },
        );

        for (const matrix of matrices) {
          await auditPage.setViewportSize({ width: matrix.width, height: matrix.height });
          const setDirection = () => auditPage.evaluate((direction) => {
            document.documentElement.dir = direction;
            document.documentElement.dataset.lyraDirection = direction;
          }, matrix.direction);

          const measureLayout = () => auditPage.evaluate(async (ownedTag) => {
            // Let direction changes and ResizeObserver callbacks schedule their updates.
            await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            const updatePromises = [...document.querySelectorAll('*')]
              .filter(
                (element) =>
                  element.localName.startsWith('lr-') &&
                  typeof element.updateComplete?.then === 'function',
              )
              .map((element) => element.updateComplete.catch(() => undefined));
            await Promise.all(updatePromises);

            // The ArgsTable scroll wrapper can receive its CSS after the components finish updating.
            let lastScrollWidth = document.documentElement.scrollWidth;
            let stableFrames = 0;
            const settleDeadline = performance.now() + 1000;
            while (stableFrames < 3 && performance.now() < settleDeadline) {
              await new Promise((resolve) => requestAnimationFrame(resolve));
              const currentScrollWidth = document.documentElement.scrollWidth;
              if (currentScrollWidth === lastScrollWidth) {
                stableFrames += 1;
              } else {
                stableFrames = 0;
                lastScrollWidth = currentScrollWidth;
              }
            }

            const apiTables = [...document.querySelectorAll('table.docblock-argstable')].map((table) => {
              const scroller = table.parentElement;
              return {
                tableWidth: Math.round(table.getBoundingClientRect().width),
                scrollerClientWidth: scroller?.clientWidth ?? 0,
                scrollerScrollWidth: scroller?.scrollWidth ?? 0,
                scrollerOverflowX: scroller ? getComputedStyle(scroller).overflowX : '',
              };
            });
            const openFrames = [...document.querySelectorAll('.docs-story [open]')]
              .filter((element) => element.localName.startsWith('lr-'))
              .map((element) => {
                const canvas = element.closest('.docs-story');
                const preview = element.closest('.sbdocs-preview');
                const zoomWrapper = canvas?.querySelector(
                  ':scope > div:has(> .innerZoomElementWrapper)',
                );
                return {
                  tag: element.localName,
                  canvasOverflow: canvas ? getComputedStyle(canvas).overflow : '',
                  previewOverflow: preview ? getComputedStyle(preview).overflow : '',
                  zoomTransform: zoomWrapper ? getComputedStyle(zoomWrapper).transform : '',
                };
              });
            const visibleErrors = [
              ...document.querySelectorAll('.sb-errordisplay, [data-testid="storyError"]'),
            ]
              .filter((element) => {
                const style = getComputedStyle(element);
                const rect = element.getBoundingClientRect();
                return style.display !== 'none' && style.visibility !== 'hidden' && rect.height > 0;
              })
              .map((element) => element.textContent?.trim().replace(/\s+/g, ' ').slice(0, 300) ?? '');
            const primaryCanvas = document.querySelector('.docs-story');

            return {
              documentClientWidth: document.documentElement.clientWidth,
              documentScrollWidth: document.documentElement.scrollWidth,
              apiTables,
              openFrames,
              visibleErrors,
              primaryCanvasOwnsTag: Boolean(primaryCanvas?.querySelector(ownedTag)),
              direction: getComputedStyle(document.documentElement).direction,
              directionDataset: document.documentElement.dataset.lyraDirection,
            };
          }, expectedTag);

          // A story that renders late writes the direction of its own globals back to the page.
          let layout;
          for (let attempt = 0; attempt < 3; attempt++) {
            await setDirection();
            layout = await measureLayout();
            if (layout.direction === matrix.direction && layout.directionDataset === matrix.direction) break;
          }

          const pageFailures = [];
          if (layout.direction !== matrix.direction || layout.directionDataset !== matrix.direction) {
            pageFailures.push(
              `direction did not settle to ${matrix.direction}: ${JSON.stringify({
                direction: layout.direction,
                dataset: layout.directionDataset,
              })}`,
            );
          }
          if (layout.documentScrollWidth > layout.documentClientWidth + 1) {
            pageFailures.push(
              `document width ${layout.documentScrollWidth}px exceeds ${layout.documentClientWidth}px`,
            );
          }
          for (const table of layout.apiTables) {
            if (
              table.tableWidth > table.scrollerClientWidth + 1 &&
              (!['auto', 'scroll'].includes(table.scrollerOverflowX) ||
                table.scrollerScrollWidth <= table.scrollerClientWidth)
            ) {
              pageFailures.push(`wide API table is not locally scrollable: ${JSON.stringify(table)}`);
            }
          }
          for (const frame of layout.openFrames) {
            if (
              frame.canvasOverflow !== 'visible' ||
              frame.previewOverflow !== 'visible' ||
              frame.zoomTransform !== 'none'
            ) {
              pageFailures.push(`open ${frame.tag} is trapped by its Docs frame: ${JSON.stringify(frame)}`);
            }
          }
          pageFailures.push(...layout.visibleErrors.map((error) => `Storybook error display: ${error}`));
          if (!layout.primaryCanvasOwnsTag) {
            pageFailures.push(`primary canvas did not render ${expectedTag}`);
          }
          if (pageFailures.length) {
            failures.push(`${entry.id} [${matrix.name}]: ${pageFailures.join('; ')}`);
          }
        }
      } catch (error) {
        failures.push(`${entry.id}: ${error instanceof Error ? error.message : error}`);
      } finally {
        // A failed runtime import can leave only the loading skeleton. Preserve its network or
        // console cause even when readiness fails before the layout checks can start.
        const diagnosticFailures = findUnexpectedDiagnostics({ id: entry.id, diagnostics });
        if (diagnosticFailures.length) {
          failures.push(
            `${entry.id} [diagnostics]: ${diagnosticFailures
              .map((diagnostic) => `${diagnostic.kind}: ${JSON.stringify(diagnostic.value)}`)
              .join('; ')}`,
          );
        }
        auditPage.off('pageerror', onPageError);
        auditPage.off('console', onConsole);
        auditPage.off('requestfailed', onRequestFailed);
        auditPage.off('response', onResponse);
        await auditPage.close().catch(() => {});
      }
    }
  }

  await Promise.all(Array.from({ length: docsAuditConcurrency }, () => worker()));
  if (failures.length) {
    throw new Error(
      `Docs layout audit failed with ${failures.length} issue(s) across ${work.length * 3} page/viewport checks:\n${failures.join('\n')}`,
    );
  }

  return { pages: entries.length, checks: work.length * 3 };
}
