import { useRef, useState } from 'react';

import { newId } from '@/shared/data/json';
import { haptics } from '@/shared/lib/haptics';
import { COACH_PHOTOS_MAX } from '@/shared/lib/limits';
import { compressImage, type PickedImage, pickImages, takeImage } from '@/shared/lib/pick-images';

/** Enough for the model to tell what is on the plate, and well under the bucket's 2 MB. */
const MAX_EDGE = 1280;
const JPEG_QUALITY = 0.7;

export interface DraftPhoto {
  id: string;
  uri: string;
  /** False while the picked image is still being compressed. */
  ready: boolean;
}

/** The photos going along with a message to a coach: taken or picked, then compressed. */
export function useCoachPhotoDraft() {
  const [photos, setPhotosState] = useState<DraftPhoto[]>([]);
  // Async work reads the latest list from here, not from a stale render.
  const latest = useRef<DraftPhoto[]>([]);

  function setPhotos(update: (prev: DraftPhoto[]) => DraftPhoto[]) {
    latest.current = update(latest.current);
    setPhotosState(latest.current);
  }

  async function addAll(picked: PickedImage[]) {
    const added = picked.map((p) => ({ id: newId(), uri: p.uri, ready: false }));
    setPhotos((prev) => [...prev, ...added].slice(0, COACH_PHOTOS_MAX));
    await Promise.all(
      added.map(async (photo, i) => {
        try {
          const uri = await compressImage(picked[i], MAX_EDGE, JPEG_QUALITY);
          setPhotos((prev) =>
            prev.map((p) => (p.id === photo.id ? { ...p, uri, ready: true } : p)),
          );
        } catch {
          haptics.error();
          setPhotos((prev) => prev.filter((p) => p.id !== photo.id));
        }
      }),
    );
  }

  /** From the library; several at once as far as there is room. */
  const pick = async () => addAll(await pickImages(COACH_PHOTOS_MAX - latest.current.length));

  /** With the camera. Resolves "denied" without camera access. */
  async function take() {
    const taken = await takeImage();
    if (taken === 'denied') return 'denied';
    if (taken) await addAll([taken]);
    return 'done';
  }

  return {
    photos,
    pick,
    take,
    remove: (id: string) => setPhotos((prev) => prev.filter((p) => p.id !== id)),
    reset: () => setPhotos(() => []),
    canAdd: photos.length < COACH_PHOTOS_MAX,
    /** Still compressing a picked image. */
    preparing: photos.some((p) => !p.ready),
  };
}

export type CoachPhotoDraft = ReturnType<typeof useCoachPhotoDraft>;
