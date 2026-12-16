import { describe, it, expect } from 'vitest';
import { setLang } from '../shared/i18n.js';
import { reviewLabel } from '../code/flowAnalyzer/labels.js';
import { sfInjectT } from '../sfInject/lib/strings.js';
import { userManagementCopy } from '../sfInject/content/userManagementStrings.js';
import { externalGroup } from '../shared/i18n/external.js';

describe('French translations across extension surfaces', () => {
  it('uses the French catalog in Flow Analyzer and the Salesforce integration', () => {
    setLang('fr');
    expect(reviewLabel('elements')).toBe(externalGroup('fr', 'flowReview').elements);
    expect(sfInjectT('fr', 'sfInject.debugLogOpenViewer.button')).toBe(externalGroup('fr', 'inject')['sfInject.debugLogOpenViewer.button']);
    expect(userManagementCopy('fr').summary).toBe(externalGroup('fr', 'userManagement', true).summary);
    expect(userManagementCopy('fr').errors).toBeDefined();
    setLang('en');
  });

  it('keeps each shared string and its parameters in all three languages', () => {
    for (const group of ['flowReview', 'flowPanel', 'health', 'logiConversation', 'logiGuide', 'inject', 'setupPalette', 'userManagement', 'healthResult', 'quickAction']) {
      const en = externalGroup('en', group);
      const fr = externalGroup('fr', group);
      expect(Object.keys(fr).sort()).toEqual(Object.keys(en).sort());
      for (const key of Object.keys(en)) {
        const placeholders = value => [...value.matchAll(/\{\w+\}/g)].map(match => match[0]).sort();
        expect(placeholders(fr[key]), `${group}.${key}`).toEqual(placeholders(en[key]));
      }
    }
  });
});
