import Link from "next/link";
import { joinQueue, setAnonymous, setUsername, signOut } from "./actions";
import { Rating } from "@/components/Rating";
import { Lane } from "@/components/Track";
import { PROBLEMS_PER_MATCH } from "@/lib/game";
import { activeMatchId, advance, must } from "@/lib/match";
import { admin, currentUser } from "@/lib/supabase";

const errors: Record<string, string> = {
  format: "Use 3–20 letters, digits or underscores.",
  taken: "That username is taken.",
  unknown: "Something went wrong. Try again.",
};

export default async function Home({ searchParams }: PageProps<"/">) {
  const { error } = await searchParams;
  const message = typeof error === "string" ? errors[error] : undefined;
  const user = await currentUser();

  if (!user) {
    return (
      <div className="max-w-2xl space-y-10 pt-6 sm:pt-12">
        <section className="space-y-5">
          <h1 className="text-balance text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-6xl">Ranked math, head to head</h1>
          <p className="max-w-[34ch] text-lg text-muted">Five problems. The same kinds for both players. Faster right answers score more.</p>
          <Link href="/login" className="btn px-8 text-lg">
            Sign in to play
          </Link>
        </section>
        <section aria-label="How a match goes" className="card space-y-5">
          <div className="space-y-3" aria-hidden="true">
            <Lane label="You" progress={3} you />
            <Lane label="Opponent" progress={2} />
          </div>
          <p className="text-muted">
            Each problem is harder than the last, from A to E. You both work at your own pace and see how far the other has got, but not whether they were right.
          </p>
        </section>
        <dl className="grid gap-6 sm:grid-cols-3">
          {[
            ["Right answer", "+5 × speed"],
            ["Wrong answer", "−1 × speed"],
            ["Skip", "0"],
          ].map(([k, v]) => (
            <div key={k} className="border-l-4 border-sage pl-4">
              <dt className="text-muted">{k}</dt>
              <dd className="text-2xl font-extrabold tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
      </div>
    );
  }

  // settle a match that ended while the player was away before reading their rating
  const matchId = await activeMatchId(user.id);
  const pending = matchId ? await advance(matchId, user.id, false) : null;
  const active = pending?.m.status === "active" ? pending : null;
  const profile = must(await admin().from("profiles").select("*").eq("id", user.id).maybeSingle());

  if (!profile) {
    return (
      <form action={setUsername} className="card mx-auto mt-6 max-w-md space-y-5">
        <h1 className="text-3xl font-extrabold tracking-tight">Pick a username</h1>
        <label className="block space-y-2">
          <span className="block text-muted">3–20 letters, digits or underscores. You can&apos;t change it later.</span>
          <input name="username" className="field" required minLength={3} maxLength={20} pattern="[A-Za-z0-9_]+" autoFocus />
        </label>
        {message && <p role="alert" className="font-semibold text-coral-dark">{message}</p>}
        <button className="btn">Save</button>
      </form>
    );
  }

  return (
    <div className="max-w-2xl space-y-6 pt-4 sm:pt-8">
      <section className="card space-y-8">
        <div className="flex items-end justify-between gap-4">
          <div className="min-w-0">
            <p className="truncate text-lg font-semibold text-muted">{profile.username}</p>
            <p className="text-7xl font-extrabold leading-none tracking-tight tabular-nums sm:text-8xl">
              <Rating rating={profile.rating} games={profile.games} />
            </p>
          </div>
          <Link href={`/u/${profile.username}`} className="btn-quiet shrink-0">
            Your profile
          </Link>
        </div>
        {message && <p role="alert" className="font-semibold text-coral-dark">{message}</p>}
        {!active ? (
          <form action={joinQueue}>
            <button className="btn w-full py-4 text-xl sm:w-auto sm:px-14">Play ranked</button>
          </form>
        ) : (
          <Link href={`/match/${active.m.id}`} className="btn w-full py-4 text-xl sm:w-auto sm:px-14">
            {active.me.current < PROBLEMS_PER_MATCH ? "Back to your match" : "Waiting for last match result…"}
          </Link>
        )}
      </section>
      <section className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-2">
        <div className="max-w-md space-y-1">
          <form action={setAnonymous.bind(null, !profile.anonymous)}>
            <button
              className="flex items-center gap-3 rounded-full py-1 pr-3 font-semibold text-leaf-dark"
              role="switch"
              aria-checked={profile.anonymous}
            >
              <span
                aria-hidden="true"
                className={`relative h-7 w-12 rounded-full border-2 transition-colors ${profile.anonymous ? "border-leaf bg-leaf" : "border-sage bg-white"}`}
              >
                <span
                  className={`absolute top-0.5 size-5 rounded-full transition-all ${profile.anonymous ? "left-[1.4rem] bg-white" : "left-0.5 bg-sage"}`}
                />
              </span>
              Anonymous mode: {profile.anonymous ? "on" : "off"}
            </button>
          </form>
          <p className="text-sm text-muted">Hides your name and rating from opponents, starting with your next match.</p>
        </div>
        <form action={signOut}>
          <button className="btn-quiet">Sign out</button>
        </form>
      </section>
    </div>
  );
}
