import { describe, expect, it } from 'vitest';
import {
  MARKETING_CAPABILITIES,
  MARKETING_STEPS
} from '../code/workbench/landingContentRegistry.js';
import { getCanonicalToolIds } from '../code/workbench/workspaceRegistry.js';
import { USED_ICON_NAMES } from '../code/workbench/iconRegistry.js';

describe('landingContentRegistry', () => {
  it('mantiene identificadores únicos y cubre todas las herramientas publicitadas por v2', () => {
    const ids = MARKETING_CAPABILITIES.map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);

    const configuredTools = new Set(MARKETING_CAPABILITIES.flatMap(({ toolIds }) => toolIds));
    expect(configuredTools).toEqual(new Set(getCanonicalToolIds()));
  });

  it('solo utiliza iconos incluidos en el sprite local', () => {
    const iconNames = [
      ...MARKETING_CAPABILITIES.map(({ icon }) => icon),
      ...MARKETING_STEPS.map(({ icon }) => icon)
    ];
    for (const icon of iconNames) expect(USED_ICON_NAMES).toContain(icon);
  });

  it('declara el flujo en tres pasos, cada uno con un ejemplo', () => {
    expect(MARKETING_STEPS.map(({ id }) => id)).toEqual(['connect', 'inspect', 'act']);
    for (const step of MARKETING_STEPS) expect(step.exampleKey).toMatch(/.example$/);
  });
});
