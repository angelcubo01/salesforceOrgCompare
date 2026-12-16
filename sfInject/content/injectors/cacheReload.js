import { CACHE_RELOAD_INTEGRATION } from '../../lib/cacheReload.js';
import { sfInjectT } from '../../lib/strings.js';
import { sfInjectSend } from '../bridge.js';
import { isQuickLinksSalesforcePage } from '../matchers/quickLinksPages.js';
import { mountDebouncedDomObserver } from './observer.js';
import { findQuickLinksActionsHost } from './quickLinksTestButton.js';

const ERROR_KEYS = {
  PERMISSION_REQUIRED: 'permissionRequired',
  TAB_CHANGED: 'pageChanged',
  RELOAD_FAILED: 'reloadFailed'
};

function createReloadIcon(doc) {
  const ns = 'http://www.w3.org/2000/svg';
  const icon = doc.createElementNS(ns, 'svg');
  icon.setAttribute('viewBox', '0 0 24 24');
  icon.setAttribute('aria-hidden', 'true');
  const path = doc.createElementNS(ns, 'path');
  path.setAttribute('d', 'M20 5v5h-5M20 10a8 8 0 1 0 0 5');
  icon.append(path);
  return icon;
}

export const cacheReloadIntegration = {
  id: CACHE_RELOAD_INTEGRATION,
  requiresMatchingSavedOrg: true,
  isParentPageActive: () => location.protocol === 'https:' && isQuickLinksSalesforcePage(location.href),
  isFrameRelevant: () => window.top === window,
  mount(doc, ctx) {
    const label = sfInjectT(ctx.lang, 'sfInject.cacheReload.button');
    const item = doc.createElement('li');
    item.className = 'slds-global-actions__item sfoc-cache-reload-item';
    item.dataset.sfocInject = CACHE_RELOAD_INTEGRATION;

    const button = doc.createElement('button');
    button.type = 'button';
    button.className = 'sfoc-cache-reload-button';
    button.title = label;
    button.setAttribute('aria-label', label);
    button.append(createReloadIcon(doc));
    item.append(button);

    button.addEventListener('click', async (event) => {
      if (!event.isTrusted || button.disabled) return;
      button.disabled = true;
      button.setAttribute('aria-busy', 'true');
      const result = await sfInjectSend({ type: 'sfInject:clearCacheAndReload', orgId: ctx.orgId, pageHref: doc.location.href });
      button.disabled = false;
      button.removeAttribute('aria-busy');
      if (!result?.ok && button.isConnected && result?.reason !== 'IN_PROGRESS') {
        const key = ERROR_KEYS[result?.reason] || 'error';
        ctx.onError?.(sfInjectT(ctx.lang, `sfInject.cacheReload.${key}`));
      }
    });

    const stop = mountDebouncedDomObserver(doc, () => {
      const host = findQuickLinksActionsHost(doc);
      if (!host) return;
      const quickLinks = host.querySelector(':scope > [data-sfoc-inject="quickLinks"]');
      if (quickLinks) {
        if (quickLinks.nextElementSibling !== item) quickLinks.after(item);
      } else {
        const firstAction = host.querySelector(':scope > li.slds-global-actions__item');
        if (firstAction !== item) host.insertBefore(item, firstAction);
      }
    }, { debounceMs: 200 });

    return () => {
      stop();
      item.remove();
    };
  }
};
