import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { DOTS_MAX } from '@/shared/lib/limits';
import { track } from '@/shared/lib/posthog';
import { showError } from '@/shared/stores/error-sheet-store';
import { useUserId } from '@/shared/stores/session-store';
import { Button } from '@/shared/ui/button';
import { Screen } from '@/shared/ui/screen';
import { ScreenHeader } from '@/shared/ui/screen-header';

import { DotForm } from '../components/dot-form';
import { createDot, useDots } from '../data/dots';
import { DEFAULT_LOOK } from '../lib/looks';

/**
 * "Neuer Coach" (design "New-Dot"): a name, a shape and a colour. Creating it opens its chat,
 * where the dot introduces itself and, if its name doesn't say, asks what it is for.
 */
export function NewDotScreen() {
  const { t } = useTranslation('dots');
  const userId = useUserId();
  const { data: dots } = useDots();
  const [name, setName] = useState('');
  const [look, setLook] = useState(DEFAULT_LOOK);
  const [busy, setBusy] = useState(false);
  const count = dots?.length ?? 0;
  const valid = name.trim().length > 0;

  async function create() {
    if (!valid || busy || !userId) return;
    if (count >= DOTS_MAX) {
      showError({
        title: t('limit.title'),
        message: t('limit.message', { count: DOTS_MAX }),
      });
      return;
    }
    setBusy(true);
    const id = await createDot(userId, name, look).catch((error: unknown) => {
      console.error('Creating the dot failed', error);
      return null;
    });
    setBusy(false);
    if (!id) {
      showError({ title: t('errors.failed.title'), message: t('errors.failed.message') });
      return;
    }
    track('dots:dot_create', { dot_count: count + 1 });
    // Its chat takes this screen's place: back leads to the Coach tab.
    router.replace(`/dots/${id}?created=1`);
  }

  return (
    <Screen
      scroll
      header={<ScreenHeader icon="close" title={t('new.title')} />}
      footer={<Button label={t('new.create')} disabled={!valid} loading={busy} onPress={create} />}
    >
      <DotForm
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
