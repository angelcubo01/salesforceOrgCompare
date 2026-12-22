import { describe, expect, it } from 'vitest';
import {
  emptyHomeDashboardState, normalizeHomeDashboardState, isChecklistVisible, markChecklistStepDone,
  resolveChecklistSteps, pickHomeTip,
  markToolOpened, resolveChecklistEligibility, HOME_TIPS, HOME_CHECKLIST_STEP_IDS
} from '../shared/homeDashboard.js';
import { buildHomeTrustSummaries, summarizeTrustRow, worstHealth, buildHeroStatus } from '../shared/homeTrustSummary.js';

const NOW = Date.parse('2026-12-22T12:00:00Z');

describe('homeTrustSummary (solo orgs conectadas)', () => {
  const active = {
    orgId: '00D1', auth: 'active', saved: { displayName: 'Prod', isSandbox: false, apiVersion: '63.0' },
    sf: { name: 'Prod', isSandbox: false }, liveApiVersion: '65.0', instanceKey: 'NA1',
    trust: { status: 'OK', Maintenances: [] }, activeIncidentCount: 0
  };

  it('usa el nombre guardado por el usuario y deja la empresa de Salesforce aparte', () => {
    const prod = { ...active, orgId: 'p', saved: { id: 'p', label: 'Producción', isSandbox: false }, sf: { name: 'SILK Aplicaciones S.L.U' } };
    const sbx = { ...active, orgId: 's', saved: { id: 's', label: 'Sandbox QA', isSandbox: true }, sf: { name: 'SILK Aplicaciones S.L.U' } };
    const [a, b] = buildHomeTrustSummaries([prod, sbx], NOW);
    expect(a.name).toBe('Producción');
    expect(b.name).toBe('Sandbox QA');
    expect(a.companyName).toBe('SILK Aplicaciones S.L.U');
    expect(b.companyName).toBe('SILK Aplicaciones S.L.U');
  });

  it('respeta alias y grupo definidos por el usuario', () => {
    const row = { ...active, orgId: 'p', saved: { id: 'p', label: 'Prod' }, sf: { name: 'Acme' } };
    const [item] = buildHomeTrustSummaries([row], NOW, { aliases: { p: 'Mi producción' }, groups: { p: 'Cliente A' } });
    expect(item.name).toBe('[Cliente A] · Mi producción');
  });

  it('no repite la empresa cuando coincide con el nombre guardado', () => {
    const row = { ...active, saved: { id: 'org-live', label: 'Acme' }, sf: { name: 'Acme' } };
    expect(summarizeTrustRow(row, NOW).companyName).toBe('');
  });

  it('ignora orgs con sesión caducada aunque tengan datos de Trust en caché', () => {
    const expired = { ...active, orgId: '00D2', auth: 'expired' };
    const list = buildHomeTrustSummaries([active, expired], NOW);
    expect(list.map((item) => item.orgId)).toEqual(['00D1']);
  });

  it('no incluye filas sin sesión ni con auth desconocido', () => {
    expect(summarizeTrustRow({ ...active, auth: undefined }, NOW)).toBeNull();
    expect(summarizeTrustRow(null, NOW)).toBeNull();
  });

  it('prioriza la versión de API en vivo sobre la guardada', () => {
    expect(summarizeTrustRow(active, NOW).apiVersion).toBe('65.0');
    expect(summarizeTrustRow({ ...active, liveApiVersion: null }, NOW).apiVersion).toBe('63.0');
  });

  it('calcula la próxima actualización a partir de mantenimientos futuros', () => {
    const row = {
      ...active,
      trust: {
        status: 'MAINTENANCE_NONCORE',
        Maintenances: [
          { id: 'm2', name: 'Later', status: 'SCHEDULED', plannedStartTime: '2026-12-30T00:00:00Z', plannedEndTime: '2026-12-30T04:00:00Z' },
          { id: 'm1', name: 'Soon', status: 'SCHEDULED', plannedStartTime: '2026-12-23T00:00:00Z', plannedEndTime: '2026-12-23T02:00:00Z' }
        ]
      }
    };
    const summary = summarizeTrustRow(row, NOW);
    expect(summary.nextMaintenanceName).toBe('Soon');
    expect(summary.nextMaintenanceStart).toBe('2026-12-23T00:00:00Z');
    expect(summary.healthLevel).toBe('maintenance');
  });

  it('el peor estado gana en el resumen global', () => {
    const minor = { ...active, orgId: 'b', trust: { status: 'MINOR_INCIDENT_NONCORE' } };
    const list = buildHomeTrustSummaries([active, minor], NOW);
    expect(worstHealth(list)).toBe('minor');
    expect(worstHealth([])).toBe('empty');
  });
});

describe('checklist de primeros pasos', () => {
  it('solo aplica a usuarios nuevos, decidido una única vez', () => {
    const fresh = resolveChecklistEligibility(emptyHomeDashboardState(), 0);
    expect(isChecklistVisible(fresh)).toBe(true);
    const existing = resolveChecklistEligibility(emptyHomeDashboardState(), 3);
    expect(isChecklistVisible(existing)).toBe(false);
    // Conectar una org después no cambia la decisión ya tomada.
    expect(resolveChecklistEligibility(fresh, 2).checklist.eligible).toBe(true);
    expect(resolveChecklistEligibility(existing, 0).checklist.eligible).toBe(false);
  });

  it('no es visible hasta decidir la elegibilidad', () => {
    expect(isChecklistVisible(emptyHomeDashboardState())).toBe(false);
  });

  it('es visible mientras falte algún paso y se oculta al completarlos todos', () => {
    let state = resolveChecklistEligibility(emptyHomeDashboardState(), 0);
    expect(isChecklistVisible(state)).toBe(true);
    for (const id of HOME_CHECKLIST_STEP_IDS) state = markChecklistStepDone(state, id);
    expect(isChecklistVisible(state)).toBe(false);
  });

  it('se oculta si el usuario la descarta', () => {
    const state = { ...emptyHomeDashboardState(), checklist: { eligible: true, dismissed: true, completed: {} } };
    expect(isChecklistVisible(state)).toBe(false);
  });

  it('reutiliza señales existentes (orgs guardadas, comparaciones, uso de Ctrl+K)', () => {
    const state = emptyHomeDashboardState();
    expect(resolveChecklistSteps({ hasSavedOrgs: true, comparisonsRun: false, commandPaletteUsed: true }, state))
      .toEqual({ connectOrg: true, firstComparison: false, commandPalette: true });
  });

  it('ignora pasos desconocidos y no pierde los ya completados', () => {
    let state = markChecklistStepDone(emptyHomeDashboardState(), 'connectOrg');
    state = markChecklistStepDone(state, 'nope');
    expect(state.checklist.completed).toEqual({ connectOrg: true });
  });
});

describe('consejos "Sabías que…"', () => {
  it('prioriza herramientas que el usuario nunca abrió', () => {
    const { tip } = pickHomeTip({ tipsShown: [], toolsOpened: ['DependencyExplorer'], logiAvailable: false });
    expect(tip.tool).not.toBe('DependencyExplorer');
  });

  it('no muestra Logi si no está disponible', () => {
    for (let i = 0; i < HOME_TIPS.length + 2; i++) {
      const { tip, tipsShown } = pickHomeTip({ tipsShown: [], toolsOpened: [], logiAvailable: false });
      expect(tip.requiresLogi).toBeFalsy();
      void tipsShown;
    }
  });

  it('no repite consejos hasta agotarlos y luego vuelve a empezar', () => {
    let shown = [];
    const seen = new Set();
    for (let i = 0; i < HOME_TIPS.length; i++) {
      const result = pickHomeTip({ tipsShown: shown, toolsOpened: [], logiAvailable: false });
      seen.add(result.tip.id);
      shown = result.tipsShown;
    }
    expect(seen.size).toBe(HOME_TIPS.filter((tip) => !tip.requiresLogi).length);
  });

  it('incluye Logi solo cuando está disponible', () => {
    const ids = new Set();
    let shown = [];
    for (let i = 0; i < HOME_TIPS.length; i++) {
      const result = pickHomeTip({ tipsShown: shown, toolsOpened: [], logiAvailable: true });
      ids.add(result.tip.id);
      shown = result.tipsShown;
    }
    expect(ids.has('tip.logi')).toBe(true);
  });
});

describe('normalización del estado de la home', () => {
  it('descarta valores inválidos sin romper', () => {
    const state = normalizeHomeDashboardState({
      checklist: { dismissed: 'yes', completed: { connectOrg: true, other: true } },
      tipsShown: ['tip.logi', 'basura', 42],
      toolsOpened: ['FieldHistory', 'NoExiste']
    });
    expect(state.checklist.dismissed).toBe(false);
    expect(state.checklist.completed).toEqual({ connectOrg: true });
    expect(state.tipsShown).toEqual(['tip.logi']);
    expect(state.toolsOpened).toEqual(['FieldHistory']);
  });

  it('marca herramientas abiertas sin duplicar', () => {
    let state = markToolOpened(emptyHomeDashboardState(), 'FieldHistory');
    state = markToolOpened(state, 'FieldHistory');
    expect(state.toolsOpened).toEqual(['FieldHistory']);
  });
});

describe('línea de estado de la tarjeta principal', () => {
  const base = { orgId: 'a', name: 'Prod', healthLevel: 'operational', activeIncidentCount: 0, maintenanceInProgress: false, nextMaintenanceStart: null };

  it('dice que todo está OK cuando no hay nada reseñable', () => {
    expect(buildHeroStatus([base, { ...base, orgId: 'b', name: 'UAT' }], NOW)).toMatchObject({ kind: 'ok', count: 2 });
  });

  it('no dice nada si no hay orgs conectadas', () => {
    expect(buildHeroStatus([], NOW).kind).toBe('empty');
  });

  it('una incidencia gana a todo lo demás y nombra las orgs afectadas', () => {
    const status = buildHeroStatus([
      { ...base, name: 'Prod', healthLevel: 'major' },
      { ...base, orgId: 'b', name: 'UAT', maintenanceInProgress: true }
    ], NOW);
    expect(status).toMatchObject({ kind: 'incident', level: 'major', count: 1, orgs: ['Prod'] });
  });

  it('avisa del mantenimiento en curso', () => {
    expect(buildHeroStatus([{ ...base, maintenanceInProgress: true }], NOW)).toMatchObject({ kind: 'maintenance', orgs: ['Prod'] });
  });

  it('avisa de una actualización en los próximos 7 días, no de las lejanas', () => {
    const soon = new Date(NOW + 2 * 86400000).toISOString();
    const far = new Date(NOW + 40 * 86400000).toISOString();
    expect(buildHeroStatus([{ ...base, nextMaintenanceStart: soon }], NOW)).toMatchObject({ kind: 'upcoming', when: soon });
    expect(buildHeroStatus([{ ...base, nextMaintenanceStart: far }], NOW).kind).toBe('ok');
  });
});

describe('textos de los consejos', () => {
  it('no repiten el atajo entre paréntesis: la plataforma lo adapta en t()', async () => {
    const { getTranslationDictionaries } = await import('../shared/i18n.js');
    const { es, en, fr } = getTranslationDictionaries();
    for (const dict of [es, en, fr]) {
      for (const [key, value] of Object.entries(dict)) {
        if (!key.startsWith('home.tip.')) continue;
        expect(value, key).not.toMatch(/\((⌘|Cmd|Mac)/);
        expect(value, key).not.toMatch(/en Mac\)|on Mac\)|sur Mac\)/);
      }
    }
  });

  it('el consejo ya no tiene fila de teclas ni contador', () => {
    expect(HOME_TIPS.every((tip) => typeof tip.shortcut === 'string' || tip.shortcut === null)).toBe(true);
  });
});
