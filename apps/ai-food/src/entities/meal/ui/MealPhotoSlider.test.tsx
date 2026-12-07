import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MealPhotoSlider } from './MealPhotoSlider';

const useMealImages = vi.fn();
const onImageError = vi.fn();

vi.mock('../model/useMealImages', () => ({
  useMealImages: (...args: unknown[]) => useMealImages(...args),
}));

describe('MealPhotoSlider', () => {
  beforeEach(() => {
    onImageError.mockReset();
    useMealImages.mockReset();
  });

  it('renders nothing when there are no photo URIs', () => {
    useMealImages.mockReturnValue({
      srcs: [],
      settled: true,
      onImageError,
    });
    const { container } = render(<MealPhotoSlider imageUris={[]} />);
    expect(container.firstChild).toBeNull();
  });

  it('renders nothing when load settled and photos are missing', () => {
    useMealImages.mockReturnValue({
      srcs: [null],
      settled: true,
      onImageError,
    });
    const { container } = render(
      <MealPhotoSlider imageUris={['meal-images/gone.jpg']} />,
    );
    expect(container.firstChild).toBeNull();
  });

  it('shows a placeholder while photos are loading', () => {
    useMealImages.mockReturnValue({
      srcs: [null],
      settled: false,
      onImageError,
    });
    const { container } = render(
      <MealPhotoSlider imageUris={['meal-images/a.jpg']} />,
    );
    expect(container.firstChild).toHaveClass('animate-pulse');
  });

  it('renders a photo when a src is ready', () => {
    useMealImages.mockReturnValue({
      srcs: ['blob:mock-photo'],
      settled: true,
      onImageError,
    });
    const { container } = render(
      <MealPhotoSlider imageUris={['meal-images/a.jpg']} />,
    );
    expect(screen.getByRole('button', { name: 'Открыть фото' })).toBeInTheDocument();
    expect(container.querySelector('img')).toHaveAttribute(
      'src',
      'blob:mock-photo',
    );
  });

  it('forwards image error events to onImageError', () => {
    useMealImages.mockReturnValue({
      srcs: ['blob:broken'],
      settled: true,
      onImageError,
    });
    const { container } = render(
      <MealPhotoSlider imageUris={['meal-images/a.jpg']} />,
    );
    fireEvent.error(container.querySelector('img')!);
    expect(onImageError).toHaveBeenCalledWith(0);
  });
});
