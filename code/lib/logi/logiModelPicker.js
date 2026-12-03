import { isSaneLogiModelId, dedupeLogiModels } from '../../../shared/logi/logiModelResolution.js';

/** Build the menu only from sanitized, persisted provider configurations. */
export function buildLogiModelGroups(config, providers) {
  const cfg = config || {};
  const allowed = Array.isArray(cfg.allowedModes) ? cfg.allowedModes : [];
  const settings = cfg.userSettings || {};
  const freeAllowed = allowed.includes('free');
  const byokAllowed = allowed.includes('byok');
  const isFree = cfg.logiMode !== 'byok' || cfg.modeFallback === true;
  const groups = [];
  if (freeAllowed) groups.push({ kind: 'free', id: 'free', models: [{ id: '', selected: isFree }] });
  if (!byokAllowed) return groups;

  const allowPicker = cfg.modes?.byok?.allowModelPickerInChat !== false;
  for (const provider of Array.isArray(providers) ? providers : []) {
    const id = String(provider?.id || '').trim();
    const configuredModel = String(provider?.model || '').trim();
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id) || provider?.configured !== true || !isSaneLogiModelId(configuredModel)) continue;
    const selectedModel = String(settings.logiSelectedModelByProvider?.[id] || configuredModel).trim();
    const models = dedupeLogiModels(allowPicker ? [selectedModel, configuredModel, ...(Array.isArray(provider.models) ? provider.models : [])] : [selectedModel || configuredModel])
      .filter(isSaneLogiModelId).slice(0, 500);
    groups.push({
      kind: 'provider', id, name: String(provider.name || provider.provider || id).trim().slice(0, 80),
      provider: String(provider.provider || '').trim(),
      allowCustom: allowPicker && cfg.modes?.byok?.allowCustomModelId !== false,
      models: models.map((model) => ({ id: model, selected: !isFree && settings.logiProviderId === id && model === selectedModel }))
    });
  }
  if (settings.hasByokKey === true) {
    const selectedModel = String(settings.logiSelectedByokModel || '').trim();
    const preferred = Array.isArray(settings.logiByokModels) && settings.logiByokModels.length
      ? settings.logiByokModels : (cfg.modes?.byok?.allowedModels || []);
    const models = dedupeLogiModels([selectedModel, ...preferred]).filter(isSaneLogiModelId).slice(0, 500);
    groups.push({
      kind: 'legacy', id: 'legacy', name: 'OpenRouter', provider: 'openrouter',
      allowCustom: allowPicker && cfg.modes?.byok?.allowCustomModelId !== false,
      models: (allowPicker ? models : models.slice(0, 1)).map((model) => ({
        id: model, selected: !isFree && !settings.logiProviderId && model === (selectedModel || models[0])
      }))
    });
  }
  return groups;
}

export function logiModelSelectionPayload(group, modelId = '') {
  if (group?.kind === 'free') return { logiMode: 'free', logiProviderId: null };
  if (!isSaneLogiModelId(modelId)) return null;
  if (group?.kind === 'provider' && /^[a-zA-Z0-9_-]{1,64}$/.test(group.id)) {
    return { logiMode: 'byok', logiProviderId: group.id, logiSelectedByokModel: modelId.trim() };
  }
  if (group?.kind === 'legacy') return { logiMode: 'byok', logiProviderId: null, logiSelectedByokModel: modelId.trim() };
  return null;
}
