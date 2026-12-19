import type { Metadata } from "next";
import { CaseBuilder } from "@/components/builder/CaseBuilder";
import { getConfig } from "@/lib/server/content";

export const metadata: Metadata = {
  title: "Case builder",
  description: "Write a case for Operation Sugar Leak, check it as you go, and download it as a file.",
};

export default function BuilderPage() {
  // Tiers, penalties and badge names. No answers and no secrets, so it can go to the browser.
  const config = getConfig();
  return (
    <main className="container page">
      <h1>Case builder</h1>
      <p>
        Write a case for the archive: the files, the lies in them and the answer key. The check keeps up as you type,
        and when it comes back clean you can download the case and pass it along.
      </p>
      <CaseBuilder config={config} />
    </main>
  );
}
