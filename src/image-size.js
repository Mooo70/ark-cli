// 生图尺寸折算（火山 Seedream 与非火山厂商共用）：档位给长边，短边按比例折算。
const SIZE_LONG = { '1K': 1024, '1.5K': 1536, '2K': 2048, '3K': 3072, '4K': 4096, '8K': 8192 };
export const IMG_MIN_PIXELS = 1280 * 720;
export const IMG_MAX_SIDE = 4096;

const round8 = (n) => Math.max(64, Math.round(n / 8) * 8);

function fail(message, code = 2) {
  const err = new Error(message);
  err.exitCode = code;
  throw err;
}

/** 档位 + 比例 → 具体像素。档位给的是「长边」，短边按比例折算，再夹到官方允许的像素区间。 */
export function computeSize(size = '2K', ratio = '1:1') {
  const raw = String(size).trim();
  if (/^\d+\s*x\s*\d+$/i.test(raw)) return raw.replace(/\s/g, '').toLowerCase();
  const long = SIZE_LONG[raw.toUpperCase()];
  if (!long) fail(`不认识的尺寸档位：${raw}（可用 1K / 1.5K / 2K / 3K / 4K，或直接写 2048x1152）`);

  const m = /^(\d+(?:\.\d+)?)\s*[:：]\s*(\d+(?:\.\d+)?)$/.exec(String(ratio ?? '').trim());
  let aw = m ? Number(m[1]) : 1;
  let ah = m ? Number(m[2]) : 1;
  if (!(aw > 0) || !(ah > 0)) {
    aw = 1;
    ah = 1;
  }

  let w = aw >= ah ? long : (long * aw) / ah;
  let h = aw >= ah ? (long * ah) / aw : long;
  w = round8(w);
  h = round8(h);

  for (let guard = 0; guard < 8; guard++) {
    if (w * h < IMG_MIN_PIXELS) {
      const k = Math.sqrt(IMG_MIN_PIXELS / (w * h));
      w = round8(w * k);
      h = round8(h * k);
      continue;
    }
    if (w > IMG_MAX_SIDE || h > IMG_MAX_SIDE) {
      const k = Math.min(IMG_MAX_SIDE / w, IMG_MAX_SIDE / h);
      w = round8(w * k);
      h = round8(h * k);
      continue;
    }
    break;
  }
  if (w * h < IMG_MIN_PIXELS || w > IMG_MAX_SIDE || h > IMG_MAX_SIDE) {
    fail(`${size} 档位配 ${ratio} 比例超出官方像素区间（1280x720 ~ 4096x4096），换个档位或比例`);
  }
  return `${w}x${h}`;
}
