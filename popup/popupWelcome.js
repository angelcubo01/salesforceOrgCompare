import { activateDialogFocus, deactivateDialogFocus } from '../shared/dialogFocus.js';
import {
  ONBOARDING_PREFS_KEY,
  normalizeOnboardingPrefs,
  shouldShowFirstInstallWelcome,
  markFirstInstallWelcomeDismissedInPrefs
} from '../shared/onboardingPrefs.js';
import { getCurrentLang } from '../shared/i18n.js';
import { saveExtensionSettings, defaultMonacoThemeForUiTheme } from '../shared/extensionSettings.js';

async function loadPrefs() {
  const result = await chrome.storage.local.get(ONBOARDING_PREFS_KEY).catch(() => ({}));
  return normalizeOnboardingPrefs(result[ONBOARDING_PREFS_KEY]);
}

async function markWelcomeDismissed() {
  const prefs = markFirstInstallWelcomeDismissedInPrefs(await loadPrefs());
  await chrome.storage.local.set({ [ONBOARDING_PREFS_KEY]: prefs }).catch(() => {});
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
  activateDialogFocus(modal, { initialFocus: document.getElementById('popupWelcomeTitle') });
}

export function setupPopupWelcome({ selectLanguage }) {
  const modal = document.getElementById('popupWelcomeModal');
  let busy = false;
  let selectedTheme = document.documentElement.dataset.uiTheme === 'light' ? 'light' : 'dark';
  let themeChanged = false;
  const setSelected = (selector, value, attribute) => {
    for (const button of modal.querySelectorAll(selector)) {
      button.setAttribute('aria-pressed', String(button.dataset[attribute] === value));
    }
  };
  setSelected('[data-language]', getCurrentLang(), 'language');
  setSelected('[data-theme]', selectedTheme, 'theme');

  const dismiss = async () => {
    if (busy || modal.classList.contains('hidden')) return;
    busy = true;
    if (themeChanged) {
      await saveExtensionSettings({ uiTheme: selectedTheme, monacoTheme: defaultMonacoThemeForUiTheme(selectedTheme) });
    }
    await markWelcomeDismissed();
    modal.classList.add('hidden');
    modal.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('popup-welcome-active');
    deactivateDialogFocus(modal, { restore: false });
    const open = document.getElementById('openCodeBtn');
    (open.disabled ? document.getElementById('openPopupHelpBtn') : open).focus();
    busy = false;
  };

  for (const button of modal.querySelectorAll('[data-language]')) {
    button.addEventListener('click', () => {
      if (busy) return;
      setSelected('[data-language]', button.dataset.language, 'language');
      void selectLanguage(button.dataset.language).catch(() => {});
    });
  }
  for (const button of modal.querySelectorAll('[data-theme]')) {
    button.addEventListener('click', () => {
      if (busy) return;
      selectedTheme = button.dataset.theme;
      themeChanged = true;
      document.documentElement.dataset.uiTheme = selectedTheme;
      setSelected('[data-theme]', selectedTheme, 'theme');
    });
  }
  document.getElementById('popupWelcomeContinue').addEventListener('click', () => void dismiss());
  modal.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    void dismiss();
  });
}
