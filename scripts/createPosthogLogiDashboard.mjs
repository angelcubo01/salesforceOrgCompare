import './loadProjectEnv.mjs';

/**
 * Crea/actualiza dashboard e insights de Logi en PostHog EU.
 *
 * Uso:
 *   $env:POSTHOG_PERSONAL_API_KEY="phx_..."
 *   npm run posthog:logi-dashboard
 *   npm run posthog:logi-dashboard:update
 */
const API_HOST = 'https://eu.posthog.com';
const DASHBOARD_NAME = 'Logi · Uso y errores';
const EVENT_LOGI = 'logi_usage';
const EVENT_AI = '$ai_generation';

const PERSONAL_KEY =
  process.env.POSTHOG_PERSONAL_API_KEY || process.env.POSTHOG_WIZARD_API_KEY || '';
const UPDATE = process.argv.includes('--update');

if (!PERSONAL_KEY.startsWith('phx_')) {
  console.error('Falta POSTHOG_PERSONAL_API_KEY (phx_...).');
  process.exit(1);
}

async function api(path, opts = {}) {
  const res = await fetch(`${API_HOST}${path}`, {
    ...opts,
    headers: {
      Authorization: `Bearer ${PERSONAL_KEY}`,
      'Content-Type': 'application/json',
      ...(opts.headers || {})
    }
  });
  const text = await res.text();
  let body;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  if (!res.ok) {
    throw new Error(
      `${res.status} ${res.statusText}: ${typeof body === 'string' ? body : JSON.stringify(body)}`
    );
  }
  return body;
}

async function resolveProjectId() {
  if (process.env.POSTHOG_PROJECT_ID) return String(process.env.POSTHOG_PROJECT_ID);
  const projects = await api('/api/projects/');
  const list = projects?.results || [];
  const match = list.find((p) => /org compare/i.test(String(p.name || '')));
  if (match) return String(match.id);
  if (list.length === 1) return String(list[0].id);
  throw new Error('Define POSTHOG_PROJECT_ID');
}

function trendsQuery(event, filters = [], breakdown = null, math = 'total', mathProperty = null) {
  /** @type {Record<string, unknown>} */
  const seriesItem = {
    kind: 'EventsNode',
    event,
    name: event,
    math
  };
  if (mathProperty) seriesItem.math_property = mathProperty;

  /** @type {Record<string, unknown>} */
  const source = {
    kind: 'TrendsQuery',
    series: [seriesItem],
    properties: filters,
    dateRange: { date_from: '-30d' },
    interval: 'day',
    trendsFilter: { display: breakdown ? 'ActionsBar' : 'ActionsLineGraph' }
  };
  if (breakdown) {
    source.breakdownFilter = {
      breakdown_type: 'event',
      breakdown: breakdown
    };
  }
  return { kind: 'InsightVizNode', source };
}

/** @type {{ name: string, description: string, query: object }[]} */
const INSIGHTS = [
  {
    name: 'Logi · Usuarios activos (DAU)',
    description: 'Usuarios únicos con eventos logi_usage',
    query: trendsQuery(EVENT_LOGI, [], null, 'dau')
  },
  {
    name: 'Logi · Turnos de chat por día',
    description: 'logi_usage action=chat_turn (1 por Q&A visible)',
    query: trendsQuery(EVENT_LOGI, [{ key: 'action', value: 'chat_turn', operator: 'exact', type: 'event' }])
  },
  {
    name: 'Logi · Resúmenes por día',
    description: 'logi_usage action=summarize (1 por hero final)',
    query: trendsQuery(EVENT_LOGI, [{ key: 'action', value: 'summarize', operator: 'exact', type: 'event' }])
  },
  {
    name: 'Logi · Modelos usados',
    description: 'Breakdown por sfoc_model en chat_turn',
    query: trendsQuery(
      EVENT_LOGI,
      [{ key: 'action', value: 'chat_turn', operator: 'exact', type: 'event' }],
      'sfoc_model'
    )
  },
  {
    name: 'Logi · Tokens totales',
    description: 'Suma sfoc_total_tokens en chat_turn',
    query: trendsQuery(
      EVENT_LOGI,
      [{ key: 'action', value: 'chat_turn', operator: 'exact', type: 'event' }],
      null,
      'sum',
      'sfoc_total_tokens'
    )
  },
  {
    name: 'Logi · Errores por fuente',
    description: 'logi_usage action=error breakdown sfoc_error_source',
    query: trendsQuery(
      EVENT_LOGI,
      [{ key: 'action', value: 'error', operator: 'exact', type: 'event' }],
      'sfoc_error_source'
    )
  },
  {
    name: 'Logi · Errores por código',
    description: 'logi_usage action=error breakdown sfoc_error_code',
    query: trendsQuery(
      EVENT_LOGI,
      [{ key: 'action', value: 'error', operator: 'exact', type: 'event' }],
      'sfoc_error_code'
    )
  },
  {
    name: 'Logi · $ai_generation por modelo',
    description: 'AI Observability nativa PostHog (1 por LLM call)',
    query: trendsQuery(EVENT_AI, [], '$ai_model')
  },
  {
    name: 'Logi · Generaciones por proveedor',
    description: 'Desglose de generaciones Free y BYOK por proveedor.',
    query: trendsQuery(EVENT_AI, [], 'sfoc_provider')
  }
];

async function findDashboard(projectId) {
  const data = await api(
    `/api/projects/${projectId}/dashboards/?search=${encodeURIComponent(DASHBOARD_NAME)}`
  );
  return (data?.results || []).find((d) => d.name === DASHBOARD_NAME) || null;
}

async function findInsight(projectId, name) {
  const data = await api(`/api/projects/${projectId}/insights/?search=${encodeURIComponent(name)}`);
  return (data?.results || []).find((i) => i.name === name) || null;
}

async function upsertInsight(projectId, spec, dashboardId) {
  const existing = UPDATE ? await findInsight(projectId, spec.name) : null;
  const payload = {
    name: spec.name,
    description: spec.description,
    tags: ['logi', 'sfoc'],
    query: spec.query,
    dashboards: dashboardId ? [Number(dashboardId)] : []
  };
  if (existing?.id) {
    return api(`/api/projects/${projectId}/insights/${existing.id}/`, {
      method: 'PATCH',
      body: JSON.stringify(payload)
    });
  }
  return api(`/api/projects/${projectId}/insights/`, {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

async function markEventVerified(projectId, eventName) {
  try {
    await api(`/api/projects/${projectId}/event_definitions/${encodeURIComponent(eventName)}/`, {
      method: 'PATCH',
      body: JSON.stringify({ verified: true, tags: ['logi', 'sfoc'] })
    });
  } catch {
    console.warn(`No se pudo marcar evento verificado: ${eventName}`);
  }
}

async function main() {
  const projectId = await resolveProjectId();
  let dashboard = UPDATE ? await findDashboard(projectId) : null;

  if (!dashboard) {
    dashboard = await api(`/api/projects/${projectId}/dashboards/`, {
      method: 'POST',
      body: JSON.stringify({
        name: DASHBOARD_NAME,
        description: 'Uso de Logi (asistente IA de logs Apex): modelos, tokens, errores proxy/LLM y funnel.',
        tags: ['logi', 'sfoc'],
        pinned: true
      })
    });
    console.log('Dashboard creado:', dashboard.id);
  } else {
    console.log('Dashboard existente:', dashboard.id);
  }

  await markEventVerified(projectId, EVENT_LOGI);
  await markEventVerified(projectId, EVENT_AI);

  for (const spec of INSIGHTS) {
    const insight = await upsertInsight(projectId, spec, dashboard.id);
    console.log('Insight:', insight.name || spec.name, insight.id || insight.short_id);
  }

  const url = `${API_HOST}/project/${projectId}/dashboard/${dashboard.id}`;
  console.log('\nPanel Logi:', url);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
