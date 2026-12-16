import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  buildUninstallFeedbackUrl,
  resolveUninstallFeedbackLang,
  configureUninstallFeedbackUrl
} from '../background/extensionLifecycleTelemetry.js';

const ID = 'a1b2c3d4-e5f6-4789-a012-3456789abcde';

describe('buildUninstallFeedbackUrl', () => {
  it('incluye id, versión e idioma de la app', () => {
    const url = new URL(buildUninstallFeedbackUrl({ installId: ID, version: '4.5.0', lang: 'es' }));
    expect(url.origin + url.pathname).toBe('https://salesforceorgcompare.com/uninstall-feedback.html');
    expect(url.searchParams.get('sfoc')).toBe('uninstall');
    expect(url.searchParams.get('id')).toBe(ID);
    expect(url.searchParams.get('v')).toBe('4.5.0');
    expect(url.searchParams.get('lang')).toBe('es');
  });

  it('cualquier idioma que no sea es cae en en', () => {
    const url = new URL(buildUninstallFeedbackUrl({ installId: ID, lang: 'fr' }));
    expect(url.searchParams.get('lang')).toBe('en');
  });
});

describe('idioma de la URL de desinstalación', () => {
  beforeEach(() => {
    vi.stubGlobal('chrome', {
      storage: { local: { get: vi.fn(async () => ({})), set: vi.fn(async () => {}) } },
      runtime: { getManifest: () => ({ version: '4.5.0' }), setUninstallURL: vi.fn(async () => {}) }
    });
  });

  it('usa el idioma guardado por la app (soc_language)', async () => {
    chrome.storage.local.get.mockResolvedValue({ soc_language: 'es' });
    expect(await resolveUninstallFeedbackLang()).toBe('es');
  });

  it('sin preferencia o con un valor inválido usa inglés, igual que la app', async () => {
    expect(await resolveUninstallFeedbackLang()).toBe('en');
    chrome.storage.local.get.mockResolvedValue({ soc_language: 'xx' });
    expect(await resolveUninstallFeedbackLang()).toBe('en');
  });

  it('registra la URL con el idioma elegido', async () => {
    chrome.storage.local.get.mockResolvedValue({ soc_language: 'es' });
    await configureUninstallFeedbackUrl(ID);
    const href = chrome.runtime.setUninstallURL.mock.calls[0][0];
    expect(new URL(href).searchParams.get('lang')).toBe('es');
    expect(new URL(href).searchParams.get('id')).toBe(ID);
  });
});
