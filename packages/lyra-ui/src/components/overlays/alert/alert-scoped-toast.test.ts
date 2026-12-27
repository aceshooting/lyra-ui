import { expect, waitUntil } from '@open-wc/testing';
import { createScopedRegistry, supportsScopedRegistries } from '../../../utilities/scoped-registry.js';
import { LyraToast } from '../toast/toast.class.js';
import { LyraAlert } from './alert.class.js';

// Nothing here registers an element for the page, so that a registration by toast() is seen.
describe('toast() of an alert in a scoped registry', () => {
  before(function () { if (!supportsScopedRegistries()) this.skip(); });

  function mountedAlert(scope: ReturnType<typeof createScopedRegistry>): LyraAlert {
    const alert = scope.createElement('lr-alert') as unknown as LyraAlert;
    alert.duration = Infinity;
    alert.textContent = 'Saved';
    document.body.append(alert);
    return alert;
  }
  const onPage = (): string[] => ['lr-alert', 'lr-toast', 'lr-toast-item'].filter((name) => customElements.get(name));

  it('uses one region of its own scope and registers nothing for the page', async () => {
    const definitions = { 'lr-alert': LyraAlert, 'lr-toast': LyraToast };
    const scope = createScopedRegistry(definitions);
    const other = createScopedRegistry(definitions);
    const alerts = [mountedAlert(scope), mountedAlert(scope), mountedAlert(other)];
    const done = alerts.map((alert) => alert.toast());
    try {
      await waitUntil(() => alerts.every((alert) => alert.open && alert.parentElement?.localName === 'lr-toast'), 'the alerts are toasts');
      const [first, second, third] = alerts.map((alert) => alert.parentElement!);
      expect(first instanceof scope.registry.get('lr-toast')!).to.equal(true);
      expect(first === second, 'one region for the scope').to.equal(true);
      expect(third instanceof other.registry.get('lr-toast')!, 'the other scope has its own').to.equal(true);
      expect(onPage()).to.deep.equal([]);
      await Promise.all(alerts.map((alert) => alert.hide()));
      await Promise.all(done);
      expect(alerts.some((alert) => alert.isConnected)).to.equal(false);
    } finally { document.querySelectorAll('lr-toast, lr-alert').forEach((element) => element.remove()); }
  });

  it('settles and reports once when the scope lacks the toast element, and works once it is added', async () => {
    const scope = createScopedRegistry({ 'lr-alert': LyraAlert });
    const errors: string[] = [];
    const report = console.error;
    console.error = (...args: unknown[]) => void errors.push(args.map(String).join(' '));
    try {
      const alerts = [mountedAlert(scope), mountedAlert(scope)];
      await Promise.all(alerts.map((alert) => alert.toast()));
      expect(alerts.some((alert) => alert.isConnected)).to.equal(false);
      expect(document.querySelectorAll('lr-toast').length).to.equal(0);
      expect(errors.length).to.equal(1);
      expect(errors[0]).to.include('<lr-alert> needs <lr-toast>');
      scope.define('lr-toast', LyraToast);
      const shown = alerts[0]!.toast();
      await waitUntil(() => alerts[0]!.open && alerts[0]!.parentElement?.localName === 'lr-toast', 'the alert is a toast');
      await alerts[0]!.hide();
      await shown;
      expect(onPage()).to.deep.equal([]);
    } finally {
      console.error = report;
      document.querySelectorAll('lr-toast, lr-alert').forEach((element) => element.remove());
    }
  });
});
