import React, { Suspense, lazy } from 'react';
import { Loader2 } from 'lucide-react';

// O seletor completo (todas as categorias, busca e tons de pele) só é baixado quando abre.
const Picker = lazy(async () => {
  const [{ default: EmojiMartPicker }, { default: data }, { default: i18n }] = await Promise.all([
    import('@emoji-mart/react'),
    import('@emoji-mart/data'),
    import('@emoji-mart/data/i18n/pt.json'),
  ]);
  function FertCalcPicker(props: { onPick: (emoji: string) => void }) {
    return (
      <EmojiMartPicker
        data={data}
        i18n={i18n}
        locale="pt"
        theme="light"
        previewPosition="none"
        skinTonePosition="search"
        navPosition="top"
        perLine={9}
        maxFrequentRows={2}
        onEmojiSelect={(emoji: { native?: string }) => emoji.native && props.onPick(emoji.native)}
      />
    );
  }
  return { default: FertCalcPicker };
});

export default function ChatEmojiPicker({ onPick }: { onPick: (emoji: string) => void }) {
  return (
    <Suspense
      fallback={
        <div className="flex h-[360px] w-[340px] items-center justify-center rounded-xl bg-white">
          <Loader2 className="h-5 w-5 animate-spin text-stone-400" />
        </div>
      }
    >
      <Picker onPick={onPick} />
    </Suspense>
  );
}
