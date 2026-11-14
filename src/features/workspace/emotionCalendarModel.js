import { localDay } from './recordModel.js';

// Build dates at local noon, without parsing YYYY-MM-DD as midnight UTC.
export function calendarDate(year, month, day = 1) {
  const date = new Date(0);
  date.setFullYear(year, month, day);
  date.setHours(12, 0, 0, 0);
  return date;
}

export const calendarMonth = (date = new Date()) => calendarDate(date.getFullYear(), date.getMonth());
export const moveCalendarMonth = (date, amount) => calendarDate(date.getFullYear(), date.getMonth() + amount);
export const dateFromDay = (key) => {
  const [year, month, day] = key.split('-').map(Number);
  return calendarDate(year, month - 1, day);
};

export function calendarCells(month) {
  const first = calendarMonth(month);
  const offset = (first.getDay() + 6) % 7;
  const count = calendarDate(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const size = Math.ceil((offset + count) / 7) * 7;
  return Array.from({ length: size }, (_, index) => {
    const day = index - offset + 1;
    if (day < 1 || day > count) return null;
    const date = calendarDate(first.getFullYear(), first.getMonth(), day);
    return { date, key: localDay(date), day };
  });
}

export function recordsByDay(entries) {
  const grouped = new Map();
  for (const entry of entries) {
    const date = new Date(entry.recorded_at);
    if (!Number.isFinite(date.getTime())) continue;
    const key = localDay(date);
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(entry);
  }
  for (const rows of grouped.values()) rows.sort((a, b) => new Date(b.recorded_at) - new Date(a.recorded_at));
  return grouped;
}

export const dayEmotions = (entries) => [...new Set(entries.flatMap(entry => entry.emotions))];
