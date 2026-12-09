import { useEffect, useState } from 'react';
import { cn } from '@/shared/lib';
import { friendInitials } from './storyFoodTypeStyle';

type StoryAvatarProps = {
  photoUrl?: string;
  displayName: string;
  className?: string;
  textClassName?: string;
};

export function StoryAvatar({
  photoUrl,
  displayName,
  className,
  textClassName,
}: StoryAvatarProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [photoUrl]);

  if (photoUrl && !failed) {
    return (
      <img
        src={photoUrl}
        alt={displayName}
        onError={() => setFailed(true)}
        className={cn(
          'shrink-0 rounded-full object-cover bg-muted',
          className,
        )}
      />
    );
  }

  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full bg-primary/15 font-semibold text-primary',
        className,
        textClassName,
      )}
      aria-hidden
    >
      {friendInitials(displayName)}
    </span>
  );
}
