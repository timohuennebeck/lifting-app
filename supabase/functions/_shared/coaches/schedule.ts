// When a coach writes by itself: a routine's next run in the user's time zone, and the hours a
// check-in may arrive. Plain TypeScript without Deno APIs.
import { addDays } from '../coach/data.ts';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const formats = new Map<string, Intl.DateTimeFormat>();

export function isTimeZone(value: unknown): value is string {
  if (typeof value !== 'string' || !value) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export const isTime = (value: unknown): value is string =>
  typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

/** A moment in a time zone: its calendar day, time ("13:05") and ISO weekday (1 = Monday). */
export function localParts(instant: Date, timeZone: string) {
  let format = formats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      weekday: 'short',
    });
    formats.set(timeZone, format);
  }
  const parts = new Map(format.formatToParts(instant).map((p) => [p.type, p.value]));
  return {
    day: `${parts.get('year')}-${parts.get('month')}-${parts.get('day')}`,
    time: `${parts.get('hour')}:${parts.get('minute')}`,
    weekday: WEEKDAYS.indexOf(parts.get('weekday') ?? '') + 1,
  };
}

const utc = (day: string, time: string) => Date.parse(`${day}T${time}:00Z`);

/** The moment a day and time of a time zone name; a time a clock change skips moves on by it. */
export function instantOf(day: string, time: string, timeZone: string) {
  const wanted = utc(day, time);
  let guess = wanted;
  // Twice: the first step lands near a clock change with the other side's offset.
  for (let i = 0; i < 2; i++) {
    const shown = localParts(new Date(guess), timeZone);
    guess += wanted - utc(shown.day, shown.time);
  }
  return new Date(guess);
}

/**
 * When a routine runs next after `after`: at `time` in `timeZone`, on one of `weekdays` (ISO
 * digits such as "135"; null: every day).
 */
export function nextRun(time: string, weekdays: string | null, timeZone: string, after: Date) {
  const { day } = localParts(after, timeZone);
  for (let offset = 0; offset <= 7; offset++) {
    const candidate = addDays(day, offset);
    const run = instantOf(candidate, time, timeZone);
    const { weekday } = localParts(run, timeZone);
    if (weekdays && !weekdays.includes(String(weekday))) continue;
    if (run.getTime() > after.getTime()) return run;
  }
  return new Date(after.getTime() + 86_400_000);
}

/** Check-ins arrive between these local times; routines come when the user asked for them. */
const CHECKIN_FROM = '08:00';
const CHECKIN_UNTIL = '21:30';

export const mayCheckIn = (localTime: string) =>
  localTime >= CHECKIN_FROM && localTime <= CHECKIN_UNTIL;

/** A run this long overdue was missed (the routine was off, or nothing ran): it waits for the next. */
export const MISSED_AFTER_MS = 30 * 60_000;
