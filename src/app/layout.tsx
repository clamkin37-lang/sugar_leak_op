import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Operation Sugar Leak",
  description: "A daily detective game set inside a leaked candy company archive.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
