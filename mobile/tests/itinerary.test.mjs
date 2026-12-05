import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  chatDayLabel,
  clockOf,
  countLabel,
  dateAtClock,
  dayHeading,
  mapsUrl,
  nextItem,
  planSummary,
  sortItems,
  sourceLabel,
  whenLabel,
} from '../src/features/itinerary/planText.ts';

let nextId = 1;
function item(fields = {}) {
  const id = nextId++;
  return {
    id,
    trip_id: 1,
    day: null,
    start_time: null,
    title: `Activitate ${id}`,
    place_name: null,
    lat: null,
    lng: null,
    cost_estimate: null,
    source: 'manual',
    created_at: `2026-12-05T10:00:${String(id).padStart(2, '0')}Z`,
    ...fields,
  };
}

const DAYS = ['2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22'];
function plan(items) {
  return {
    days: DAYS.map(day => ({ day, items: items.filter(i => i.day === day) })),
    unscheduled: items.filter(i => i.day === null),
  };
}

test('dayHeading names the weekday and the short month', () => {
  assert.equal(dayHeading('2026-12-19'), 'Sâmbătă, 19 dec.');
  assert.equal(dayHeading('2026-12-20'), 'Duminică, 20 dec.');
  assert.equal(dayHeading('2026-12-22'), 'Marți, 22 dec.');
  assert.equal(dayHeading('2027-01-01'), 'Vineri, 1 ian.');
  assert.equal(dayHeading('2027-05-03'), 'Luni, 3 mai');
  assert.equal(dayHeading('2026-09-30'), 'Miercuri, 30 sept.');
});

test('chatDayLabel says Azi and Ieri, across months too', () => {
  assert.equal(chatDayLabel('2026-12-05', '2026-12-05'), 'Azi');
  assert.equal(chatDayLabel('2026-12-04', '2026-12-05'), 'Ieri');
  assert.equal(chatDayLabel('2026-11-30', '2026-12-01'), 'Ieri');
  assert.equal(chatDayLabel('2026-12-03', '2026-12-05'), 'Joi, 3 dec.');
});

test('countLabel follows Romanian plural rules', () => {
  assert.equal(countLabel(0, 'activitate', 'activități'), '0 activități');
  assert.equal(countLabel(1, 'activitate', 'activități'), '1 activitate');
  assert.equal(countLabel(2, 'activitate', 'activități'), '2 activități');
  assert.equal(countLabel(19, 'activitate', 'activități'), '19 activități');
  assert.equal(countLabel(20, 'activitate', 'activități'), '20 de activități');
  assert.equal(countLabel(101, 'activitate', 'activități'), '101 activități');
  assert.equal(countLabel(100, 'activitate', 'activități'), '100 de activități');
});

test('planSummary counts scheduled and waiting items, with agreeing adjectives', () => {
  assert.equal(planSummary(plan([])), null);
  assert.equal(planSummary(plan([item({ day: '2026-12-19' })])), '1 activitate programată');
  assert.equal(
    planSummary(plan([item({ day: '2026-12-19' }), item({ day: '2026-12-21' }), item()])),
    '2 activități programate · 1 activitate de programat'
  );
  assert.equal(planSummary(plan([item(), item()])), '2 activități de programat');
});

test('sortItems puts timed items first by time, then the order they were added', () => {
  const late = item({ start_time: '19:30', title: 'Cină' });
  const untimedFirst = item({ title: 'Patinoar' });
  const early = item({ start_time: '09:00', title: 'Schönbrunn' });
  const untimedSecond = item({ title: 'Prater' });
  const sameTime = item({ start_time: '09:00', title: 'Cafea' });
  const sorted = sortItems([untimedSecond, late, untimedFirst, sameTime, early]);
  assert.deepEqual(sorted.map(i => i.title), ['Schönbrunn', 'Cafea', 'Cină', 'Patinoar', 'Prater']);
});

test('nextItem finds the first planned item still ahead', () => {
  const market = item({ day: '2026-12-19', start_time: '17:00', title: 'Christkindlmarkt' });
  const breakfast = item({ day: '2026-12-19', start_time: '09:00', title: 'Mic dejun' });
  const prater = item({ day: '2026-12-20', title: 'Prater' });
  const waiting = item({ title: 'Opera' });
  const p = plan([market, breakfast, prater, waiting]);

  assert.equal(nextItem(p, '2026-12-05', '12:00')?.title, 'Mic dejun'); // before the trip
  assert.equal(nextItem(p, '2026-12-19', '12:00')?.title, 'Christkindlmarkt');
  assert.equal(nextItem(p, '2026-12-19', '17:00')?.title, 'Christkindlmarkt');
  assert.equal(nextItem(p, '2026-12-19', '18:00')?.title, 'Prater');
  assert.equal(nextItem(p, '2026-12-20', '23:00')?.title, 'Prater'); // no time: counts all day
  assert.equal(nextItem(p, '2026-12-21', '08:00'), null); // only unscheduled left
  assert.equal(nextItem(plan([waiting]), '2026-12-05', '12:00'), null);
});

test('whenLabel joins the day heading and the time', () => {
  assert.equal(whenLabel(item({ day: '2026-12-19', start_time: '17:00' })), 'Sâmbătă, 19 dec., 17:00');
  assert.equal(whenLabel(item({ day: '2026-12-20' })), 'Duminică, 20 dec.');
  assert.equal(whenLabel(item()), 'De programat');
});

test('sourceLabel names where an item came from', () => {
  assert.equal(sourceLabel('poll'), 'din vot');
  assert.equal(sourceLabel('feed'), 'din TikTok');
  assert.equal(sourceLabel('manual'), 'adăugat de mână');
});

test('mapsUrl searches the place in the destination, or its coordinates', () => {
  const base = 'https://www.google.com/maps/search/?api=1&query=';
  assert.equal(
    mapsUrl({ place_name: 'Figlmüller Wollzeile', lat: 48.2, lng: 16.37 }, 'Viena'),
    base + encodeURIComponent('Figlmüller Wollzeile, Viena')
  );
  assert.equal(mapsUrl({ place_name: 'Prater Viena', lat: null, lng: null }, 'viena'), base + 'Prater%20Viena');
  assert.equal(mapsUrl({ place_name: 'Prater', lat: null, lng: null }, ' '), base + 'Prater');
  assert.equal(mapsUrl({ place_name: null, lat: 48.2087, lng: 16.3747 }, 'Viena'), base + '48.2087%2C16.3747');
  assert.equal(mapsUrl({ place_name: null, lat: null, lng: null }, 'Viena'), null);
});

test('clockOf and dateAtClock round-trip the picker time', () => {
  assert.equal(clockOf(new Date(2026, 11, 19, 7, 5)), '07:05');
  assert.equal(clockOf(dateAtClock('19:30')), '19:30');
  assert.equal(clockOf(dateAtClock(null)), '12:00');
});
