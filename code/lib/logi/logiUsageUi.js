/**
 * @typedef {object} LogiUsageUiDeps
 * @property {(key: string, vars?: Record<string, unknown>) => string} t
 * @property {() => number} getIteration
 * @property {() => number} getMaxIterations
 * @property {() => { remainingToday?: number, maxToday?: number } | null} getUsageHint
 * @property {(hint: { remainingToday?: number, maxToday?: number } | null) => void} [setUsageHint]
 */

/**
 * @param {{ remaining?: { today?: number }, max?: { today?: number, maxChatsPerDay?: number }, usage?: { chatsToday?: number } }} [usageRes]
 * @returns {{ remainingToday?: number, maxToday?: number } | null}
 */
export function parseUsageHint(usageRes) {
  if (usageRes?.remaining?.today != null) {
    return {
      remainingToday: Number(usageRes.remaining.today),
      maxToday: Number(usageRes.max?.today),
      ...(usageRes.remaining.month != null && usageRes.max?.month != null
        ? { remainingMonth: Number(usageRes.remaining.month), maxMonth: Number(usageRes.max.month) } : {}),
      ...(usageRes.remaining.user != null && usageRes.max?.user != null
        ? { remainingUser: Number(usageRes.remaining.user), maxUser: Number(usageRes.max.user) } : {})
    };
  }
  if (usageRes?.usage && usageRes?.max) {
    const maxToday = Number(usageRes.max.today ?? usageRes.max.maxChatsPerDay);
    const used = Number(usageRes.usage.chatsToday);
    if (Number.isFinite(maxToday) && Number.isFinite(used)) {
      return { remainingToday: Math.max(0, maxToday - used), maxToday };
    }
  }
  return null;
}

/**
 * @param {{ remainingToday?: number, maxToday?: number } | null} usageHint
 * @param {(key: string, vars?: Record<string, unknown>) => string} t
 */
export function formatUsageTooltip(usageHint, t) {
  if (!usageHint || !Number.isFinite(usageHint.remainingToday)) return '';
  if (Number.isFinite(usageHint.maxToday)) {
    return t('apexLogViewer.logi.usageTooltip', {
      remaining: usageHint.remainingToday,
      max: usageHint.maxToday
    });
  }
  return t('apexLogViewer.logi.chatsRemaining', { remaining: usageHint.remainingToday });
}

/**
 * @param {HTMLElement} modal
 * @param {LogiUsageUiDeps} deps
 */
export function updateIterationsLabel(modal, deps) {
  const el = modal.querySelector('#logiAdvisorIterations');
  const remEl = modal.querySelector('#logiAdvisorChatsRemaining');
  const separator = modal.querySelector('#logiAdvisorUsageSeparator');
  const max = deps.getMaxIterations();
  const iteration = deps.getIteration();
  const usageHint = deps.getUsageHint();
  const usageButton = modal.querySelector('#logiAdvisorUsageButton');
  const usageDetails = modal.querySelector('#logiAdvisorUsageDetails');

  if (el) {
    el.textContent = !Number.isFinite(max) ? deps.t('logi.framework.usage.ownProvider') : deps.t('apexLogViewer.logi.iterations', {
      current: Math.min(iteration, max),
      max
    });
    const tip = formatUsageTooltip(usageHint, deps.t);
    if (tip) {
      el.title = tip;
    } else {
      el.removeAttribute('title');
    }
  }
  if (remEl) {
    if (usageHint && Number.isFinite(usageHint.remainingToday)) {
      remEl.hidden = false;
      remEl.textContent = deps.t('logi.framework.usage.chatsCompact', {
        remaining: usageHint.remainingToday
      });
    } else {
      remEl.hidden = true;
      remEl.textContent = '';
    }
  }
  if (separator) separator.hidden = !usageHint || !Number.isFinite(usageHint.remainingToday);
  if (usageButton && usageDetails) {
    const remaining = usageHint?.remainingToday;
    const dailyMax = usageHint?.maxToday;
    const available = Number.isFinite(remaining) && Number.isFinite(dailyMax) && dailyMax >= 0;
    const percent = available && dailyMax > 0 ? Math.max(0, Math.min(100, (remaining / dailyMax) * 100)) : 0;
    usageButton.style.setProperty('--logi-usage-percent', `${percent}%`);
    usageButton.classList.toggle('is-low', available && percent <= 20);
    usageButton.classList.toggle('is-unknown', !available);
    const summary = [deps.t('logi.framework.usage.open')];
    if (remEl && !remEl.hidden) summary.push(remEl.textContent);
    if (el) summary.push(el.textContent);
    usageButton.setAttribute('aria-label', summary.join(' · '));
    usageDetails.replaceChildren();
    const title = document.createElement('strong');
    title.textContent = deps.t('logi.framework.usage.title');
    usageDetails.appendChild(title);
    const addRow = (label, value) => {
      const row = document.createElement('div');
      const name = document.createElement('span');
      const count = document.createElement('b');
      name.textContent = label;
      count.textContent = value;
      row.append(name, count);
      usageDetails.appendChild(row);
    };
    if (available) addRow(deps.t('logi.framework.usage.today'), deps.t('logi.framework.usage.remaining', { remaining, max: dailyMax }));
    if (Number.isFinite(usageHint?.remainingMonth) && Number.isFinite(usageHint?.maxMonth)) {
      addRow(deps.t('logi.framework.usage.month'), deps.t('logi.framework.usage.remaining', { remaining: usageHint.remainingMonth, max: usageHint.maxMonth }));
    }
    if (Number.isFinite(usageHint?.remainingUser) && Number.isFinite(usageHint?.maxUser)) {
      addRow(deps.t('logi.framework.usage.total'), deps.t('logi.framework.usage.remaining', { remaining: usageHint.remainingUser, max: usageHint.maxUser }));
    }
    if (Number.isFinite(max)) {
      addRow(deps.t('logi.framework.usage.iterations'), deps.t('logi.framework.usage.remaining', { remaining: Math.max(0, max - iteration), max }));
      if (!available) addRow(deps.t('logi.framework.usage.today'), deps.t('logi.framework.usage.unavailable'));
    } else {
      addRow(deps.t('logi.framework.model.title'), deps.t('logi.framework.usage.ownProvider'));
    }
  }
}

/**
 * @param {HTMLElement} modal
 * @param {object} [usageRes]
 * @param {LogiUsageUiDeps} deps
 */
export function applyUsageHint(modal, usageRes, deps) {
  const hint = parseUsageHint(usageRes);
  deps.setUsageHint?.(hint);
  updateIterationsLabel(modal, deps);
}
