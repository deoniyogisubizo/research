"use client";

// Applies the theme before paint: system setting by default, manual override
// stored in localStorage (dark class on <html>).

export function ThemeScript() {
  // Default is the light (white) theme; the system setting is only followed
  // when the clerk explicitly chose "Follow system" in Settings.
  const script = `(function(){try{var stored=localStorage.getItem("rhd-theme");var dark=stored==="dark"||(stored==="system"&&window.matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",dark);}catch(e){}})();`;
  return <script dangerouslySetInnerHTML={{ __html: script }} />;
}

export function applyTheme(theme: "light" | "dark" | "system") {
  try {
    if (theme === "system") {
      localStorage.removeItem("rhd-theme");
      document.documentElement.classList.toggle(
        "dark",
        window.matchMedia("(prefers-color-scheme: dark)").matches,
      );
      return;
    }
    localStorage.setItem("rhd-theme", theme);
    document.documentElement.classList.toggle("dark", theme === "dark");
  } catch {
    // ignore storage failures
  }
}