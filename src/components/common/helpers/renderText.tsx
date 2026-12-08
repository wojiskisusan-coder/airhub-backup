import type { TeactNode } from '../../../lib/teact/teact';
import { emojiToApplePngUrl, splitTextWithEmojis } from '../../../lib/iosEmoji';

export default function renderText(
  text: string,
  filters: Array<'emoji' | 'br' | 'links'> = ['emoji'],
): TeactNode[] {
  if (!text) return [''];
  if (!filters.includes('emoji')) return [text];

  const segments = splitTextWithEmojis(text);
  return segments.map((seg, idx) => {
    if (seg.type === 'emoji') {
      return (
        <img
          key={`${idx}_${seg.value}`}
          src={emojiToApplePngUrl(seg.value, false)}
          alt={seg.value}
          draggable={false}
          referrerPolicy="no-referrer"
          className="emoji emoji-small"
          onError={(e: any) => {
            const img = e.currentTarget as HTMLImageElement;
            if (!img.dataset.fallbackStage) {
              img.dataset.fallbackStage = '1';
              img.src = emojiToApplePngUrl(seg.value, true);
            } else {
              const span = document.createElement('span');
              span.textContent = seg.value;
              img.replaceWith(span);
            }
          }}
        />
      );
    }
    return seg.value;
  });
}

export function renderTextWithEntities({ text }: { text: string }): TeactNode[] {
  return renderText(text, ['emoji']);
}
