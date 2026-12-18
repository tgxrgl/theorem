"use client";

import { useLayoutEffect, useRef, useState } from "react";

const H = 180, LEFT = 44, RIGHT = 12, TOP = 12, BOTTOM = 12;

/** Rating after each game, oldest first; the first point is the rating before the first game shown. */
export function RatingGraph({ ratings }: { ratings: number[] }) {
  const [at, setAt] = useState(ratings.length - 1);
  // one viewBox unit per CSS pixel, so labels keep their real size on a narrow phone instead of shrinking with the graph
  const svg = useRef<SVGSVGElement>(null);
  const [W, setW] = useState(600);
  useLayoutEffect(() => {
    const el = svg.current!;
    const ro = new ResizeObserver(() => setW(el.clientWidth || 600));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const lo = Math.floor((Math.min(...ratings) - 10) / 50) * 50;
  const hi = Math.ceil((Math.max(...ratings) + 10) / 50) * 50;
  const x = (i: number) => LEFT + (i / (ratings.length - 1)) * (W - LEFT - RIGHT);
  const y = (r: number) => TOP + ((hi - r) / (hi - lo)) * (H - TOP - BOTTOM);
  const back = ratings.length - 1 - at;

  return (
    <figure>
      <figcaption className="flex justify-between gap-3 text-sm text-muted">
        <span>Rating over the last {ratings.length === 2 ? "game" : `${ratings.length - 1} games`}</span>
        <span className="whitespace-nowrap tabular-nums">
          <strong className="text-lg text-ink">{Math.round(ratings[at])}</strong>{" "}
          {back === 0 ? "now" : `${back} ${back === 1 ? "game" : "games"} ago`}
        </span>
      </figcaption>
      <svg
        ref={svg}
        viewBox={`0 0 ${W} ${H}`}
        className="w-full touch-pan-y"
        role="img"
        aria-label={`Rating went from ${Math.round(ratings[0])} to ${Math.round(ratings[ratings.length - 1])}. Every game is in the match history below.`}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const px = ((e.clientX - box.left) / box.width) * W;
          const i = Math.round(((px - LEFT) / (W - LEFT - RIGHT)) * (ratings.length - 1));
          setAt(Math.min(ratings.length - 1, Math.max(0, i)));
        }}
        onPointerLeave={() => setAt(ratings.length - 1)}
      >
        {[lo, (lo + hi) / 2, hi].map((r) => (
          <g key={r}>
            <line x1={LEFT} x2={W - RIGHT} y1={y(r)} y2={y(r)} className="stroke-sage/40" />
            <text x={LEFT - 8} y={y(r)} dy="0.35em" textAnchor="end" className="fill-muted text-xs tabular-nums">
              {r}
            </text>
          </g>
        ))}
        <line x1={x(at)} x2={x(at)} y1={TOP} y2={H - BOTTOM} className="stroke-sage" />
        <polygon
          points={`${x(0)},${H - BOTTOM} ${ratings.map((r, i) => `${x(i)},${y(r)}`).join(" ")} ${x(ratings.length - 1)},${H - BOTTOM}`}
          className="fill-sage/20"
        />
        <polyline
          points={ratings.map((r, i) => `${x(i)},${y(r)}`).join(" ")}
          className="fill-none stroke-leaf"
          strokeWidth={3}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <circle cx={x(at)} cy={y(ratings[at])} r={5} className="fill-leaf stroke-card" strokeWidth={2} />
      </svg>
    </figure>
  );
}
