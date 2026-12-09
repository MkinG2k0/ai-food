import { SharePhotosToFriendsButton } from '@/features/friends';
import type { NewsReleaseAction } from '../model/changelog';

export function NewsSharePhotosAction({
  action,
}: {
  action: NewsReleaseAction;
}) {
  if (action.id !== 'share-photos-to-friends') return null;

  return <SharePhotosToFriendsButton label={action.label} framed />;
}
