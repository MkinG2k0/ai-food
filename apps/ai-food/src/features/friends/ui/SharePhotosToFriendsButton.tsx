import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { toast } from 'sonner';
import { queueSettingsSync } from '@/features/settings-sync';
import { useSettingsStore } from '@/features/settings';
import { cn } from '@/shared/lib';
import { Button } from '@/shared/ui';
import { useSharePhotosPromptStore } from '../model/useSharePhotosPromptStore';

export const SHARE_PHOTOS_BUTTON_LABEL = 'Дать доступ к фото друзьям';
const ENABLED_LABEL = 'Доступ к фото включён';

function useSharePhotosPromptHydrated(): boolean {
  const [hydrated, setHydrated] = useState(() =>
    useSharePhotosPromptStore.persist.hasHydrated(),
  );

  useEffect(() => {
    const unsub = useSharePhotosPromptStore.persist.onFinishHydration(() => {
      setHydrated(true);
    });
    setHydrated(useSharePhotosPromptStore.persist.hasHydrated());
    return unsub;
  }, []);

  return hydrated;
}

export function SharePhotosToFriendsButton({
  label = SHARE_PHOTOS_BUTTON_LABEL,
  className,
  framed = false,
}: {
  label?: string;
  className?: string;
  framed?: boolean;
}) {
  const hydrated = useSharePhotosPromptHydrated();
  const dismissed = useSharePhotosPromptStore((s) => s.dismissed);
  const dismiss = useSharePhotosPromptStore((s) => s.dismiss);
  const enabled = useSettingsStore((s) => s.sharePhotosToFriends);
  const setSharePhotosToFriends = useSettingsStore(
    (s) => s.setSharePhotosToFriends,
  );

  function grantAccess() {
    if (enabled) return;
    setSharePhotosToFriends(true);
    queueSettingsSync();
    toast.success('Друзья увидят фото ваших приёмов за 7 дней');
  }

  if (!hydrated || dismissed) return null;

  const row = (
    <div className={cn('flex w-full items-center gap-2', framed ? undefined : className)}>
      <Button
        type="button"
        className="min-w-0 flex-1"
        variant={enabled ? 'secondary' : 'default'}
        disabled={enabled}
        onClick={grantAccess}
      >
        {enabled ? ENABLED_LABEL : label}
      </Button>
      <button
        type="button"
        aria-label="Убрать"
        onClick={dismiss}
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-input text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <X className="h-4 w-4" aria-hidden />
      </button>
    </div>
  );

  if (!framed) return row;

  return <div className="border-t border-border/70 px-4 py-3">{row}</div>;
}
