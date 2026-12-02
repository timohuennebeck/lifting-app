import { getCalendars } from 'expo-localization';

/** The phone's time zone, which decides what "today" and "this week" are for a coach. */
export const timeZone = () => getCalendars()[0]?.timeZone ?? 'UTC';
