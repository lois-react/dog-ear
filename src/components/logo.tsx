import { APP_NAME } from "@/config/app";
import wordmark from "@/config/wordmark-paths.json";

/**
 * The Pagecove app icon: a bold "p" whose bowl is a page with its corner
 * folded down (a dog-ear). The square takes the text colour, the "p" the page
 * colour and the fold a warm beige, so it works in light and dark mode.
 */
export function LogoMark({ size = 32, className = "" }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 200 200" width={size} height={size} className={className} aria-hidden="true">
      <rect width="200" height="200" rx="44" fill="currentColor" />
      <g transform="translate(100 100) scale(1.05) translate(-101 -111)">
        <path fill="var(--bg)" d="M58 44H112L144 76V104Q144 132 116 132H88V170Q88 178 80 178H66Q58 178 58 170Z" />
        <path fill="#C9B48C" d="M112 44V76H144Z" />
        <rect x="88" y="74" width="28" height="30" rx="8" fill="currentColor" />
      </g>
    </svg>
  );
}

/**
 * The "pagecove" wordmark (public/brand), with the icon beside it unless
 * `mark` is false. Drawn in the text colour: black on light themes, soft white
 * in dark mode, like the brand's on-black version.
 */
export function Logo({ height = 22, className = "", mark = true }: { height?: number; className?: string; mark?: boolean }) {
  const [, , w, h] = wordmark.viewBox.split(" ").map(Number);
  const word = (
    <svg
      viewBox={wordmark.viewBox}
      height={height}
      width={(height * w) / h}
      className={mark ? "" : className}
      role="img"
      aria-label={APP_NAME}
    >
      <g fill="currentColor">
        {wordmark.paths.map(([transform, d]) => (
          <path key={transform} transform={transform} d={d} />
        ))}
      </g>
    </svg>
  );
  if (!mark) return word;
  // The icon beside the name, a touch taller than the letters.
  return (
    <span className={`inline-flex items-center ${className}`} style={{ gap: height * 0.4 }}>
      <LogoMark size={height * 1.45} />
      {word}
    </span>
  );
}
