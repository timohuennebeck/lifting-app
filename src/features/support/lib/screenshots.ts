import { compressImage, type PickedImage, pickImages } from '@/shared/lib/pick-images';

export const MAX_SCREENSHOTS = 5;
const MAX_EDGE = 1600;
const JPEG_QUALITY = 0.7;

/** Lets the user pick up to `limit` screenshots from the library. */
export const pickScreenshots = pickImages;

/** Scales the long edge down to 1600 px and re-encodes as JPEG; returns the new file URI. */
export const compressScreenshot = (image: PickedImage) =>
  compressImage(image, MAX_EDGE, JPEG_QUALITY);
