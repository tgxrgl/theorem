import katex from "katex";

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Text with $...$ math → HTML. Runs on the server so the client only needs KaTeX's CSS. */
export const texToHtml = (s: string) =>
  s
    .split("$")
    .map((part, i) => (i % 2 ? katex.renderToString(part, { throwOnError: true }) : escape(part)))
    .join("");

/** A bare option like "\frac{4}{5}" → HTML. */
export const mathToHtml = (s: string) => katex.renderToString(s, { throwOnError: true });
