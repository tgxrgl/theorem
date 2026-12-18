import type { Metadata } from "next";
import { Nunito } from "next/font/google";
import Link from "next/link";
import "katex/dist/katex.min.css";
import "./globals.css";

const nunito = Nunito({ variable: "--font-nunito", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Theorem",
  description: "Ranked 1v1 math races.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${nunito.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <header className="mx-auto flex w-full max-w-3xl items-center justify-between px-4 py-5">
          <Link href="/" className="text-xl font-extrabold text-leaf-dark">
            Theorem
          </Link>
          <Link href="/leaderboard" className="btn-quiet">
            Leaderboard
          </Link>
        </header>
        <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-12">{children}</main>
        <footer className="mx-auto w-full max-w-3xl px-4 pb-6 text-center text-sm">
          <Link href="/privacy" className="text-muted hover:underline">
            Privacy policy
          </Link>
        </footer>
      </body>
    </html>
  );
}
