import { matchesSfocConfirmationText, requiresTypedOrgConfirmation } from '../../ui/sfocModal.js';

/** An in-panel, one-shot approval. No code or organization data is logged. */
export function showLogiExecutionApproval({ mount, root, context, action, risk, t, escapeHtml, isStillValid }) {
  if (!mount || !root || !context?.id || typeof isStillValid !== 'function') return Promise.resolve(false);
  return new Promise((resolve) => {
    const word = t('modal.confirmationWord');
    const needsTyped = requiresTypedOrgConfirmation(context.org?.isSandbox, action.risk);
    const card = document.createElement('section');
    card.className = `logi-advisor-approval-card logi-advisor-execution-approval logi-advisor-execution-approval--${risk === 'red' ? 'red' : 'warning'} ph-no-capture`;
    card.setAttribute('role', 'group');
    card.setAttribute('aria-labelledby', 'logiExecutionApprovalTitle');
    card.innerHTML = `
      <div class="logi-advisor-approval-card-icon" aria-hidden="true">!</div>
      <div class="logi-advisor-approval-panel">
        <h3 id="logiExecutionApprovalTitle">${escapeHtml(t('logi.framework.execution.confirmTitle'))}</h3>
        <p class="logi-advisor-approval-reason">${escapeHtml(action.description || '')}</p>
        <dl class="logi-advisor-approval-meta">
          <dt>${escapeHtml(t('modal.targetEnvironment'))}</dt><dd>${escapeHtml(context.label)} · ${escapeHtml(context.environment.label)}</dd>
          <dt>${escapeHtml(t('logi.framework.execution.action'))}</dt><dd>${escapeHtml(action.confirmLabel || '')}</dd>
        </dl>
        <p class="logi-advisor-approval-reason">${escapeHtml(t(needsTyped ? 'modal.riskProductionNote' : 'modal.riskStandardNote'))}</p>
        <div class="logi-advisor-execution-preview"></div>
        ${needsTyped ? `<label class="logi-advisor-execution-confirm-label">${escapeHtml(t('modal.typeToConfirm', { value: word }))}<input class="logi-advisor-execution-confirm-input" type="text" autocomplete="off" placeholder="${escapeHtml(word)}" /></label>` : ''}
        <div class="logi-advisor-approval-actions">
          <button type="button" class="logi-advisor-approval-deny">${escapeHtml(t('common.cancel'))}</button>
          <button type="button" class="logi-advisor-approval-approve"${needsTyped ? ' disabled' : ''}>${escapeHtml(action.confirmLabel || t('modal.continue'))}</button>
        </div>
      </div>`;
    if (action.preview) {
      const details = document.createElement('details');
      details.className = 'logi-advisor-execution-details';
      const summary = document.createElement('summary');
      summary.textContent = t('logi.framework.execution.reviewDetails');
      const pre = document.createElement('pre');
      pre.className = 'logi-advisor-approval-query';
      pre.textContent = String(action.preview);
      details.append(summary, pre);
      card.querySelector('.logi-advisor-execution-preview')?.appendChild(details);
    }
    const input = card.querySelector('.logi-advisor-execution-confirm-input');
    const approve = card.querySelector('.logi-advisor-approval-approve');
    const deny = card.querySelector('.logi-advisor-approval-deny');
    let done = false;
    const cleanup = (accepted) => {
      if (done) return;
      done = true;
      root.removeEventListener('sfoc-logi-approval-cancel', onCancel);
      card.remove();
      resolve(accepted);
    };
    const onCancel = () => cleanup(false);
    root.addEventListener('sfoc-logi-approval-cancel', onCancel, { once: true });
    card.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') { event.preventDefault(); cleanup(false); }
      if (event.key === 'Enter' && event.target === input && !approve.disabled) { event.preventDefault(); approve.click(); }
    });
    input?.addEventListener('input', () => { approve.disabled = !matchesSfocConfirmationText(input.value, word); });
    deny.addEventListener('click', () => cleanup(false));
    approve.addEventListener('click', async () => {
      if (approve.disabled || (needsTyped && !matchesSfocConfirmationText(input?.value, word))) return;
      approve.disabled = true;
      try { cleanup(await isStillValid() === true); } catch { cleanup(false); }
    });
    mount.appendChild(card);
    card.scrollIntoView?.({ block: 'nearest' });
    requestAnimationFrame(() => { if (!done) (input || deny).focus(); });
  });
}
