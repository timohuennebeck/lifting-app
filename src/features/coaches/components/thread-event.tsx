import { useTranslation } from 'react-i18next';

import { SystemLine } from '@/shared/components/chat-event';
import { formatNumber } from '@/shared/lib/format';

import type { CoachEvent } from '../lib/blocks';
import { routineWhen } from '../lib/routine-format';

const TITLES = {
  routine_created: 'events.routineCreated',
  routine_updated: 'events.routineUpdated',
  routine_deleted: 'events.routineDeleted',
} as const;

/** A line under an answer for what the coach did: "Routine angelegt · Kalorien-Recap · …". */
export function ThreadEvent({ event }: { event: CoachEvent }) {
  const { t } = useTranslation('coaches');
  if (event.event === 'targets_set') {
    return (
      <SystemLine
        highlight
        className="my-2"
        title={t('events.targetsSet')}
        meta={t('events.targetsMeta', {
          kcal: formatNumber(event.targets.kcal, 0),
          protein: formatNumber(event.targets.protein, 0),
        })}
      />
    );
  }
  const when = routineWhen(event.time, event.weekdays, t, true);
  return (
    <SystemLine
      highlight={event.event !== 'routine_deleted'}
      className="my-2"
      title={t(TITLES[event.event])}
      meta={event.event === 'routine_deleted' ? event.title : `${event.title} · ${when}`}
    />
  );
}
