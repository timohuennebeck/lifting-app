import { useQuery } from '@tanstack/react-query';
import { Directory, File, Paths } from 'expo-file-system';

import { signedUrl, uploadJpeg } from '@/shared/data/supabase-storage';

import { coachesKeys } from './coaches-keys';

/** Photos the user sends a coach; the server reads them from here. */
export const PHOTO_BUCKET = 'coach-photos';
const URL_TTL_SECONDS = 60 * 60;
// Refresh signed URLs five minutes before they expire.
const URL_FRESH_MS = (URL_TTL_SECONDS - 5 * 60) * 1000;

/** Object paths start with the user id (storage policy), then the coach (coaches-chat). */
export const photoPath = (userId: string, coachId: string, fileId: string) =>
  `${userId}/${coachId}/${fileId}.jpg`;

/** Device copy of a photo under its bucket path, shown without loading it again. */
const localPhoto = (path: string) => new File(Paths.document, PHOTO_BUCKET, ...path.split('/'));

/** Copies a compressed photo to its place on the device and uploads it. */
export async function sendPhoto(path: string, sourceUri: string) {
  const parts = path.split('/');
  new Directory(Paths.document, PHOTO_BUCKET, ...parts.slice(0, -1)).create({
    intermediates: true,
    idempotent: true,
  });
  const local = localPhoto(path);
  new File(sourceUri).copySync(local, { overwrite: true });
  await uploadJpeg(PHOTO_BUCKET, path, local);
}

function removeFolder(...parts: string[]) {
  try {
    const folder = new Directory(Paths.document, PHOTO_BUCKET, ...parts);
    if (folder.exists) folder.delete();
  } catch (error) {
    console.warn('Could not delete local coach photos', error);
  }
}

/** Removes a deleted coach's local photo copies. Never throws. */
export const clearCoachPhotos = (userId: string, coachId: string) => removeFolder(userId, coachId);

/** Removes every local photo copy when the account signs out. Never throws. */
export const clearLocalCoachPhotos = () => removeFolder();

/** Local copy when this device sent it, otherwise a cached signed URL. */
export function useCoachPhotoUrl(path: string) {
  return useQuery({
    queryKey: coachesKeys.photoUrl(path).queryKey,
    queryFn: async () => {
      const local = localPhoto(path);
      return local.exists ? local.uri : signedUrl(PHOTO_BUCKET, path, URL_TTL_SECONDS);
    },
    staleTime: URL_FRESH_MS,
    gcTime: URL_FRESH_MS,
  });
}
