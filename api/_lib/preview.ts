/** Smaller copies of a picture. */
import jpeg from "jpeg-js";
import { seal } from "./seal.js";

const TINY = 24;
/** The model takes a reference picture under 512 pixels a side. */
const REF = 480;

/** Averaged down so neither side is over `max`. Null for a file that isn't a JPEG. */
function shrink(image: Buffer, max: number, quality: number): Buffer | null {
  try {
    const { width, height, data } = jpeg.decode(image, { useTArray: true, maxResolutionInMP: 20, maxMemoryUsageInMB: 256 });
    const scale = Math.min(1, max / Math.max(width, height));
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));
    // About ten samples across each box is plenty for an average.
    const step = Math.max(1, Math.floor(1 / scale / 10));
    const out = Buffer.alloc(w * h * 4, 255);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const sum = [0, 0, 0];
        let n = 0;
        for (let j = Math.floor((y * height) / h); j < Math.floor(((y + 1) * height) / h); j += step) {
          for (let i = Math.floor((x * width) / w); i < Math.floor(((x + 1) * width) / w); i += step) {
            const p = (j * width + i) * 4;
            for (let c = 0; c < 3; c++) sum[c] += data[p + c];
            n++;
          }
        }
        for (let c = 0; c < 3; c++) out[(y * w + x) * 4 + c] = Math.round(sum[c] / Math.max(1, n));
      }
    }
    return Buffer.from(jpeg.encode({ width: w, height: h, data: out }, quality).data);
  } catch {
    return null;
  }
}

/** 24 pixels wide, as a data URL: the picture's colours, with nothing left to un-blur. */
export function tinyPreview(image: Buffer): string {
  const small = shrink(image, TINY, 80);
  return small ? `data:image/jpeg;base64,${small.toString("base64")}` : "";
}

/** A sealed copy a next move draws from. "" when there can't be one. */
export function refOf(image: string): string {
  const small = shrink(Buffer.from(image, "base64"), REF, 85);
  return small ? seal("ref", small) : "";
}
