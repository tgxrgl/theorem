/** A right triangle with the little square in its corner: the Pythagorean picture. Original, simple, one colour pair. */
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="shrink-0">
      <path d="M4 28V6l24 22z" className="fill-leaf" strokeLinejoin="round" />
      <path d="M4 28h9v-9H4z" className="fill-sage" opacity="0.9" />
      <path d="M4 28h9v-9H4z" className="fill-none stroke-card" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}
