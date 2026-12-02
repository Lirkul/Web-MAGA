import { bindDateFields, dateField } from './calendar.js';
import { api, escapeHtml, formValues, icon, rubles, selectField, toIsoDate } from './ui.js';

const dialog = document.querySelector('#dialog');
const form = document.querySelector('#dialog-form');
const fields = document.querySelector('#dialog-fields');
const feedback = document.querySelector('#dialog-error');
const submit = document.querySelector('#submit-dialog');
const close = document.querySelector('#close-dialog');
const cancel = document.querySelector('#cancel-dialog');

const fieldLabels = {
  title: 'Название', authors: 'Авторы', isbn: 'ISBN', publicationYear: 'Год издания',
  genre: 'Жанр', totalCopies: 'Всего экземпляров', fullName: 'ФИО', email: 'Электронная почта',
  registrationNumber: 'Номер читательского билета', status: 'Статус', bookId: 'Книга',
  readerId: 'Читатель', dueDate: 'Срок возврата',
};

function input(name, value = '', attributes = '', hint = '') {
  return `<label class="field">${fieldLabels[name]}
    <input name="${name}" value="${escapeHtml(value)}" ${attributes}>
    ${hint ? `<small>${hint}</small>` : ''}
  </label>`;
}

function bookFields(book) {
  return `${input('title', book.title, 'required')}
    ${input('authors', book.authors?.join(' | '), 'required', 'Если авторов несколько, разделите их символом |.')}
    ${input('isbn', book.isbn, 'required')}
    <div class="form-grid">
      ${input('genre', book.genre)}
      ${input('publicationYear', book.publicationYear, `type="number" min="1" max="${new Date().getUTCFullYear() + 1}"`)}
    </div>
    ${input('totalCopies', book.totalCopies ?? 1, 'type="number" min="0" max="2147483647" required')}`;
}

function bookData(values, editing) {
  return {
    title: values.title,
    authors: values.authors.split('|').map((author) => author.trim()).filter(Boolean),
    isbn: values.isbn,
    publicationYear: values.publicationYear ? Number(values.publicationYear) : editing ? null : undefined,
    genre: values.genre || (editing ? null : undefined),
    totalCopies: Number(values.totalCopies),
  };
}

function readerFields(reader) {
  return `${input('fullName', reader.fullName, 'required')}
    ${input('email', reader.email, 'type="email" required')}
    ${input('registrationNumber', reader.registrationNumber, 'required')}
    ${reader.id ? selectField('status', 'Статус', [['active', 'Активен'], ['blocked', 'Заблокирован']], reader.status) : ''}`;
}

function lookupFields(name, label, hint) {
  return `<fieldset class="lookup" data-lookup="${name}">
    <legend>${label}</legend>
    <label class="input-icon">${icon('search')}<span class="sr-only">${hint}</span>
      <input type="search" placeholder="${hint}" autocomplete="off">
    </label>
    ${selectField(name, label, [['', 'Загрузка…']], '', { hidden: true, required: true })}
    <span class="lookup-note" role="status"></span>
  </fieldset>`;
}

function startLookup(name, path, getLabel, isUnavailable, filters, signal) {
  const group = fields.querySelector(`[data-lookup="${name}"]`);
  const search = group.querySelector('input');
  const list = group.querySelector('select');
  const note = group.querySelector('.lookup-note');
  let request;
  let timer;

  async function load() {
    request = new AbortController();
    const current = request;
    try {
      const { data, pagination } = await api(path, {
        query: { ...filters, search: search.value.trim(), limit: 15 },
        signal: AbortSignal.any([signal, current.signal]),
      });
      if (current.signal.aborted || signal.aborted) return;
      const placeholder = data.length ? 'Выберите из списка' : 'Ничего не найдено';
      list.replaceChildren(new Option(placeholder, '', true, true));
      for (const item of data) {
        const option = new Option(getLabel(item), item.id);
        option.disabled = isUnavailable(item);
        list.append(option);
      }
      if (pagination.total > data.length) note.textContent = 'Уточните запрос, чтобы найти нужную запись.';
    } catch (error) {
      if (error.name === 'AbortError') return;
      list.replaceChildren(new Option('Список недоступен', '', true, true));
      note.textContent = error.message;
    }
  }

  search.addEventListener('input', () => {
    clearTimeout(timer);
    request?.abort();
    list.replaceChildren(new Option('Загрузка…', '', true, true));
    note.textContent = '';
    timer = setTimeout(load, 240);
  });
  // Поиск внутри формы обновляет список и не отправляет выдачу по Enter.
  search.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') event.preventDefault();
  });
  signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
  void load();
}

export function bindDialogs(onChange) {
  let operation;
  let scope;
  let busy = false;

  function lock(value) {
    busy = value;
    for (const button of [submit, close, cancel]) button.disabled = value;
  }

  function open({ title, markup, action, label = 'Сохранить', destructive = false }) {
    operation = action;
    scope = new AbortController();
    document.querySelector('#dialog-title').textContent = title;
    fields.innerHTML = markup;
    feedback.hidden = true;
    submit.hidden = false;
    submit.textContent = label;
    submit.className = `button ${destructive ? 'danger' : 'primary'}`;
    cancel.textContent = 'Отмена';
    dialog.showModal();
    const firstField = fields.querySelector('input, select');
    (destructive ? cancel : firstField ?? cancel).focus();
    return scope.signal;
  }

  close.addEventListener('click', () => dialog.close());
  cancel.addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', (event) => {
    if (busy) event.preventDefault();
  });
  dialog.addEventListener('close', () => scope?.abort());

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy || !operation) return;
    feedback.hidden = true;
    lock(true);
    try {
      const { message, report, warning } = await operation();
      if (report) {
        document.querySelector('#dialog-title').textContent = 'Итоги импорта';
        fields.innerHTML = `<p>Строк обработано: <strong>${report.processed}</strong><br>
          Книг добавлено: <strong>${report.imported}</strong><br>
          Строк пропущено: <strong>${report.duplicates + report.invalid}</strong><br>
          <span class="cell-note">Дубликаты — ${report.duplicates} · Строки с ошибками — ${report.invalid}</span></p>
          ${report.errors.length ? `<ul class="import-errors">
            ${report.errors.map(({ row, message: reason }) => `<li>Строка ${row} — ${escapeHtml(reason)}</li>`).join('')}
          </ul>` : ''}`;
        if (warning) {
          feedback.textContent = warning;
          feedback.hidden = false;
        }
        operation = null;
        cancel.textContent = 'Готово';
        submit.hidden = true;
      } else {
        dialog.close();
      }
      onChange(message);
    } catch (error) {
      const details = (error.details ?? []).map(({ path, message }) => {
        const name = fieldLabels[path?.split('.')[0]];
        return `<li>${escapeHtml(name ? `${name} — ${message}` : message)}</li>`;
      });
      feedback.innerHTML = `${escapeHtml(error.message)}${details.length ? `<ul>${details.join('')}</ul>` : ''}`;
      feedback.hidden = false;
      if (error.details?.[0]?.path) {
        form.elements.namedItem(error.details[0].path.split('.')[0])?.focus();
      }
    } finally {
      lock(false);
      if (submit.hidden) cancel.focus();
    }
  });

  return {
    edit(kind, item = {}) {
      const isBook = kind === 'books';
      const editing = Boolean(item.id);
      open({
        title: isBook
          ? (editing ? 'Редактировать книгу' : 'Добавить книгу')
          : (editing ? 'Редактировать читателя' : 'Добавить читателя'),
        markup: (editing ? `<span class="lookup-note">ID записи: ${item.id}</span>` : '')
          + (isBook ? bookFields(item) : readerFields(item)),
        async action() {
          const values = formValues(form);
          await api(editing ? `${kind}/${item.id}` : kind, {
            method: editing ? 'PATCH' : 'POST',
            body: isBook ? bookData(values, editing) : values,
          });
          return { message: editing ? 'Изменения сохранены' : isBook ? 'Книга добавлена' : 'Читатель зарегистрирован' };
        },
      });
    },
    remove(kind, item) {
      const isBook = kind === 'books';
      open({
        title: isBook ? 'Удалить книгу?' : 'Удалить читателя?',
        markup: `<p>${escapeHtml(isBook ? item.title : item.fullName)}</p>`,
        label: 'Удалить',
        destructive: true,
        async action() {
          await api(`${kind}/${item.id}`, { method: 'DELETE' });
          return { message: isBook ? 'Книга удалена' : 'Читатель удалён' };
        },
      });
    },
    issue() {
      const signal = open({
        title: 'Выдать книгу',
        markup: `${lookupFields('bookId', 'Книга', 'Поиск по названию или ISBN')}
          ${lookupFields('readerId', 'Читатель', 'Поиск по ФИО или номеру')}
          ${dateField('dueDate', fieldLabels.dueDate, { hint: 'Оставьте поле пустым для стандартного срока выдачи.' })}`,
        label: 'Выдать',
        async action() {
          const { bookId, readerId, dueDate } = formValues(form);
          await api('loans', {
            method: 'POST',
            body: { bookId: Number(bookId), readerId: Number(readerId), dueDate: toIsoDate(dueDate) || undefined },
          });
          return { message: 'Выдача оформлена' };
        },
      });
      bindDateFields(fields);
      startLookup('bookId', 'books', (book) => `${book.title} · ${book.isbn} · в наличии: ${book.availableCopies}`,
        (book) => book.availableCopies === 0, {}, signal);
      startLookup('readerId', 'readers', (reader) => `${reader.fullName} · ${reader.registrationNumber}`,
        () => false, { status: 'active' }, signal);
    },
    acceptReturn(loan) {
      open({
        title: 'Принять возврат?',
        markup: `<p>${escapeHtml(loan.bookTitle)}<br><span class="cell-note">${escapeHtml(loan.readerName)}</span></p>`,
        label: 'Принять',
        async action() {
          const result = await api(`loans/${loan.id}/return`, { method: 'POST' });
          return { message: Number(result.fineAmount) > 0
            ? `Книга возвращена. Штраф — ${rubles.format(result.fineAmount)}.`
            : 'Книга возвращена' };
        },
      });
    },
    importBooks() {
      open({
        title: 'Импорт каталога',
        markup: `<label class="field">Файл CSV<input type="file" name="file" accept=".csv,text/csv" required></label>
          <p class="notice">Используйте файл в кодировке UTF-8. Заголовок: title, authors, isbn, publicationYear, genre, totalCopies. Разделяйте авторов символом |.</p>`,
        label: 'Импортировать',
        async action() {
          try {
            const report = await api('books/import', { method: 'POST', body: new FormData(form) });
            return { report };
          } catch (error) {
            const partial = error.details?.find((detail) => Number.isInteger(detail.processed));
            if (!partial) throw error;
            return { report: partial, warning: error.message };
          }
        },
      });
    },
  };
}
