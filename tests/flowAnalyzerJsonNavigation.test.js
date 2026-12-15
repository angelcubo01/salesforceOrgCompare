import { expect, it } from 'vitest';
import { findJsonPathOffset, flowItemPath } from '../code/flowAnalyzer/jsonNavigation.js';

it('locates the exact property in the right element despite repeated names', () => {
  const metadata = { decisions:[{ name:'A', rules:[{ name:'Same', condition:'first' }] }, { name:'B', rules:[{ name:'Same', condition:'second' }] }] };
  const text = JSON.stringify(metadata, null, 2);
  const path = flowItemPath(metadata, 'decisions:B', 'rules[0].condition');
  const offset = findJsonPathOffset(text, path);
  expect(text.slice(offset, offset + 21)).toBe('"condition": "second"');
  expect(findJsonPathOffset(text, [...path, 'missing'])).toBe(-1);
});
