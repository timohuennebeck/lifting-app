import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { COACHES_MAX } from '@/shared/lib/limits';
import { track } from '@/shared/lib/posthog';
import { showError } from '@/shared/stores/error-sheet-store';
import { useUserId } from '@/shared/stores/session-store';
import { Button } from '@/shared/ui/button';
import { Screen } from '@/shared/ui/screen';
import { ScreenHeader } from '@/shared/ui/screen-header';

import { CoachForm } from '../components/coach-form';
import { createCoach, useCoaches } from '../data/coaches';
import { DEFAULT_LOOK } from '../lib/looks';

/**
 * "Neuer Coach" (design "New-Dot"): a name, a shape and a colour. Creating it opens its chat,
 * where the coach introduces itself and, if its name doesn't say, asks what it is for.
 */
export function NewCoachScreen() {
  const { t } = useTranslation('coaches');
  const userId = useUserId();
  const { data: coaches } = useCoaches();
  const [name, setName] = useState('');
  const [look, setLook] = useState(DEFAULT_LOOK);
  const [busy, setBusy] = useState(false);
  const count = coaches?.length ?? 0;
  const valid = name.trim().length > 0;

  async function create() {
    if (!valid || busy || !userId) return;
    if (count >= COACHES_MAX) {
      showError({
        title: t('limit.title'),
        message: t('limit.message', { count: COACHES_MAX }),
      });
      return;
    }
    setBusy(true);
    const id = await createCoach(userId, name, look).catch((error: unknown) => {
      console.error('Creating the coach failed', error);
      return null;
    });
    setBusy(false);
    if (!id) {
      showError({ title: t('errors.failed.title'), message: t('errors.failed.message') });
      return;
    }
    track('coaches:coach_create', { coach_count: count + 1 });
    // Its chat takes this screen's place: back leads to the Coach tab.
    router.replace(`/coaches/${id}?created=1`);
  }

  return (
    <Screen
      scroll
      header={<ScreenHeader icon="close" title={t('new.title')} />}
      footer={<Button label={t('new.create')} disabled={!valid} loading={busy} onPress={create} />}
    >
      <CoachForm
        name={name}
        onChangeName={setName}
        look={look}
        onChangeLook={setLook}
        dotSize={128}
        hint={t('new.hint')}
        autoFocus
      />
    </Screen>
  );
}
