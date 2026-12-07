import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { mmkvStorage } from '@/shared/lib/storage';

interface SeenState {
  /** Dot id → when the newest message of the dot the user has seen was written. */
  seen: Record<string, string>;
  /** The dot whose chat is on screen; its notifications stay quiet. */
  openDotId: string | null;
}

export const useDotSeenStore = create<SeenState>()(
  persist((): SeenState => ({ seen: {}, openDotId: null }), {
    name: 'dots-seen',
    storage: createJSONStorage(() => mmkvStorage),
    partialize: ({ seen }) => ({ seen }),
  }),
);

/** The user has read the dot's messages up to `at`. */
export function markDotSeen(dotId: string, at: string) {
  useDotSeenStore.setState((s) => {
    const before = s.seen[dotId];
    return before && before >= at ? s : { seen: { ...s.seen, [dotId]: at } };
  });
}

/** Whether a dot wrote after `seenAt`, the newest of its messages the user has seen. */
export const isUnread = (lastDotAt: string | null, seenAt: string | undefined) =>
  !!lastDotAt && (!seenAt || lastDotAt > seenAt);

/** True when the dot has written since the user last had its chat open. */
export function useHasUnread(dotId: string, lastDotAt: string | null) {
  const seenAt = useDotSeenStore((s) => s.seen[dotId]);
  return isUnread(lastDotAt, seenAt);
}

/** Signing out: the next account starts without marks. */
export const resetDotSeen = () => useDotSeenStore.setState({ seen: {}, openDotId: null });
