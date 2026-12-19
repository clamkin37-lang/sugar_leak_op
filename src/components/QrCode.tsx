import "server-only";
import QRCode from "qrcode";
import styles from "./QrCode.module.css";

const DEFAULT_SIZE = 240;
/** Limits that keep a bad number from drawing a code too small to scan or too big for any page. */
const MIN_SIZE = 64;
const MAX_SIZE = 2000;

/**
 * A QR code drawn on the server as inline SVG. It sends no JavaScript to the browser.
 *
 * `size` is the width and height in CSS pixels. The code never grows past it, and it
 * shrinks to fit a narrower column. `label` is what a screen reader says in place of
 * the picture, for example "QR code for sugar-leak-op.vercel.app".
 */
export async function QrCode(props: { value: string; size?: number; label: string }) {
  const { value, size = DEFAULT_SIZE, label } = props;
  const width = Number.isFinite(size) ? Math.min(MAX_SIZE, Math.max(MIN_SIZE, Math.round(size))) : DEFAULT_SIZE;

  const svg = await QRCode.toString(value, {
    type: "svg",
    errorCorrectionLevel: "M",
    margin: 2,
    width,
    color: { dark: "#000000", light: "#ffffff" },
  });

  // The markup comes from the library and holds only numbers and the two colors above.
  // `value` is encoded into the squares and never appears in it as text.
  return <div className={styles.code} role="img" aria-label={label} dangerouslySetInnerHTML={{ __html: svg }} />;
}
