import { describe, expect, it, vi } from 'vitest';
import './setup.js';
import { LOGI_ACCESS_SETTINGS_KEY, getLogiAccessPreset, getLogiTurnAccess, isLogiAccessAllowed, loadLogiAccessSettings, normalizeLogiAccessSettings, saveLogiAccessPreset, saveLogiAccessSetting } from '../code/lib/logi/logiAccessSettings.js';
import { saveLogiRecordSamplePolicy } from '../code/lib/logi/logiAccessSettings.js';
import { readLogiRecordAccess, setLogiRecordGrant, validLogiRecordShares } from '../code/lib/logi/logiRecordAccess.js';
import { LOGI_USER_SETTINGS_KEY } from '../shared/logi/logiUserSettings.js';

describe('persistent Logi access', () => {
  it('requires explicit consent and isolates record samples by organization, surface, chat and provider', async () => {
    const scope = { sessionKey: 'chat-a', surfaceId: 'logi.query-explorer', orgIds: ['org-a', 'org-b'] };
    await saveLogiAccessPreset({ orgId: 'org-a', preset: 'confirm' });
    await saveLogiAccessPreset({ orgId: 'org-b', preset: 'edit' });
    expect(await readLogiRecordAccess(scope)).toMatchObject({ allowed: false, grant: null });
    await saveLogiRecordSamplePolicy('org-b', true);
    const access = await readLogiRecordAccess(scope);
    expect(access).toMatchObject({ allowed: true, grant: null });
    const grant = await setLogiRecordGrant(scope, access.key, true);
    expect((await readLogiRecordAccess({ ...scope, orgIds: ['org-b', 'org-a'] })).grant).toEqual(grant);
    for (const change of [{ orgIds: ['org-a'] }, { surfaceId: 'logi.record-compare' }, { sessionKey: 'chat-b' }]) {
      expect((await readLogiRecordAccess({ ...scope, ...change })).grant).toBeNull();
    }
    await chrome.storage.local.set({ [LOGI_USER_SETTINGS_KEY]: { logiMode: 'byok', logiByokOpenRouterKey: 'local-test-key' } });
    expect(await validLogiRecordShares(scope.sessionKey, [grant])).toBe(false);
    await chrome.storage.local.remove(LOGI_USER_SETTINGS_KEY);
    expect(await validLogiRecordShares(scope.sessionKey, [grant], 'free')).toBe(true);
    await saveLogiRecordSamplePolicy('org-b', false);
    await saveLogiRecordSamplePolicy('org-b', true);
    expect(await validLogiRecordShares(scope.sessionKey, [grant])).toBe(false);
  });
  it('reflects permission changes immediately and blocks execution in read-only orgs', async () => {
    await saveLogiAccessPreset({ orgId: 'org-a', preset: 'read' });
    expect(await getLogiTurnAccess({ surfaceId: 'logi.anonymous-apex', orgId: 'org-a', canApply: true })).toMatchObject({ edit: false, execute: false });
    await saveLogiAccessPreset({ orgId: 'org-a', preset: 'sandbox' });
    expect(await getLogiTurnAccess({ surfaceId: 'logi.anonymous-apex', orgId: 'org-a', canApply: true })).toMatchObject({ edit: true, execute: true });
    expect(await getLogiTurnAccess({ surfaceId: 'logi.apex-tests', orgId: 'org-b', canApply: false })).toMatchObject({ edit: false, execute: false });
    await chrome.storage.local.set({ sfocOrgReadOnlyById: { 'org-a': true } });
    expect(await getLogiTurnAccess({ surfaceId: 'logi.anonymous-apex', orgId: 'org-a', canApply: true })).toMatchObject({ edit: true, execute: false });
    expect(await getLogiTurnAccess({ surfaceId: 'logi.metadata-type-compare', orgId: 'org-a' })).toMatchObject({ compare: true });
    expect(await getLogiTurnAccess({ surfaceId: 'logi.apex-source-viewer', orgId: 'org-a' })).toMatchObject({ compare: true });
    expect(await getLogiTurnAccess({ surfaceId: 'logi.debug-log', orgId: 'org-a' })).toMatchObject({ operations: ['load_debug_logs'] });
    await chrome.storage.local.remove('sfocOrgReadOnlyById');
    await chrome.storage.local.remove(LOGI_ACCESS_SETTINGS_KEY);
  });
  it('preserves explicit editor/navigation behavior but disables org actions by default', async () => {
    expect(await isLogiAccessAllowed('edit')).toBe(true);
    expect(await isLogiAccessAllowed('navigate')).toBe(true);
    for (const field of ['compare', 'warning', 'red', 'autoWarning', 'autoRed']) expect(await isLogiAccessAllowed(field, 'org-a')).toBe(false);
  });
  it('stores separate risk permissions per organization and browser profile', async () => {
    expect(await saveLogiAccessSetting({ orgId: 'org-a', field: 'warning', value: true })).toBe(true);
    expect(await saveLogiAccessSetting({ orgId: 'org-a', field: 'autoWarning', value: true })).toBe(true);
    expect(await saveLogiAccessSetting({ orgId: 'org-a', field: 'red', value: true })).toBe(true);
    expect(await isLogiAccessAllowed('warning', 'org-a')).toBe(true);
    expect(await isLogiAccessAllowed('autoWarning', 'org-a')).toBe(true);
    expect(await isLogiAccessAllowed('red', 'org-a')).toBe(true);
    expect(await isLogiAccessAllowed('warning', 'org-b')).toBe(false);
    expect((await loadLogiAccessSettings()).settings.orgs['org-a'].red).toBe(true);
    expect(await saveLogiAccessSetting({ orgId: 'org-a', field: 'warning', value: false })).toBe(true);
    expect(await isLogiAccessAllowed('autoWarning', 'org-a')).toBe(false);
    await saveLogiAccessSetting({ orgId: 'org-a', field: 'warning', value: true });
    expect(await isLogiAccessAllowed('autoWarning', 'org-a')).toBe(false);
  });
  it('persists and enforces local editor and navigation restrictions', async () => {
    await saveLogiAccessSetting({ field: 'edit', value: false });
    await saveLogiAccessSetting({ field: 'navigate', value: false });
    expect(await isLogiAccessAllowed('edit')).toBe(false);
    expect(await isLogiAccessAllowed('navigate')).toBe(false);
    expect((await chrome.storage.local.get(LOGI_ACCESS_SETTINGS_KEY))[LOGI_ACCESS_SETTINGS_KEY].ui).toEqual({ edit: false, navigate: false });
  });
  it('does not lose concurrent changes to different permissions', async () => {
    await Promise.all([
      saveLogiAccessSetting({ field: 'edit', value: false }),
      saveLogiAccessSetting({ field: 'navigate', value: false }),
      saveLogiAccessSetting({ orgId: 'org-a', field: 'warning', value: true })
    ]);
    expect(await isLogiAccessAllowed('edit')).toBe(false);
    expect(await isLogiAccessAllowed('navigate')).toBe(false);
    expect(await isLogiAccessAllowed('warning', 'org-a')).toBe(true);
  });
  it('applies presets atomically and keeps execution permissions isolated by org', async () => {
    expect(await saveLogiAccessPreset({ orgId: 'org-a', preset: 'confirm' })).toBe(true);
    expect(await isLogiAccessAllowed('warning', 'org-a')).toBe(true);
    expect(await isLogiAccessAllowed('red', 'org-a')).toBe(true);
    expect(await isLogiAccessAllowed('autoWarning', 'org-a')).toBe(false);
    expect(await isLogiAccessAllowed('warning', 'org-b')).toBe(false);
    expect(getLogiAccessPreset((await loadLogiAccessSettings()).settings, 'org-a')).toBe('confirm');
    expect(await saveLogiAccessPreset({ orgId: 'org-a', preset: 'sandbox' })).toBe(true);
    expect(await isLogiAccessAllowed('autoRed', 'org-a')).toBe(true);
    await saveLogiAccessSetting({ orgId: 'org-a', field: 'red', value: false });
    expect(await isLogiAccessAllowed('autoRed', 'org-a')).toBe(false);
    expect(await isLogiAccessAllowed('autoWarning', 'org-a')).toBe(true);
    expect(getLogiAccessPreset((await loadLogiAccessSettings()).settings, 'org-a')).toBe('custom');
    await saveLogiAccessPreset({ orgId: 'org-b', preset: 'read' });
    expect(await isLogiAccessAllowed('warning', 'org-a')).toBe(true);
    expect(await isLogiAccessAllowed('edit')).toBe(false);
    expect(await isLogiAccessAllowed('navigate')).toBe(true);
    expect(getLogiAccessPreset((await loadLogiAccessSettings()).settings, 'org-b')).toBe('read');
  });
  it('requires an organization for action presets and preserves other orgs from Home', async () => {
    await saveLogiAccessPreset({ orgId: 'org-a', preset: 'confirm' });
    expect(await saveLogiAccessPreset({ preset: 'sandbox' })).toBe(false);
    expect(await saveLogiAccessPreset({ preset: 'confirm' })).toBe(false);
    expect(await saveLogiAccessPreset({ preset: 'invalid' })).toBe(false);
    expect(await saveLogiAccessPreset({ preset: 'read' })).toBe(true);
    expect(await isLogiAccessAllowed('warning', 'org-a')).toBe(true);
    expect(getLogiAccessPreset((await loadLogiAccessSettings()).settings, '')).toBe('read');
  });
  it('rejects invalid fields and invalid org IDs and does not treat malformed values as grants', async () => {
    expect(await saveLogiAccessSetting({ field: 'red', value: true })).toBe(false);
    expect(await saveLogiAccessSetting({ orgId: '../org', field: 'red', value: true })).toBe(false);
    expect(await saveLogiAccessSetting({ orgId: 'org-a', field: 'anything', value: true })).toBe(false);
    const normalized = normalizeLogiAccessSettings({ ui: { edit: 'yes' }, orgs: { 'org-a': { red: 'true', autoRed: true } } });
    expect(normalized.ui.edit).toBe(false);
    expect(normalized.orgs['org-a'].red).toBe(false);
    expect(normalized.orgs['org-a'].autoRed).toBe(false);
  });
  it('fails closed when settings cannot be read or written', async () => {
    const get = vi.spyOn(chrome.storage.local, 'get').mockRejectedValue(new Error('unavailable'));
    expect(await isLogiAccessAllowed('edit')).toBe(false);
    expect(await isLogiAccessAllowed('red', 'org-a')).toBe(false);
    expect(await saveLogiAccessSetting({ field: 'edit', value: true })).toBe(false);
    expect(await saveLogiAccessPreset({ orgId: 'org-a', preset: 'sandbox' })).toBe(false);
    get.mockRestore();
    const set = vi.spyOn(chrome.storage.local, 'set').mockRejectedValue(new Error('unavailable'));
    expect(await saveLogiAccessSetting({ field: 'edit', value: false })).toBe(false);
    expect(await saveLogiAccessPreset({ orgId: 'org-a', preset: 'sandbox' })).toBe(false);
    set.mockRestore();
  });
});
