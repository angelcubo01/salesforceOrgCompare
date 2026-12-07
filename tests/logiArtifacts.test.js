import { describe, expect, it } from 'vitest';
import { marked } from 'marked';
import { buildLogiArtifactTools, chartHasEvidence, diagramHasEvidence, isLogiArtifactRequested, logiArtifactCsv, logiArtifactFilename, normalizeLogiArtifact, readLogiDocumentReply } from '../shared/logi/logiArtifacts.js';
import { documentBody, renderLogiArtifact } from '../code/lib/logi/logiArtifactsUi.js';
import { sanitizeLogiTelemetryProps } from '../shared/logi/logiTelemetrySanitize.js';

const chart = { kind: 'chart', title: 'Errors', unit: 'errors', points: [{ label: 'Apex', value: 3 }, { label: 'Flow', value: 2 }] };
const t = (key) => key;

describe('Logi result contracts', () => {
  it('requires an explicit user request, not a quick action or a model decision', () => {
    expect(isLogiArtifactRequested({ content: 'Genera un informe PDF de esta comparación' }, 'document')).toBe(true);
    expect(isLogiArtifactRequested({ content: 'Redacta un informe descargable' }, 'document')).toBe(true);
    expect(isLogiArtifactRequested({ content: '¿Cómo puedo crear un documento?' }, 'document')).toBe(false);
    expect(isLogiArtifactRequested({ content: 'Show a chart of test errors' }, 'chart')).toBe(true);
    expect(isLogiArtifactRequested({ content: 'No generes un gráfico' }, 'chart')).toBe(false);
    expect(isLogiArtifactRequested({ content: 'No dibujes un diagrama' }, 'diagram')).toBe(false);
    expect(isLogiArtifactRequested({ content: 'Genera un diagrama de dependencias' }, 'diagram')).toBe(true);
    expect(isLogiArtifactRequested({ content: '¿Qué es un PDF?' }, 'document')).toBe(false);
    expect(isLogiArtifactRequested({ content: 'Genera un informe', surfaceActionId: 'explain' }, 'document')).toBe(false);
  });
  it('uses the document title and body from a text response and leaves clarification in chat', () => {
    expect(readLogiDocumentReply('# Reporte de errores\n\n## Apex\n- Tres errores')).toMatchObject({
      kind: 'document', title: 'Reporte de errores', body: '## Apex\n- Tres errores'
    });
    expect(readLogiDocumentReply('¿Sobre qué entorno preparo el documento?')).toBeNull();
    expect(readLogiDocumentReply('# Reporte de errores')).toBeNull();
  });
  it('validates bounded document and chart schemas', () => {
    expect(normalizeLogiArtifact({ kind: 'document', title: 'Report', body: 'Details', columns: ['Name'], rows: [['Test']] })).toMatchObject({ kind: 'document' });
    expect(normalizeLogiArtifact({ kind: 'document', title: 'Report', body: 'x'.repeat(60001) })).toBeNull();
    expect(normalizeLogiArtifact({ kind: 'document', title: 'Report', body: 'Text', columns: ['a'], rows: [['a', 'b']] })).toBeNull();
    expect(normalizeLogiArtifact({ ...chart, points: [{ label: 'A', value: NaN }] })).toBeNull();
    expect(normalizeLogiArtifact({ ...chart, points: [{ label: 'A', value: -1 }] }).points[0].value).toBe(-1);
    expect(normalizeLogiArtifact({ ...chart, points: Array.from({ length: 41 }, () => ({ label: 'A', value: 1 })) })).toBeNull();
    const doc = normalizeLogiArtifact({ kind: 'document', title: 'Report', body: 'Details' });
    expect(normalizeLogiArtifact(doc)).toEqual(doc);
  });
  it('requires each diagram relationship to be present in a single source item', () => {
    const diagram = normalizeLogiArtifact({ kind: 'diagram', title: 'Dependencies', nodes: [{ id: 'a', label: 'Account' }, { id: 'b', label: 'Invoice' }], edges: [{ from: 'a', to: 'b' }] });
    expect(diagramHasEvidence(diagram, [{ dependencies: [{ source: 'Account', target: 'Invoice' }] }])).toBe(true);
    expect(diagramHasEvidence(diagram, [{ dependencies: [{ source: 'Account' }, { target: 'Invoice' }] }])).toBe(false);
    expect(diagramHasEvidence(diagram, [{ source: 'Invoice', target: 'Account' }])).toBe(false);
    expect(diagramHasEvidence(diagram, ['Account -> Invoice'])).toBe(true);
    expect(diagramHasEvidence(diagram, ['Invoice -> Account'])).toBe(false);
    expect(diagramHasEvidence(diagram, [{ items: ['Account', 'Invoice'] }])).toBe(false);
    expect(normalizeLogiArtifact({ ...diagram, edges: [{ from: 'a', to: 'unknown' }] })).toBeNull();
    expect(renderLogiArtifact(diagram, 0, t)).toContain('logi-artifact-diagram');
  });
  it('requires chart label/value pairs from the same source item or line', () => {
    expect(chartHasEvidence(chart, [{ rows: [['Apex', 3], ['Flow', 2]] }])).toBe(true);
    expect(chartHasEvidence(chart, ['Apex: 3\nFlow: 2'])).toBe(true);
    expect(chartHasEvidence(chart, [{ rows: [['Apex', 2], ['Flow', 3]] }])).toBe(false);
    expect(chartHasEvidence(chart, [{ rows: [['Apex', 3]] }])).toBe(false);
  });
  it('escapes untrusted text and does not render embedded scripts or remote images', () => {
    const markup = renderLogiArtifact({ kind: 'document', title: '<img src=x>', body: '<script>alert(1)</script>' }, 0, t);
    expect(markup).not.toContain('<img');
    expect(markup).not.toContain('<script>');
    expect(markup).toContain('&lt;script&gt;');
    const graph = renderLogiArtifact({ ...chart, points: [{ label: '<svg onload=alert(1)>', value: 1 }] }, 0, t);
    expect(graph).not.toContain('<svg onload');
    const body = documentBody({ body: '![tracker](https://example.com/pixel) <img src=x>', columns: ['![x](https://example.com/a)'], rows: [['<script>x</script>']] }, true);
    expect(body).not.toContain('![');
    expect(body).not.toContain('<img');
    expect(body).not.toContain('<script>');
  });
  it('keeps literal pipes and backslashes inside their Markdown table cells', () => {
    const body = documentBody({ body: 'Details', columns: ['Name', 'Value'], rows: [['one\\|two', 'next']] }, true);
    const html = marked.parse(body, { gfm: true });
    expect(html).toContain('<td>one\\|two</td>');
    expect(html).toContain('<td>next</td>');
    expect(html.match(/<td>/g)).toHaveLength(2);
  });
  it('protects spreadsheet formula cells and removes unsafe filename characters', () => {
    expect(logiArtifactCsv(['Name'], [['=HYPERLINK("https://example.com")'], ['  +1'], ['safe']]))
      .toContain(`"'=HYPERLINK(""https://example.com"")"`);
    expect(logiArtifactCsv(['Name'], [['  +1']])).toContain('"\'  +1"');
    expect(logiArtifactCsv(['Value'], [[-2]])).toContain('"-2"');
    expect(logiArtifactFilename('../Sales: report', 'csv')).toBe('logi-Sales-report.csv');
  });
  it('exposes a structured local-result tool without download or external image tools', () => {
    const tools = buildLogiArtifactTools();
    expect(tools.map((tool) => tool.function.name)).toEqual(['prepare_logi_result']);
  });
  it('blocks artifact content fields from telemetry', () => {
    expect(sanitizeLogiTelemetryProps({ sfoc_artifact_title: 'secret', sfoc_artifact_body: 'private', sfoc_artifact_data: 'private', sfoc_artifact_format: 'pdf' })).toEqual({ sfoc_artifact_format: 'pdf' });
  });
});
