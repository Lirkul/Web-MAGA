import { expect, it } from 'vitest';
import { formatDate, formatDateInput, toIsoDate } from '../src/public/ui.js';

it.each([
  ['2026-12-02', '02.12.2026'],
  ['2026-12-02T00:15:00Z', '02.12.2026'],
  ['0001-01-03', '03.01.0001'],
])('displays %s in Russian date format', (input, expected) => {
  expect(formatDate(input)).toBe(expected);
});

it.each([
  ['', ''],
  ['0', '0'],
  ['02', '02.'],
  ['021', '02.1'],
  ['0212', '02.12.'],
  ['02122026', '02.12.2026'],
  ['02 / 12 / 2026', '02.12.2026'],
  ['a02б12x202698', '02.12.2026'],
])('masks typed or pasted date %j as %j', (input, expected) => {
  expect(formatDateInput(input)).toBe(expected);
});

it.each([
  ['29.02.2024', '2024-02-29'],
  [' 02.12.2026 ', '2026-12-02'],
  ['03.01.0001', '0001-01-03'],
])('converts %s to the API date format', (input, expected) => {
  expect(toIsoDate(input)).toBe(expected);
});

it.each(['', '2026-12-02', '29.02.2025', '31.04.2026', '00.12.2026', '02.13.2026', '01.01.0000'])(
  'discards an empty or invalid date %s',
  (input) => expect(toIsoDate(input)).toBe(''),
);
