import type { Metadata } from "next";
import { headers } from "next/headers";
import { DemoBoards } from "@/components/DemoBoards";
import { QrCode } from "@/components/QrCode";
import styles from "./demo.module.css";

// The address on screen comes from the request, so this page is built on every request.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Play along",
  description: "Scan the code, pick a case and post your time. Today's times show up here as they come in.",
};

/** Used when the request does not say which address it came in on. */
const FALLBACK_ADDRESS = "https://sugar-leak-op.vercel.app";

/** A host name or an IP address, with an optional port. Anything else is ignored. */
const HOST_SHAPE = /^(?:[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?|\[[0-9a-f:.]+\])(?::\d{1,5})?$/;

/** This machine, or an address on a private network. Those are only ever served over plain http. */
function isLocal(name: string): boolean {
  return (
    name === "localhost" ||
    name.endsWith(".localhost") ||
    name === "[::1]" ||
    /^127(?:\.\d{1,3}){3}$/.test(name) ||
    /^10(?:\.\d{1,3}){3}$/.test(name) ||
    /^192\.168(?:\.\d{1,3}){2}$/.test(name) ||
    /^172\.(?:1[6-9]|2\d|3[01])(?:\.\d{1,3}){2}$/.test(name)
  );
}

/** The address this site was reached on, like "https://sugar-leak-op.vercel.app". */
function siteAddress(requestHeaders: Pick<Headers, "get">): string {
  const raw = requestHeaders.get("x-forwarded-host") || requestHeaders.get("host") || "";
  // A chain of proxies sends a list. The first entry is the address the visitor asked for.
  const host = raw.split(",")[0].trim().toLowerCase();
  if (host.length > 255 || !HOST_SHAPE.test(host)) return FALLBACK_ADDRESS;
  const name = host.replace(/:\d+$/, "");
  return `${isLocal(name) ? "http" : "https"}://${host}`;
}

/** The projector page for the pitch: how to join on the left, today's times on the right. */
export default async function DemoPage() {
  const address = siteAddress(await headers());
  // The code carries the full address. People typing it only need the short form.
  const shown = address.replace(/^https?:\/\//, "");

  return (
    <main className="container page">
      <div className={styles.layout}>
        <div>
          <h1>Play along</h1>
          <p>Scan the code or go to the address below. Pick a case, start the clock, post your time.</p>
          {/* Drawn at its largest size. The box around it sets how big it shows: 360px, or 480px on a big screen. */}
          <div className={styles.code}>
            <QrCode value={address} size={480} label={`QR code for ${shown}`} />
          </div>
          <p className={styles.address}>{shown}</p>
        </div>
        <section aria-label="Today's times">
          <DemoBoards />
        </section>
      </div>
    </main>
  );
}
