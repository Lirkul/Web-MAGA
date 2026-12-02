import { api, escapeHtml, icon } from './ui.js';

export function lookupField(name, label, placeholder) {
  const inputId = `loan-${name}`;
  const listId = `${inputId}-options`;
  return `<div class="lookup" data-lookup="${name}">
    <label for="${inputId}">${label}</label>
    <span class="input-icon">${icon('search')}
      <input id="${inputId}" name="${name}" type="search" placeholder="${placeholder}" autocomplete="off" required
        role="combobox" aria-controls="${listId}" aria-expanded="false" aria-autocomplete="list">
    </span>
    <div class="lookup-results" popover="manual" hidden>
      <div id="${listId}" class="lookup-list" role="listbox" aria-label="${label}"></div>
      <div class="lookup-message" role="status" hidden></div>
    </div>
  </div>`;
}

export function bindLookup(group, { path, filters, describe, selectionMessage }, signal) {
  const input = group.querySelector('input');
  const results = group.querySelector('.lookup-results');
  const list = group.querySelector('.lookup-list');
  const message = group.querySelector('.lookup-message');
  const canOpenPopover = typeof results.showPopover === 'function';
  const viewport = window.visualViewport;
  let highlighted;
  let request;
  let timer;

  function showMessage(text) {
    message.textContent = text;
    message.hidden = !text;
  }

  function positionResults() {
    if (!canOpenPopover || results.hidden) return;
    const anchor = input.getBoundingClientRect();
    const gap = 5;
    const viewportTop = viewport?.offsetTop ?? 0;
    const viewportBottom = viewportTop + (viewport?.height ?? window.innerHeight);
    const spaceBelow = viewportBottom - anchor.bottom - gap - 8;
    const spaceAbove = anchor.top - viewportTop - gap - 8;
    const above = spaceBelow < 56 && spaceAbove > spaceBelow;
    const space = Math.max(0, above ? spaceAbove : spaceBelow);
    results.style.left = `${anchor.left}px`;
    results.style.width = `${anchor.width}px`;
    results.style.setProperty('--lookup-space', `${space}px`);
    const top = above ? anchor.top - gap - results.offsetHeight : anchor.bottom + gap;
    results.style.top = `${top}px`;
  }

  function stopSearch() {
    clearTimeout(timer);
    request?.abort();
  }

  function highlight(option) {
    highlighted?.setAttribute('aria-selected', 'false');
    highlighted = option;
    if (option) {
      input.setAttribute('aria-activedescendant', option.id);
      option.setAttribute('aria-selected', 'true');
      option.scrollIntoView({ block: 'nearest' });
    } else {
      input.removeAttribute('aria-activedescendant');
    }
  }

  function dismiss() {
    stopSearch();
    highlight(null);
    if (canOpenPopover && !results.hidden) results.hidePopover();
    results.hidden = true;
    input.setAttribute('aria-expanded', 'false');
  }

  function choose(option) {
    if (!option || option.getAttribute('aria-disabled') === 'true') return;
    input.value = option.querySelector('strong').textContent;
    input.dataset.selectedId = option.dataset.id;
    input.setCustomValidity('');
    dismiss();
  }

  async function load() {
    request = new AbortController();
    const activeSignal = AbortSignal.any([signal, request.signal]);
    try {
      const { data, pagination } = await api(path, {
        query: { ...filters, search: input.value.trim(), limit: 15 },
        signal: activeSignal,
      });
      if (activeSignal.aborted) return;
      list.innerHTML = data.map((item, index) => {
        const { title, detail, unavailable = false } = describe(item);
        return `<div class="lookup-option" id="${list.id}-${index}" data-id="${escapeHtml(item.id)}" role="option"
          aria-selected="false" aria-disabled="${unavailable}">
          <strong>${escapeHtml(title)}</strong>
          <span>${escapeHtml(detail)}</span>
        </div>`;
      }).join('');
      const more = pagination.total > data.length;
      showMessage(data.length === 0 ? 'Ничего не найдено' : more ? 'Уточните запрос, чтобы увидеть нужные варианты.' : '');
      positionResults();
    } catch (error) {
      if (!activeSignal.aborted) {
        showMessage(error.message);
        positionResults();
      }
    }
  }

  function search(delay = 0) {
    stopSearch();
    highlight(null);
    list.replaceChildren();
    showMessage('Поиск…');
    if (results.hidden) {
      results.hidden = false;
      if (canOpenPopover) results.showPopover();
    }
    input.setAttribute('aria-expanded', 'true');
    positionResults();
    timer = setTimeout(load, delay);
  }

  input.setCustomValidity(selectionMessage);
  input.addEventListener('focus', () => {
    if (!input.dataset.selectedId) search();
  });
  input.addEventListener('click', () => {
    if (results.hidden && !input.dataset.selectedId) search();
  });
  input.addEventListener('blur', dismiss);
  input.addEventListener('input', () => {
    delete input.dataset.selectedId;
    input.setCustomValidity(selectionMessage);
    search(220);
  });

  input.addEventListener('keydown', (event) => {
    if (event.isComposing) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      choose(highlighted);
    }
    if (event.key === 'Escape' && !results.hidden) {
      event.preventDefault();
      dismiss();
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    if (results.hidden) {
      search();
      return;
    }
    const options = [...list.querySelectorAll('[aria-disabled="false"]')];
    if (!options.length) return;
    const index = options.indexOf(highlighted);
    const direction = event.key === 'ArrowDown' ? 1 : -1;
    const next = index < 0 && direction < 0 ? options.length - 1 : index + direction;
    highlight(options[Math.max(0, Math.min(next, options.length - 1))]);
  });

  // Сохраняем фокус в поле до обработки выбора мышью или касанием.
  list.addEventListener('mousedown', (event) => {
    if (event.target.closest('[role="option"]')) event.preventDefault();
  });
  list.addEventListener('click', (event) => choose(event.target.closest('[role="option"]')));
  if (canOpenPopover) {
    window.addEventListener('resize', positionResults, { signal });
    window.addEventListener('scroll', positionResults, { capture: true, passive: true, signal });
    viewport?.addEventListener('resize', positionResults, { signal });
    viewport?.addEventListener('scroll', positionResults, { signal });
  }
  signal.addEventListener('abort', dismiss, { once: true });
}
