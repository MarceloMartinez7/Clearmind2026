import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { calendarCells, calendarDate, calendarMonth, dateFromDay, dayEmotions, moveCalendarMonth, recordsByDay } from '../src/features/workspace/emotionCalendarModel.js';
import { localDay } from '../src/features/workspace/recordModel.js';

// A separate process gives Node a deterministic local timezone on every host.
if (process.env.CLEARMIND_CALENDAR_TEST_CHILD !== '1') {
  for (const timezone of ['America/Managua', 'America/New_York']) {
    const result = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { env: { ...process.env, TZ: timezone, CLEARMIND_CALENDAR_TEST_CHILD: '1' }, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stdout + result.stderr);
    console.log(result.stdout.trim());
  }
} else {
  const leap = calendarCells(calendarDate(2024, 1));
  assert.equal(leap.filter(Boolean).length, 29);
  assert.equal(leap.findIndex(Boolean), 3, 'February 2024 starts on Thursday in a Monday-first calendar');
  assert.equal(leap.length % 7, 0);
  assert.equal(calendarCells(calendarDate(2026, 1)).filter(Boolean).length, 28);
  assert.equal(calendarCells(calendarDate(2026, 2)).findIndex(Boolean), 6, 'March 2026 starts on Sunday');
  assert.equal(localDay(moveCalendarMonth(calendarDate(2026, 11), 1)), '2027-01-01');
  assert.equal(localDay(moveCalendarMonth(calendarDate(2026, 0), -1)), '2025-12-01');
  assert.equal(localDay(calendarMonth(calendarDate(2026, 0, 31))), '2026-01-01');
  assert.equal(localDay(dateFromDay('2026-03-08')), '2026-03-08');
  assert.equal(dateFromDay('2026-03-08').getHours(), 12);
  assert.equal(calendarCells(calendarDate(2026, 2)).filter(Boolean).every(cell => cell.date.getHours() === 12), true, 'DST month uses local noon');
  const beforeMidnight = { id: 'late', recorded_at: '2026-01-02T05:30:00Z', emotions: ['calma', 'alegría'] };
  const afterMidnight = { id: 'early', recorded_at: '2026-01-02T06:30:00Z', emotions: ['calma'] };
  const first = { id: 'first', recorded_at: '2026-01-01T18:00:00Z', emotions: ['miedo'] };
  const entries = [first, beforeMidnight, afterMidnight, { id: 'invalid', recorded_at: 'invalid', emotions: [] }];
  const grouped = recordsByDay(entries);
  assert.equal([...grouped.values()].flat().length, 3, 'Invalid dates do not enter the calendar');
  if (process.env.TZ === 'America/Managua') {
    assert.deepEqual(grouped.get('2026-01-01').map(row => row.id), ['late', 'first']);
    assert.deepEqual(grouped.get('2026-01-02').map(row => row.id), ['early']);
  }
  assert.deepEqual(dayEmotions([beforeMidnight, afterMidnight]), ['calma', 'alegría']);
  assert.deepEqual(entries.map(row => row.id), ['first', 'late', 'early', 'invalid'], 'Grouping does not reorder the input');
  assert.equal(recordsByDay([]).size, 0);
  console.log(`PASS calendario (${process.env.TZ}): lunes-domingo, año bisiesto, cambio de año, días locales, DST, varios registros y emociones`);
}
