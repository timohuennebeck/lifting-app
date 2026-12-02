import { useQuery } from '@tanstack/react-query';
import { Directory, File, Paths } from 'expo-file-system';

import { parseJson } from '@/shared/data/json';
import { supabase } from '@/shared/data/supabase';
import { signedUrl, uploadJpeg } from '@/shared/data/supabase-storage';
import { storage } from '@/shared/lib/storage';

import { dotsKeys } from './dots-keys';

/** Photos the user sends a dot; the server reads them from here. */
export const DOT_PHOTO_BUCKET = 'dot-photos';
/** Deleted dots' folders whose photos are still in the bucket (MMKV). */
const PURGE_KEY = 'dot-photos-purge';
const PAGE = 1000;
const URL_TTL_SECONDS = 60 * 60;
// Refresh signed URLs five minutes before they expire.
const URL_FRESH_MS = (URL_TTL_SECONDS - 5 * 60) * 1000;

/** Object paths start with the user id (storage policy), then the dot (dots-chat). */
export const photoPath = (userId: string, dotId: string, fileId: string) =>
  `${userId}/${dotId}/${fileId}.jpg`;

/** Device copy of a photo under its bucket path, shown without loading it again. */
const localPhoto = (path: string) => new File(Paths.document, DOT_PHOTO_BUCKET, ...path.split('/'));

/** Copies a compressed photo to its place on the device and uploads it. */
export async function sendPhoto(path: string, sourceUri: string) {
  const parts = path.split('/');
  new Directory(Paths.document, DOT_PHOTO_BUCKET, ...parts.slice(0, -1)).create({
    intermediates: true,
    idempotent: true,
  });
  const local = localPhoto(path);
  new File(sourceUri).copySync(local, { overwrite: true });
  await uploadJpeg(DOT_PHOTO_BUCKET, path, local);
}

function removeFolder(...parts: string[]) {
  try {
    const folder = new Directory(Paths.document, DOT_PHOTO_BUCKET, ...parts);
    if (folder.exists) folder.delete();
  } catch (error) {
    console.warn('Could not delete local dot photos', error);
  }
}

/** Removes a folder's photos from the bucket; false when the server couldn't be reached. */
async function emptyFolder(folder: string) {
  const bucket = supabase.storage.from(DOT_PHOTO_BUCKET);
  for (;;) {
    const { data, error } = await bucket.list(folder, { limit: PAGE });
    if (error) return false;
    if (!data.length) return true;
    const removed = await bucket.remove(data.map((file) => `${folder}/${file.name}`));
    if (removed.error) return false;
  }
}

/**
 * Removes deleted dots' photos from the bucket: `folder`, and those an earlier try couldn't
 * reach (the phone was offline), which wait in MMKV. Called when a dot is deleted and at launch.
 * Never throws.
 */
export async function purgeDotPhotos(folder?: string) {
  const waiting = parseJson<string[]>(storage.getString(PURGE_KEY), []);
  const folders = [...new Set(folder ? [...waiting, folder] : waiting)];
  if (!folders.length) return;
  storage.set(PURGE_KEY, JSON.stringify(folders));
  const left: string[] = [];
  for (const each of folders) {
    const emptied = await emptyFolder(each).catch(() => false);
    if (!emptied) left.push(each);
  }
  storage.set(PURGE_KEY, JSON.stringify(left));
}

/** A deleted dot: its photo copies here go, and its photos in the bucket. Never throws. */
export function clearDotPhotos(userId: string, dotId: string) {
  removeFolder(userId, dotId);
  void purgeDotPhotos(`${userId}/${dotId}`);
}

/**
 * Signing out: every local photo copy goes. Photos still waiting to be removed from the bucket
 * can't be reached without the account; they go with it when it is deleted. Never throws.
 */
export function clearLocalDotPhotos() {
  removeFolder();
  storage.remove(PURGE_KEY);
}

/** Local copy when this device sent it, otherwise a cached signed URL. */
export function useDotPhotoUrl(path: string) {
  return useQuery({
    queryKey: dotsKeys.photoUrl(path).queryKey,
    queryFn: async () => {
      const local = localPhoto(path);
      return local.exists ? local.uri : signedUrl(DOT_PHOTO_BUCKET, path, URL_TTL_SECONDS);
    },
    staleTime: URL_FRESH_MS,
    gcTime: URL_FRESH_MS,
  });
}
