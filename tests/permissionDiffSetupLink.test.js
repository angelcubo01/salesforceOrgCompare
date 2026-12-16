import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { bg, getSelectedArtifactType } = vi.hoisted(() => ({
  bg: vi.fn(),
  getSelectedArtifactType: vi.fn()
}));
vi.mock('../code/core/bridge.js', () => ({ bg }));
vi.mock('../code/ui/artifactTypeUi.js', () => ({ applyArtifactTypeUi: vi.fn(), getSelectedArtifactType }));
vi.mock('../code/ui/orgs.js', () => ({ updateOrgDropdownLayout: vi.fn() }));
vi.mock('../code/ui/toast.js', () => ({ showToast: vi.fn(), showToastWithSpinner: vi.fn(), dismissSpinnerToast: vi.fn() }));

let panel;
let state;
let input;
let toggle;
let query;
let navigationChanged;
let response;

function openSetupLink() {
  panel.setupPermissionDiffPanel(new URLSearchParams('nav=analysis&op=PermissionDiff&left=org-source&permissionDiffResource=Account.Name'));
  return panel.refreshPermissionDiffPanel();
}

beforeEach(async () => {
  vi.resetModules();
  vi.resetAllMocks();
  response = Promise.withResolvers();
  bg.mockImplementation(({ type }) => type === 'permissionsDiff:fetchByResource' ? response.promise : Promise.resolve({ ok: true }));
  getSelectedArtifactType.mockReturnValue('PermissionDiff');
  input = { value: '', addEventListener: vi.fn() };
  toggle = { checked: true, addEventListener: vi.fn() };
  query = { textContent: '', classList: { add: vi.fn(), remove: vi.fn() } };
  const elements = {
    permissionDiffResourceInput: input,
    permissionDiffCompareToggle: toggle,
    permissionDiffStatus: query
  };
  vi.stubGlobal('document', {
    body: { classList: { toggle: vi.fn() } },
    getElementById: (id) => elements[id] || null,
    querySelector: () => null,
    querySelectorAll: () => [],
    addEventListener: (type, listener) => {
      if (type === 'sfoc:navigationchange') navigationChanged = listener;
    }
  });
  ({ state } = await import('../code/core/state.js'));
  state.leftOrgId = 'org-source';
  state.rightOrgId = 'org-other';
  state.orgsList = [{ id: 'org-source' }, { id: 'org-other' }];
  state.permissionDiffCompareMode = true;
  panel = await import('../code/ui/permissionDiffPanel.js');
});

afterEach(() => vi.unstubAllGlobals());

describe('permission resource link from Salesforce Setup', () => {
  it('preloads the resource and starts one exact query in the source org', async () => {
    await openSetupLink();
    await panel.refreshPermissionDiffPanel();

    expect(input.value).toBe('Account.Name');
    expect(toggle.checked).toBe(false);
    expect(bg).toHaveBeenCalledExactlyOnceWith({
      type: 'permissionsDiff:fetchByResource',
      orgId: 'org-source',
      resourceType: 'field',
      resourceInput: 'Account.Name',
      containerFilter: 'all',
      exactResource: true
    });

    response.resolve({ ok: true, grants: [] });
    await vi.waitFor(() => expect(panel.getPermissionDiffLogiState()).toMatchObject({
      mode: 'resource', compare: false, resource: { name: 'Account.Name' }
    }));
    expect(bg).toHaveBeenLastCalledWith({
      type: 'usage:log',
      entry: expect.objectContaining({
        descriptor: expect.objectContaining({ name: '', objectApiName: '', fieldApiName: '' })
      })
    });
  });

  it('ignores a link when its org is unavailable', async () => {
    state.orgsList = [{ id: 'org-other' }];
    await openSetupLink();
    expect(input.value).toBe('');
    expect(bg).not.toHaveBeenCalled();
  });

  it.each(['org', 'workspace'])('discards the reply when the %s changed during loading', async (context) => {
    await openSetupLink();
    if (context === 'org') {
      state.leftOrgId = 'org-other';
      await panel.refreshPermissionDiffPanel();
    } else {
      getSelectedArtifactType.mockReturnValue('OrgLimits');
      navigationChanged();
      getSelectedArtifactType.mockReturnValue('PermissionDiff');
    }
    response.resolve({ ok: true, grants: [] });
    await response.promise;
    await Promise.resolve();
    expect(panel.getPermissionDiffLogiState()).toBeNull();
    expect(bg).toHaveBeenCalledOnce();
  });
});
