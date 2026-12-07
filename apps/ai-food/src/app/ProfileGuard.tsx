import { Navigate } from 'react-router-dom';
import { useProfileStore, useProfileHydrated } from '@/features/onboarding';
import { useDevFastStartStore } from './devFastStartState';

interface ProfileGuardProps {
  children: React.ReactNode;
}

export function ProfileGuard({ children }: ProfileGuardProps) {
  const hydrated = useProfileHydrated();
  const devFastStartReady = useDevFastStartStore((s) => s.ready);
  const isComplete = useProfileStore((s) => s.isComplete());

  if (!hydrated || !devFastStartReady) return null;
  if (!isComplete) return <Navigate to="/onboarding" replace />;
  return <>{children}</>;
}
