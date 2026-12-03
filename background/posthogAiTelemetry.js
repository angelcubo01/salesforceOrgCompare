import {
  buildLogiAiMetrics,
  buildLogiGenerationExtraProps,
  resolveLogiProviderLabel
} from '../shared/logi/logiAiMetrics.js';

/**
 * Emits one `$ai_generation` per successful LLM request, for EVERY provider.
 * Tokens come from the canonical (normalized) usage, never from a raw provider
 * shape; cost is the provider's own figure or a list-price estimate with an
 * explicit `sfoc_cost_source` (`provider | table | unknown`). No content is sent.
 *
 * @param {object} opts
 * @param {string} [opts.model]
 * @param {number} [opts.latencyMs]
 * @param {Record<string, number>} [opts.usage] canonical or raw usage (re-normalized)
 * @param {number} [opts.cost]
 * @param {string} [opts.logId]
 * @param {number} [opts.iteration]
 * @param {any} [opts.result] completion result (content is never read)
 * @param {any} [opts.config]
 * @param {Record<string, unknown>} [opts.context]
 * @param {string} [opts.transport]
 * @param {string} [opts.provider]
 * @param {Record<string, unknown>} [opts.extraProps] additive `sfoc_*` / `$ai_*` props (sanitized downstream)
 */
export async function captureAiGeneration(opts) {
  const { model, latencyMs, usage, cost, logId, iteration, result, config, context, transport } = opts;

  try {
    const { sendPosthogAiGeneration } = await import('./posthogTelemetry.js');
    const { getOrCreateTelemetryInstallId } = await import('../shared/telemetryInstallId.js');
    const installId = await getOrCreateTelemetryInstallId();

    const actualTransport =
      transport || context?.actualTransport || undefined;
    const provider = resolveLogiProviderLabel({
      provider: opts.provider ?? context?.provider,
      transport: actualTransport,
      result
    });

    // Usage may arrive pre-normalized (`usage`) or only inside `result`.
    const source = result || usage || cost != null
      ? { ...(result || {}), ...(usage ? { usage } : {}), ...(cost != null ? { cost } : {}) }
      : null;

    const metrics =
      source && config
        ? buildLogiAiMetrics(source, config, {
            iteration,
            logId,
            ...context,
            ...(actualTransport ? { actualTransport } : {}),
            provider
          })
        : {};

    await sendPosthogAiGeneration({
      distinctId: installId,
      model: String(model || metrics.sfoc_model || ''),
      latencySec: latencyMs ? latencyMs / 1000 : (Number(metrics.sfoc_latency_ms) || 0) / 1000,
      promptTokens: metrics.sfoc_prompt_tokens,
      completionTokens: metrics.sfoc_completion_tokens,
      totalCostUsd: metrics.sfoc_total_cost_usd,
      logId: logId ? String(logId) : '',
      iteration: iteration ?? 0,
      transport: actualTransport || metrics.sfoc_transport,
      provider: provider || undefined,
      extraProps: {
        ...buildLogiGenerationExtraProps({
          costSource: /** @type {string | undefined} */ (metrics.sfoc_cost_source),
          usageSource: /** @type {string | undefined} */ (metrics.sfoc_usage_source),
          toolsSupported: /** @type {boolean | undefined} */ (metrics.sfoc_tools_supported),
          retryCount: /** @type {number | undefined} */ (metrics.sfoc_retry_count)
        }),
        sfoc_model: metrics.sfoc_model,
        sfoc_model_configured: metrics.sfoc_model_configured,
        sfoc_model_selected: metrics.sfoc_model_selected,
        sfoc_model_resolved: metrics.sfoc_model_resolved,
        sfoc_model_source: metrics.sfoc_model_source,
        sfoc_reasoning_tokens: metrics.sfoc_reasoning_tokens,
        sfoc_total_tokens: metrics.sfoc_total_tokens,
        sfoc_finish_reason: metrics.sfoc_finish_reason,
        sfoc_logi_mode: metrics.sfoc_logi_mode,
        // Caller extras last, but sendPosthogAiGeneration never lets them override base keys.
        ...(opts.extraProps && typeof opts.extraProps === 'object' ? opts.extraProps : {})
      }
    });
  } catch {
    /* telemetry optional */
  }
}
