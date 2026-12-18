import Link from "next/link";
import { joinQueue, setAnonymous, setUsername, signOut } from "./actions";
import { Rating } from "@/components/Rating";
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
      <section className="card space-y-4 text-center">
        <h1 className="text-3xl font-extrabold">Ranked math, head to head</h1>
        <p className="text-muted">Five problems. The same kinds for both players. Faster right answers score more.</p>
        <Link href="/login" className="btn">
          Sign in to play
        </Link>
      </section>
    );
  }

  // settle a match that ended while the player was away before reading their rating
  const matchId = await activeMatchId(user.id);
  const pending = matchId ? await advance(matchId, user.id, false) : null;
  const active = pending?.m.status === "active" ? pending : null;
  const profile = must(await admin().from("profiles").select("*").eq("id", user.id).maybeSingle());

  if (!profile) {
    return (
      <form action={setUsername} className="card space-y-4">
        <h1 className="text-2xl font-extrabold">Pick a username</h1>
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
    <section className="card space-y-6 text-center">
      <div>
        <p className="text-muted">{profile.username}</p>
        <p className="text-5xl font-extrabold">
          <Rating rating={profile.rating} games={profile.games} />
        </p>
      </div>
      {message && <p role="alert" className="font-semibold text-coral-dark">{message}</p>}
      {!active ? (
        <form action={joinQueue}>
          <button className="btn px-10 text-lg">Play ranked</button>
        </form>
      ) : (
        <Link href={`/match/${active.m.id}`} className="btn px-10 text-lg">
          {active.me.current < PROBLEMS_PER_MATCH ? "Back to your match" : "Waiting for last match result…"}
        </Link>
      )}
      <div className="space-y-1">
        <form action={setAnonymous.bind(null, !profile.anonymous)}>
          <button className="btn-quiet" role="switch" aria-checked={profile.anonymous}>
            Anonymous mode: {profile.anonymous ? "on" : "off"}
          </button>
        </form>
        <p className="text-sm text-muted">Hides your name and rating from opponents, starting with your next match.</p>
      </div>
      <Link href={`/u/${profile.username}`} className="btn-quiet">
        Your profile
      </Link>
      <form action={signOut}>
        <button className="btn-quiet">Sign out</button>
      </form>
    </section>
  );
}
