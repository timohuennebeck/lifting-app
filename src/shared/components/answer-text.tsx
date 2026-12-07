import { boldParts } from '@/shared/lib/answer-text';
import { cn } from '@/shared/lib/cn';
import { Text } from '@/shared/ui/text';

/** A coach's answer: 15pt, with its key numbers in bold. Both texts avoid a lone last word. */
export function AnswerText({ text }: { text: string }) {
  return (
    <Text
      lineBreakStrategyIOS="push-out"
      className="font-inter text-label leading-[22.5px] text-fg-soft"
    >
      {boldParts(text).map((part, i) =>
        part.bold ? (
          <Text key={i} className="font-inter-semibold text-label leading-[22.5px] text-fg">
            {part.text}
          </Text>
        ) : (
          part.text
        ),
      )}
    </Text>
  );
}

/**
 * A question the user asked, on the right; its text takes at most 78 % of the width. With a
 * colour (a dot's), the bubble is in it with dark text: every colour a dot can have is light
 * enough for that.
 */
export function QuestionBubble({ text, color }: { text: string; color?: string }) {
  return (
    <Text
      lineBreakStrategyIOS="push-out"
      className={cn(
        'max-w-[87%] self-end overflow-hidden rounded-[22px] px-4 py-[11px] font-inter text-label leading-[21px]',
        color ? 'text-on-accent' : 'bg-elevated text-fg',
      )}
      style={color ? { backgroundColor: color } : undefined}
      selectable
    >
      {text}
    </Text>
  );
}
