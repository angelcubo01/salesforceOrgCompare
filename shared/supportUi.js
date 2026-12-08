import { t, getCurrentLang } from './i18n.js';
import { mountSfocOverlay, unmountSfocOverlay } from './overlayStack.js';
import { renderSupportContent } from './supportRichContent.js';
import {
  SUPPORT_MESSAGE_TYPE, SUPPORT_STATE_KEY, SUPPORT_AVAILABILITY_KEY,
  SUPPORT_KINDS, SUPPORT_TEXT_LIMIT, SUPPORT_SUBJECT_LIMIT, emptySupportState, supportInitialDescription
} from './supportContract.js';

const HEADSET = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 13v-1a8 8 0 0 1 16 0v5a4 4 0 0 1-4 4h-3"/><rect x="3" y="12" width="4" height="7" rx="2"/><rect x="17" y="12" width="4" height="7" rx="2"/></svg>';
const HELP_BUTTONS = '#appHelpBtn, #workbenchHelpBtn, #openPopupHelpBtn, #apexCovViewerHelp, [data-tab-help]';
let state = { ...emptySupportState(), available: false, unreadCount: 0 };
let initialized = false;
let modal = null;
let view = 'inbox';
let toolContext = 'Home';
let activeTicketId = null;
let threadEpoch = 0;
let threadLoaded = false;
let messageSignature = '';
let messagePoll = null;
let readPending = false;
let submitting = false;
let refreshing = false;
let draftWrite = Promise.resolve();
let threadStatus = '';
let selectedRating = 0;
let feedbackPending = false;
const accessPoints = new Set();

async function request(action, data = {}) {
  let response;
  try { response = await chrome.runtime.sendMessage({ type: SUPPORT_MESSAGE_TYPE, action, ...data }); }
  catch { throw Object.assign(new Error('network'), { code: 'network' }); }
  if (!response?.ok) throw Object.assign(new Error(response?.code || 'network'), { code: response?.code || 'network' });
  return response.value;
}

function node(tag, className = '', text) {
  const element = document.createElement(tag);
  element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}
function button(text, onClick) {
  const element = node('button', '', text);
  element.type = 'button';
  element.addEventListener('click', onClick);
  return element;
}
function isOpen() { return modal && !modal.classList.contains('hidden'); }
function content() { return modal.querySelector('[data-support-content]'); }
function showError(error) {
  if (!isOpen()) return;
  const key = `support.error.${error?.code || 'server'}`;
  const translated = t(key);
  modal.querySelector('[data-support-error]').textContent = translated === key ? t('support.error.server') : translated;
}
function clearError() { if (modal) modal.querySelector('[data-support-error]').textContent = ''; }
function dateLabel(value) {
  if (!value || !Number.isFinite(Date.parse(value))) return '';
  return new Intl.DateTimeFormat(getCurrentLang(), { dateStyle: 'short', timeStyle: 'short' }).format(new Date(value));
}
function ticketTitle(ticketId) {
  return state.subjects?.[ticketId] || t('support.ticket', { id: String(ticketId).slice(0, 8) });
}
function statusLabel(status) {
  const key = `support.status.${status}`;
  return t(key) === key ? t('support.status.open') : t(key);
}

function decorateBadges(root = document) {
  const selector = `${HELP_BUTTONS}, [data-support-entry]`;
  const buttons = [...root.querySelectorAll(selector)];
  if (root instanceof Element && root.matches(selector)) buttons.push(root);
  const unread = state.available && state.unreadCount > 0;
  for (const element of buttons) {
    element.classList.toggle('sfoc-support-unread', unread);
    const descriptions = (element.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean)
      .filter((id) => id !== 'sfocSupportUnreadStatus');
    if (unread) descriptions.push('sfocSupportUnreadStatus');
    if (descriptions.length) element.setAttribute('aria-describedby', descriptions.join(' '));
    else element.removeAttribute('aria-describedby');
  }
}

function applyState(value) {
  if (!value) return;
  state = { ...emptySupportState(), ...value };
  const status = document.getElementById('sfocSupportUnreadStatus');
  const statusText = state.available && state.unreadCount ? t('support.unread', { count: state.unreadCount }) : '';
  if (status && status.textContent !== statusText) status.textContent = statusText;
  for (const access of accessPoints) {
    access.button.hidden = !state.available || access.visible?.() === false;
    access.button.querySelector('span').textContent = t('support.title');
    access.onStateChange?.(state.available);
  }
  decorateBadges();
  if (isOpen() && !state.available) {
    stopThread();
    content().replaceChildren(node('p', '', t('support.error.unavailable')));
    setSubmitting(false);
    modal.querySelectorAll('nav button').forEach((el) => { el.disabled = true; });
  } else if (isOpen() && view === 'inbox' && !submitting) {
    renderInbox();
  } else if (isOpen() && view === 'thread') {
    updateThreadStatus();
  }
}

async function refreshSnapshot() {
  try { applyState(await request('snapshot')); } catch { /* Offline badges retain their last known state. */ }
}
async function refresh({ interactive = false, force = false } = {}) {
  if (refreshing) return;
  refreshing = true;
  try {
    await refreshSnapshot();
    if (state.available) applyState(await request('sync', { interactive, force }));
  } catch (error) { if (interactive) showError(error); }
  finally { refreshing = false; }
}

export function initSupportUi() {
  if (initialized) return;
  initialized = true;
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = chrome.runtime.getURL('shared/supportUi.css');
  document.head.appendChild(style);
  const unread = node('span', 'sfoc-support-sr');
  unread.id = 'sfocSupportUnreadStatus';
  unread.setAttribute('role', 'status');
  document.body.appendChild(unread);
  new MutationObserver((changes) => {
    for (const change of changes) for (const added of change.addedNodes) {
      if (added instanceof Element && (added.matches(HELP_BUTTONS) || added.querySelector(HELP_BUTTONS))) decorateBadges(added);
    }
  }).observe(document.body, { childList: true, subtree: true });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && [SUPPORT_STATE_KEY, SUPPORT_AVAILABILITY_KEY, 'sfocPosthogFeatureFlagsSnapshot'].some((key) => changes[key])) {
      void refreshSnapshot();
    }
  });
  window.addEventListener('focus', () => { void refresh({ force: true }); if (isOpen() && view === 'thread') void pollMessages(); });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { void refresh({ force: true }); if (isOpen() && view === 'thread') void pollMessages(); }
  });
  setInterval(() => { if (!document.hidden) void refresh(); }, 60000);
  void refresh({ force: true });
}

/** Adds an access point to a help footer. All access points share one inbox. */
export function mountSupportAccess({ footer, tool = () => 'Home', visible = () => true, onStateChange } = {}) {
  if (!footer) return null;
  initSupportUi();
  const existing = footer.querySelector('[data-support-entry]');
  if (existing) return existing;
  const entry = button('', () => { void openSupportModal(typeof tool === 'function' ? tool() : tool); });
  entry.className = 'sfoc-support-entry';
  entry.dataset.supportEntry = '1';
  entry.setAttribute('aria-haspopup', 'dialog');
  entry.innerHTML = HEADSET;
  const label = node('span', '', t('support.title'));
  label.dataset.i18n = 'support.title';
  entry.appendChild(label);
  entry.hidden = !state.available || !visible();
  footer.prepend(entry);
  accessPoints.add({ button: entry, visible, onStateChange });
  decorateBadges(footer);
  return entry;
}

export function isSupportUiAvailable() { return state.available; }

function ensureModal() {
  if (modal) return modal;
  modal = node('div', 'sfoc-support-overlay hidden ph-no-capture sfoc-no-replay');
  modal.id = 'sfocSupportModal';
  modal.setAttribute('aria-hidden', 'true');
  const panel = node('section', 'sfoc-support-panel');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-labelledby', 'sfocSupportTitle');
  const header = node('header', 'sfoc-support-header');
  const icon = node('span'); icon.innerHTML = HEADSET;
  const title = node('h2', '', t('support.title')); title.id = 'sfocSupportTitle';
  const close = button('×', closeSupportModal);
  close.dataset.supportClose = '1';
  close.setAttribute('aria-label', t('support.close'));
  header.append(icon, title, close);
  const nav = node('nav', 'sfoc-support-nav');
  nav.setAttribute('aria-label', t('support.title'));
  const inbox = button(t('support.inbox'), () => { showInbox(); });
  inbox.dataset.supportInbox = '1';
  const create = button(t('support.new'), showNewTicket);
  create.dataset.supportNew = '1';
  nav.append(inbox, create);
  const error = node('p', 'sfoc-support-error');
  error.dataset.supportError = '1'; error.setAttribute('role', 'alert');
  const body = node('div', 'sfoc-support-content'); body.dataset.supportContent = '1';
  panel.append(header, nav, error, body);
  modal.appendChild(panel);
  document.body.appendChild(modal);
  modal.addEventListener('click', (event) => { if (event.target === modal) closeSupportModal(); });
  return modal;
}

export async function openSupportModal(tool = 'Home') {
  initSupportUi();
  if (isOpen()) return;
  toolContext = tool;
  ensureModal();
  modal.querySelector('#sfocSupportTitle').textContent = t('support.title');
  modal.querySelector('[data-support-close]').setAttribute('aria-label', t('support.close'));
  modal.querySelector('[data-support-inbox]').textContent = t('support.inbox');
  modal.querySelector('[data-support-new]').textContent = t('support.new');
  modal.querySelectorAll('nav button').forEach((el) => { el.disabled = false; });
  mountSfocOverlay(modal, {
    initialFocus: modal.querySelector('[data-support-close]'),
    onEscape: closeSupportModal
  });
  view = 'inbox';
  clearError();
  content().replaceChildren(node('p', '', t('support.loading')));
  await refreshSnapshot();
  if (!isOpen()) return;
  if (!state.available) { applyState(state); return; }
  if (state.selectedTicketId) showThread(state.selectedTicketId);
  else renderInbox();
  await refresh({ interactive: true, force: true });
}

function stopThread() {
  threadEpoch += 1;
  threadLoaded = false;
  messageSignature = '';
  threadStatus = '';
  selectedRating = 0;
  if (messagePoll) clearInterval(messagePoll);
  messagePoll = null;
}
export function closeSupportModal() {
  if (!isOpen()) return;
  stopThread();
  unmountSfocOverlay(modal);
}
function updateNav() {
  modal.querySelector('[data-support-inbox]').setAttribute('aria-pressed', String(view !== 'new'));
  modal.querySelector('[data-support-new]').setAttribute('aria-pressed', String(view === 'new'));
}
function showInbox() {
  stopThread();
  view = 'inbox'; activeTicketId = null;
  void request('select', { ticketId: null }).catch(showError);
  clearError(); renderInbox();
  void refresh({ interactive: true, force: true });
}
function renderInbox() {
  if (!isOpen() || !state.available || view !== 'inbox') return;
  updateNav();
  const body = content();
  const refreshButton = button(t('support.refresh'), () => { clearError(); void refresh({ interactive: true, force: true }); });
  body.replaceChildren(refreshButton);
  if (!state.tickets.length) { body.appendChild(node('p', '', t('support.empty'))); return; }
  const list = node('div', 'sfoc-support-ticket-list');
  for (const ticket of state.tickets) {
    const item = button('', () => showThread(ticket.id));
    item.className = 'sfoc-support-ticket';
    item.dataset.supportTicket = ticket.id;
    if (ticket.unread_count > 0) {
      item.classList.add('sfoc-support-unread');
      item.setAttribute('aria-describedby', 'sfocSupportUnreadStatus');
    }
    item.append(
      node('span', 'sfoc-support-ticket-title', ticketTitle(ticket.id)),
      node('span', 'sfoc-support-meta', `${statusLabel(ticket.status)} · ${dateLabel(ticket.last_message_at)}`),
      node('span', 'sfoc-support-preview', (ticket.message_count === 1
        ? supportInitialDescription(ticket.last_message, state.subjects?.[ticket.id])
        : ticket.last_message).slice(0, 500))
    );
    list.appendChild(item);
  }
  body.appendChild(list);
}

function field(labelKey, name, { value = '', type = 'text', maxLength, multiline = false, required = false } = {}) {
  const label = node('label', 'sfoc-support-field');
  const input = node(multiline ? 'textarea' : 'input');
  input.name = name;
  if (!multiline) input.type = type;
  input.value = value;
  if (maxLength) input.maxLength = maxLength;
  input.required = required;
  label.append(node('span', '', t(labelKey)), input);
  return { label, input };
}
function writeDraft(value) {
  draftWrite = request('draft', { value }).catch((error) => { showError(error); throw error; });
  void draftWrite.catch(() => {});
  return draftWrite;
}
function setSubmitting(value) {
  submitting = value;
  if (!modal) return;
  modal.querySelectorAll('nav button, button[data-support-back]').forEach((el) => { el.disabled = value || !state.available; });
  modal.querySelectorAll('.sfoc-support-form button[type="submit"], .sfoc-support-composer button[type="submit"]').forEach((el) => {
    el.disabled = value || !state.available;
    el.textContent = t(value ? 'support.sending' : view === 'new' ? 'support.create' : 'support.send');
  });
}

function showNewTicket() {
  if (submitting) return;
  stopThread(); view = 'new'; activeTicketId = null;
  void request('select', { ticketId: null }).catch(showError);
  clearError(); updateNav();
  const form = node('form', 'sfoc-support-form');
  const savedContact = state.draft.contact || state.contact;
  const email = field('support.email', 'email', { value: savedContact.email, type: 'email', maxLength: 254, required: true });
  email.input.autocomplete = 'email';
  const name = field('support.name', 'name', { value: savedContact.name, maxLength: 100 });
  name.input.autocomplete = 'name';
  const contact = node('div', 'sfoc-support-contact'); contact.append(email.label, name.label);
  const subject = field('support.subject', 'subject', { value: state.draft.subject, maxLength: SUPPORT_SUBJECT_LIMIT, required: true });
  const kindLabel = node('label', 'sfoc-support-field');
  const kind = node('select'); kind.name = 'kind';
  for (const value of SUPPORT_KINDS) {
    const option = node('option', '', t(`support.kind.${value}`)); option.value = value; kind.appendChild(option);
  }
  kind.value = state.draft.kind;
  kindLabel.append(node('span', '', t('support.kind')), kind);
  const description = field('support.description', 'description', { value: state.draft.description, multiline: true, maxLength: SUPPORT_TEXT_LIMIT, required: true });
  const disclosure = node('p', 'sfoc-support-disclosure', t('support.disclosure'));
  const submit = node('button', '', t('support.create')); submit.type = 'submit';
  form.append(contact, subject.label, kindLabel, description.label, disclosure, submit);
  const draft = () => ({
    subject: subject.input.value, kind: kind.value, description: description.input.value,
    contact: { email: email.input.value, name: name.input.value }
  });
  form.addEventListener('input', () => { void writeDraft(draft()); });
  form.addEventListener('change', () => { void writeDraft(draft()); });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submitting || !form.reportValidity()) return;
    clearError(); setSubmitting(true);
    try {
      const value = draft();
      await writeDraft(value);
      const result = await request('send', { value: { ...value, tool: toolContext, language: getCurrentLang() } });
      await refreshSnapshot();
      if (isOpen()) showThread(result.ticket_id);
      void refresh({ interactive: true, force: true });
    } catch (error) { showError(error); }
    finally { setSubmitting(false); }
  });
  content().replaceChildren(form);
}

function showThread(ticketId) {
  stopThread();
  view = 'thread'; activeTicketId = ticketId;
  void request('select', { ticketId }).catch(showError);
  clearError(); updateNav();
  const back = button(t('support.back'), showInbox); back.dataset.supportBack = '1';
  const heading = node('h3', 'sfoc-support-thread-heading', ticketTitle(ticketId));
  const status = node('div', 'sfoc-support-status');
  status.dataset.supportStatus = '1';
  status.setAttribute('role', 'status');
  const feedback = node('section', 'sfoc-support-feedback');
  feedback.dataset.supportFeedback = '1';
  feedback.hidden = true;
  const messages = node('div', 'sfoc-support-messages');
  messages.dataset.supportMessages = '1';
  messages.setAttribute('role', 'log');
  messages.setAttribute('aria-label', ticketTitle(ticketId));
  messages.setAttribute('aria-live', 'polite');
  messages.tabIndex = 0;
  messages.appendChild(node('p', '', t('support.loading')));
  messages.addEventListener('scroll', () => {
    messages.dataset.followBottom = String(messages.scrollHeight - messages.scrollTop - messages.clientHeight < 32);
    void markVisibleRead();
  });
  messages.addEventListener('sfoc:support-image-loaded', () => {
    if (messages.dataset.followBottom === 'true') messages.scrollTop = messages.scrollHeight;
  });
  const form = node('form', 'sfoc-support-composer');
  const reply = field('support.reply', 'reply', { value: state.replies[ticketId] || '', multiline: true, maxLength: SUPPORT_TEXT_LIMIT, required: true });
  const submit = node('button', '', t('support.send')); submit.type = 'submit';
  form.append(reply.label, submit);
  reply.input.addEventListener('input', () => { void writeDraft({ ticketId, text: reply.input.value }); });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submitting || !form.reportValidity()) return;
    clearError(); setSubmitting(true);
    const text = reply.input.value;
    try {
      await writeDraft({ ticketId, text });
      await request('send', { value: { ticketId, text } });
      if (activeTicketId === ticketId && reply.input.value === text) reply.input.value = '';
      await refreshSnapshot();
      if (activeTicketId === ticketId && isOpen()) await pollMessages();
      void refresh({ interactive: true, force: true });
    } catch (error) { showError(error); }
    finally { setSubmitting(false); }
  });
  content().replaceChildren(back, heading, status, messages, feedback, form);
  updateThreadStatus();
  void pollMessages();
  messagePoll = setInterval(() => { if (!document.hidden) void pollMessages(); }, 5000);
}

let messagesPending = false;
function updateThreadStatus(nextStatus) {
  if (!isOpen() || view !== 'thread') return;
  if (nextStatus) threadStatus = nextStatus;
  if (!threadStatus) threadStatus = state.tickets.find((ticket) => ticket.id === activeTicketId)?.status || '';
  const status = modal.querySelector('[data-support-status]');
  const feedback = modal.querySelector('[data-support-feedback]');
  if (!status || !feedback) return;
  if (!threadStatus) { status.hidden = true; feedback.hidden = true; return; }
  status.hidden = false;
  const label = statusLabel(threadStatus);
  const hintKey = `support.statusHint.${threadStatus}`;
  const hint = t(hintKey);
  status.className = `sfoc-support-status sfoc-support-status--${['new', 'open', 'pending', 'on_hold', 'resolved'].includes(threadStatus) ? threadStatus : 'open'}`;
  status.replaceChildren(node('strong', 'sfoc-support-status-label', label), node('span', '', hint === hintKey ? '' : hint));
  feedback.hidden = threadStatus !== 'resolved';
  if (feedback.hidden) return;
  const submitted = state.feedback?.[activeTicketId];
  const key = `${activeTicketId}:${submitted?.rating || 0}`;
  if (feedback.dataset.renderKey === key) return;
  feedback.dataset.renderKey = key;
  feedback.replaceChildren();
  if (submitted) {
    feedback.append(node('strong', '', t('support.feedback.thanks')), node('span', 'sfoc-support-meta', t('support.feedback.rating', { rating: submitted.rating })));
  } else {
    const form = node('form', 'sfoc-support-rating-form');
    const question = node('strong', '', t('support.feedback.question'));
    const choices = node('div', 'sfoc-support-rating-choices');
    choices.setAttribute('role', 'radiogroup');
    choices.setAttribute('aria-label', t('support.feedback.question'));
    for (let rating = 1; rating <= 5; rating += 1) {
      const label = node('label', 'sfoc-support-rating-choice');
      const input = node('input');
      input.type = 'radio'; input.name = 'support-rating'; input.value = String(rating);
      input.checked = selectedRating === rating;
      input.setAttribute('aria-label', t('support.feedback.rating', { rating }));
      input.addEventListener('change', () => { selectedRating = rating; send.disabled = false; });
      label.append(input, node('span', '', String(rating)));
      choices.appendChild(label);
    }
    const send = node('button', '', t('support.feedback.send'));
    send.type = 'submit'; send.disabled = !selectedRating || feedbackPending;
    form.append(question, choices, send);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!selectedRating || feedbackPending) return;
      const ticketId = activeTicketId;
      feedbackPending = true; send.disabled = true; clearError();
      try {
        await request('feedback', { ticketId, rating: selectedRating });
        await refreshSnapshot();
      } catch (error) { showError(error); send.disabled = false; }
      finally { feedbackPending = false; }
    });
    feedback.appendChild(form);
  }
  feedback.appendChild(node('p', 'sfoc-support-disclosure', t('support.feedback.replyHint')));
}
async function pollMessages() {
  if (!isOpen() || view !== 'thread' || messagesPending || !state.available) return;
  const epoch = threadEpoch;
  const ticketId = activeTicketId;
  messagesPending = true;
  try {
    const result = await request('messages', { ticketId });
    if (!isOpen() || epoch !== threadEpoch) return;
    updateThreadStatus(result.status);
    const list = modal.querySelector('[data-support-messages]');
    const atBottom = !threadLoaded || list.scrollHeight - list.scrollTop - list.clientHeight < 32;
    list.dataset.followBottom = String(atBottom);
    const signature = JSON.stringify(result.messages);
    if (signature !== messageSignature) {
      messageSignature = signature;
      const oldTop = list.scrollTop;
      list.replaceChildren();
      for (const [index, message] of result.messages.entries()) {
        const article = node('article', `sfoc-support-message sfoc-support-message--${message.author_type}`);
        const displayText = index === 0 && message.author_type === 'customer'
          ? supportInitialDescription(message.content, state.subjects?.[ticketId])
          : message.content;
        article.append(
          node('span', 'sfoc-support-meta', `${message.author_type === 'customer' ? t('support.you') : t('support.team')} · ${dateLabel(message.created_at)}`),
          message.author_type === 'customer'
            ? node('p', '', displayText)
            : renderSupportContent(displayText, { unavailable: t('support.imageUnavailable'), richContent: message.rich_content })
        );
        list.appendChild(article);
      }
      list.scrollTop = atBottom ? list.scrollHeight : oldTop;
    }
    threadLoaded = true;
    await markVisibleRead();
  } catch (error) { if (epoch === threadEpoch) showError(error); }
  finally {
    messagesPending = false;
    // A previous ticket request may have finished after the user switched tickets.
    if (isOpen() && view === 'thread' && epoch !== threadEpoch) void pollMessages();
  }
}

async function markVisibleRead() {
  if (readPending || !threadLoaded || !isOpen() || view !== 'thread' || document.hidden || !document.hasFocus()) return;
  const list = modal.querySelector('[data-support-messages]');
  if (!list || list.scrollHeight - list.scrollTop - list.clientHeight >= 32) return;
  const ticketId = activeTicketId;
  if (!state.tickets.some((ticket) => ticket.id === ticketId && ticket.unread_count > 0)) return;
  readPending = true;
  try {
    await request('read', { ticketId });
    await refreshSnapshot();
    await refresh({ force: true });
  } catch (error) { showError(error); }
  finally { readPending = false; }
}
