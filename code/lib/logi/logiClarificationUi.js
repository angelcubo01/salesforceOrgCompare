/** Shows a single question at a time; no response is selected automatically. */
export function showLogiClarification({ questions, mount, root, t, escapeHtml, onInterrupt }) {
  if (!mount || !root || !Array.isArray(questions) || !questions.length) return Promise.resolve(null);
  return new Promise((resolve) => {
    const answers = questions.map(() => ({ choice: null, custom: '' }));
    let index = 0;
    let done = false;
    const card = document.createElement('section');
    card.className = 'logi-clarification ph-no-capture';
    card.setAttribute('role', 'group');
    card.setAttribute('aria-label', t('logi.framework.clarify.title'));
    const finish = (result) => {
      if (done) return;
      done = true;
      root.removeEventListener('sfoc-logi-approval-cancel', interrupt);
      card.remove();
      resolve(result);
    };
    const cancel = () => finish(null);
    const interrupt = () => { onInterrupt?.(); finish(null); };
    const isAnswered = (answer) => answer.choice === 0 || answer.choice === 1 || (answer.choice === 'custom' && Boolean(answer.custom.trim()));
    const render = (focusStep = '') => {
      const current = questions[index];
      const answer = answers[index];
      card.innerHTML = `
        <div class="logi-clarification-head">
          <span class="logi-clarification-eyebrow"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 14 9l6 2-6 2-2 6-2-6-6-2 6-2 2-6Z"/><path d="M19 3v4M17 5h4"/></svg>${escapeHtml(t('logi.framework.clarify.title'))}</span>
          <div class="logi-clarification-nav" role="group" aria-label="${escapeHtml(t('logi.framework.clarify.navigation'))}">
            <button type="button" data-step="previous" aria-label="${escapeHtml(t('logi.framework.clarify.previous'))}" ${index === 0 ? 'disabled' : ''}>←</button>
            <span aria-live="polite">${index + 1} / ${questions.length}</span>
            <button type="button" data-step="next" aria-label="${escapeHtml(t('logi.framework.clarify.next'))}" ${index === questions.length - 1 ? 'disabled' : ''}>→</button>
            <button type="button" class="logi-clarification-close" aria-label="${escapeHtml(t('logi.framework.clarify.dismiss'))}">×</button>
          </div>
        </div>
        <fieldset class="logi-clarification-question">
          <legend>${escapeHtml(current.question)}</legend>
          ${current.options.map((option, i) => `<label class="logi-clarification-choice">
            <input type="radio" name="logi-clarification-option" value="${i}" ${answer.choice === i ? 'checked' : ''} />
            <span class="logi-clarification-choice-copy"><span class="logi-clarification-choice-title">${escapeHtml(option.label)}${i === 0 ? ` <span class="logi-clarification-recommended">${escapeHtml(t('logi.framework.clarify.recommended'))}</span>` : ''}</span>${option.description ? `<span class="logi-clarification-description">${escapeHtml(option.description)}</span>` : ''}</span>
          </label>`).join('')}
          <textarea class="logi-clarification-custom" maxlength="2000" rows="1" aria-label="${escapeHtml(t('logi.framework.clarify.other'))}" placeholder="${escapeHtml(t('logi.framework.clarify.placeholder'))}"></textarea>
        </fieldset>
        <div class="logi-clarification-footer"><button type="button" class="logi-clarification-cancel">${escapeHtml(t('logi.framework.clarify.notNow'))}</button><button type="button" class="logi-clarification-submit" ${(index === questions.length - 1 ? answers.every(isAnswered) : isAnswered(answer)) ? '' : 'disabled'}>${escapeHtml(t(index === questions.length - 1 ? 'logi.framework.clarify.send' : 'logi.framework.clarify.continue'))}</button></div>`;
      const textarea = card.querySelector('.logi-clarification-custom');
      textarea.value = answer.choice === 'custom' ? answer.custom : '';
      const submit = card.querySelector('.logi-clarification-submit');
      const updateSubmit = () => { submit.disabled = index === questions.length - 1 ? !answers.every(isAnswered) : !isAnswered(answer); };
      card.querySelectorAll('input[name="logi-clarification-option"]').forEach((input) => {
        input.addEventListener('change', () => {
          answer.choice = Number(input.value);
          textarea.value = '';
          updateSubmit();
        });
      });
      textarea.addEventListener('input', () => {
        answer.custom = textarea.value;
        answer.choice = 'custom';
        card.querySelectorAll('input[name="logi-clarification-option"]').forEach((input) => { input.checked = false; });
        updateSubmit();
      });
      card.querySelector('[data-step="previous"]').addEventListener('click', () => { if (index > 0) { index -= 1; render('previous'); } });
      card.querySelector('[data-step="next"]').addEventListener('click', () => { if (index < questions.length - 1) { index += 1; render('next'); } });
      card.querySelector('.logi-clarification-cancel').addEventListener('click', cancel);
      card.querySelector('.logi-clarification-close').addEventListener('click', cancel);
      submit.addEventListener('click', () => {
        if (index < questions.length - 1) { if (isAnswered(answer)) { index += 1; render('next'); } return; }
        if (!answers.every(isAnswered)) return;
        finish(questions.map((question, i) => ({
          question: question.question,
          answer: answers[i].choice === 'custom' ? answers[i].custom.trim() : question.options[answers[i].choice].label,
          selection: answers[i].choice === 'custom' ? 'custom' : 'option',
          ...(typeof answers[i].choice === 'number' ? { optionIndex: answers[i].choice } : {})
        })));
      });
      if (focusStep) (card.querySelector(`[data-step="${focusStep}"]:not(:disabled)`) || card.querySelector('[data-step]:not(:disabled)') || card.querySelector('input'))?.focus();
    };
    root.addEventListener('sfoc-logi-approval-cancel', interrupt, { once: true });
    card.addEventListener('keydown', (event) => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); cancel(); } });
    render();
    mount.appendChild(card);
    card.scrollIntoView?.({ block: 'nearest' });
    requestAnimationFrame(() => { if (!done) card.querySelector('input')?.focus(); });
  });
}
