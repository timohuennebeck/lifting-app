import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { ChatField, ChatFooter } from '@/shared/components/chat-field';
import type { VoiceInput } from '@/shared/hooks/use-voice-input';
import { cn } from '@/shared/lib/cn';
import { COACH_THREAD_MESSAGE_MAX } from '@/shared/lib/limits';
import { colors } from '@/shared/lib/theme';
import { showSettingsError } from '@/shared/stores/error-sheet-store';
import { ActionSheet } from '@/shared/ui/action-sheet';
import { Icon } from '@/shared/ui/icon';
import { IconButton } from '@/shared/ui/icon-button';
import { PressableScale } from '@/shared/ui/pressable-scale';
import { afterSheetClose } from '@/shared/ui/sheet';

import type { CoachPhotoDraft } from '../hooks/use-coach-photo-draft';
import { PhotoTiles } from './photo-tiles';

export interface ThreadComposerProps {
  coachName: string;
  value: string;
  onChangeText: (text: string) => void;
  onSend: () => void;
  /** While the coach answers: the field rests and the button stops the answer. */
  answering: boolean;
  onStop: () => void;
  /** The photos going along with the message. */
  draft: CoachPhotoDraft;
  voice: VoiceInput;
}

/**
 * The field of a coach's chat (design "Photo-Compose"): "+" for photos from the camera or the
 * library, shown as tiles over the text, the microphone, and send once there is something to send.
 */
export function ThreadComposer({
  coachName,
  value,
  onChangeText,
  onSend,
  answering,
  onStop,
  draft,
  voice,
}: ThreadComposerProps) {
  const { t } = useTranslation('coaches');
  const [sourceOpen, setSourceOpen] = useState(false);
  const hasContent = value.trim().length > 0 || draft.photos.length > 0;
  const canSend = hasContent && !draft.preparing;

  async function take() {
    if ((await draft.take()) === 'denied') {
      showSettingsError(t('camera.denied.title'), t('camera.denied.message'));
    }
  }

  function addFrom(source: 'camera' | 'library') {
    setSourceOpen(false);
    // The system camera or picker opens once the sheet has gone.
    afterSheetClose(() => void (source === 'camera' ? take() : draft.pick()));
  }

  let actions = null;
  if (answering) {
    actions = (
      <PressableScale
        haptic="press"
        accessibilityLabel={t('chat.stop')}
        onPress={onStop}
        className="size-10 items-center justify-center rounded-full bg-fg"
      >
        <View className="size-3 rounded-[3px] bg-bg" />
      </PressableScale>
    );
  } else if (hasContent) {
    actions = (
      <PressableScale
        haptic="press"
        accessibilityLabel={t('chat.send')}
        accessibilityState={{ disabled: !canSend }}
        disabled={!canSend}
        onPress={onSend}
        className={cn(
          'size-10 items-center justify-center rounded-full bg-accent',
          !canSend && 'opacity-35',
        )}
      >
        <Icon name="arrow-up" size={16} color={colors.onAccent} />
      </PressableScale>
    );
  }

  return (
    <ChatFooter voice={voice} fade>
      <ChatField
        voice={voice}
        mic={!answering}
        value={answering ? '' : value}
        onChangeText={onChangeText}
        maxLength={COACH_THREAD_MESSAGE_MAX}
        placeholder={answering ? t('chat.answering', { name: coachName }) : t('chat.placeholder')}
        resting={answering}
        above={!answering && draft.photos.length ? <PhotoTiles draft={draft} /> : null}
        leading={
          <IconButton
            icon="plus"
            size={40}
            iconSize={14}
            accessibilityLabel={t('chat.addPhoto')}
            disabled={answering || !draft.canAdd}
            onPress={() => setSourceOpen(true)}
            className={cn((answering || !draft.canAdd) && 'opacity-35')}
          />
        }
        actions={actions}
      />
      <ActionSheet
        visible={sourceOpen}
        onClose={() => setSourceOpen(false)}
        onAction={addFrom}
        items={[
          { action: 'camera', label: t('chat.takePhoto'), icon: 'photo-camera' },
          { action: 'library', label: t('chat.choosePhoto'), icon: 'image' },
        ]}
      />
    </ChatFooter>
  );
}
