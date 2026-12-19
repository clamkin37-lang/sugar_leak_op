"use client";

import dynamic from "next/dynamic";
import { Component } from "react";
import type { ReactNode } from "react";

/**
 * The notes board, as the play screen shows it. The board is built on React
 * Flow, which is a big library, so its code is fetched only once a case is on
 * screen and stays out of the first load of the page. It never renders on the
 * server. Must be used under GameProvider.
 */
const LazyPinboard = dynamic(() => import("./Pinboard").then((module) => module.Pinboard), {
  ssr: false,
  // The same heading the board brings, so the page does not jump when the board arrives.
  loading: () => (
    <section>
      <h2>Notes board</h2>
      <p className="muted">Loading the notes board.</p>
    </section>
  ),
});

/**
 * The board is for notes only, so a failure in it must never take the case down with it.
 * If its code does not arrive (a dropped connection), or the board itself breaks, this
 * shows one plain line in its place and the rest of the play screen carries on.
 */
class NotesBoardGuard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <section>
        <h2>Notes board</h2>
        <p className="muted">The notes board did not load. The case is not affected. Reload the page to try again.</p>
      </section>
    );
  }
}

export function NotesBoard() {
  return (
    <NotesBoardGuard>
      <LazyPinboard />
    </NotesBoardGuard>
  );
}
