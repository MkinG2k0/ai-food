import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchRemoteMealImageSrc, getMealImageSrc } from '@/shared/lib';

export interface MealImagesResult {
  srcs: (string | null)[];
  /** False while filesystem/network lookup is in flight. */
  settled: boolean;
  onImageError: (index: number) => void;
}

/** Load display URLs for meal photo paths (order preserved; missing → omitted slot kept as null). */
export function useMealImages(imageUris: string[]): MealImagesResult {
  const [srcs, setSrcs] = useState<(string | null)[]>(() =>
    imageUris.map(() => null),
  );
  const [settled, setSettled] = useState(() => imageUris.length === 0);
  const generationRef = useRef(0);
  const triedRemoteRef = useRef<Set<number>>(new Set());
  const objectUrlsRef = useRef<string[]>([]);
  const srcsRef = useRef<(string | null)[]>(srcs);

  const key = imageUris.join('\0');

  const revokeObjectUrls = useCallback(() => {
    for (const url of objectUrlsRef.current) {
      URL.revokeObjectURL(url);
    }
    objectUrlsRef.current = [];
  }, []);

  useEffect(() => {
    const gen = ++generationRef.current;
    triedRemoteRef.current.clear();
    revokeObjectUrls();

    const uris = key.length > 0 ? key.split('\0') : [];
    if (uris.length === 0) {
      srcsRef.current = [];
      setSrcs([]);
      setSettled(true);
      return;
    }

    const initial = uris.map(() => null);
    srcsRef.current = initial;
    setSrcs(initial);
    setSettled(false);

    void Promise.all(
      uris.map(async (uri) => {
        try {
          const url = await getMealImageSrc(uri);
          if (generationRef.current !== gen) {
            if (url.startsWith('blob:')) URL.revokeObjectURL(url);
            return null;
          }
          if (url.startsWith('blob:')) objectUrlsRef.current.push(url);
          return url;
        } catch {
          return null;
        }
      }),
    ).then((urls) => {
      if (generationRef.current !== gen) return;
      srcsRef.current = urls;
      setSrcs(urls);
      setSettled(true);
    });

    return () => {
      generationRef.current += 1;
      revokeObjectUrls();
    };
  }, [key, revokeObjectUrls]);

  const onImageError = useCallback(
    (index: number) => {
      const uris = key.length > 0 ? key.split('\0') : [];
      const uri = uris[index];
      const currentSrc = srcsRef.current[index];

      if (
        !uri ||
        !currentSrc ||
        triedRemoteRef.current.has(index) ||
        currentSrc.startsWith('blob:') ||
        currentSrc.startsWith('data:')
      ) {
        setSrcs((prev) => {
          const next = prev.map((s, i) => (i === index ? null : s));
          srcsRef.current = next;
          return next;
        });
        return;
      }

      triedRemoteRef.current.add(index);
      const gen = generationRef.current;

      void fetchRemoteMealImageSrc(uri)
        .then((remoteUrl) => {
          if (generationRef.current !== gen) {
            if (remoteUrl?.startsWith('blob:')) URL.revokeObjectURL(remoteUrl);
            return;
          }
          if (remoteUrl && remoteUrl.startsWith('blob:')) {
            objectUrlsRef.current.push(remoteUrl);
          }
          setSrcs((prev) => {
            const next = prev.map((s, i) => (i === index ? remoteUrl : s));
            srcsRef.current = next;
            return next;
          });
        })
        .catch(() => {
          if (generationRef.current !== gen) return;
          setSrcs((prev) => {
            const next = prev.map((s, i) => (i === index ? null : s));
            srcsRef.current = next;
            return next;
          });
        });
    },
    [key],
  );

  return { srcs, settled, onImageError };
}
