export type Theme = "system" | "light" | "dark";

export const THEMES: { value: Theme; label: string }[] = [
  { value: "system", label: "Match phone" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

// The choice is saved to the profile (so it follows you to other devices)
// and to this device, so the right colours show before anything loads.
const KEY = "dogear-theme";

/**
 * Sets the status-bar colour tags. We own these tags ourselves (Next.js isn't
 * told about them), so nothing else can reset them. "system" adds a light and
 * a dark tag and lets the phone pick; a forced choice adds a single tag.
 * This exact code also runs inline before the first paint (themeBootScript).
 */
function setBarColour(t: string) {
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.remove());
  const add = (color: string, media?: string) => {
    const m = document.createElement("meta");
    m.name = "theme-color";
    m.content = color;
    if (media) m.media = media;
    document.head.appendChild(m);
  };
  if (t === "light" || t === "dark") add(t === "dark" ? "#0F0F0F" : "#EFE9DF");
  else {
    add("#EFE9DF", "(prefers-color-scheme: light)");
    add("#0F0F0F", "(prefers-color-scheme: dark)");
  }
}

/** Runs before the first paint so the page never flashes the wrong colours. */
export const themeBootScript = `(function(){var t;try{t=localStorage.getItem("${KEY}")}catch(e){}if(t==="light"||t==="dark")document.documentElement.dataset.theme=t;(${setBarColour.toString()})(t)})()`;

export function storedTheme(): Theme {
  try {
    const t = localStorage.getItem(KEY);
    if (t === "light" || t === "dark") return t;
  } catch {}
  return "system";
}

/** Applies a theme to the page right away and remembers it on this device. */
export function applyTheme(theme: Theme) {
  const root = document.documentElement;
  if (theme === "system") delete root.dataset.theme;
  else root.dataset.theme = theme;

  try {
    if (theme === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, theme);
  } catch {}

  setBarColour(theme);
}
