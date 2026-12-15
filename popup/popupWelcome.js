import { t } from '../shared/i18n.js';
import { activateDialogFocus, deactivateDialogFocus } from '../shared/dialogFocus.js';
import {
  ONBOARDING_PREFS_KEY,
  normalizeOnboardingPrefs,
  shouldShowFirstInstallWelcome,
  markFirstInstallWelcomeDismissedInPrefs
} from '../shared/onboardingPrefs.js';

const loginUrl = 'https://login.salesforce.com/';
const sandboxLoginUrl = 'https://test.salesforce.com/';
let detectedOrg = null;
let savedOrg = null;
let busy = false;
let errorKey = '';

async function loadPrefs() {
  const result = await chrome.storage.local.get(ONBOARDING_PREFS_KEY).catch(() => ({}));
  return normalizeOnboardingPrefs(result[ONBOARDING_PREFS_KEY]);
}

async function markWelcomeDismissed() {
  const prefs = markFirstInstallWelcomeDismissedInPrefs(await loadPrefs());
  await chrome.storage.local.set({ [ONBOARDING_PREFS_KEY]: prefs }).catch(() => {});
}

export function updatePopupWelcomeOrg(org) {
  detectedOrg = org;
  refreshPopupWelcomeContent();
}

export function refreshPopupWelcomeContent() {
  const modal = document.getElementById('popupWelcomeModal');
  if (modal.classList.contains('hidden')) return;

  const state = savedOrg ? 'saved' : detectedOrg ? 'save' : 'login';
  const org = savedOrg || detectedOrg;
  const name = org?.displayName || org?.label || '';
  const key = 'popup.welcome.' + state;
  modal.dataset.welcomeState = state;
  for (const step of modal.querySelectorAll('[data-welcome-step]')) {
    if (step.dataset.welcomeStep === state) step.setAttribute('aria-current', 'step');
    else step.removeAttribute('aria-current');
  }

  document.getElementById('popupWelcomeStatusTitle').textContent = t(key + '.title');
  document.getElementById('popupWelcomeStatusText').textContent = t(key + '.text', { name });
  document.getElementById('popupWelcomePrimaryLabel').textContent = t(
    busy && state === 'save' ? 'popup.welcome.saving' : key + '.action'
  );

  const secondary = document.getElementById('popupWelcomeSecondaryBtn');
  const error = document.getElementById('popupWelcomeError');
  secondary.classList.toggle('hidden', state === 'saved');
  secondary.textContent = t(state === 'login' ? 'popup.welcome.sandbox' : 'popup.welcome.later');
  error.textContent = errorKey ? t(errorKey) : '';
  error.classList.toggle('hidden', !errorKey);

  for (const button of [secondary, document.getElementById('popupWelcomePrimaryBtn')]) {
    if (busy) button.setAttribute('aria-disabled', 'true');
    else button.removeAttribute('aria-disabled');
  }
}

export async function maybeShowPopupWelcome(savedOrgCount) {
  const prefs = await loadPrefs();
  if (!shouldShowFirstInstallWelcome(prefs, savedOrgCount)) {
    if (savedOrgCount > 0 && !prefs.firstInstallWelcomeDismissed) await markWelcomeDismissed();
    return;
  }

  const modal = document.getElementById('popupWelcomeModal');
  document.body.classList.add('popup-welcome-active');
  modal.classList.remove('hidden');
  modal.setAttribute('aria-hidden', 'false');
  refreshPopupWelcomeContent();
  activateDialogFocus(modal, { initialFocus: document.getElementById('popupWelcomeTitle') });
}

export function setupPopupWelcome({ saveOrg, refreshOrgs }) {
  const modal = document.getElementById('popupWelcomeModal');
  const primary = document.getElementById('popupWelcomePrimaryBtn');
  const secondary = document.getElementById('popupWelcomeSecondaryBtn');

  const dismiss = async () => {
    if (busy || modal.classList.contains('hidden')) return;
    busy = true;
    await markWelcomeDismissed();
    modal.classList.add('hidden');
    modal.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('popup-welcome-active');
    deactivateDialogFocus(modal, { restore: false });
    const open = document.getElementById('openCodeBtn');
    (open.disabled ? document.getElementById('openPopupHelpBtn') : open).focus();
    busy = false;
  };

  const runAction = async (action, failureKey) => {
    if (busy) return;
    busy = true;
    errorKey = '';
    refreshPopupWelcomeContent();
    try {
      await action();
    } catch {
      errorKey = failureKey;
    } finally {
      busy = false;
      refreshPopupWelcomeContent();
    }
  };

  primary.addEventListener('click', () => {
    if (savedOrg) {
      void dismiss();
    } else if (detectedOrg) {
      const org = detectedOrg;
      void runAction(async () => {
        const result = await saveOrg(org);
        if (!result?.ok) throw new Error('Failed to save detected org');
        savedOrg = org;
        void refreshOrgs().catch(() => {});
      }, 'popup.welcome.saveError');
    } else {
      void runAction(() => chrome.tabs.create({ url: loginUrl }), 'popup.welcome.openError');
    }
  });

  secondary.addEventListener('click', () => {
    if (!detectedOrg && !savedOrg) {
      void runAction(() => chrome.tabs.create({ url: sandboxLoginUrl }), 'popup.welcome.openError');
    } else {
      void dismiss();
    }
  });

  document.getElementById('popupWelcomeCloseBtn').addEventListener('click', () => void dismiss());
  modal.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    void dismiss();
  });
}
