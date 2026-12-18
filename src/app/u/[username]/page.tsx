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
    <div className="space-y-4">
      <section className="card space-y-4">
        <div>
          <h1 className="text-2xl font-extrabold break-all">{profile.username}</h1>
          <p className="text-5xl font-extrabold">
            <Rating rating={profile.rating} games={profile.games} />
          </p>
          <p className="text-muted">
            {profile.games} ranked {profile.games === 1 ? "game" : "games"}
          </p>
        </div>
        {games.length > 0 && <RatingGraph ratings={[games[games.length - 1].ratingBefore, ...games.map((g) => g.ratingAfter).reverse()]} />}
      </section>
      <section className="card space-y-3">
        <h2 className="text-xl font-extrabold">Match history</h2>
        {!games.length && <p className="text-muted">No matches to show yet.</p>}
        {games.length > 0 && (
          <div>
            <table className="w-full text-left tabular-nums">
              <thead className="text-sm text-muted">
                {/* on phones the score and date go under the rating and opponent instead of taking their own columns */}
                <tr>
                  <th className="py-2 pr-3 sm:pr-4">Result</th>
                  <th className="py-2 pr-3 sm:pr-4">Opponent</th>
                  <th className="hidden py-2 pr-4 text-right sm:table-cell">Score</th>
                  <th className="py-2 text-right sm:pr-4">Rating</th>
                  <th className="hidden py-2 text-right sm:table-cell">Date</th>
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
                      <td className="py-2 pr-3 align-top font-bold sm:pr-4 sm:align-middle">
                        {isOwner ? (
                          <Link href={`/match/${g.id}`} className="underline decoration-sage underline-offset-4">
                            {result}
                          </Link>
                        ) : (
                          result
                        )}
                      </td>
                      <td className="py-2 pr-3 align-top [overflow-wrap:anywhere] sm:pr-4 sm:align-middle">
                        {g.opponentAccount ? (
                          <Link href={`/u/${g.opponent}`} className="hover:underline">
                            {g.opponent}
                          </Link>
                        ) : (
                          g.opponent
                        )}
                        <span className="block text-sm text-muted sm:hidden">{date}</span>
                      </td>
                      <td className="hidden py-2 pr-4 text-right whitespace-nowrap sm:table-cell">{score}</td>
                      <td className="py-2 text-right align-top whitespace-nowrap sm:pr-4 sm:align-middle">
                        {Math.round(g.ratingAfter)} ({delta >= 0 ? "+" : ""}
                        {delta})
                        <span className="block text-sm text-muted sm:hidden">{score}</span>
                      </td>
                      <td className="hidden py-2 text-right whitespace-nowrap sm:table-cell">{date}</td>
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
