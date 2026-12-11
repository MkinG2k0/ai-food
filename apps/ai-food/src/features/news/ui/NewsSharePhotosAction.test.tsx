import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { NewsSharePhotosAction } from './NewsSharePhotosAction';

const action = {
  id: 'share-photos-to-friends' as const,
  type: 'share-photos-to-friends' as const,
  label: 'Дать доступ к фото друзьям',
};

describe('NewsSharePhotosAction', () => {
  it('renders nothing since global photo sharing prompt was removed', () => {
    const { container } = render(<NewsSharePhotosAction action={action} />);
    expect(container.firstChild).toBeNull();
  });
});
