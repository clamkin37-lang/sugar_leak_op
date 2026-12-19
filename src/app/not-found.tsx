import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Page not found",
};

export default function NotFound() {
  return (
    <main className="container page">
      <h1>Page not found</h1>
      <p>That file is not in the archive.</p>
      <p>
        <Link href="/" className="btn">
          Back to today&apos;s cases
        </Link>
      </p>
    </main>
  );
}
