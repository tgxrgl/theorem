import type { Metadata } from "next";
import Link from "next/link";
import { Rating } from "@/components/Rating";
import { must } from "@/lib/match";
import { admin, currentUser } from "@/lib/supabase";

export const metadata: Metadata = { title: "Leaderboard · Theorem" };

const TOP = 100;
type Row = { id: string; username: string; rating: number; games: number };

export default async function Leaderboard() {
  const user = await currentUser();
  const db = admin();
  const ranked = () => db.from("profiles").select("id, username, rating, games").gt("games", 0);
  const top = (must(await ranked().order("rating", { ascending: false }).limit(TOP)) ?? []) as Row[];

  let mine: (Row & { rank: number }) | null = null;
  if (user && !top.some((p) => p.id === user.id)) {
    const me = must(await ranked().eq("id", user.id).maybeSingle()) as Row | null;
    if (me) {
      const { count } = await db.from("profiles").select("*", { count: "exact", head: true }).gt("games", 0).gt("rating", me.rating);
      mine = { ...me, rank: (count ?? 0) + 1 };
    }
  }
  const rows = [...top.map((p, i) => ({ ...p, rank: i + 1 })), ...(mine ? [mine] : [])];

  return (
    <section className="max-w-2xl space-y-5 pt-4">
      <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">Leaderboard</h1>
      {!rows.length ? (
        <p className="card text-lg text-muted">No ranked games yet. Be the first!</p>
      ) : (
        <div className="card !px-0 !py-2 sm:!px-2">
        <table className="w-full text-left tabular-nums">
          <thead>
            <tr>
              <th className="th w-14 pl-4 pr-2 sm:pl-6">Rank</th>
              <th className="th pr-4">Player</th>
              <th className="th pr-4 text-right">Rating</th>
              <th className="th pr-4 text-right sm:pr-6">Games</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id} className={`border-t border-sage/30 ${p.id === user?.id ? "bg-sage/25 font-bold" : ""}`}>
                <td className={`py-3 pl-4 pr-2 text-lg sm:pl-6 ${p.rank <= 3 ? "font-extrabold text-leaf" : "text-muted"}`}>{p.rank}</td>
                <td className="py-3 pr-4 text-lg [overflow-wrap:anywhere]">
                  <Link href={`/u/${p.username}`} className="font-semibold hover:underline">
                    {p.username}
                  </Link>
                  {p.id === user?.id && " (you)"}
                </td>
                <td className="py-3 pr-4 text-right text-lg font-extrabold">
                  <Rating rating={p.rating} games={p.games} />
                </td>
                <td className="py-3 pr-4 text-right text-muted sm:pr-6">{p.games}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      )}
    </section>
  );
}
