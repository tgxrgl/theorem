import Link from "next/link";
import { notFound } from "next/navigation";
import { Rating } from "@/components/Rating";
import { RatingGraph } from "@/components/RatingGraph";
import { history } from "@/lib/history";
import { must } from "@/lib/match";
import { admin, currentUser } from "@/lib/supabase";

export default async function Profile({ params }: PageProps<"/u/[username]">) {
  const { username } = await params;
  const user = await currentUser();
  const profile = must(await admin().from("profiles").select("id, username, rating, games").eq("username", username).maybeSingle());
  if (!profile) notFound();
  const isOwner = user?.id === profile.id;
  const games = await history(profile.id, isOwner);

  return (
    <div className="max-w-3xl space-y-6 pt-4">
      <section className="card space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
          <div className="min-w-0">
            <h1 className="text-lg font-semibold text-muted break-all">{profile.username}</h1>
            <p className="text-7xl font-extrabold leading-none tracking-tight tabular-nums sm:text-8xl">
              <Rating rating={profile.rating} games={profile.games} />
            </p>
          </div>
          <p className="text-lg text-muted">
            {profile.games} ranked {profile.games === 1 ? "game" : "games"}
          </p>
        </div>
        {games.length > 0 && <RatingGraph ratings={[games[games.length - 1].ratingBefore, ...games.map((g) => g.ratingAfter).reverse()]} />}
      </section>
      <section className="card space-y-3">
        <h2 className="text-2xl font-extrabold tracking-tight">Match history</h2>
        {!games.length && <p className="text-muted">No matches to show yet.</p>}
        {games.length > 0 && (
          <div>
            <table className="w-full text-left tabular-nums">
              <thead>
                {/* on phones the score and date go under the rating and opponent instead of taking their own columns */}
                <tr>
                  <th className="th pr-3 sm:pr-4">Result</th>
                  <th className="th pr-3 sm:pr-4">Opponent</th>
                  <th className="th hidden pr-4 text-right sm:table-cell">Score</th>
                  <th className="th text-right sm:pr-4">Rating</th>
                  <th className="th hidden text-right sm:table-cell">Date</th>
                </tr>
              </thead>
              <tbody>
                {games.map((g) => {
                  const delta = Math.round(g.ratingAfter) - Math.round(g.ratingBefore);
                  const result = g.outcome === 1 ? "Win" : g.outcome === 0 ? "Loss" : "Draw";
                  const score = `${g.score.toFixed(2)} – ${g.theirScore.toFixed(2)}`;
                  const date = g.date.slice(0, 10);
                  return (
                    <tr key={g.id} className="border-t border-sage/30">
                      <td className={`py-3 pr-3 align-top font-extrabold sm:pr-4 sm:align-middle ${g.outcome === 1 ? "text-leaf" : "text-muted"}`}>
                        {isOwner ? (
                          <Link href={`/match/${g.id}`} className="underline decoration-sage underline-offset-4">
                            {result}
                          </Link>
                        ) : (
                          result
                        )}
                      </td>
                      <td className="py-3 pr-3 align-top [overflow-wrap:anywhere] sm:pr-4 sm:align-middle">
                        {g.opponentAccount ? (
                          <Link href={`/u/${g.opponent}`} className="hover:underline">
                            {g.opponent}
                          </Link>
                        ) : (
                          g.opponent
                        )}
                        <span className="block text-sm text-muted sm:hidden">{date}</span>
                      </td>
                      <td className="hidden py-3 pr-4 text-right whitespace-nowrap sm:table-cell">{score}</td>
                      <td className="py-3 text-right align-top whitespace-nowrap sm:pr-4 sm:align-middle">
                        {Math.round(g.ratingAfter)} ({delta >= 0 ? "+" : "−"}
                        {Math.abs(delta)})
                        <span className="block text-sm text-muted sm:hidden">{score}</span>
                      </td>
                      <td className="hidden py-3 text-right whitespace-nowrap text-muted sm:table-cell">{date}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
