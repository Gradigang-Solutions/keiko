# @keiko/ui-web

## 0.1.8

### Patch Changes

- The `::-webkit-scrollbar` fallback applies only with a fine pointer: Android's web view has no `scrollbar-color`, so it took the fallback and lost 10px to it

## 0.1.7

### Patch Changes

- Keep the select sheet's context value between renders, and split a shortcut that uses the + key correctly
- The separators of the phone's menu and select sheets are `<hr>` elements instead of a `div` with `role="separator"`
- Menu radio groups keep their context value between renders
- Update Better Auth to 1.7.32, parse5 to 8.1.1 and es-toolkit to 1.54.0.
- `MenuSheet` memoizes its context value, so opening or closing a phone menu no longer redraws the parts that only read its levels and actions

## 0.1.6

### Patch Changes

- Toasts take presses while a dialog or a sheet is open, without closing it, and stay clear of the status bar
- Popovers, and the sheets that show menus and selects on a phone, mark themselves as holding nothing the user could lose
- `pb-safe` pads the bottom by the system bar's height

## 0.1.6-rc.0

### Patch Changes

- Toasts take presses while a dialog or a sheet is open, without closing it, and stay clear of the status bar
- Popovers, and the sheets that show menus and selects on a phone, mark themselves as holding nothing the user could lose
- `pb-safe` pads the bottom by the system bar's height

## 0.1.5

### Patch Changes

- Let a theme set the logo's colours, and turn the logo's back card to 40°.

## 0.1.4

### Patch Changes

- Set the Keiko themes' accent to Sumi, add six accent themes, drop Keiko OLED, separate Keiko's themes from the others, draw the logo as shapes instead of a character, theme the tab icon, let a theme colour Home's due reviews, and add PNG, maskable and Apple touch icons.

## 0.1.3

### Patch Changes

- Pointer cursor on every enabled button and role=button element.

## 0.1.3-rc.0

### Patch Changes

- Pointer cursor on every enabled button and role=button element.

## 0.1.2

### Patch Changes

- `Drawer` turns off vaul's `repositionInputs`, which kept a stale keyboard height between openings.

## 0.1.1

### Patch Changes

- `DropdownMenu`, `ContextMenu` (on long press), `Select` and `Popover` render as a bottom sheet on phone, with larger `Command` rows; `usePhone` moves to `@keiko/ui-web`.
