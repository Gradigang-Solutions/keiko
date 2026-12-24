# @keiko/tokens

## 0.2.0

### Minor Changes

- `systemThemesFrom` makes a light and a dark theme from Android's palette; `systemPapers` names the tone of each background
- `iconLogos` holds the logo's colours for Keiko, Keiko RC and Keiko dev, beside the cards' geometry (`logoCards`): the Android icons are drawn from them, and with `KEIKO_BUILD` set to `rc` or `dev` the web app's logo keeps them in every theme

## 0.2.0-rc.0

### Minor Changes

- `iconLogos` holds the logo's colours for Keiko, Keiko RC and Keiko dev, beside the cards' geometry (`logoCards`): the Android icons are drawn from them, and with `KEIKO_BUILD` set to `rc` or `dev` the web app's logo keeps them in every theme

## 0.1.2

### Patch Changes

- Let a theme set the logo's colours, and turn the logo's back card to 40°.
- Work out a theme's logo so its cards are always lighter than the tile.
- Give the Keiko accent themes the ink logo with a card in their accent.

## 0.1.1

### Patch Changes

- Set the Keiko themes' accent to Sumi, add six accent themes, drop Keiko OLED, separate Keiko's themes from the others, draw the logo as shapes instead of a character, theme the tab icon, let a theme colour Home's due reviews, and add PNG, maskable and Apple touch icons.
