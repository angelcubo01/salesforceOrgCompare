import { t } from '../../shared/i18n.js';
import { LOGI_PROXY_BOOTSTRAP_URL } from '../../shared/logi/apexLogAiAdvisorConfig.js';
import { getOrCreateTelemetryInstallId, TELEMETRY_INSTALL_ID_KEY } from '../../shared/telemetryInstallId.js';
import { openSfocModal } from '../../code/ui/sfocModal.js';
import { createIcon, ensureWorkbenchIconSprite, LOGI_ICON } from '../../code/workbench/iconRegistry.js';

const ACCESS_REQUEST_URL = new URL('/v1/access-request', LOGI_PROXY_BOOTSTRAP_URL).href;
export const REQUESTED_INSTALL_ID_KEY = 'sfocLogiAccessRequestedInstallId';

export function mountLogiAccessRequest() {
  const card = document.getElementById('settingsLogiAccessRequest');
  if (!card) return;
  const button = document.getElementById('settingsLogiAccessOpen');
  const status = document.getElementById('settingsLogiAccessStatus');
  card.querySelector('.settings-logi-access-icon').append(createIcon(LOGI_ICON));
  void ensureWorkbenchIconSprite();

  let sending = false;
  let requested = false;
  let acceptedInstallId = '';
  function renderStatus() {
    button.disabled = sending || requested;
    button.dataset.i18n = requested ? 'settings.logiAccess.sent' : 'settings.logiAccess.open';
    button.textContent = t(button.dataset.i18n);
    status.hidden = !requested;
  }

  async function refreshStatus() {
    const stored = await chrome.storage.local.get([REQUESTED_INSTALL_ID_KEY, TELEMETRY_INSTALL_ID_KEY]).catch(() => null);
    if (!stored) return;
    const installId = stored[TELEMETRY_INSTALL_ID_KEY];
    requested = Boolean(installId && (stored[REQUESTED_INSTALL_ID_KEY] === installId || acceptedInstallId === installId));
    renderStatus();
  }

  void refreshStatus();
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes[REQUESTED_INSTALL_ID_KEY]?.oldValue && !changes[REQUESTED_INSTALL_ID_KEY].newValue) acceptedInstallId = '';
    if (changes[REQUESTED_INSTALL_ID_KEY] || changes[TELEMETRY_INSTALL_ID_KEY]) void refreshStatus();
  });
  document.addEventListener('sfoc:settings-logi-availability', (event) => {
    card.hidden = event.detail?.canRequestAccess !== true;
  });

  button.addEventListener('click', () => {
    if (sending || requested || card.hidden) return;
    const form = document.createElement('form');
    form.id = 'settingsLogiAccessForm';
    form.className = 'settings-logi-access-form ph-no-capture';
    const description = document.createElement('p');
    description.textContent = t('settings.logiAccess.contact');
    form.append(description);

    function addField(key, type, maxLength) {
      const field = document.createElement('div');
      const label = document.createElement('label');
      label.className = 'settings-label';
      label.htmlFor = `settingsLogiAccess-${key}`;
      label.textContent = t(`settings.logiAccess.${key}`);
      const input = document.createElement('input');
      input.id = label.htmlFor;
      input.name = key;
      input.type = type;
      input.className = 'settings-text settings-text--wide';
      input.autocomplete = key;
      input.maxLength = maxLength;
      input.required = true;
      field.append(label, input);
      form.append(field);
      return input;
    }

    const nameField = addField('name', 'text', 120);
    const emailField = addField('email', 'email', 254);
    form.addEventListener('submit', (event) => event.preventDefault());

    const { confirmButton } = openSfocModal({
      id: 'settingsLogiAccessDialog',
      title: t('settings.logiAccess.title'),
      variant: 'form',
      icon: LOGI_ICON,
      body: form,
      initialFocus: nameField,
      confirmLabel: t('settings.logiAccess.send'),
      onConfirm: async () => {
        if (sending) return false;
        if (requested || card.hidden) return true;
        const name = nameField.value.trim();
        const email = emailField.value.trim();
        nameField.value = name;
        if (!form.reportValidity()) return false;

        sending = true;
        renderStatus();
        confirmButton.textContent = t('settings.logiAccess.sending');
        try {
          const installId = await getOrCreateTelemetryInstallId();
          const response = await fetch(ACCESS_REQUEST_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ name, email, installId }),
            credentials: 'omit',
            redirect: 'error',
            signal: AbortSignal.timeout(15_000)
          });
          if (!response.ok) throw new Error();
          acceptedInstallId = installId;
          requested = true;
          await chrome.storage.local.set({ [REQUESTED_INSTALL_ID_KEY]: installId }).catch(() => {});
          if (!form.isConnected) return false;
          requestAnimationFrame(() => status.focus());
          return true;
        } catch {
          throw new Error(t('settings.logiAccess.error'));
        } finally {
          sending = false;
          renderStatus();
          confirmButton.textContent = t('settings.logiAccess.send');
        }
      }
    });
    confirmButton.setAttribute('form', form.id);
    confirmButton.type = 'submit';
  });
}
