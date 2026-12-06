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
    title: `Activity ${id}`,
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
  assert.equal(dayHeading('2026-12-19'), 'Saturday, 19 Dec');
  assert.equal(dayHeading('2026-12-20'), 'Sunday, 20 Dec');
  assert.equal(dayHeading('2026-12-22'), 'Tuesday, 22 Dec');
  assert.equal(dayHeading('2027-01-01'), 'Friday, 1 Jan');
  assert.equal(dayHeading('2027-05-03'), 'Monday, 3 May');
  assert.equal(dayHeading('2026-09-30'), 'Wednesday, 30 Sep');
});

test('chatDayLabel says Today and Yesterday, across months too', () => {
  assert.equal(chatDayLabel('2026-12-05', '2026-12-05'), 'Today');
  assert.equal(chatDayLabel('2026-12-04', '2026-12-05'), 'Yesterday');
  assert.equal(chatDayLabel('2026-11-30', '2026-12-01'), 'Yesterday');
  assert.equal(chatDayLabel('2026-12-03', '2026-12-05'), 'Thursday, 3 Dec');
});

test('countLabel follows English plural rules', () => {
  assert.equal(countLabel(0, 'activity', 'activities'), '0 activities');
  assert.equal(countLabel(1, 'activity', 'activities'), '1 activity');
  assert.equal(countLabel(2, 'activity', 'activities'), '2 activities');
  assert.equal(countLabel(101, 'activity', 'activities'), '101 activities');
});

test('planSummary counts scheduled and waiting items', () => {
  assert.equal(planSummary(plan([])), null);
  assert.equal(planSummary(plan([item({ day: '2026-12-19' })])), '1 activity scheduled');
  assert.equal(
    planSummary(plan([item({ day: '2026-12-19' }), item({ day: '2026-12-21' }), item()])),
    '2 activities scheduled · 1 activity to schedule'
  );
  assert.equal(planSummary(plan([item(), item()])), '2 activities to schedule');
});

test('sortItems puts timed items first by time, then the order they were added', () => {
  const late = item({ start_time: '19:30', title: 'Dinner' });
  const untimedFirst = item({ title: 'Ice rink' });
  const early = item({ start_time: '09:00', title: 'Schönbrunn' });
  const untimedSecond = item({ title: 'Prater' });
  const sameTime = item({ start_time: '09:00', title: 'Coffee' });
  const sorted = sortItems([untimedSecond, late, untimedFirst, sameTime, early]);
  assert.deepEqual(sorted.map(i => i.title), ['Schönbrunn', 'Coffee', 'Dinner', 'Ice rink', 'Prater']);
});

test('nextItem finds the first planned item still ahead', () => {
  const market = item({ day: '2026-12-19', start_time: '17:00', title: 'Christkindlmarkt' });
  const breakfast = item({ day: '2026-12-19', start_time: '09:00', title: 'Breakfast' });
  const prater = item({ day: '2026-12-20', title: 'Prater' });
  const waiting = item({ title: 'Opera' });
  const p = plan([market, breakfast, prater, waiting]);

  assert.equal(nextItem(p, '2026-12-05', '12:00')?.title, 'Breakfast'); // before the trip
  assert.equal(nextItem(p, '2026-12-19', '12:00')?.title, 'Christkindlmarkt');
  assert.equal(nextItem(p, '2026-12-19', '17:00')?.title, 'Christkindlmarkt');
  assert.equal(nextItem(p, '2026-12-19', '18:00')?.title, 'Prater');
  assert.equal(nextItem(p, '2026-12-20', '23:00')?.title, 'Prater'); // no time: counts all day
  assert.equal(nextItem(p, '2026-12-21', '08:00'), null); // only unscheduled left
  assert.equal(nextItem(plan([waiting]), '2026-12-05', '12:00'), null);
});

test('whenLabel joins the day heading and the time', () => {
  assert.equal(whenLabel(item({ day: '2026-12-19', start_time: '17:00' })), 'Saturday, 19 Dec, 17:00');
  assert.equal(whenLabel(item({ day: '2026-12-20' })), 'Sunday, 20 Dec');
  assert.equal(whenLabel(item()), 'To schedule');
});

test('sourceLabel names where an item came from', () => {
  assert.equal(sourceLabel('poll'), 'from a vote');
  assert.equal(sourceLabel('feed'), 'from the feed');
  assert.equal(sourceLabel('manual'), 'added by hand');
});

test('mapsUrl searches the place in the destination, or its coordinates', () => {
  const base = 'https://www.google.com/maps/search/?api=1&query=';
  assert.equal(
    mapsUrl({ place_name: 'Figlmüller Wollzeile', lat: 48.2, lng: 16.37 }, 'Vienna'),
    base + encodeURIComponent('Figlmüller Wollzeile, Vienna')
  );
  assert.equal(mapsUrl({ place_name: 'Prater Vienna', lat: null, lng: null }, 'vienna'), base + 'Prater%20Vienna');
  assert.equal(mapsUrl({ place_name: 'Prater', lat: null, lng: null }, ' '), base + 'Prater');
  assert.equal(mapsUrl({ place_name: null, lat: 48.2087, lng: 16.3747 }, 'Vienna'), base + '48.2087%2C16.3747');
  assert.equal(mapsUrl({ place_name: null, lat: null, lng: null }, 'Vienna'), null);
});

test('clockOf and dateAtClock round-trip the picker time', () => {
  assert.equal(clockOf(new Date(2026, 11, 19, 7, 5)), '07:05');
  assert.equal(clockOf(dateAtClock('19:30')), '19:30');
  assert.equal(clockOf(dateAtClock(null)), '12:00');
});
