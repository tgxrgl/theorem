import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacy · Theorem" };

const sections: [string, string[]][] = [
  [
    "What is stored",
    [
      "Your email address, so you can sign in. If you use Google, Google also shares your name and profile picture link. Theorem doesn't use or show them.",
      "Your username, rating and settings.",
      "Your matches: your answers, how long they took, your scores, and how long the page was in the background during each problem. The last one helps spot cheating.",
    ],
  ],
  [
    "What other people can see",
    [
      "Your username, rating, number of games and match history are public. Your email address is never shown.",
      "In anonymous mode, opponents don't see your name or rating, and those matches are left out of your public match history. You still appear on the leaderboard.",
    ],
  ],
  [
    "What it is used for",
    [
      "Only to run the game: signing you in, matching players, working out ratings and spotting cheating. There are no ads and no tracking, and your data is never sold.",
      "Cookies only keep you signed in. Your browser also remembers whether you hide your opponent's progress.",
    ],
  ],
  [
    "Who handles it",
    ["The site runs on Vercel, and the accounts and database are on Supabase. Both process data, such as your IP address, to provide their service. Google is involved only if you sign in with it."],
  ],
  [
    "Deleting your data",
    ["You can ask for your account to be deleted at any time. Your email, username, rating and profile are removed. Past matches stay in your opponents' history without your name."],
  ],
  ["Age", ["Theorem is not meant for children under 13."]],
];

export default function Privacy() {
  return (
    <article className="card max-w-2xl space-y-6 text-lg leading-relaxed">
      <header>
        <h1 className="text-4xl font-extrabold tracking-tight">Privacy policy</h1>
        <p className="text-base text-muted">Last updated December 18, 2026</p>
      </header>
      <p>Theorem is a free, open-source hobby project. This page explains what it knows about you and why.</p>
      {sections.map(([title, items]) => (
        <section key={title} className="space-y-2">
          <h2 className="text-xl font-extrabold">{title}</h2>
          {items.map((text) => (
            <p key={text}>{text}</p>
          ))}
        </section>
      ))}
      <section className="space-y-2">
        <h2 className="text-xl font-extrabold">Contact</h2>
        <p>
          For questions or to delete your account, open an issue on{" "}
          <a href="https://github.com/tgxrgl/theorem/issues" className="font-semibold text-leaf-dark underline">
            GitHub
          </a>{" "}
          with your username. Issues are public, so leave out your email address.
        </p>
      </section>
    </article>
  );
}
