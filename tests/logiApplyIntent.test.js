import { describe, expect, it } from 'vitest';
import { extractCompleteEditorBlock, extractSingleApexBlock, isCurrentEditorEditRequested, isLogiEditFollowUp, isLogiEditRequested, reconcileAppliedEditorMessage, resolvePreviousApexEdit, resolvePreviousEditorEdit } from '../code/lib/logi/logiApplyIntent.js';

describe('local Logi editor requests', () => {
  it.each(['¿Puedes crear un script Apex?', 'Por favor, genera el código', 'Could you write the Apex code?'])('recognizes %s', (request) => {
    expect(isLogiEditRequested(request)).toBe(true);
  });
  it.each(['No pegues el código', 'Do not apply the code', 'Explica el código'])('does not apply for %s', (request) => {
    expect(isLogiEditRequested(request)).toBe(false);
  });
  it('only accepts a single Apex code block', () => {
    expect(extractSingleApexBlock('Aquí tienes:\n```apex\nSystem.debug(1);\n```')).toBe('System.debug(1);');
    expect(extractSingleApexBlock('```sql\nSELECT 1\n```')).toBe('');
    expect(extractSingleApexBlock('```apex\none\n```\n```apex\ntwo\n```')).toBe('');
  });
  it('resolves a short follow-up only to the immediately preceding single code block', () => {
    const messages = [{ role: 'assistant', content: 'Puedes usarlo:\n```apex\nSystem.debug(1);\n```' }, { role: 'user', content: 'hazlo' }];
    expect(resolvePreviousApexEdit(messages)).toBe('System.debug(1);');
    expect(isLogiEditFollowUp(messages)).toBe(true);
    expect(resolvePreviousApexEdit([{ ...messages[0], content: `${messages[0].content}\n\`\`\`apex\nSystem.debug(2);\n\`\`\`` }, messages[1]])).toBe('');
    expect(resolvePreviousApexEdit([messages[0], { role: 'user', content: 'no lo hagas' }])).toBe('');
    expect(resolvePreviousApexEdit([messages[0], { role: 'user', content: 'hazlo', inputKind: 'contextual_action' }])).toBe('');
    expect(resolvePreviousApexEdit([messages[0], { role: 'user', content: 'ejecútalo' }])).toBe('');
    expect(resolvePreviousApexEdit([messages[0], { role: 'user', content: 'otra cosa' }, { role: 'user', content: 'hazlo' }])).toBe('');
  });
  it('does not interpret documentation or reports as requests to replace the editor', () => {
    expect(isLogiEditRequested('¿Cómo puedo crear un script?')).toBe(false);
    expect(isLogiEditRequested('Genera un gráfico de errores')).toBe(false);
    expect(isLogiEditRequested('Genera el código para el editor')).toBe(true);
  });
  it('resolves a load-and-run request to a single script in the previous answer', () => {
    const user = { role: 'user', content: 'cargalo y lanzalo' };
    const assistant = { role: 'assistant', content: '```apex\nSystem.debug(42);\n```' };
    expect(resolvePreviousApexEdit([assistant, user])).toBe('System.debug(42);');
    expect(resolvePreviousApexEdit([user])).toBe('');
    expect(resolvePreviousApexEdit([{ ...assistant, content: `${assistant.content}\n\n${assistant.content}` }, user])).toBe('');
  });
  it('removes only obsolete claims about local edits after success, preserving code and execution warnings', () => {
    const result = reconcileAppliedEditorMessage('No puedo ejecutarlo en la organización. Además no se ha podido insertar el borrador en el editor.\n\n```apex\nSystem.debug("No puedo aplicarlo.");\n```');
    expect(result).toContain('No puedo ejecutarlo');
    expect(result).not.toContain('no se ha podido insertar');
    expect(result).toContain('System.debug("No puedo aplicarlo.");');
  });
  it('only uses a single complete block matching the active editor for no-tools fallback', () => {
    const apex = '```apex\npublic class Example { public void run() {} }\n```';
    expect(extractCompleteEditorBlock(apex, 'Example.cls')).toContain('class Example');
    expect(extractCompleteEditorBlock('```apex\nSystem.debug(1);\n```', 'Example.cls')).toBe('');
    expect(extractCompleteEditorBlock(apex, 'example.js')).toBe('');
    const js = '```javascript\nexport default class Example {}\n```';
    expect(extractCompleteEditorBlock(js, 'example.js')).toContain('export default');
    expect(extractCompleteEditorBlock('```css\n.x { color:red }\n```', 'example.css')).toBe('');
    expect(extractCompleteEditorBlock('```css\n.x { color:red }\n```', 'example.css', { explicitFullReplacement: true })).toContain('.x');
    expect(resolvePreviousEditorEdit([{ role: 'assistant', content: apex }, { role: 'user', content: 'hazlo' }], 'Example.cls')).toContain('class Example');
    expect(isCurrentEditorEditRequested('Modifica el código del editor')).toBe(true);
    expect(isCurrentEditorEditRequested('Genera un test para esta clase')).toBe(false);
  });
});
