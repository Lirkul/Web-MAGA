import { escapeHtml, formatDate, formatDateInput, icon, toIsoDate } from './ui.js';

const weekdays = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const dateMask = 'ДД.ММ.ГГГГ';
const monthFormat = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const dayFormat = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'full', timeZone: 'UTC' });
const weekdayIndex = (date) => (date.getUTCDay() + 6) % 7;
const isoDay = (date) => date.toISOString().slice(0, 10);
const withinRange = (date) => date.getUTCFullYear() >= 1 && date.getUTCFullYear() <= 9999;

export function dateField(name, label, { value = '', required = false, hint = '' } = {}) {
  return `<div class="date-field" data-date-field>
    <label for="date-${name}">${label}</label>
    <div class="date-control">
      <input id="date-${name}" name="${name}" value="${value ? formatDate(value) : ''}"
        placeholder="${dateMask}" inputmode="numeric" autocomplete="off"
        ${required ? 'required' : ''} ${hint ? `aria-describedby="date-hint-${name}"` : ''}>
      <span class="date-mask" aria-hidden="true"><span class="date-mask-filled"></span><span>${dateMask}</span></span>
      <button type="button" class="button icon-button calendar-trigger" aria-label="Открыть календарь — ${label}"
        popovertarget="calendar-${name}" aria-haspopup="dialog" aria-controls="calendar-${name}"
        aria-expanded="false">${icon('calendar')}</button>
    </div>
    ${hint ? `<small id="date-hint-${name}">${hint}</small>` : ''}
    <div class="calendar-popup" id="calendar-${name}" popover role="dialog" aria-label="Календарь — ${label}">
      <div class="calendar-heading">
        <button type="button" class="button icon-button calendar-prev" aria-label="Предыдущий месяц">${icon('chevron-left')}</button>
        <strong class="calendar-month" aria-live="polite"></strong>
        <button type="button" class="button icon-button calendar-next" aria-label="Следующий месяц">${icon('chevron-left')}</button>
      </div>
      <div class="calendar-grid calendar-week" aria-hidden="true">${weekdays.map((day) => `<span>${day}</span>`).join('')}</div>
      <div class="calendar-grid calendar-days"></div>
    </div>
  </div>`;
}

function shiftMonth(date, offset) {
  const next = new Date(date);
  next.setUTCMonth(next.getUTCMonth() + offset, 1);
  const last = new Date(next);
  last.setUTCMonth(last.getUTCMonth() + 1, 0);
  next.setUTCDate(Math.min(date.getUTCDate(), last.getUTCDate()));
  return next;
}

function positionCalendar() {
  const popup = document.querySelector('.calendar-popup[data-calendar-open]');
  if (!popup) return;
  const anchor = popup.parentElement.querySelector('.date-control').getBoundingClientRect();
  const { offsetWidth: width, offsetHeight: height } = popup;
  if (!height) return;
  const gap = 8;
  const below = anchor.bottom + gap;
  const above = anchor.top - height - gap;
  const left = Math.max(gap, Math.min(anchor.left, window.innerWidth - width - gap));
  const fitsBelow = below + height <= window.innerHeight - gap;
  const side = popup.dataset.calendarSide ?? (fitsBelow || above < gap ? 'below' : 'above');
  const top = side === 'above' ? above : below;
  popup.style.left = `${left}px`;
  popup.style.top = `${Math.max(gap, Math.min(top, window.innerHeight - height - gap))}px`;
  popup.dataset.calendarSide = side;
}

window.addEventListener('resize', positionCalendar);
window.addEventListener('scroll', positionCalendar, { capture: true, passive: true });

export function bindDateFields(root) {
  for (const field of root.querySelectorAll('[data-date-field]')) {
    const input = field.querySelector('input');
    const mask = field.querySelector('.date-mask');
    const trigger = field.querySelector('.calendar-trigger');
    const popup = field.querySelector('.calendar-popup');
    const month = field.querySelector('.calendar-month');
    const previous = field.querySelector('.calendar-prev');
    const next = field.querySelector('.calendar-next');
    const days = field.querySelector('.calendar-days');
    let cursor;

    function syncInput() {
      const value = input.value.trim();
      mask.firstElementChild.textContent = value;
      mask.lastElementChild.textContent = dateMask.slice(value.length);
      input.setCustomValidity((input.required || value) && !toIsoDate(value)
        ? `Введите существующую дату в формате ${dateMask}.`
        : '');
    }

    function formatInput() {
      const { value, selectionStart } = input;
      const formatted = formatDateInput(value);
      if (formatted !== value) {
        const caret = formatDateInput(value.slice(0, selectionStart)).length;
        input.value = formatted;
        input.setSelectionRange(caret, caret);
      }
      syncInput();
    }

    input.addEventListener('beforeinput', (event) => {
      if (event.isComposing || !event.cancelable) return;
      const { value, selectionStart, selectionEnd } = input;
      const hasSelection = selectionStart !== selectionEnd;

      if (event.inputType === 'insertText' && (!/\d/.test(event.data ?? '') || (!hasSelection && value.length === 10))) {
        event.preventDefault();
      }
      if (hasSelection) return;

      // Если курсор у точки, Backspace и Delete удаляют соседнюю цифру.
      if (event.inputType === 'deleteContentBackward' && value[selectionStart - 1] === '.') {
        event.preventDefault();
        input.setRangeText('', selectionStart - 2, selectionStart, 'start');
        formatInput();
      } else if (event.inputType === 'deleteContentForward' && value[selectionStart] === '.') {
        event.preventDefault();
        input.setRangeText('', selectionStart, selectionStart + 2, 'start');
        formatInput();
      }
    });

    input.addEventListener('input', (event) => {
      if (!event.isComposing) formatInput();
    });
    input.addEventListener('compositionend', formatInput);
    syncInput();

    if (typeof popup.showPopover !== 'function') {
      trigger.hidden = true;
      continue;
    }

    function render() {
      month.textContent = monthFormat.format(cursor);
      previous.disabled = !withinRange(shiftMonth(cursor, -1));
      next.disabled = !withinRange(shiftMonth(cursor, 1));
      const start = new Date(cursor);
      start.setUTCDate(1);
      const today = isoDay(new Date());
      const focused = isoDay(cursor);
      const selected = toIsoDate(input.value);
      const cells = Array(weekdayIndex(start)).fill('<span aria-hidden="true"></span>');
      for (const date = new Date(start); date.getUTCMonth() === start.getUTCMonth(); date.setUTCDate(date.getUTCDate() + 1)) {
        const iso = isoDay(date);
        cells.push(`<button type="button" class="calendar-day" data-day="${iso}" ${iso === focused ? 'tabindex="0" autofocus' : 'tabindex="-1"'}
          aria-label="${escapeHtml(dayFormat.format(date))}" aria-pressed="${iso === selected}" ${iso === today ? 'aria-current="date"' : ''}>
          ${date.getUTCDate()}
        </button>`);
      }
      days.innerHTML = cells.join('');
    }

    function focusDay() {
      days.querySelector('[tabindex="0"]').focus({ preventScroll: true });
    }

    popup.addEventListener('beforetoggle', (event) => {
      const isOpen = event.newState === 'open';
      popup.toggleAttribute('data-calendar-open', isOpen);
      trigger.setAttribute('aria-expanded', String(isOpen));
      if (isOpen) {
        cursor = new Date(`${toIsoDate(input.value) || isoDay(new Date())}T00:00:00Z`);
        render();
      } else {
        delete popup.dataset.calendarSide;
      }
    });

    popup.addEventListener('toggle', (event) => {
      if (event.newState !== 'open') return;
      positionCalendar();
    });

    function changeMonth(offset) {
      cursor = shiftMonth(cursor, offset);
      render();
      if ((offset < 0 ? previous : next).disabled) focusDay();
    }

    previous.addEventListener('click', () => changeMonth(-1));
    next.addEventListener('click', () => changeMonth(1));
    days.addEventListener('click', (event) => {
      const day = event.target.closest('[data-day]');
      if (!day) return;
      input.value = formatDate(day.dataset.day);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      popup.hidePopover();
      input.focus({ preventScroll: true });
    });

    popup.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        popup.hidePopover();
        trigger.focus({ preventScroll: true });
        return;
      }
      if (!event.target.matches('[data-day]')) return;
      const date = new Date(cursor);
      const offset = {
        ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7,
        Home: -weekdayIndex(date), End: 6 - weekdayIndex(date),
      }[event.key];
      if (!Number.isInteger(offset)) return;
      event.preventDefault();
      date.setUTCDate(date.getUTCDate() + offset);
      if (!withinRange(date)) return;
      cursor = date;
      render();
      focusDay();
    });
  }
}
