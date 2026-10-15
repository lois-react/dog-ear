import { APP_NAME } from "@/config/app";
import wordmark from "@/config/wordmark-paths.json";

/**
 * The Pagecove app icon: a lowercase "p" on a rounded square. The square takes
 * the text colour and the "p" the page colour, so it flips for dark mode.
 */
export function LogoMark({ size = 32, className = "" }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 1024 1024" width={size} height={size} className={className} aria-hidden="true">
      <rect width="1024" height="1024" rx="224" fill="currentColor" />
      <path
        fill="var(--bg)"
        transform="translate(257.5 619.1) scale(0.7138 -0.7138)"
        d="M405 566Q474 566 530.0 531.0Q586 496 618.5 431.0Q651 366 651 280Q651 194 618.5 128.5Q586 63 530.0 27.5Q474 -8 405 -8Q347 -8 302.5 16.0Q258 40 233 78V-266H62V558H233V479Q258 518 302.0 542.0Q346 566 405 566ZM354 417Q303 417 267.5 380.0Q232 343 232 279Q232 215 267.5 178.0Q303 141 354 141Q405 141 441.0 178.5Q477 216 477 280Q477 344 441.5 380.5Q406 417 354 417Z"
      />
    </svg>
  );
}

/**
 * The "pagecove" wordmark (public/brand). Drawn in the text colour: black on
 * light themes, soft white in dark mode, like the brand's on-black version.
 */
export function Logo({ height = 22, className = "" }: { height?: number; className?: string }) {
  const [, , w, h] = wordmark.viewBox.split(" ").map(Number);
  return (
    <svg
      viewBox={wordmark.viewBox}
      height={height}
      width={(height * w) / h}
      className={className}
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
}
