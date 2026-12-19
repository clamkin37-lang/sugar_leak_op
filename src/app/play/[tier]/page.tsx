import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GameProvider } from "@/components/game/GameProvider";
import { GameScreen } from "@/components/game/GameScreen";
import { getConfig } from "@/lib/server/content";

type PlayPageProps = { params: Promise<{ tier: string }> };

/** The tab title is the tier's label, like "Quick to Melt". */
export async function generateMetadata({ params }: PlayPageProps): Promise<Metadata> {
  const { tier } = await params;
  const match = getConfig().tiers.find((entry) => entry.id === tier);
  return { title: match ? match.label : "Page not found" };
}

/**
 * One tier's case for today. Everything on screen comes from the game state
 * in GameProvider, which loads the case in the browser.
 */
export default async function PlayPage({ params }: PlayPageProps) {
  const { tier } = await params;
  // An address that names no tier gets the real 404 page, not an empty game screen.
  if (!getConfig().tiers.some((entry) => entry.id === tier)) notFound();
  return (
    <main className="container page">
      {/* The key starts a clean game if the tier in the address changes. */}
      <GameProvider key={tier} tierId={tier}>
        <GameScreen />
      </GameProvider>
    </main>
  );
}
