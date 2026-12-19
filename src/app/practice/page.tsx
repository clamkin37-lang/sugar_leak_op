import type { Metadata } from "next";
import { PracticeGame } from "@/components/practice/PracticeGame";
import styles from "./page.module.css";

export const metadata: Metadata = {
  title: "Practice with Pip",
  description:
    "A one-minute practice mystery. Pip the marshmallow clerk walks you through the five moves of the game. No timer, no penalties, nothing here counts.",
};

export default function PracticePage() {
  return (
    <main className="container page">
      <h1 className={styles.title}>Practice with Pip</h1>
      <p className={styles.lede}>Five small steps. No timer, no penalties, nothing here counts.</p>
      <PracticeGame />
    </main>
  );
}
