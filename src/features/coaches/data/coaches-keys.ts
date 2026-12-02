import { createQueryKeys } from '@lukemorales/query-key-factory';

export const coachesKeys = createQueryKeys('coaches', {
  list: null,
  detail: (coachId: string) => [coachId],
  thread: (coachId: string) => [coachId],
  routines: (coachId: string) => [coachId],
  photoUrl: (path: string) => [path],
});
