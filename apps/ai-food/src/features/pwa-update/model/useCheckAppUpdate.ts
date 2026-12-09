import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  applyAppUpdate,
  checkForAppUpdate,
} from '../model/pwaUpdate';

const APPLY_RECOVERY_TIMEOUT_MS = 3_000;

export function useCheckAppUpdate() {
  const [checking, setChecking] = useState(false);
  const [updateSheetOpen, setUpdateSheetOpen] = useState(false);
  const [applying, setApplying] = useState(false);
  const recoveryTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (recoveryTimerRef.current !== null) {
        window.clearTimeout(recoveryTimerRef.current);
      }
    };
  }, []);

  const checkForUpdate = useCallback(async () => {
    if (checking || applying) return;
    setChecking(true);
    try {
      const result = await checkForAppUpdate();
      if (result === 'available') {
        setUpdateSheetOpen(true);
        return;
      }
      if (result === 'uptodate') {
        toast.success('У вас актуальная версия');
        return;
      }
      if (result === 'unsupported') {
        toast.message('Проверка обновлений недоступна', {
          description: 'Обновите страницу вручную, если интерфейс выглядит устаревшим.',
        });
        return;
      }
      toast.error('Не удалось проверить обновления');
    } finally {
      setChecking(false);
    }
  }, [applying, checking]);

  const applyUpdate = useCallback(async () => {
    if (applying) return;
    setApplying(true);
    try {
      await applyAppUpdate();
      if (recoveryTimerRef.current !== null) {
        window.clearTimeout(recoveryTimerRef.current);
      }
      recoveryTimerRef.current = window.setTimeout(() => {
        recoveryTimerRef.current = null;
        setApplying(false);
        toast.error(
          'Не удалось обновить. Попробуйте обновить страницу вручную.',
        );
      }, APPLY_RECOVERY_TIMEOUT_MS);
    } catch {
      setApplying(false);
      toast.error('Не удалось обновить. Попробуйте обновить страницу вручную.');
    }
  }, [applying]);

  const closeUpdateSheet = useCallback(() => {
    if (applying) return;
    setUpdateSheetOpen(false);
  }, [applying]);

  return {
    checking,
    applying,
    updateSheetOpen,
    checkForUpdate,
    applyUpdate,
    closeUpdateSheet,
  };
}
