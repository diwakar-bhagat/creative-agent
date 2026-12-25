/** A picture averaged down to 24 pixels wide: its colours, with nothing left to un-blur. */
import jpeg from "jpeg-js";

const WIDTH = 24;

/** A data URL, or "" for a file that isn't a JPEG. */
export function tinyPreview(image: Buffer): string {
  try {
    const { width, height, data } = jpeg.decode(image, { useTArray: true, maxResolutionInMP: 20, maxMemoryUsageInMB: 256 });
    const w = Math.min(WIDTH, width);
    const h = Math.max(1, Math.round((w * height) / width));
    const out = Buffer.alloc(w * h * 4, 255);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const sum = [0, 0, 0];
        let n = 0;
        // Every 4th pixel is plenty for an average.
        for (let j = Math.floor((y * height) / h); j < Math.floor(((y + 1) * height) / h); j += 4) {
          for (let i = Math.floor((x * width) / w); i < Math.floor(((x + 1) * width) / w); i += 4) {
            const p = (j * width + i) * 4;
            for (let c = 0; c < 3; c++) sum[c] += data[p + c];
            n++;
          }
        }
        for (let c = 0; c < 3; c++) out[(y * w + x) * 4 + c] = Math.round(sum[c] / Math.max(1, n));
      }
    }
    return `data:image/jpeg;base64,${Buffer.from(jpeg.encode({ width: w, height: h, data: out }, 80).data).toString("base64")}`;
  } catch {
    return "";
  }
}
