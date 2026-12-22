import { describe, it, expect, beforeEach } from 'vitest';
import { state } from '../code/core/state.js';
import {
  isOrgAuthActive,
  isTabOrgAuthExpired,
  isTabContentBlockedByAuth,
  isHiddenSourceContent,
  isTabEditorReadOnly,
  bundleHasHiddenSource,
  HIDDEN_SOURCE_MARKER,
  tabNeedsRemoteReload,
  setTabPendingRemoteLoad,
  markTabsPendingForRecoveredOrgs,
  syncTabsPendingAfterAuthRefresh
} from '../code/lib/codeEditorOrgAuth.js';

describe('codeEditorOrgAuth', () => {
  beforeEach(() => {
    state.authStatuses = {};
  });

  it('detecta org activa y expirada', () => {
    state.authStatuses = { org1: 'active', org2: 'expired' };
    expect(isOrgAuthActive('org1')).toBe(true);
    expect(isOrgAuthActive('org2')).toBe(false);
    expect(isOrgAuthActive(null)).toBe(false);
  });

  it('marca pestaña como expirada sin sesión activa', () => {
    state.authStatuses = { org1: 'expired' };
    const tab = { sourceOrgId: 'org1' };
    expect(isTabOrgAuthExpired(tab)).toBe(true);
  });

  it('tabNeedsRemoteReload cuando hay carga remota pendiente', () => {
    state.authStatuses = { org1: 'expired' };
    const tab = { sourceOrgId: 'org1', pendingRemoteLoad: true };
    expect(tabNeedsRemoteReload(tab)).toBe(true);
    setTabPendingRemoteLoad(tab, false);
    expect(tabNeedsRemoteReload(tab)).toBe(false);
  });

  it('markTabsPendingForRecoveredOrgs marca pestañas de orgs que pasan a activas', () => {
    const tab1 = { sourceOrgId: 'org1', pendingRemoteLoad: false };
    const tab2 = { sourceOrgId: 'org2', pendingRemoteLoad: false };
    markTabsPendingForRecoveredOrgs(
      { org1: 'expired', org2: 'active' },
      { org1: 'active', org2: 'active' },
      [tab1, tab2]
    );
    expect(tab1.pendingRemoteLoad).toBe(true);
    expect(tab2.pendingRemoteLoad).toBe(false);
  });

  it('syncTabsPendingAfterAuthRefresh marca pestañas sin sesión activa', () => {
    state.authStatuses = { org1: 'expired', org2: 'active' };
    const tab1 = { sourceOrgId: 'org1', pendingRemoteLoad: false };
    const tab2 = { sourceOrgId: 'org2', pendingRemoteLoad: false };
    syncTabsPendingAfterAuthRefresh([tab1, tab2]);
    expect(tab1.pendingRemoteLoad).toBe(true);
    expect(tab2.pendingRemoteLoad).toBe(false);
  });

  it('isTabContentBlockedByAuth permite contenido guardado localmente sin sesión org', () => {
    state.authStatuses = { org1: 'expired' };
    const offline = { sourceOrgId: 'org1', localSavedAt: '2026-01-01T00:00:00.000Z' };
    const blocked = { sourceOrgId: 'org1' };
    expect(isTabOrgAuthExpired(offline)).toBe(true);
    expect(isTabContentBlockedByAuth(offline)).toBe(false);
    expect(isTabContentBlockedByAuth(blocked)).toBe(true);
  });

  it('syncTabsPendingAfterAuthRefresh no marca pending si hay guardado local SFOC', () => {
    state.authStatuses = { org1: 'expired' };
    const tab = { sourceOrgId: 'org1', localSavedAt: '2026-01-01T00:00:00.000Z', pendingRemoteLoad: false };
    syncTabsPendingAfterAuthRefresh([tab]);
    expect(tab.pendingRemoteLoad).toBe(false);
  });
});

describe('código oculto por Salesforce (paquetes gestionados)', () => {
  beforeEach(() => {
    state.authStatuses = { org1: 'active' };
  });

  it('reconoce el marcador "(hidden)" y nada más', () => {
    expect(HIDDEN_SOURCE_MARKER).toBe('(hidden)');
    expect(isHiddenSourceContent('(hidden)')).toBe(true);
    // surrounding whitespace and line breaks do not change what it is
    expect(isHiddenSourceContent(`  (hidden)${String.fromCharCode(10)}`)).toBe(true);
    // real code that merely mentions the word must stay editable
    expect(isHiddenSourceContent('public class A { /* (hidden) */ }')).toBe(false);
    expect(isHiddenSourceContent('(hidden) extra')).toBe(false);
    expect(isHiddenSourceContent('(Hidden)')).toBe(false);
    expect(isHiddenSourceContent('')).toBe(false);
    expect(isHiddenSourceContent(null)).toBe(false);
    expect(isHiddenSourceContent(undefined)).toBe(false);
    expect(isHiddenSourceContent(42)).toBe(false);
  });

  it('una clase Apex con el cuerpo oculto abre el editor en solo lectura y una normal no', () => {
    expect(isTabEditorReadOnly({ sourceOrgId: 'org1', content: '(hidden)' })).toBe(true);
    expect(isTabEditorReadOnly({ sourceOrgId: 'org1', content: 'public class A {}' })).toBe(false);
    expect(isTabEditorReadOnly(null)).toBe(false);
  });

  it('sigue siendo solo lectura si la org perdió la sesión, como antes', () => {
    state.authStatuses = { org1: 'expired' };
    expect(isTabEditorReadOnly({ sourceOrgId: 'org1', content: 'public class A {}' })).toBe(true);
  });

  it('en un bundle LWC/Aura decide el archivo activo, no todo el bundle', () => {
    const tab = { sourceOrgId: 'org1', files: new Map([
      ['visible.js', { content: 'export default class A {}' }],
      ['hidden.html', { content: '(hidden)' }]
    ]) };
    expect(isTabEditorReadOnly(tab, 'bundle', 'hidden.html')).toBe(true);
    expect(isTabEditorReadOnly(tab, 'bundle', 'visible.js')).toBe(false);
    expect(isTabEditorReadOnly(tab, 'bundle', 'does-not-exist.js')).toBe(false);
  });

  it('un bundle como lista de archivos (formato guardado) se trata igual que el Map', () => {
    const tab = { sourceOrgId: 'org1', files: [{ fileName: 'a.js', content: '(hidden)' }, { fileName: 'b.js', content: 'x' }] };
    expect(isTabEditorReadOnly(tab, 'bundle', 'a.js')).toBe(true);
    expect(isTabEditorReadOnly(tab, 'bundle', 'b.js')).toBe(false);
  });

  it('un bundle con algún archivo oculto no se puede validar ni desplegar; uno completo sí', () => {
    expect(bundleHasHiddenSource(new Map([['a.js', { content: 'x' }], ['b.html', { content: '(hidden)' }]]))).toBe(true);
    expect(bundleHasHiddenSource([{ content: '(hidden)' }])).toBe(true);
    expect(bundleHasHiddenSource(new Map([['a.js', { content: 'x' }], ['b.html', { content: '<template/>' }]]))).toBe(false);
    expect(bundleHasHiddenSource(new Map())).toBe(false);
    expect(bundleHasHiddenSource(null)).toBe(false);
    expect(bundleHasHiddenSource(undefined)).toBe(false);
  });
});
