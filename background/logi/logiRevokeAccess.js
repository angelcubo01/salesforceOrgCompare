import { getOrCreateTelemetryInstallId } from '../../shared/telemetryInstallId.js';
import { LOGI_PROXY_BOOTSTRAP_URL } from '../../shared/logi/apexLogAiAdvisorConfig.js';
import { getProxyJwt } from '../../shared/logi/logiProxySession.js';

const REVOKE_URL = new URL('/v1/access-revoke-request', LOGI_PROXY_BOOTSTRAP_URL).href;

export async function requestLogiAccessRevocation(sender) {
  const senderPage = sender.url?.split(/[?#]/, 1)[0];
  if (senderPage !== chrome.runtime.getURL('popup/settings.html')) return { ok: false };

  try {
    const installId = await getOrCreateTelemetryInstallId();
    const signal = AbortSignal.timeout(15_000);
    async function submit(forceRenew) {
      const token = await getProxyJwt(LOGI_PROXY_BOOTSTRAP_URL, installId, { signal, forceRenew });
      return fetch(REVOKE_URL, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
          'X-SFOC-Install-Id': installId
        },
        credentials: 'omit',
        redirect: 'error',
        signal
      });
    }

    let response = await submit(false);
    if (response.status === 401) response = await submit(true);
    if (!response.ok) return { ok: false };
    const result = await response.json();
    if (result?.ok !== true || !Number.isFinite(result.expiresAt)) return { ok: false };
    return { ok: true, installId, expiresAt: result.expiresAt };
  } catch {
    return { ok: false };
  }
}
