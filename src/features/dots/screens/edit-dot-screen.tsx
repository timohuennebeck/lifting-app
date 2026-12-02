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

import { DotForm } from '../components/dot-form';
import { type Dot, deleteDot, updateDot, useDot } from '../data/dots';
import type { DotLook } from '../lib/looks';
import { forgetDot } from '../stores/thread-store';

interface EditFormProps {
  dot: Dot;
  isDefault: boolean;
  userId: string;
}

/** The form once the dot is read, so its fields start with what is saved. */
function EditForm({ dot, isDefault, userId }: EditFormProps) {
  const { t } = useTranslation('dots');
  const [name, setName] = useState(dot.name);
  const [look, setLook] = useState<DotLook>({ shape: dot.shape, color: dot.color });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const valid = name.trim().length > 0;

  async function save() {
    if (!valid || busy) return;
    setBusy(true);
    const saved = await updateDot(dot.id, name, look).then(
      () => true,
      (error: unknown) => {
        console.error('Saving the dot failed', error);
        return false;
      },
    );
    setBusy(false);
    if (saved) router.back();
    else haptics.error();
  }

  function remove() {
    setDeleteOpen(false);
    // The Dots tab once the sheet has gone: the chat under this screen is the deleted dot's.
    afterSheetClose(() => {
      forgetDot(dot.id);
      void deleteDot(userId, dot.id, isDefault).then(
        () => router.dismissTo('/dots'),
        (error: unknown) => {
          console.error('Deleting the dot failed', error);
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
              onPress={() => router.push(`/dots/${dot.id}/routines`)}
            />
          }
        />
      }
      footer={<Button label={t('edit.done')} disabled={!valid} loading={busy} onPress={save} />}
    >
      <DotForm
        name={name}
        onChangeName={setName}
        look={look}
        onChangeLook={setLook}
        dotSize={104}
      />
      {/* The built-in dot stays as long as the account does. */}
      {dot.builtin ? null : (
        <View className="items-center pt-5">
          <TextButton
            label={t('edit.delete')}
            tone="danger"
            haptic="warning"
            onPress={() => setDeleteOpen(true)}
          />
        </View>
      )}
      <DeleteSheet
        visible={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title={t('delete.title', { name: dot.name })}
        option={t('delete.option')}
        description={t('delete.description')}
        onDelete={remove}
      />
    </Screen>
  );
}

/** "Coach bearbeiten" (design "Coach-Settings"): name, shape and colour, its routines, delete. */
export function EditDotScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: dot } = useDot(id);
  const { profile } = useProfile();
  if (!dot || !profile) return <Screen header={<ScreenHeader />}>{null}</Screen>;
  return <EditForm dot={dot} isDefault={profile.defaultDotId === dot.id} userId={profile.id} />;
}
