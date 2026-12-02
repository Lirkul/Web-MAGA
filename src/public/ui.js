export function escapeHtml(value) {
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(value ?? '').replace(/[&<>"']/g, (character) => entities[character]);
}

export function icon(name) {
  return `<svg class="icon" aria-hidden="true"><use href="#i-${name}"/></svg>`;
}

export function selectField(name, label, options, value, { hidden = false } = {}) {
  return `<label class="field">${hidden ? '' : label}
    <span class="select-wrap"><select name="${name}" ${hidden ? `aria-label="${label}"` : ''}>
      ${options.map(([key, text]) => `<option value="${escapeHtml(key)}"${key === value ? ' selected' : ''}>${escapeHtml(text)}</option>`).join('')}
    </select></span></label>`;
}

export async function api(path, { query, method = 'GET', body, signal } = {}) {
  const url = new URL(`/api/${path}`, location.origin);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== '') url.searchParams.set(key, value);
  }
  const json = body !== undefined && !(body instanceof FormData);
  let response;
  try {
    response = await fetch(url, {
      method,
      signal,
      headers: json ? { 'Content-Type': 'application/json' } : undefined,
      body: json ? JSON.stringify(body) : body,
      cache: 'no-store',
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('Не удалось подключиться к серверу. Проверьте соединение и повторите попытку.');
  }

  if (response.status === 204) return;
  const data = await response.json().catch((error) => {
    if (error.name === 'AbortError') throw error;
    return null;
  });
  if (!response.ok || data === null) {
    const error = new Error(data?.error?.message ?? (response.status === 503
      ? 'База данных недоступна'
      : 'Не удалось выполнить запрос'));
    error.details = data?.error?.details ?? [];
    throw error;
  }
  return data;
}

export const numbers = new Intl.NumberFormat('ru-RU');
export const rubles = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB' });

export function formatDate(value) {
  return value ? new Date(value).toISOString().slice(0, 10).split('-').reverse().join('.') : '—';
}

export function formatDateInput(value) {
  const digits = value.replace(/\D/g, '').slice(0, 8);
  const day = digits.slice(0, 2);
  const month = digits.slice(2, 4);
  const year = digits.slice(4);
  return day + (day.length === 2 ? `.${month}` : '') + (month.length === 2 ? `.${year}` : '');
}

export function toIsoDate(value) {
  const date = value.trim();
  if (!/^\d{2}\.\d{2}\.\d{4}$/.test(date) || date.endsWith('.0000')) return '';
  const iso = date.split('.').reverse().join('-');
  const parsed = new Date(`${iso}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && formatDate(parsed) === date ? iso : '';
}

export function formValues(form) {
  return Object.fromEntries([...new FormData(form)].map(([name, value]) => [name, value.trim()]));
}
