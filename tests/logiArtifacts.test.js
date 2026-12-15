import { describe, expect, it } from 'vitest';
import { marked } from 'marked';
import { jsPDF } from 'jspdf';
import { inflateSync } from 'node:zlib';
import { buildLogiArtifactTools, chartHasEvidence, diagramHasEvidence, isLogiArtifactRequested, logiArtifactCsv, logiArtifactFilename, logiArtifactFormats, normalizeLogiArtifact, readLogiDocumentReply, requestedLogiArtifactFormats } from '../shared/logi/logiArtifacts.js';
import { documentBody, prepareLogiArtifact, renderLogiArtifact } from '../code/lib/logi/logiArtifactsUi.js';
import { createLogiArtifactPdf } from '../code/lib/logi/logiArtifactPdf.js';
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

  it('offers only the requested format and ignores formats mentioned as input sources', () => {
    const artifact = normalizeLogiArtifact({ kind: 'document', title: 'Result', body: 'Details' });
    const request = { content: 'Genera un informe en formato PDF a partir de un CSV' };
    expect(requestedLogiArtifactFormats({ content: 'Export this as a PDF and TXT' })).toEqual(['pdf', 'txt']);
    expect(requestedLogiArtifactFormats(request)).toEqual(['pdf']);
    expect(requestedLogiArtifactFormats({ content: 'Genera un informe a partir de datos CSV en PDF' })).toEqual(['pdf']);
    expect(logiArtifactFormats(artifact, { content: 'Quiero un informe PDF' })).toEqual(['pdf']);
    expect(logiArtifactFormats(artifact, { content: 'Crea el informe en Word' })).toEqual([]);
    const markup = renderLogiArtifact(artifact, 0, t, request);
    expect(markup).toContain('logi-Result.pdf');
    expect(markup).toContain('data-logi-artifact-open="pdf"');
    expect(markup).toContain('data-logi-artifact-download="pdf"');
    expect(markup).not.toContain('data-logi-artifact-format');
    expect(markup).not.toContain('<details');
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
    expect(renderLogiArtifact(diagram, 0, t)).toContain('logi-Dependencies.svg');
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
    expect(markup).not.toContain('alert(1)');
    const graph = renderLogiArtifact({ ...chart, points: [{ label: '<svg onload=alert(1)>', value: 1 }] }, 0, t);
    expect(graph).not.toContain('<svg onload');
    const body = documentBody({ body: '![tracker](https://example.com/pixel) <img src=x>', columns: ['![x](https://example.com/a)'], rows: [['<script>x</script>']] }, true);
    expect(body).not.toContain('![');
    expect(body).not.toContain('<img');
    expect(body).not.toContain('<script>');
  });
  it('renders Markdown structure into a styled PDF without the export note', async () => {
    const artifact = normalizeLogiArtifact({
      kind: 'document', title: 'Comparación',
      body: '## Resumen\n\n- **Cambios** revisados\n\n| Nivel | Impacto |\n| --- | --- |\n| Alto | Pruebas |'
    });
    const pdf = Buffer.from(await createLogiArtifactPdf(jsPDF, artifact).arrayBuffer());
    const source = pdf.toString('latin1');
    const operations = [...source.matchAll(/\bstream\r?\n/g)].map((match) => {
      const start = match.index + match[0].length;
      return inflateSync(pdf.subarray(start, source.indexOf('endstream', start))).toString('latin1');
    }).join('\n');
    expect(source).toContain('/Helvetica-Bold');
    for (const text of ['Comparación', 'Resumen', 'Cambios', 'Nivel', 'Pruebas']) expect(operations).toContain(`(${text}) Tj`);
    expect(operations).not.toMatch(/##|\*\*|Source:|Fuente:/);
  });

  it('uses the single table returned by a text-only model when the requested file is CSV', () => {
    const request = { content: 'Exporta este informe a CSV en formato CSV' };
    const artifact = normalizeLogiArtifact({ kind: 'document', title: 'Tests', body: '| Name | Value |\n| --- | --- |\n| **Apex** | 3 |' });
    const prepared = prepareLogiArtifact(artifact, request);
    expect(prepared).toMatchObject({ columns: ['Name', 'Value'], rows: [['Apex', '3']] });
    expect(logiArtifactFormats(prepared, request)).toEqual(['csv']);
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
