import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { mmkvStorage } from '@/shared/lib/storage';

interface SeenState {
  /** Coach id → when the newest message of the coach the user has seen was written. */
  seen: Record<string, string>;
  /** The coach whose chat is on screen; its notifications stay quiet. */
  openCoachId: string | null;
}

export const useCoachSeenStore = create<SeenState>()(
  persist((): SeenState => ({ seen: {}, openCoachId: null }), {
    name: 'coaches-seen',
    storage: createJSONStorage(() => mmkvStorage),
    partialize: ({ seen }) => ({ seen }),
  }),
);

/** The user has read the coach's messages up to `at`. */
export function markCoachSeen(coachId: string, at: string) {
  useCoachSeenStore.setState((s) => {
    const before = s.seen[coachId];
    return before && before >= at ? s : { seen: { ...s.seen, [coachId]: at } };
  });
}

/** True when the coach has written since the user last had its chat open. */
export function useHasUnread(coachId: string, lastCoachAt: string | null) {
  const seenAt = useCoachSeenStore((s) => s.seen[coachId]);
  return !!lastCoachAt && (!seenAt || lastCoachAt > seenAt);
}

/** Signing out: the next account starts without marks. */
export const resetCoachSeen = () => useCoachSeenStore.setState({ seen: {}, openCoachId: null });
