import { useQuery } from '@tanstack/react-query';
import { Directory, File, Paths } from 'expo-file-system';

import { signedUrl, uploadJpeg } from '@/shared/data/supabase-storage';

import { dotsKeys } from './dots-keys';

/** Photos the user sends a dot; the server reads them from here. */
export const PHOTO_BUCKET = 'dot-photos';
const URL_TTL_SECONDS = 60 * 60;
// Refresh signed URLs five minutes before they expire.
const URL_FRESH_MS = (URL_TTL_SECONDS - 5 * 60) * 1000;

/** Object paths start with the user id (storage policy), then the dot (dots-chat). */
export const photoPath = (userId: string, dotId: string, fileId: string) =>
  `${userId}/${dotId}/${fileId}.jpg`;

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
    console.warn('Could not delete local dot photos', error);
  }
}

/** Removes a deleted dot's local photo copies. Never throws. */
export const clearDotPhotos = (userId: string, dotId: string) => removeFolder(userId, dotId);

/** Removes every local photo copy when the account signs out. Never throws. */
export const clearLocalDotPhotos = () => removeFolder();

/** Local copy when this device sent it, otherwise a cached signed URL. */
export function useDotPhotoUrl(path: string) {
  return useQuery({
    queryKey: dotsKeys.photoUrl(path).queryKey,
    queryFn: async () => {
      const local = localPhoto(path);
      return local.exists ? local.uri : signedUrl(PHOTO_BUCKET, path, URL_TTL_SECONDS);
    },
    staleTime: URL_FRESH_MS,
    gcTime: URL_FRESH_MS,
  });
}
