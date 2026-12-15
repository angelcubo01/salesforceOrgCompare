export function createOrgDropdownView() {
  const container = document.createElement('div');
  container.className = 'org-cd';

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'org-cd-trigger';
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');

  const label = document.createElement('span');
  label.className = 'org-cd-label';
  trigger.append(label);

  const popup = document.createElement('div');
  popup.className = 'org-cd-popup ph-no-capture';
  popup.setAttribute('role', 'listbox');
  popup.hidden = true;
  container.append(trigger, popup);
  return { container, trigger, label, popup };
}

export function createOrgDropdownOption({ id, label, status, selected }) {
  const row = document.createElement('button');
  row.type = 'button';
  row.className = 'org-cd-row';
  row.setAttribute('role', 'option');
  row.setAttribute('aria-selected', String(selected));
  row.dataset.value = id;
  row.classList.toggle('is-selected', selected);
  row.classList.toggle('is-connected', status === 'active');
  row.classList.toggle('is-disconnected', status === 'expired');
  const name = document.createElement('span');
  name.className = 'org-cd-row-label';
  name.textContent = label;
  row.append(name);
  return row;
}
