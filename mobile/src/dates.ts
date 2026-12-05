// Trip dates travel as "YYYY-MM-DD" (no time zone). Keep this file free of imports: tests load it in Node.

const MONTHS = ['ian.', 'feb.', 'mar.', 'apr.', 'mai', 'iun.', 'iul.', 'aug.', 'sept.', 'oct.', 'nov.', 'dec.'];

/** Local calendar date → "YYYY-MM-DD". */
export function toIsoDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** "YYYY-MM-DD" → local Date at midnight (no UTC shift). */
export function fromIsoDate(iso: string): Date {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(year, month - 1, day);
}

/** Romanian range: "19–22 dec. 2026", "28 nov. – 2 dec. 2026", "30 dec. 2026 – 2 ian. 2027". */
export function formatDateRange(startIso: string, endIso: string): string {
  const start = fromIsoDate(startIso);
  const end = fromIsoDate(endIso);
  const endText = `${end.getDate()} ${MONTHS[end.getMonth()]} ${end.getFullYear()}`;
  if (startIso === endIso) return endText;
  if (start.getFullYear() !== end.getFullYear()) {
    return `${start.getDate()} ${MONTHS[start.getMonth()]} ${start.getFullYear()} – ${endText}`;
  }
  if (start.getMonth() !== end.getMonth()) return `${start.getDate()} ${MONTHS[start.getMonth()]} – ${endText}`;
  return `${start.getDate()}–${endText}`;
}

/** Adds whole days to a "YYYY-MM-DD" date. */
export function addDays(iso: string, days: number): string {
  const date = fromIsoDate(iso);
  date.setDate(date.getDate() + days);
  return toIsoDate(date);
}
