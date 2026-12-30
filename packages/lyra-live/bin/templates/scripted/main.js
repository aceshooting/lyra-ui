import '@aceshooting/lyra-ui/theme.css';
import { step, tree } from './demo.js';

// The element and catalog load after the first paint, so the page shell appears right away.
async function start() {
  const [{ liveDashboardCatalog }, { scriptedTransport }] = await Promise.all([
    import('@aceshooting/lyra-gen/catalog.js'),
    import('@aceshooting/lyra-live/scripted-transport.js'),
    import('@aceshooting/lyra-live/live-chat.js'),
  ]);
  const chat = document.querySelector('lr-live-chat');
  chat.catalog = liveDashboardCatalog;
  chat.transport = scriptedTransport({ tree, catalog: liveDashboardCatalog, step });
}

requestAnimationFrame(() => setTimeout(() => void start(), 0));
