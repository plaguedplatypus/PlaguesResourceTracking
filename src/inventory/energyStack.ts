// Locate Incandescent energy by the part of the icon below the stack text.
import { simpleCompare, type ImgRef, type RectLike } from "alt1/base";
import type { FontDefinition } from "alt1/ocr";

declare function require(moduleName: "alt1/fonts/pixel_8px_digits.js"): FontDefinition;

// At native scale, the icon sample begins three pixels right and nine down
// from the first digit. Five digits can occupy up to 35 pixels.
const iconX = 3;
const iconY = 9;
const digitHeight = 8;
const maxDigits = 5;
const font = require("alt1/fonts/pixel_8px_digits.js");
const digits = font.chars.filter(glyph => /^[0-9]$/.test(glyph.chr)).map(glyph => {
  // The shadow font stores x, y, opacity and foreground weight per pixel.
  const columns = new Uint8Array(glyph.width);
  for (let i = 0; i < glyph.pixels.length; i += 4) {
    const [x, y, , foreground] = glyph.pixels.slice(i, i + 4);
    if (foreground) columns[x] |= 1 << y;
  }
  return { value: Number(glyph.chr), columns };
});
const textWidth = maxDigits * Math.max(...digits.map(digit => digit.columns.length));

// Require a complete yellow number. Never accept the numeric prefix of a K or M label.
function readQuantity(image: ImageData): number | null {
  const columns = new Uint8Array(textWidth);
  const { data } = image;
  for (let y = 0; y < digitHeight; y++) {
    for (let x = 0; x < textWidth; x++) {
      const i = (y * image.width + x) * 4;
      if (data[i] === 255 && data[i + 1] === 255 && data[i + 2] === 0) {
        columns[x] |= 1 << y;
      } else if (data[i + 1] === 255) {
        // Reject mixed labels, including white or green suffixes and overlays.
        return null;
      }
    }
  }

  let amount = 0;
  let x = 0;
  while (x < textWidth && columns[x]) {
    const digit = digits.find(candidate =>
      candidate.columns.every((mask, offset) => columns[x + offset] === mask));
    if (!digit || (x === 0 && digit.value === 0)) return null;
    amount = amount * 10 + digit.value;
    x += digit.columns.length;
  }
  if (!amount || amount > 99_999 || columns.subarray(x).some(Boolean)) return null;
  return amount;
}

// The icon changes as the stack grows. Keep the same baseline across variants in one slot.
export function readStack(image: ImageData, icons: readonly ImageData[]) {
  if (!icons.some(icon => Number.isFinite(simpleCompare(image, icon, iconX, iconY)))) return null;
  return { quantity: readQuantity(image) };
}

// Ignore unnumbered copies of the icon and avoid choosing between multiple visible stacks.
export function findStack(screen: ImgRef, icons: readonly ImageData[]) {
  let found: { area: RectLike; quantity: number } | null = null;
  for (const icon of icons) {
    for (const match of screen.findSubimage(icon)) {
      const area = {
        x: match.x - iconX, y: match.y - iconY,
        width: textWidth, height: iconY + icon.height,
      };
      if (!screen.containsArea(area)) continue;
      const quantity = readStack(screen.toData(area.x, area.y, area.width, area.height), icons)?.quantity;
      if (!quantity) continue;
      if (found) return null;
      found = { area, quantity };
    }
  }
  return found;
}
