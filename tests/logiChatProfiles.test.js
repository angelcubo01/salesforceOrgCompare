import { describe, expect, it } from 'vitest';
import {
  buildLogiChatProfileInstructions,
  buildLogiSurfaceToolDefinitions,
  getLogiChatProfile,
  validateLogiChatProfiles
} from '../shared/logi/logiChatProfiles.js';

describe('Logi contextual chat profiles', () => {
  it('covers every registered product surface in ES/EN with contextual capabilities', () => {
    expect(validateLogiChatProfiles()).toEqual([]);
    for (const id of ['logi.query-explorer', 'logi.anonymous-apex', 'logi.health-monitor', 'logi.apex-log-viewer']) {
      expect(getLogiChatProfile(id, 'es').capabilities.length).toBeGreaterThan(0);
      expect(getLogiChatProfile(id, 'en').capabilities.length).toBeGreaterThan(0);
    }
  });

  it('uses application guidance actions on Home without exposing log or execution tools', () => {
    const home = getLogiChatProfile('logi.home', 'en');
    expect(home.capabilities.map((action) => action.id)).toEqual([
      'discover_tools', 'compare_orgs', 'debug_and_tests', 'security_and_permissions'
    ]);
    expect(buildLogiSurfaceToolDefinitions(home, { canApply: true })).toEqual([]);
    expect(buildLogiChatProfileInstructions(home)).toContain('guide to Salesforce Org Compare');
  });

  it('only exposes dynamic tools for the active surface and gates local apply', () => {
    const profile = getLogiChatProfile('logi.anonymous-apex', 'en');
    const inspectOnly = buildLogiSurfaceToolDefinitions(profile, { canApply: false });
    expect(inspectOnly.map((tool) => tool.function.name)).toEqual(['inspect_active_tool', 'inspect_related_diagnostic', 'open_product_tool', 'request_current_execution']);
    const withApply = buildLogiSurfaceToolDefinitions(profile, { canApply: true });
    expect(withApply.map((tool) => tool.function.name)).toContain('apply_active_tool_change');
    expect(withApply.find((tool) => tool.function.name === 'apply_active_tool_change').function.parameters.properties.action_id.enum).toContain('edit_current_buffer');
    expect(withApply[0].function.parameters.properties.action_id.enum).toEqual(
      profile.capabilities.map((item) => item.id)
    );
  });
  it.each(['logi.code-edit', 'logi.code-edit-lightning'])('supports full current-buffer edits on %s without replacing it with a new test', (id) => {
    const tools = buildLogiSurfaceToolDefinitions(getLogiChatProfile(id, 'en'), { canApply: true });
    const ids = tools.find((tool) => tool.function.name === 'apply_active_tool_change').function.parameters.properties.action_id.enum;
    expect(ids).toContain('edit_current_buffer');
    expect(ids).not.toContain('generate_test');
  });

  it('limits related inspection to diagnostic surfaces and excludes the active one', () => {
    const tools = buildLogiSurfaceToolDefinitions(getLogiChatProfile('logi.apex-tests', 'en'));
    const related = tools.find((tool) => tool.function.name === 'inspect_related_diagnostic');
    expect(related.function.parameters.properties.surface_id.enum).toContain('logi.org-limits');
    expect(related.function.parameters.properties.surface_id.enum).not.toContain('logi.apex-tests');
    expect(related.function.parameters.properties.surface_id.enum).not.toContain('logi.record-compare');
  });

  it('only exposes metadata comparison execution on its own surface', () => {
    const names = (id) => buildLogiSurfaceToolDefinitions(getLogiChatProfile(id)).map((tool) => tool.function.name);
    expect(names('logi.metadata-type-compare')).toContain('run_selected_comparison');
    expect(names('logi.record-compare')).not.toContain('run_selected_comparison');
    expect(names('logi.comparator')).not.toContain('run_selected_comparison');
  });

  it('keeps implementation names in the system instructions, not user labels', () => {
    const instructions = buildLogiChatProfileInstructions(getLogiChatProfile('logi.query-explorer', 'en'));
    expect(instructions).toContain('Never expose action ids');
    expect(instructions).toContain('current structured context');
  });
});
