# Theme toggle

The sun/moon button in the top bar switches between light and dark themes and remembers the choice.

## Sub-features

- `theme-toggle` flips `data-theme` on `<html>`.
- `theme-persist` keeps the choice after reload.

## How to get to it (user POV)

- Click the round theme button at the top right (`Toggle theme`).

## Driving it with verify-web

- `$V browser goto /`; `$V browser eval "document.documentElement.dataset.theme"` (before); `$V browser click '#theme'`; read it again: it flipped between `light` and `dark`.
- `$V browser eval "localStorage.getItem('status-theme')"` equals the new theme.
- Reload with `$V browser goto /` and confirm the theme stayed. Screenshot before/after.

## Gotchas

- The initial theme follows `prefers-color-scheme` when nothing is stored.
- `goto` keeps the same Chrome profile, so localStorage persists across reloads within one run.
