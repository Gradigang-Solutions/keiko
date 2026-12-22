# App icon and default colours: the fading fan, in Sumi

## Intent

The logo, 稽, says "practice" to readers of Japanese and nothing to anyone else, and its fifteen strokes blur in a browser tab. The new mark should say "flashcards, spaced over time" at a glance and keep following the user's theme. Keiko's own themes also leave violet for a neutral ink, which suits a default better.

## Goals

- One mark everywhere: in the app, the browser tab and the installed app.
- Drawn as shapes, so it looks the same on every device.
- In the app and the tab, coloured by the theme: background `accent`, cards `on-accent`.

## Non-goals

- The "Keiko" wordmark, the splash screen, the papers, greys, status and deck colours, and the other themes don't change.
- The installed app's icon doesn't follow the theme: the system keeps the one it was given.

The mark fails if it reads as a "copy" icon or a card game.

## Approaches

| Approach | Trade-off |
|---|---|
| **Fading fan** (chosen) | A clear front card, and a fade that suggests time. The back card is faint on pale accents and at 16 px. |
| Card fan, four solid cards | The boldest outline, but close to a card game. |
| Both combined, three or four cards | More tilt, but a less steady front card. |

Loop, ensō, 古 and K marks were set aside in the first round.

## The mark

On a 64-unit square with a corner radius of 15, three cards turn around one point near their bottom right corner. Before scaling, that point is (16, 30) and each card is 21 wide with a corner radius of 5.

| Card | Top | Height | Angle | Opacity | Opacity in the tab |
|---|---|---|---|---|---|
| Front | 0 | 35 | -8° | 1 | 1 |
| Middle | 3 | 32 | 13° | 0.7 | 0.8 |
| Back | 6 | 29 | 50° | 0.45 | 0.6 |

The group is scaled to 44 units wide and centred. The gaps between cards are 3.4 units, drawn in the background colour. The angles widen by 21° and then 37°, as review intervals do. The mark doesn't mirror in right-to-left languages.

## The colours

| Theme | Accent | Accent as text | On the accent |
|---|---|---|---|
| Keiko Light | `#3A3A43` | `#3A3A43` | `#FFFFFF` |
| Keiko Dark | `#C8C8D0` | `#C8C8D0` | `#1A1A1F` |

Considered on the running app: indigo, blue-green, wine, vermilion, pure ink, and ink with indigo links. Reds make "Good" look like "Again"; pure ink is harsh on buttons. Soft Sumi was picked for its neutrality. Its cost: new cards, links and "Good" have no hue of their own. So that new cards stand out in Home's "Due today" bar, Keiko's themes colour its review cards with the `muted` grey of the forecast beside it. Other themes keep `ink-1`: that grey is hard to see in many of them.

The colours not picked as the default become themes of their own, light and dark: Ai, Onando, Enji, Shu, Sumi (pure ink) and Fuji. Shu gets its own red, amber and brown. Sumi Dark takes the black background of Keiko OLED, which goes. The theme lists separate Keiko's themes from the others.

## Where it goes

- **In the app:** `LogoMark` draws the cards instead of 稽. Its three sizes and its props stay, so its callers don't change. `--font-logo` goes, having no other use.
- **Browser tab:** `applyTheme` also sets the tab icon, from the same card geometry, in the theme's colours. `icon.svg` is the Sumi version, used until the app starts and by browsers that ignore the change.
- **Installed app:** Sumi `#3A3A43`, white cards. PNGs at 192 and 512 px, a 512 px maskable version with the mark inside the safe zone, and a 180 px Apple touch icon with square, opaque corners. They join `icon.svg` in the manifest and `index.html`.
- **Docs:** the logo sentence in `docs/design/design-system.md` is rewritten, and the four README screenshots are retaken.

## Left to the builder

- Where the shared geometry lives, within the web app's layout rules.
- How the PNGs are rendered. They are committed files, and no dependency is added for them.
- Small optical adjustments at 16 px, checked by eye.

## Checks

No new tests: this is drawing only. Look at the mark at 16, 26, 32 and 44 px on Keiko Light, Keiko Dark, Gruvbox Light, Nord and Rosé Pine, change theme with the tab in view, and run `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm build`.

## Release

One changeset for `@keiko/app` (`enhancement:`, the icon and colours) and one for `@keiko/web`, `@keiko/ui-web` and `@keiko/tokens`. No stored data changes.
