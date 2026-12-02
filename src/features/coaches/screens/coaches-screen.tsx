import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, View } from 'react-native';

import { TabScreen } from '@/shared/components/tab-screen';
import { useProfile } from '@/shared/data/profile';
import { haptics } from '@/shared/lib/haptics';
import { ActionSheet, type ActionSheetItem } from '@/shared/ui/action-sheet';
import { Button } from '@/shared/ui/button';
import { DeleteSheet } from '@/shared/ui/delete-sheet';
import { IconButton } from '@/shared/ui/icon-button';
import { afterSheetClose } from '@/shared/ui/sheet';
import { Text } from '@/shared/ui/text';

import { CoachDot } from '../components/coach-dot';
import { CoachRow, CoachTile } from '../components/coach-rows';
import { type CoachSummary, deleteCoach, setDefaultCoach, useCoaches } from '../data/coaches';
import { DEFAULT_LOOK } from '../lib/looks';
import { forgetCoach } from '../stores/thread-store';

type CoachAction = 'default' | 'edit' | 'delete';

/** The default coach is what the "Ask coach" App Shortcut opens, which only iOS has. */
const HAS_DEFAULT = Platform.OS === 'ios';

const newCoach = () => router.push('/coaches/new');

/** No coach yet (design "Coach-Empty"): what a coach is, and the way to the first one. */
function NoCoaches() {
  const { t } = useTranslation('coaches');
  return (
    <View className="flex-1 items-center justify-center gap-7 px-6">
      <CoachDot {...DEFAULT_LOOK} size={112} />
      <View className="gap-2.5">
        <Text variant="title" className="text-center normal-case">
          {t('empty.title')}
        </Text>
        <Text variant="body" tone="muted" className="text-center leading-6">
          {t('empty.text')}
        </Text>
      </View>
      <Button label={t('empty.cta')} onPress={newCoach} className="self-stretch" />
    </View>
  );
}

/**
 * The Coach tab (design "Dots"): the user's coaches as faces and as a list with what was last
 * written. A long press on one makes it the default (the Action button opens it), edits or
 * deletes it.
 */
export function CoachesScreen() {
  const { t } = useTranslation('coaches');
  const { profile } = useProfile();
  const { data: coaches } = useCoaches();
  // Kept while its sheets close, so their text doesn't vanish first.
  const [picked, setPicked] = useState<CoachSummary | null>(null);
  const [sheet, setSheet] = useState<'actions' | 'delete' | null>(null);
  const defaultId = profile?.defaultCoachId ?? null;
  const pickedIsDefault = !!picked && picked.id === defaultId;

  const open = (coach: CoachSummary) => router.push(`/coaches/${coach.id}`);
  const showActions = (coach: CoachSummary) => {
    setPicked(coach);
    setSheet('actions');
  };

  function act(action: CoachAction) {
    if (!picked || !profile) return;
    setSheet(null);
    if (action === 'default') {
      void setDefaultCoach(profile.id, pickedIsDefault ? null : picked.id);
    } else if (action === 'edit') {
      afterSheetClose(() => router.push(`/coaches/${picked.id}/edit`));
    } else {
      afterSheetClose(() => setSheet('delete'));
    }
  }

  function remove() {
    if (!picked || !profile) return;
    setSheet(null);
    forgetCoach(picked.id);
    void deleteCoach(profile.id, picked.id, pickedIsDefault).catch((error: unknown) => {
      console.error('Deleting the coach failed', error);
      haptics.error();
    });
  }

  const actions: ActionSheetItem<CoachAction>[] = [
    ...(HAS_DEFAULT
      ? [
          {
            action: 'default' as const,
            label: t(pickedIsDefault ? 'actions.removeDefault' : 'actions.makeDefault'),
            icon: 'star' as const,
          },
        ]
      : []),
    { action: 'edit', label: t('actions.edit'), icon: 'pencil' },
    { action: 'delete', label: t('actions.delete') },
  ];
  const many = (coaches?.length ?? 0) > 4;

  return (
    <TabScreen
      greeting={false}
      action={
        <IconButton
          icon="plus"
          iconSize={14}
          accessibilityLabel={t('new.title')}
          onPress={newCoach}
        />
      }
    >
      {coaches?.length === 0 ? <NoCoaches /> : null}
      {coaches?.length ? (
        <>
          <View className={`flex-row flex-wrap gap-y-5 pt-4.5 pb-5 ${many ? 'px-6' : 'px-12'}`}>
            {coaches.map((coach) => (
              <View key={coach.id} className={many ? 'w-1/3 px-1' : 'w-1/2 px-1'}>
                <CoachTile
                  coach={coach}
                  size={many ? 72 : 84}
                  onOpen={() => open(coach)}
                  onActions={() => showActions(coach)}
                />
              </View>
            ))}
          </View>
          <View className="px-4">
            {coaches.map((coach) => (
              <CoachRow
                key={coach.id}
                coach={coach}
                isDefault={HAS_DEFAULT && coach.id === defaultId}
                onOpen={() => open(coach)}
                onActions={() => showActions(coach)}
              />
            ))}
          </View>
        </>
      ) : null}
      <ActionSheet
        visible={sheet === 'actions'}
        onClose={() => setSheet(null)}
        title={picked?.name}
        subtitle={HAS_DEFAULT ? t('actions.hint') : undefined}
        items={actions}
        onAction={act}
      />
      <DeleteSheet
        visible={sheet === 'delete'}
        onClose={() => setSheet(null)}
        title={t('delete.title', { name: picked?.name ?? '' })}
        option={t('delete.option')}
        description={t('delete.description')}
        onDelete={remove}
      />
    </TabScreen>
  );
}
