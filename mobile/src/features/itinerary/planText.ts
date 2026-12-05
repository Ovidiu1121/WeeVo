// Itinerary wording, sorting and links. Keep this file free of imports: tests load it in Node.

export type ItemSource = 'poll' | 'feed' | 'manual';

/** One item of GET /trips/{id}/itinerary. Dates are "YYYY-MM-DD", times "HH:MM". */
export type PlanItem = {
  id: number;
  trip_id: number;
  day: string | null;
  start_time: string | null;
  title: string;
  place_name: string | null;
  lat: number | null;
  lng: number | null;
  cost_estimate: number | null;
  source: ItemSource;
  created_at: string;
};

/** GET /trips/{id}/itinerary: every trip day (empty ones too), then the items without a day. */
export type Plan = { days: { day: string; items: PlanItem[] }[]; unscheduled: PlanItem[] };

const WEEKDAYS = ['Duminică', 'Luni', 'Marți', 'Miercuri', 'Joi', 'Vineri', 'Sâmbătă'];
const MONTHS = ['ian.', 'feb.', 'mar.', 'apr.', 'mai', 'iun.', 'iul.', 'aug.', 'sept.', 'oct.', 'nov.', 'dec.'];

function localDate(iso: string): Date {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function isoOf(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** "2026-12-19" → "Sâmbătă, 19 dec." */
export function dayHeading(iso: string): string {
  const date = localDate(iso);
  return `${WEEKDAYS[date.getDay()]}, ${date.getDate()} ${MONTHS[date.getMonth()]}`;
}

/** Day separator of the chat: „Azi", „Ieri", otherwise the full heading. */
export function chatDayLabel(iso: string, todayIso: string): string {
  if (iso === todayIso) return 'Azi';
  const yesterday = localDate(todayIso);
  yesterday.setDate(yesterday.getDate() - 1);
  return iso === isoOf(yesterday) ? 'Ieri' : dayHeading(iso);
}

/** Romanian count: "1 activitate", "3 activități", "20 de activități", "0 activități".
 * Romanian adds "de" from 20 on (except after 1–19 in the last two digits: 101, 119). */
export function countLabel(count: number, one: string, many: string): string {
  if (count === 1) return `1 ${one}`;
  const lastTwo = count % 100;
  return count !== 0 && (lastTwo === 0 || lastTwo >= 20) ? `${count} de ${many}` : `${count} ${many}`;
}

/** Summary line of the trip screen card, or null for an empty plan. */
export function planSummary(plan: Plan): string | null {
  const scheduled = plan.days.reduce((sum, day) => sum + day.items.length, 0);
  const waiting = plan.unscheduled.length;
  if (scheduled + waiting === 0) return null;
  const parts: string[] = [];
  if (scheduled > 0) parts.push(countLabel(scheduled, 'activitate programată', 'activități programate'));
  if (waiting > 0) parts.push(countLabel(waiting, 'activitate de programat', 'activități de programat'));
  return parts.join(' · ');
}

/** The server's order: by time (items without one last), then the order they were added. */
export function sortItems(items: PlanItem[]): PlanItem[] {
  return [...items].sort((a, b) => {
    if (a.start_time !== b.start_time) {
      if (a.start_time === null) return 1;
      if (b.start_time === null) return -1;
      return a.start_time < b.start_time ? -1 : 1;
    }
    if (a.created_at !== b.created_at) return a.created_at < b.created_at ? -1 : 1;
    return a.id - b.id;
  });
}

/** The first planned item still ahead, given today ("YYYY-MM-DD") and the clock ("HH:MM").
 * An item of today without a time still counts as ahead. */
export function nextItem(plan: Plan, todayIso: string, nowClock: string): PlanItem | null {
  for (const day of [...plan.days].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0))) {
    if (day.day < todayIso) continue;
    for (const item of sortItems(day.items)) {
      if (day.day > todayIso || item.start_time === null || item.start_time >= nowClock) return item;
    }
  }
  return null;
}

/** "Sâmbătă, 19 dec., 17:00" or "Sâmbătă, 19 dec." */
export function whenLabel(item: PlanItem): string {
  if (item.day === null) return item.start_time ?? 'De programat';
  return item.start_time ? `${dayHeading(item.day)}, ${item.start_time}` : dayHeading(item.day);
}

export function sourceLabel(source: ItemSource): string {
  if (source === 'poll') return 'din vot';
  if (source === 'feed') return 'din TikTok';
  return 'adăugat de mână';
}

/** Google Maps search link (opens the Maps app when installed), or null when the item names no place. */
export function mapsUrl(item: Pick<PlanItem, 'place_name' | 'lat' | 'lng'>, destination: string): string | null {
  let query: string;
  if (item.place_name) {
    const city = destination.trim();
    query = city && !item.place_name.toLowerCase().includes(city.toLowerCase()) ? `${item.place_name}, ${city}` : item.place_name;
  } else if (item.lat !== null && item.lng !== null) {
    query = `${item.lat},${item.lng}`;
  } else {
    return null;
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

/** Local time of a Date as "HH:MM" (what the time picker returns). */
export function clockOf(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/** A Date today at "HH:MM", to open the time picker on; 12:00 when there is no time. */
export function dateAtClock(clock: string | null): Date {
  const [hours, minutes] = (clock ?? '12:00').split(':').map(Number);
  const date = new Date();
  date.setHours(hours, minutes, 0, 0);
  return date;
}
