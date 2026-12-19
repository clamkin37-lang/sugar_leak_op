"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "Today's cases" },
  { href: "/leaderboard", label: "Leaderboard" },
  // No prefetch: this page is rarely the next stop, and its stylesheet would be fetched ahead and left unused.
  { href: "/how-to-play", label: "How to play", prefetch: false },
  // No prefetch for the same reason: the builder is for writing cases, not for playing them.
  { href: "/builder", label: "Case builder", prefetch: false },
];

/** The main menu in the site header. It marks the page the reader is on. */
export function SiteNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Main">
      <ul className="site-nav">
        {LINKS.map((link) => (
          <li key={link.href}>
            <Link
              href={link.href}
              prefetch={link.prefetch}
              aria-current={pathname === link.href ? "page" : undefined}
            >
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
