import { describe, expect, it } from 'vitest';
import { isLogiNavigationRequested } from '../code/lib/logi/logiNavigationPolicy.js';

describe('Logi navigation authorization', () => {
  it.each(['abre Apex Tests', 've a las pruebas de Apex', 'open apex tests'])('accepts a named destination: %s', (content) => {
    expect(isLogiNavigationRequested({ content }, 'logi.apex-tests', 'ApexTests')).toBe(true);
  });
  it.each(['no abras Apex Tests', 'no quiero que abras Apex Tests', "don't open Apex Tests", 'do not open Apex Tests', 'explica Apex Tests', 'abre Comparator'])('rejects unauthorized navigation: %s', (content) => {
    expect(isLogiNavigationRequested({ content }, 'logi.apex-tests', 'ApexTests')).toBe(false);
  });
  it('does not trust quick actions', () => {
    expect(isLogiNavigationRequested({ content: 'open apex tests', inputKind: 'contextual_action' }, 'logi.apex-tests', 'ApexTests')).toBe(false);
  });
  it('accepts the localized name shown in the tool menu', () => {
    expect(isLogiNavigationRequested({ content: 'Abre Límites del entorno' }, 'logi.org-limits', 'OrgLimits', ['Límites del entorno'])).toBe(true);
  });
});
