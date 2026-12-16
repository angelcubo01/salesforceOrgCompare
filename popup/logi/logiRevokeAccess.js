import { t } from '../../shared/i18n.js';
import { TELEMETRY_INSTALL_ID_KEY } from '../../shared/telemetryInstallId.js';
import { openSfocModal } from '../../code/ui/sfocModal.js';
import { REQUESTED_INSTALL_ID_KEY } from './logiAccessRequest.js';

const REVOKE_REQUEST_KEY = 'sfocLogiRevokeRequest';

export function mountLogiRevokeAccess() {
  const button = document.getElementById('settingsLogiRevokeAccess');
  const status = document.getElementById('settingsLogiRevokeStatus');
  const control = document.getElementById('settingsLogiRevokeControl');
  const general = document.getElementById('settingsLogiRevokeGeneral');
  const logi = control?.parentElement;
  if (!button || !status || !general || !logi) return;

  let sending = false;
  let pending = false;
  function render() {
    button.disabled = sending || pending;
    status.hidden = !pending;
  }

  async function refresh({ denied = false } = {}) {
    const stored = await chrome.storage.local.get([REVOKE_REQUEST_KEY, TELEMETRY_INSTALL_ID_KEY, REQUESTED_INSTALL_ID_KEY]).catch(() => null);
    if (!stored) return;
    const installId = stored[TELEMETRY_INSTALL_ID_KEY];
    const request = stored[REVOKE_REQUEST_KEY];
    const matches = Boolean(installId && request?.installId === installId);
    pending = matches && !denied && request.expiresAt > Date.now();
    if (denied && matches) {
      const keys = [REVOKE_REQUEST_KEY];
      if (stored[REQUESTED_INSTALL_ID_KEY] === installId) keys.push(REQUESTED_INSTALL_ID_KEY);
      await chrome.storage.local.remove(keys).catch(() => {});
    }
    render();
  }

  void refresh();
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes[REVOKE_REQUEST_KEY] || changes[TELEMETRY_INSTALL_ID_KEY])) void refresh();
  });
  document.addEventListener('sfoc:settings-logi-availability', (event) => {
    const { visible, canRequestAccess, canRevokeAccess } = event.detail;
    control.hidden = !(visible || canRevokeAccess);
    const parent = visible ? logi : general;
    if (control.parentElement !== parent) parent.append(control);
    void refresh({ denied: canRequestAccess === true });
  });

  button.addEventListener('click', () => {
    if (sending || pending) return;
    const label = t('settings.logi.revokeAccess');
    openSfocModal({
      id: 'settingsLogiRevokeDialog',
      title: label,
      description: t('settings.logi.revokePrompt'),
      confirmLabel: label,
      variant: 'destructive',
      onConfirm: async () => {
        if (sending || pending) return false;
        sending = true;
        render();
        try {
          const result = await chrome.runtime.sendMessage({ type: 'logi:requestRevokeAccess' });
          if (!result?.ok) throw new Error();
          pending = true;
          await chrome.storage.local.set({
            [REVOKE_REQUEST_KEY]: { installId: result.installId, expiresAt: result.expiresAt }
          }).catch(() => {});
          requestAnimationFrame(() => status.focus());
          return true;
        } catch {
          throw new Error(t('settings.logi.revokeFailed'));
        } finally {
          sending = false;
          render();
        }
      }
    });
  });
}
