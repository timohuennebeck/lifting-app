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

import { DotFace } from '../components/dot-face';
import { DotRow, DotTile } from '../components/dot-rows';
import { type DotSummary, deleteDot, setDefaultDot, useDots } from '../data/dots';
import { DEFAULT_LOOK } from '../lib/looks';
import { forgetDot } from '../stores/thread-store';

type DotAction = 'default' | 'edit' | 'delete';

/** The default dot is what the "Ask coach" App Shortcut opens, which only iOS has. */
const HAS_DEFAULT = Platform.OS === 'ios';

const newDot = () => router.push('/dots/new');

/** No dot yet (design "Coach-Empty"): what a dot is, and the way to the first one. */
function NoDots() {
  const { t } = useTranslation('dots');
  return (
    <View className="flex-1 items-center justify-center gap-7 px-6">
      <DotFace {...DEFAULT_LOOK} size={112} />
      <View className="gap-2.5">
        <Text variant="title" className="text-center normal-case">
          {t('empty.title')}
        </Text>
        <Text variant="body" tone="muted" className="text-center leading-6">
          {t('empty.text')}
        </Text>
      </View>
      <Button label={t('empty.cta')} onPress={newDot} className="self-stretch" />
    </View>
  );
}

/**
 * The Coach tab (design "Dots"): the user's dots as faces and as a list with what was last
 * written. A long press on one makes it the default (the Action button opens it), edits or
 * deletes it.
 */
export function DotsScreen() {
  const { t } = useTranslation('dots');
  const { profile } = useProfile();
  const { data: dots } = useDots();
  // Kept while its sheets close, so their text doesn't vanish first.
  const [picked, setPicked] = useState<DotSummary | null>(null);
  const [sheet, setSheet] = useState<'actions' | 'delete' | null>(null);
  const defaultId = profile?.defaultDotId ?? null;
  const pickedIsDefault = !!picked && picked.id === defaultId;

  const open = (dot: DotSummary) => router.push(`/dots/${dot.id}`);
  const showActions = (dot: DotSummary) => {
    setPicked(dot);
    setSheet('actions');
  };

  function act(action: DotAction) {
    if (!picked || !profile) return;
    setSheet(null);
    if (action === 'default') {
      void setDefaultDot(profile.id, pickedIsDefault ? null : picked.id);
    } else if (action === 'edit') {
      afterSheetClose(() => router.push(`/dots/${picked.id}/edit`));
    } else {
      afterSheetClose(() => setSheet('delete'));
    }
  }

  function remove() {
    if (!picked || !profile) return;
    setSheet(null);
    forgetDot(picked.id);
    void deleteDot(profile.id, picked.id, pickedIsDefault).catch((error: unknown) => {
      console.error('Deleting the dot failed', error);
      haptics.error();
    });
  }

  const actions: ActionSheetItem<DotAction>[] = [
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
  const many = (dots?.length ?? 0) > 4;

  return (
    <TabScreen
      greeting={false}
      action={
        <IconButton
          icon="plus"
          iconSize={14}
          accessibilityLabel={t('new.title')}
          onPress={newDot}
        />
      }
    >
      {dots?.length === 0 ? <NoDots /> : null}
      {dots?.length ? (
        <>
          <View className={`flex-row flex-wrap gap-y-5 pt-4.5 pb-5 ${many ? 'px-6' : 'px-12'}`}>
            {dots.map((dot) => (
              <View key={dot.id} className={many ? 'w-1/3 px-1' : 'w-1/2 px-1'}>
                <DotTile
                  dot={dot}
                  size={many ? 72 : 84}
                  onOpen={() => open(dot)}
                  onActions={() => showActions(dot)}
                />
              </View>
            ))}
          </View>
          <View className="px-4">
            {dots.map((dot) => (
              <DotRow
                key={dot.id}
                dot={dot}
                isDefault={HAS_DEFAULT && dot.id === defaultId}
                onOpen={() => open(dot)}
                onActions={() => showActions(dot)}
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
