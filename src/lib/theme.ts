export type Theme = "system" | "light" | "dark";

export const THEMES: { value: Theme; label: string }[] = [
  { value: "system", label: "Match phone" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
];

// The choice is saved to the profile (so it follows you to other devices)
// and to this device, so the right colours show before anything loads.
const KEY = "dogear-theme";
const LIGHT_BAR = "#EFE9DF";
const DARK_BAR = "#0F0F0F";

/**
 * Runs in <head> before the first paint. Kept tiny and dependency-free;
 * it mirrors applyTheme() below.
 */
export const themeBootScript = `(function(){try{var t=localStorage.getItem("${KEY}");if(t==="light"||t==="dark"){document.documentElement.dataset.theme=t;var c=t==="dark"?"${DARK_BAR}":"${LIGHT_BAR}";document.querySelectorAll('meta[name="theme-color"]').forEach(function(m){m.removeAttribute("media");m.content=c})}}catch(e){}})()`;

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

  // Colour of the phone's status bar area.
  const metas = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
  if (theme === "system") {
    metas.forEach((m, i) => {
      m.media = i === 0 ? "(prefers-color-scheme: light)" : "(prefers-color-scheme: dark)";
      m.content = i === 0 ? LIGHT_BAR : DARK_BAR;
    });
  } else {
    metas.forEach((m) => {
      m.removeAttribute("media");
      m.content = theme === "dark" ? DARK_BAR : LIGHT_BAR;
    });
  }
}
