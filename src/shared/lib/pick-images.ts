import * as ImagePicker from 'expo-image-picker';

import { saveAsJpeg } from './jpeg';

export interface PickedImage {
  uri: string;
  width: number;
  height: number;
}

const toPicked = (asset: ImagePicker.ImagePickerAsset): PickedImage => ({
  uri: asset.uri,
  width: asset.width,
  height: asset.height,
});

/** Lets the user pick up to `limit` images from the library (no permission prompt needed). */
export async function pickImages(limit: number): Promise<PickedImage[]> {
  if (limit <= 0) return [];
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: true,
    orderedSelection: true,
    selectionLimit: limit,
    quality: 1,
  });
  return result.canceled ? [] : result.assets.slice(0, limit).map(toPicked);
}

/** Takes a photo with the system camera. Null when cancelled, "denied" without camera access. */
export async function takeImage(): Promise<PickedImage | 'denied' | null> {
  const { granted } = await ImagePicker.requestCameraPermissionsAsync();
  if (!granted) return 'denied';
  const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 });
  const asset = result.canceled ? undefined : result.assets[0];
  return asset ? toPicked(asset) : null;
}

/** Scales the long edge down to `maxEdge` px and re-encodes as JPEG; returns the new file URI. */
export async function compressImage(image: PickedImage, maxEdge: number, quality: number) {
  let resize: { width: number } | { height: number } | undefined;
  if (Math.max(image.width, image.height) > maxEdge) {
    resize = image.width >= image.height ? { width: maxEdge } : { height: maxEdge };
  }
  const result = await saveAsJpeg(image.uri, quality, resize);
  return result.uri;
}
