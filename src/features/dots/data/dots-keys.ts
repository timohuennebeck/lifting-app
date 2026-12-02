import { createQueryKeys } from '@lukemorales/query-key-factory';

export const dotsKeys = createQueryKeys('dots', {
  list: null,
  detail: (dotId: string) => [dotId],
  thread: (dotId: string) => [dotId],
  routines: (dotId: string) => [dotId],
  photoUrl: (path: string) => [path],
});
