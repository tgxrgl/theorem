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
    <section className="card space-y-4">
      <h1 className="text-2xl font-extrabold">Leaderboard</h1>
      {!rows.length ? (
        <p className="text-muted">No ranked games yet. Be the first!</p>
      ) : (
        <table className="w-full text-left tabular-nums">
          <thead className="text-sm text-muted">
            <tr>
              <th className="py-2 pr-4">#</th>
              <th className="py-2 pr-4">Player</th>
              <th className="py-2 pr-4 text-right">Rating</th>
              <th className="py-2 text-right">Games</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id} className={`border-t border-sage/30 ${p.id === user?.id ? "bg-sage/20 font-bold" : ""}`}>
                <td className="py-2 pr-4">{p.rank}</td>
                <td className="py-2 pr-4">
                  <Link href={`/u/${p.username}`} className="hover:underline">
                    {p.username}
                  </Link>
                  {p.id === user?.id && " (you)"}
                </td>
                <td className="py-2 pr-4 text-right">
                  <Rating rating={p.rating} games={p.games} />
                </td>
                <td className="py-2 text-right">{p.games}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
