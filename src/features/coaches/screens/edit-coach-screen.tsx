import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { useProfile } from '@/shared/data/profile';
import { haptics } from '@/shared/lib/haptics';
import { Button } from '@/shared/ui/button';
import { DeleteSheet } from '@/shared/ui/delete-sheet';
import { IconButton } from '@/shared/ui/icon-button';
import { Screen } from '@/shared/ui/screen';
import { ScreenHeader } from '@/shared/ui/screen-header';
import { afterSheetClose } from '@/shared/ui/sheet';
import { TextButton } from '@/shared/ui/text-button';

import { CoachForm } from '../components/coach-form';
import { type Coach, deleteCoach, updateCoach, useCoach } from '../data/coaches';
import type { CoachLook } from '../lib/looks';
import { forgetCoach } from '../stores/thread-store';

interface EditFormProps {
  coach: Coach;
  isDefault: boolean;
  userId: string;
}

/** The form once the coach is read, so its fields start with what is saved. */
function EditForm({ coach, isDefault, userId }: EditFormProps) {
  const { t } = useTranslation('coaches');
  const [name, setName] = useState(coach.name);
  const [look, setLook] = useState<CoachLook>({ shape: coach.shape, color: coach.color });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const valid = name.trim().length > 0;

  async function save() {
    if (!valid || busy) return;
    setBusy(true);
    const saved = await updateCoach(coach.id, name, look).then(
      () => true,
      (error: unknown) => {
        console.error('Saving the coach failed', error);
        return false;
      },
    );
    setBusy(false);
    if (saved) router.back();
    else haptics.error();
  }

  function remove() {
    setDeleteOpen(false);
    // The Coach tab once the sheet has gone: the chat under this screen is the deleted coach's.
    afterSheetClose(() => {
      forgetCoach(coach.id);
      void deleteCoach(userId, coach.id, isDefault).then(
        () => router.dismissTo('/coaches'),
        (error: unknown) => {
          console.error('Deleting the coach failed', error);
          haptics.error();
        },
      );
    });
  }

  return (
    <Screen
      scroll
      header={
        <ScreenHeader
          title={t('edit.title')}
          action={
            <IconButton
              icon="alarm"
              iconSize={17}
              accessibilityLabel={t('routines.title')}
              onPress={() => router.push(`/coaches/${coach.id}/routines`)}
            />
          }
        />
      }
      footer={<Button label={t('edit.done')} disabled={!valid} loading={busy} onPress={save} />}
    >
      <CoachForm
        name={name}
        onChangeName={setName}
        look={look}
        onChangeLook={setLook}
        dotSize={104}
      />
      <View className="items-center pt-5">
        <TextButton
          label={t('edit.delete')}
          tone="danger"
          haptic="warning"
          onPress={() => setDeleteOpen(true)}
        />
      </View>
      <DeleteSheet
        visible={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title={t('delete.title', { name: coach.name })}
        option={t('delete.option')}
        description={t('delete.description')}
        onDelete={remove}
      />
    </Screen>
  );
}

/** "Coach bearbeiten" (design "Coach-Settings"): name, shape and colour, its routines, delete. */
export function EditCoachScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: coach } = useCoach(id);
  const { profile } = useProfile();
  if (!coach || !profile) return <Screen header={<ScreenHeader />}>{null}</Screen>;
  return (
    <EditForm coach={coach} isDefault={profile.defaultCoachId === coach.id} userId={profile.id} />
  );
}
