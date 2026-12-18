"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { getMatch, joinQueue, leaveMatch, submitAnswer } from "@/app/actions";
import type { MatchView } from "@/lib/view";

const Html = ({ html, className }: { html: string; className?: string }) => (
  <span className={className} dangerouslySetInnerHTML={{ __html: html }} />
);

export function Match({ id, initial }: { id: string; initial: MatchView }) {
  const [view, setView] = useState(initial);
  // a slow poll can arrive after a submit: never go back to an older problem
  const apply = useCallback(
    (next: MatchView | null) => next && setView((cur) => (next.current < cur.current ? cur : next)),
    [],
  );

  useEffect(() => {
    if (view.status !== "active") return;
    const t = setInterval(() => getMatch(id).then(apply).catch(() => {}), 3000);
    return () => clearInterval(t);
  }, [id, view.status, apply]);

  if (view.status === "cancelled") return <Notice text="Match cancelled. No rating change." />;
  if (view.result) return <Result result={view.result} opponent={view.opponent.name} />;
  if (!view.problem) {
    return (
      <div className="space-y-4">
        <Opponent view={view} />
        <Notice text="You're done! Waiting for your opponent to finish. You can leave; the result will be waiting for you." />
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <Opponent view={view} />
      <Question key={view.problem.idx} id={id} view={view} problem={view.problem} apply={apply} />
    </div>
  );
}

function Notice({ text }: { text: string }) {
  return (
    <div className="card space-y-4 text-center" role="status">
      <p>{text}</p>
      <Link href="/" className="btn-quiet">
        Home
      </Link>
    </div>
  );
}

const onStorage = (cb: () => void) => {
  window.addEventListener("storage", cb);
  return () => window.removeEventListener("storage", cb);
};

function Opponent({ view }: { view: MatchView }) {
  const hidden = useSyncExternalStore(onStorage, () => localStorage.getItem("hideOpponent") === "1", () => false);
  const toggle = () => {
    localStorage.setItem("hideOpponent", hidden ? "0" : "1");
    window.dispatchEvent(new Event("storage"));
  };
  return (
    <div className="flex items-center justify-between gap-4 text-sm text-muted">
      {hidden ? (
        <span>Opponent progress hidden</span>
      ) : (
        <div className="flex flex-1 items-center gap-3">
          <span className="max-w-40 truncate">
            {view.opponent.name}
            {view.opponent.rating !== null && ` (${Math.round(view.opponent.rating)})`}
          </span>
          <div
            role="progressbar"
            aria-label="Opponent progress"
            aria-valuemin={0}
            aria-valuemax={view.total}
            aria-valuenow={view.opponent.progress}
            className="h-2 flex-1 overflow-hidden rounded-full bg-sage/30"
          >
            <div className="h-full bg-leaf" style={{ width: `${(view.opponent.progress / view.total) * 100}%` }} />
          </div>
          <span>
            {view.opponent.progress < view.total ? `on ${view.opponent.progress + 1}/${view.total}` : "finished"}
          </span>
        </div>
      )}
      <button type="button" onClick={toggle} className="btn-quiet px-3 py-1 text-sm">
        {hidden ? "Show" : "Hide"}
      </button>
    </div>
  );
}

function Question({
  id,
  view,
  problem,
  apply,
}: {
  id: string;
  view: MatchView;
  problem: NonNullable<MatchView["problem"]>;
  apply: (v: MatchView | null) => void;
}) {
  const [choice, setChoice] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, startTransition] = useTransition();
  const [left, setLeft] = useState(problem.remainingMs);
  const deadline = useRef(0);
  const away = useRef({ total: 0, since: 0 });

  // countdown is cosmetic: the server timestamps decide
  useEffect(() => {
    deadline.current = Date.now() + problem.remainingMs;
    const t = setInterval(() => setLeft(Math.max(0, deadline.current - Date.now())), 200);
    return () => clearInterval(t);
  }, [problem.remainingMs]);

  const timedOut = left === 0;
  useEffect(() => {
    if (timedOut) getMatch(id).then(apply).catch(() => {});
  }, [timedOut, id, apply]);

  useEffect(() => {
    const onChange = () => {
      const a = away.current;
      if (document.hidden) a.since = Date.now();
      else if (a.since) {
        a.total += Date.now() - a.since;
        a.since = 0;
      }
    };
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);

  const send = (c: number | null) =>
    startTransition(async () => {
      setFailed(false);
      try {
        apply(await submitAnswer(id, problem.idx, c, away.current.total));
      } catch {
        setFailed(true);
      }
    });

  const seconds = Math.ceil(left / 1000);
  return (
    <section className="card space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="font-bold text-muted">
          Problem {problem.idx + 1} of {view.total}
        </h1>
        <span role="timer" className={`text-2xl font-extrabold tabular-nums ${seconds <= 10 ? "text-coral-dark" : ""}`}>
          {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-sage/30">
        <div className="h-full bg-coral transition-[width] duration-200" style={{ width: `${(left / problem.timerMs) * 100}%` }} />
      </div>
      <p className="text-lg leading-relaxed">
        <Html html={problem.html} />
      </p>
      <fieldset className="grid grid-cols-2 gap-3 sm:grid-cols-3" disabled={busy || timedOut}>
        <legend className="sr-only">Choose an answer</legend>
        {problem.options.map((o, i) => (
          <button
            key={i}
            type="button"
            aria-pressed={choice === i}
            onClick={() => setChoice(i)}
            className={`min-h-16 rounded-2xl border-2 px-3 py-4 text-lg transition ${
              choice === i ? "border-leaf bg-sage/30" : "border-sage/50 hover:border-leaf"
            }`}
          >
            <Html html={o} />
          </button>
        ))}
      </fieldset>
      {failed && (
        <p role="alert" className="font-semibold text-coral-dark">
          Couldn&apos;t send that. Check your connection and try again.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn" disabled={choice === null || busy || timedOut} onClick={() => send(choice)}>
          Submit
        </button>
        <button type="button" className="btn-quiet" disabled={busy || timedOut} onClick={() => send(null)}>
          Skip
        </button>
        <form
          action={leaveMatch.bind(null, id)}
          className="ml-auto"
          onSubmit={(e) => {
            const free = problem.idx === 0;
            if (!confirm(free ? "Leave this match? You haven't answered yet, so it's cancelled with no rating change (up to 3 a day, then it's a loss)." : "Leave this match? It counts as a loss.")) e.preventDefault();
          }}
        >
          <button className="btn-quiet text-muted">Leave</button>
        </form>
      </div>
    </section>
  );
}

function Result({ result: r, opponent }: { result: NonNullable<MatchView["result"]>; opponent: string }) {
  const delta = Math.round(r.ratingAfter) - Math.round(r.ratingBefore);
  return (
    <div className="space-y-4">
      <section className="card space-y-3 text-center">
        <h1 className="text-3xl font-extrabold">{r.outcome === 1 ? "You won" : r.outcome === 0 ? "You lost" : "Draw"}</h1>
        {r.youLeft && <p className="text-muted">You left the match, so it counts as a loss.</p>}
        {r.theyLeft && <p className="text-muted">Your opponent left the match.</p>}
        <p className="text-xl tabular-nums">
          {r.yourScore.toFixed(2)} – {r.theirScore.toFixed(2)}
        </p>
        <p>
          Rating {Math.round(r.ratingAfter)} <strong className={delta < 0 ? "text-coral-dark" : "text-leaf"}>({delta >= 0 ? "+" : ""}{delta})</strong>
        </p>
        <p className="text-muted">
          {r.vsBot ? "Your opponent was a bot, so this match moved your rating half as much." : `You played ${opponent}.`}
        </p>
        <form action={joinQueue}>
          <button className="btn">Play again</button>
        </form>
      </section>
      {r.rows.map((row, i) => (
        <section key={i} className="card space-y-3">
          <p className="leading-relaxed">
            <span className="font-bold text-muted">{i + 1}. </span>
            <Html html={row.html} />
          </p>
          <ul className="flex flex-wrap gap-2">
            {row.options.map((o, j) => (
              <li
                key={j}
                className={`rounded-xl border-2 px-3 py-1 ${
                  j === row.answerIndex ? "border-leaf bg-sage/30" : j === row.choice ? "border-coral" : "border-sage/30"
                }`}
              >
                <Html html={o} />
                {j === row.answerIndex && <span className="sr-only"> (correct answer)</span>}
                {j === row.choice && <span className="sr-only"> (your answer)</span>}
                {j === row.theirs?.choice && <span className="ml-2 text-xs font-bold text-muted">{opponent}</span>}
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted tabular-nums">
            You: {row.choice === null ? "skipped" : row.choice === row.answerIndex ? "right" : "wrong"}, {(row.elapsedMs / 1000).toFixed(1)}s, {row.points.toFixed(2)} pts ·
            {opponent}: {row.theirs ? `${row.theirs.correct === null ? "skipped" : row.theirs.correct ? "right" : "wrong"}, ${row.theirs.points.toFixed(2)} pts` : "didn't get to it"}
          </p>
        </section>
      ))}
    </div>
  );
}
