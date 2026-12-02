import type { TFunction } from 'i18next';

import { formatShortDate, formatTime } from '@/shared/lib/format';
import { showError } from '@/shared/stores/error-sheet-store';

import type { CoachesError } from './coaches-client';

/** The error sheet for a message without an answer; the ones worth another try offer it. */
export function showCoachesError(error: CoachesError, t: TFunction<'coaches'>, retry: () => void) {
  const { reason, limit } = error;
  const values = limit && {
    count: limit.count,
    time: formatTime(new Date(limit.retryAt)),
    date: formatShortDate(limit.retryAt),
  };
  showError({
    title: t(`errors.${reason}.title`),
    message: t(`errors.${reason}.message`, values ?? {}),
    onRetry: reason === 'offline' || reason === 'failed' || reason === 'photo' ? retry : undefined,
  });
}
