import { t } from '../../../shared/i18n.js';
import { encodeLogiImage } from './logiImagePaste.js';
import { renderLogiMarkdown } from '../../../shared/logi/logiMarkdown.js';
import { MAX_LOGI_ATTACHMENT_CHARS, normalizeLogiTextFiles } from '../../../shared/logi/logiConversation.js';


export const lt = key => t(`external.logiConversation.${key}`);

export function node(tag, text, cls) {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (cls) el.className = cls;
  return el;
}

export function action(text, run) {
  const el = node('button', text, 'logi-library-button');
  el.type = 'button';
  el.addEventListener('click', run);
  return el;
}

export function labeled(text, field) {
  const label = node('label', null, 'logi-library-field');
  label.append(node('span', text), field);
  return label;
}

export function logiDialog(title, body) {
  const dialog = node('dialog', null, 'logi-library-dialog ph-no-capture');
  const heading = node('h2', title);
  heading.id = `logi-library-dialog-${crypto.randomUUID()}`;
  const close = action(lt('close'), () => dialog.close());
  const header = node('header');
  header.append(heading, close);
  dialog.setAttribute('aria-labelledby', heading.id);
  dialog.append(header, body);
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

const guideTopics = [
  {
    title: "external.logiGuide.text0",
    intro: "external.logiGuide.text1",
    items: [
      ["external.logiGuide.text2", "external.logiGuide.text3"],
      ["external.logiGuide.text4", "external.logiGuide.text5"]
    ]
  },
  {
    title: "external.logiGuide.text6",
    intro: "external.logiGuide.text7",
    items: [
      ["external.logiGuide.text8", "external.logiGuide.text9"],
      ["external.logiGuide.text10", "external.logiGuide.text11"],
      ["external.logiGuide.text12", "external.logiGuide.text13"],
      ["external.logiGuide.text14", "external.logiGuide.text15"],
      ["external.logiGuide.text16", "external.logiGuide.text17"],
      ["external.logiGuide.text18", "external.logiGuide.text19"],
      ["external.logiGuide.text20", "external.logiGuide.text21"],
      ["external.logiGuide.text22", "external.logiGuide.text23"]
    ]
  },
  {
    title: "external.logiGuide.text24",
    items: [
      ["external.logiGuide.text25", "external.logiGuide.text26"],
      ["external.logiGuide.text27", "external.logiGuide.text28"],
      ["external.logiGuide.text29", "external.logiGuide.text30"]
    ]
  },
  {
    title: "external.logiGuide.text31",
    items: [
      ["external.logiGuide.text32", "external.logiGuide.text33"],
      ["external.logiGuide.text34", "external.logiGuide.text35"],
      ["external.logiGuide.text36", "external.logiGuide.text37"]
    ]
  },
  {
    title: "external.logiGuide.text38",
    items: [
      ["external.logiGuide.text39", "external.logiGuide.text40"],
      ["external.logiGuide.text41", "external.logiGuide.text42"]
    ]
  }
];

export function openLogiGuide() {
  const body = node('div', null, 'logi-library-body logi-guide');
  guideTopics.forEach(({ title, intro, items }, index) => {
    const topic = node('details', null, 'logi-guide-topic');
    topic.open = index === 0;
    topic.append(node('summary', t(title)));
    const content = node('div', null, 'logi-guide-content');
    if (intro) content.append(node('p', t(intro)));
    const list = node('ul');
    for (const [label, text] of items) {
      const item = node('li');
      item.append(node('strong', t(label)), node('p', t(text)));
      list.append(item);
    }
    content.append(list);
    topic.append(content);
    body.append(topic);
  });
  return logiDialog(lt('guide'), body);
}

export async function reviewLogiFiles(files, existing, add) {
  const body = node('div', null, 'logi-library-body');
  const dialog = logiDialog(lt('attach'), body);
  body.append(node('p', lt('filesHelp')));
  const draft = [];
  let skipped = files.length > 14;
  for (const file of files.slice(0, 14)) {
    if (!dialog.open) return;
    try {
      if (file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(file.name)) {
        const url = await encodeLogiImage(file);
        if (!url) throw new Error('LOGI_IMAGE');
        const img = node('img');
        img.src = url;
        img.alt = file.name;
        const item = node('div', null, 'logi-library-image');
        item.append(img, node('span', file.name));
        draft.push({ item, image: url });
      } else if (/\.(txt|log|csv|tsv|md|json)$/i.test(file.name) || /^text\//i.test(file.type)) {
        const excerpt = await file.slice(0, MAX_LOGI_ATTACHMENT_CHARS).text();
        if (/\x00/.test(excerpt) || !excerpt.trim()) throw new Error('LOGI_TEXT_FILE');
        const textarea = node('textarea');
        textarea.value = excerpt.slice(0, MAX_LOGI_ATTACHMENT_CHARS);
        textarea.maxLength = MAX_LOGI_ATTACHMENT_CHARS;
        textarea.rows = 7;
        const item = node('div', null, 'logi-library-body');
        item.append(labeled(file.name, textarea));
        if (file.size > MAX_LOGI_ATTACHMENT_CHARS) {
          let start = 0;
          const controls = node('div', null, 'logi-library-tabs');
          const location = node('output');
          const sync = () => {
            previous.disabled = start === 0;
            next.disabled = start + MAX_LOGI_ATTACHMENT_CHARS >= file.size;
            location.textContent = `${Math.floor(start / MAX_LOGI_ATTACHMENT_CHARS) + 1} / ${Math.ceil(file.size / MAX_LOGI_ATTACHMENT_CHARS)}`;
          };
          const step = async (delta) => {
            start += delta * MAX_LOGI_ATTACHMENT_CHARS;
            const position = start;
            sync();
            try {
              const text = await file.slice(start, start + MAX_LOGI_ATTACHMENT_CHARS).text();
              if (position === start && dialog.open) textarea.value = text;
            } catch { if (position === start) textarea.value = ''; }
          };
          const previous = action(lt('previousExcerpt'), () => void step(-1));
          const next = action(lt('nextExcerpt'), () => void step(1));
          controls.append(previous, location, next);
          sync();
          item.prepend(controls);
        }
        draft.push({ item, name: file.name, textarea });
      } else skipped = true;
    } catch { skipped = true; }
  }
  if (!dialog.open) return;
  if (skipped || !draft.length) body.append(node('p', lt('someSkipped')));
  for (const entry of draft) {
    const remove = action(lt('remove'), () => entry.item.remove());
    entry.item.append(remove);
    body.append(entry.item);
  }
  body.append(action(lt('attach'), () => {
    const selected = draft.filter(entry => entry.item.isConnected);
    const images = selected.flatMap(entry => entry.image ? [entry.image] : []);
    const newFiles = selected.flatMap(entry => entry.textarea?.value.trim()
      ? [{ name: entry.name, text: entry.textarea.value }]
      : []);
    const textFiles = normalizeLogiTextFiles([...existing, ...newFiles]);
    // Keep the preview open on overflow so the user can choose the exact excerpt.
    if (textFiles.reduce((sum, file) => sum + file.text.length, 0) < [...existing, ...newFiles].reduce((sum, file) => sum + file.text.length, 0)) {
      body.querySelector('[role=status]')?.remove();
      const notice = node('p', lt('tooLarge'));
      notice.setAttribute('role', 'status');
      body.append(notice);
      return;
    }
    if (add({ images, textFiles }) !== false) dialog.close();
  }));
}

export function compareLogiVariants(variants, activeIndex, use) {
  const body = node('div', null, 'logi-library-body');
  const columns = node('div', null, 'logi-library-comparison');
  const dialog = logiDialog(lt('compare'), body);
  dialog.classList.add('logi-library-dialog--wide');
  const mobile = node('select', null, 'logi-library-compare-mobile');
  mobile.setAttribute('aria-label', lt('answer'));
  mobile.append(new Option(`${lt('answer')} 1`, '0'), new Option(`${lt('answer')} 2`, '1'));
  mobile.addEventListener('change', () => { columns.dataset.mobileChoice = mobile.value; });
  columns.dataset.mobileChoice = '0';
  body.append(mobile, columns);
  for (const [column, start] of [Math.max(0, activeIndex - 1), activeIndex].entries()) {
    const panel = node('section');
    panel.dataset.column = String(column);
    const select = node('select');
    select.setAttribute('aria-label', `${lt('answer')} ${column + 1}`);
    variants.forEach((_, index) => select.append(new Option(`${lt('answer')} ${index + 1}`, String(index))));
    select.value = String(start);
    const content = node('div', null, 'logi-advisor-msg-body--md');
    const render = () => { content.innerHTML = renderLogiMarkdown(variants[Number(select.value)].content); };
    select.addEventListener('change', render);
    render();
    panel.append(select, action(lt('use'), () => { use(Number(select.value)); dialog.close(); }), content);
    columns.append(panel);
  }
}
