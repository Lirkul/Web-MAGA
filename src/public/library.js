import { bindDateFields, dateField } from './calendar.js';
import { bindDialogs } from './dialogs.js';
import { api, escapeHtml, formatDate, formValues, icon, numbers, rubles, selectField, toIsoDate } from './ui.js';

const view = document.querySelector('#view');
const main = document.querySelector('#main');
const nav = document.querySelector('.navigation');
const sidebar = document.querySelector('#sidebar');
const menu = document.querySelector('#menu-toggle');
const connection = document.querySelector('#connection');
const toast = document.querySelector('#toast');

const sectionNames = { books: 'Каталог', readers: 'Читатели', loans: 'Выдачи', statistics: 'Статистика' };
const readerStatuses = [['active', 'Активен'], ['blocked', 'Заблокирован']];
const loanStatuses = [['active', 'На руках'], ['overdue', 'Просрочена'], ['returned', 'Возвращена']];
const statusColors = { active: 'good', blocked: 'bad', overdue: 'warn', returned: '' };
const pageSize = 10;

let rows = [];
let current;
let refresh = () => {};
let toastTimer;
let summaryRequest;

const dialogs = bindDialogs((message) => {
  if (message) {
    clearTimeout(toastTimer);
    toast.hidden = false;
    toast.textContent = message;
    toastTimer = setTimeout(() => { toast.hidden = true; }, 5000);
  }
  void refresh();
  void refreshSummary(current.signal);
});

function button(label, action, glyph, primary = false) {
  return `<button type="button" class="button${primary ? ' primary' : ''}" data-action="${action}">${glyph ? icon(glyph) : ''}${label}</button>`;
}

function heading(title, description, actions = '') {
  return `<header class="page-heading"><div><h1>${title}</h1><p>${description}</p></div>
    ${actions ? `<div class="heading-actions">${actions}</div>` : ''}</header>`;
}

function metric(id, glyph, label) {
  return `<div class="metric"><span class="metric-icon">${icon(glyph)}</span>
    <div><span class="metric-label">${label}</span><strong id="${id}">—</strong></div></div>`;
}

function catalogHeading() {
  return `<header class="hero">
    <div class="hero-copy">
      <h1>Каталог книг</h1>
      <p>Управление фондом и доступными экземплярами.</p>
      <div class="hero-actions">
        ${button('Добавить книгу', 'add-book', 'plus', true)}
        ${button('Импорт CSV', 'import', 'upload')}
      </div>
    </div>
    <img class="hero-art" src="/books.png" alt="" width="648" height="432">
  </header>
  <div class="metrics" aria-label="Сводка фонда">
    ${metric('all-books', 'book', 'Книг в каталоге')}
    ${metric('lent-books', 'loans', 'Экземпляров на руках')}
    ${metric('late-readers', 'clock', 'Читателей с просрочкой')}
  </div>`;
}

async function refreshSummary(viewSignal) {
  summaryRequest?.abort();
  summaryRequest = new AbortController();
  const signal = AbortSignal.any([viewSignal, summaryRequest.signal]);
  void api('health', { signal }).then(() => {
    connection.dataset.state = 'ok';
    connection.textContent = 'Система онлайн';
  }).catch((error) => {
    if (error.name === 'AbortError') return;
    connection.dataset.state = 'error';
    connection.textContent = 'Система недоступна';
  });

  const totalBooks = document.querySelector('#all-books');
  if (!totalBooks) return;
  const requests = [
    api('books', { query: { limit: 1 }, signal }),
    api('loans', { query: { status: 'active', limit: 1 }, signal }),
    api('loans', { query: { status: 'overdue', limit: 1 }, signal }),
    api('statistics/overdue-readers', { query: { limit: 1 }, signal }),
  ];
  const [books, active, overdue, readers] = (await Promise.allSettled(requests)).map((result) => result.value?.pagination.total);
  if (signal.aborted) return;
  const values = [books, active === undefined || overdue === undefined ? undefined : active + overdue, readers];
  const metrics = [totalBooks, document.querySelector('#lent-books'), document.querySelector('#late-readers')];
  metrics.forEach((element, index) => {
    element.textContent = values[index] === undefined ? '—' : numbers.format(values[index]);
  });
}

function searchField(name, label, placeholder, glyph, className) {
  return `<label class="input-icon ${className}">${icon(glyph)}
    <span class="sr-only">${label}</span><input type="search" name="${name}" placeholder="${placeholder}">
  </label>`;
}

function listPanel(title, filters) {
  return `<section class="panel" aria-labelledby="list-title">
    <header class="panel-heading"><h2 id="list-title">${title}</h2>
      <form class="filters" id="list-filters" aria-label="Фильтры">
        ${filters}<button type="submit" class="sr-only" tabindex="-1">Применить фильтры</button>
      </form>
    </header>
    <div id="list-results"></div>
  </section>`;
}

function table(kind, label, columns, items, renderRow) {
  return `<div class="table-wrap" tabindex="0" role="region" aria-label="${label}"><table class="table-${kind}" aria-label="${label}">
    <thead><tr>${columns.map((column) => `<th scope="col">${column}</th>`).join('')}</tr></thead>
    <tbody>${items.map(renderRow).join('')}</tbody>
  </table></div>`;
}

function empty(glyph, title, description = '', action = '') {
  return `<div class="empty"><span class="empty-icon">${icon(glyph)}</span>
    <strong>${title}</strong>${description ? `<p>${description}</p>` : ''}${action}
  </div>`;
}

function failed(error) {
  return empty('clock', 'Не удалось загрузить данные', escapeHtml(error.message), button('Повторить', 'retry'));
}

function pagination({ page, limit, total, totalPages }) {
  const first = (page - 1) * limit + 1;
  const last = Math.min(page * limit, total);
  return `<footer class="pagination"><span>Показано ${numbers.format(first)}–${numbers.format(last)} из ${numbers.format(total)}</span>
    <div class="pagination-controls" aria-label="Страницы">
      <button class="button" type="button" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>Назад</button>
      <span>${page} из ${totalPages}</span>
      <button class="button" type="button" data-page="${page + 1}" ${page >= totalPages ? 'disabled' : ''}>Далее</button>
    </div>
  </footer>`;
}

function status(value, statuses) {
  return `<span class="badge ${statusColors[value] ?? ''}">${escapeHtml(statuses.find(([key]) => key === value)?.[1] ?? value)}</span>`;
}

function rowActions(id) {
  return `<div class="row-actions">
    <button class="button icon-button row-button" type="button" data-action="edit" data-id="${id}" title="Редактировать" aria-label="Редактировать">${icon('edit')}</button>
    <button class="button icon-button row-button remove" type="button" data-action="remove" data-id="${id}" title="Удалить" aria-label="Удалить">${icon('trash')}</button>
  </div>`;
}

function bookRow(book) {
  const details = [book.genre, book.publicationYear, book.isbn].filter(Boolean).join(' · ');
  return `<tr>
    <td><div class="book-cell"><span class="book-mark tone-${book.id % 3}">${icon('book')}</span>
      <span><strong>${escapeHtml(book.title)}</strong><span class="cell-note">${escapeHtml(book.authors.join(', '))}</span>
        <span class="cell-note compact-only">${escapeHtml(details)}</span></span>
    </div></td>
    <td>${escapeHtml(book.genre || '—')}</td><td>${escapeHtml(book.publicationYear ?? '—')}</td>
    <td>${escapeHtml(book.isbn)}</td>
    <td><span class="badge copy-count ${book.availableCopies > 0 ? 'good' : ''}">${numbers.format(book.availableCopies)} из ${numbers.format(book.totalCopies)}</span></td>
    <td>${rowActions(book.id)}</td>
  </tr>`;
}

function readerRow(reader) {
  return `<tr><td><strong>${escapeHtml(reader.fullName)}</strong>
    <span class="cell-note compact-only">${escapeHtml(reader.email)}<br>${escapeHtml(reader.registrationNumber)}</span></td>
    <td>${escapeHtml(reader.email)}</td><td>${escapeHtml(reader.registrationNumber)}</td>
    <td>${status(reader.status, readerStatuses)}</td><td>${rowActions(reader.id)}</td></tr>`;
}

async function describeLoans(loans, signal) {
  async function names(kind, key, getLabel) {
    const ids = [...new Set(loans.map((loan) => loan[key]))];
    const pairs = await Promise.all(ids.map(async (id) => {
      try {
        return [id, getLabel(await api(`${kind}/${id}`, { signal }))];
      } catch (error) {
        if (error.name === 'AbortError') throw error;
        return [id, `№ ${id}`];
      }
    }));
    return new Map(pairs);
  }

  const [books, readers] = await Promise.all([
    names('books', 'bookId', (book) => book.title),
    names('readers', 'readerId', (reader) => reader.fullName),
  ]);
  return loans.map((loan) => ({ ...loan, bookTitle: books.get(loan.bookId), readerName: readers.get(loan.readerId) }));
}

function loanRow(loan) {
  const currentStatus = status(loan.status, loanStatuses);
  const fine = loan.returnedAt ? rubles.format(loan.fineAmount) : '—';
  return `<tr>
    <td><strong>${escapeHtml(loan.bookTitle)}</strong><span class="cell-note">Выдача № ${loan.id}</span>
      <div class="cell-note compact-only">
        ${escapeHtml(loan.readerName)}<br>Выдана ${formatDate(loan.loanedAt)}<br>Срок — ${formatDate(loan.dueDate)}
        <div class="compact-status">${currentStatus}</div>
        ${loan.returnedAt ? `Возвращена ${formatDate(loan.returnedAt)}<br>Штраф — ${fine}` : ''}
      </div>
    </td>
    <td>${escapeHtml(loan.readerName)}</td>
    <td class="date-value">${formatDate(loan.loanedAt)}</td>
    <td class="date-value">${formatDate(loan.dueDate)}</td>
    <td>${currentStatus}${loan.returnedAt ? `<span class="cell-note">${formatDate(loan.returnedAt)}</span>` : ''}</td>
    <td class="date-value">${fine}</td>
    <td><div class="row-actions">${loan.returnedAt ? '' : `<button class="button" type="button" data-action="return" data-id="${loan.id}">Принять возврат</button>`}</div></td>
  </tr>`;
}

function overdueRow(reader) {
  return `<tr><td><strong>${escapeHtml(reader.fullName)}</strong><span class="cell-note">${escapeHtml(reader.registrationNumber)}</span></td>
    <td><ul class="overdue-list">${reader.overdueLoans.map((loan) => `<li>${escapeHtml(loan.title)}
      <span class="cell-note">Срок — ${formatDate(loan.dueDate)} · дней просрочки — ${numbers.format(loan.daysOverdue)}</span>
    </li>`).join('')}</ul></td>
    <td>${numbers.format(reader.overdueLoansCount)}</td>
  </tr>`;
}

const views = {
  books: {
    heading: catalogHeading,
    title: 'Все книги',
    columns: ['Книга', 'Жанр', 'Год', 'ISBN', 'Доступно', '<span class="sr-only">Действия</span>'],
    filters: () => searchField('search', 'Поиск по книгам', 'Название, автор или ISBN', 'search', 'search-field')
      + searchField('genre', 'Фильтр по жанру', 'Жанр', 'filter', 'genre-field'),
    row: bookRow,
    empty: () => empty('book', 'Каталог пока пуст', 'Добавьте первую книгу или загрузите каталог из CSV.'),
  },
  readers: {
    heading: () => heading('Читатели', 'Читательские билеты и статусы регистрации.', button('Добавить читателя', 'add-reader', 'plus', true)),
    title: 'Все читатели',
    columns: ['ФИО', 'Электронная почта', 'Номер билета', 'Статус', '<span class="sr-only">Действия</span>'],
    filters: () => searchField('search', 'Поиск по читателям', 'ФИО, почта или номер билета', 'search', 'search-field')
      + selectField('status', 'Статус', [['', 'Все статусы'], ...readerStatuses], '', { hidden: true }),
    row: readerRow,
    empty: () => empty('people', 'Пока нет читателей', 'Зарегистрируйте читателя, чтобы оформлять выдачи.'),
  },
  loans: {
    heading: () => heading('Выдачи', 'Учёт выдач, возвратов и начисленных штрафов.', button('Выдать книгу', 'issue', 'plus', true)),
    title: 'Журнал выдач',
    columns: ['Книга', 'Читатель', 'Выдана', 'Срок возврата', 'Статус', 'Штраф', '<span class="sr-only">Действия</span>'],
    filters: () => `<label class="loan-filter"><span class="sr-only">ID книги</span><input type="number" min="1" name="bookId" placeholder="ID книги"></label>
      <label class="loan-filter"><span class="sr-only">ID читателя</span><input type="number" min="1" name="readerId" placeholder="ID читателя"></label>`
      + selectField('status', 'Статус', [['', 'Все статусы'], ...loanStatuses], '', { hidden: true }),
    row: loanRow,
    describe: describeLoans,
    empty: () => empty('loans', 'Пока нет выдач', 'Оформите выдачу, чтобы она появилась в журнале.'),
  },
};

function bindPage({ result, filters, path, title, columns, row, describe, emptyView, signal, onRows }) {
  let page = 1;
  let request;
  let timer;

  async function load(nextPage = page) {
    request?.abort();
    request = new AbortController();
    const activeSignal = AbortSignal.any([request.signal, signal]);
    result.setAttribute('aria-busy', 'true');
    const values = filters ? formValues(filters) : {};
    try {
      const { data, pagination: pages } = await api(path, {
        query: { ...values, page: nextPage, limit: pageSize }, signal: activeSignal,
      });
      if (activeSignal.aborted) return;
      const lastPage = Math.max(1, pages.totalPages);
      if (nextPage > lastPage) {
        await load(lastPage);
        return;
      }
      const items = describe ? await describe(data, activeSignal) : data;
      if (activeSignal.aborted) return;
      page = nextPage;
      onRows?.(items);
      const hasFilters = Object.values(values).some(Boolean);
      result.innerHTML = table(path.split('/').at(-1), title, columns, items, row) + (items.length
        ? pagination(pages)
        : hasFilters ? empty('search', 'Ничего не найдено', 'Измените поиск или фильтры.') : emptyView());
    } catch (error) {
      if (activeSignal.aborted) return;
      onRows?.([]);
      result.innerHTML = failed(error);
    } finally {
      if (!activeSignal.aborted) result.removeAttribute('aria-busy');
    }
  }

  result.innerHTML = '<div class="empty" role="status">Загрузка…</div>';
  result.addEventListener('click', (event) => {
    const pageButton = event.target.closest('button[data-page]');
    if (pageButton) void load(Number(pageButton.dataset.page));
    if (event.target.closest('button[data-action="retry"]')) void load();
  });
  if (filters) {
    filters.addEventListener('input', () => {
      clearTimeout(timer);
      request?.abort();
      if (filters.checkValidity()) timer = setTimeout(() => void load(1), 230);
      else result.removeAttribute('aria-busy');
    });
    filters.addEventListener('submit', (event) => {
      event.preventDefault();
      clearTimeout(timer);
      void load(1);
    });
    signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
  }
  void load();
  return load;
}

function statistics(signal) {
  const today = new Date().toISOString().slice(0, 10);
  const monthStart = `${today.slice(0, 7)}-01`;
  view.innerHTML = `${heading('Статистика', 'Популярные книги и текущие просрочки.')}
    <div class="statistics-grid">
      <section class="panel" aria-labelledby="top-title">
        <header class="panel-heading"><h2 id="top-title">Топ-5 книг</h2>
          <form id="period" class="filters" aria-label="Период для статистики">
            ${dateField('from', 'Начало периода', { value: monthStart, required: true })}
            ${dateField('to', 'Конец периода', { value: today, required: true })}
            <button type="submit" class="button">Показать</button>
          </form>
        </header>
        <div id="top-results"></div>
      </section>
      <section class="panel" aria-labelledby="overdue-title">
        <header class="panel-heading"><h2 id="overdue-title">Читатели с просрочкой</h2></header>
        <div id="overdue-results"></div>
      </section>
    </div>`;
  const period = view.querySelector('#period');
  const top = view.querySelector('#top-results');
  bindDateFields(period);
  let request;
  async function loadTop() {
    if (!period.reportValidity()) return;
    request?.abort();
    request = new AbortController();
    const activeSignal = AbortSignal.any([request.signal, signal]);
    top.innerHTML = '<div class="empty" role="status">Загрузка…</div>';
    try {
      const { from, to } = formValues(period);
      const { data } = await api('statistics/top-books', {
        query: { from: toIsoDate(from), to: toIsoDate(to) }, signal: activeSignal,
      });
      if (activeSignal.aborted) return;
      top.innerHTML = table('top-books', 'Топ-5 книг', ['Книга', 'ISBN', 'Выдач'], data, (book) => `<tr>
        <td><strong>${escapeHtml(book.title)}</strong><span class="cell-note">${escapeHtml(book.authors.join(', '))}</span></td>
        <td>${escapeHtml(book.isbn)}</td><td>${numbers.format(book.loansCount)}</td></tr>`)
        + (data.length ? '' : empty('chart', 'За этот период выдач не было'));
    } catch (error) {
      if (!activeSignal.aborted) top.innerHTML = failed(error);
    }
  }
  period.addEventListener('submit', (event) => {
    event.preventDefault();
    void loadTop();
  });
  top.addEventListener('click', (event) => {
    if (event.target.closest('button[data-action="retry"]')) void loadTop();
  });
  void loadTop();
  const loadOverdue = bindPage({
    result: view.querySelector('#overdue-results'),
    path: 'statistics/overdue-readers',
    title: 'Читатели с просрочкой',
    columns: ['Читатель', 'Книги', 'Просрочено'],
    row: overdueRow,
    emptyView: () => empty('clock', 'Сейчас просрочек нет'),
    signal,
  });
  return () => Promise.all([loadTop(), loadOverdue()]);
}

function currentKind() {
  const hash = location.hash.slice(1);
  return Object.hasOwn(sectionNames, hash) ? hash : 'books';
}

function toggleMenu(open) {
  sidebar.classList.toggle('open', open);
  menu.setAttribute('aria-expanded', String(open));
}

function showView() {
  const kind = currentKind();
  current?.abort();
  current = new AbortController();
  rows = [];
  toggleMenu(false);
  for (const link of nav.querySelectorAll('[data-view]')) {
    if (link.dataset.view === kind) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  document.querySelector('#section-name').textContent = sectionNames[kind];
  document.title = `Библиотека · ${sectionNames[kind]}`;
  if (kind === 'statistics') {
    refresh = statistics(current.signal);
  } else {
    const config = views[kind];
    view.innerHTML = config.heading() + listPanel(config.title, config.filters());
    refresh = bindPage({
      result: view.querySelector('#list-results'),
      filters: view.querySelector('#list-filters'),
      path: kind,
      title: config.title,
      columns: config.columns,
      row: config.row,
      describe: config.describe,
      emptyView: config.empty,
      signal: current.signal,
      onRows: (items) => { rows = items; },
    });
  }
  void refreshSummary(current.signal);
}

view.addEventListener('click', (event) => {
  const target = event.target.closest('[data-action]');
  if (!target) return;
  const kind = currentKind();
  const item = rows.find((row) => row.id === Number(target.dataset.id));
  switch (target.dataset.action) {
    case 'add-book': dialogs.edit('books'); break;
    case 'add-reader': dialogs.edit('readers'); break;
    case 'import': dialogs.importBooks(); break;
    case 'issue': dialogs.issue(); break;
    case 'edit': if (item) dialogs.edit(kind, item); break;
    case 'remove': if (item) dialogs.remove(kind, item); break;
    case 'return': if (item) dialogs.acceptReturn(item); break;
  }
});

menu.addEventListener('click', () => toggleMenu(menu.getAttribute('aria-expanded') === 'false'));
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && sidebar.classList.contains('open')) {
    toggleMenu(false);
    menu.focus();
  }
});
sidebar.addEventListener('click', (event) => {
  const link = event.target.closest('a');
  if (link?.hash) {
    if (sidebar.classList.contains('open')) main.focus();
    toggleMenu(false);
  }
});
document.querySelector('.skip-link').addEventListener('click', (event) => {
  event.preventDefault();
  main.focus();
});
window.addEventListener('hashchange', showView);
showView();
