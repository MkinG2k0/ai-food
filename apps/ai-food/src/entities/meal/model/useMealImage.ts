import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchRemoteMealImageSrc, getMealImageSrc } from '@/shared/lib';

export interface MealImageState {
  src: string | null;
  loading: boolean;
  onError: () => void;
}

export function useMealImageState(imageUri?: string): MealImageState {
  const [src, setSrc] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(Boolean(imageUri));
  const generationRef = useRef(0);
  const triedRemoteRef = useRef(false);
  const objectUrlsRef = useRef<string[]>([]);
  const srcRef = useRef<string | null>(null);

  const revokeObjectUrls = useCallback(() => {
    for (const url of objectUrlsRef.current) {
      URL.revokeObjectURL(url);
    }
    objectUrlsRef.current = [];
  }, []);

  useEffect(() => {
    const gen = ++generationRef.current;
    triedRemoteRef.current = false;
    revokeObjectUrls();

    if (!imageUri) {
      srcRef.current = null;
      setSrc(null);
      setLoading(false);
      return;
    }

    srcRef.current = null;
    setSrc(null);
    setLoading(true);

    getMealImageSrc(imageUri)
      .then((url) => {
        if (generationRef.current !== gen) {
          if (url.startsWith('blob:')) URL.revokeObjectURL(url);
          return;
        }
        if (url.startsWith('blob:')) objectUrlsRef.current.push(url);
        srcRef.current = url;
        setSrc(url);
        setLoading(false);
      })
      .catch(() => {
        if (generationRef.current !== gen) return;
        srcRef.current = null;
        setSrc(null);
        setLoading(false);
      });

    return () => {
      generationRef.current += 1;
      revokeObjectUrls();
    };
  }, [imageUri, revokeObjectUrls]);

  const onError = useCallback(() => {
    const currentSrc = srcRef.current;
    if (
      !imageUri ||
      !currentSrc ||
      triedRemoteRef.current ||
      currentSrc.startsWith('blob:') ||
      currentSrc.startsWith('data:')
    ) {
      srcRef.current = null;
      setSrc(null);
      setLoading(false);
      return;
    }

    triedRemoteRef.current = true;
    srcRef.current = null;
    setSrc(null);
    setLoading(true);
    const gen = generationRef.current;

    void fetchRemoteMealImageSrc(imageUri)
      .then((remoteUrl) => {
        if (generationRef.current !== gen) {
          if (remoteUrl?.startsWith('blob:')) URL.revokeObjectURL(remoteUrl);
          return;
        }
        if (remoteUrl) {
          if (remoteUrl.startsWith('blob:')) objectUrlsRef.current.push(remoteUrl);
          srcRef.current = remoteUrl;
          setSrc(remoteUrl);
        } else {
          srcRef.current = null;
          setSrc(null);
        }
        setLoading(false);
      })
      .catch(() => {
        if (generationRef.current !== gen) return;
        srcRef.current = null;
        setSrc(null);
        setLoading(false);
      });
  }, [imageUri]);

  return { src, loading, onError };
}

export function useMealImage(imageUri?: string): string | null {
  return useMealImageState(imageUri).src;
}
