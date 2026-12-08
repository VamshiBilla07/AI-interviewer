# honu — design guide

A bright, neo-brutalist look: off-white page, heavy black type, **2px black outlines with hard
offset shadows**, and a few saturated colours that each have one job. A recurring motif is
**pixel blocks made of monospace glyphs** (`t % S ; : o X`). They're decorative on result pages,
and they make up the face of Honu, the AI interviewer.

Tokens live in `src/styles/tokens.css`.

## Colour

| Token | Hex | Used for |
|---|---|---|
| `--honu-bg` | `#FAFAF7` | Page background (with a 14px dot grid at ~35% opacity) |
| `--honu-surface` | `#FFFFFF` | Cards, panels, file chips |
| `--honu-surface-muted` | `#EDEDE7` | Unselected segmented buttons, secondary icon buttons |
| `--honu-stage` | `#F1F1EC` | Interview stage |
| `--honu-ink` / `--honu-line` | `#111111` | Text, outlines, **primary buttons** (black with white text) |
| `--honu-ink-muted` | `#55554F` | Secondary text |
| `--honu-ink-subtle` | `#6E6E66` | Tertiary labels |
| `--honu-blue` | `#2B4CFF` | Selection (selected option card, accepted suggestion), links, focus ring, Honu speaking |
| `--honu-tomato` | `#FF4A1C` | **Roast**: spice switch, burn meter, roast icon. Also mute-on and destructive actions |
| `--honu-tomato-text` | `#D93A0E` | Tomato for small text on light backgrounds (labels, errors, LIVE) |
| `--honu-yellow` | `#FFD23F` | **Improve**: improve icon, score card, roast verdict card, Honu's face, "after" highlight (35% tint) |
| `--honu-violet` | `#7B5CFF` | **AI interview / paid**: PAID badge, interview icon, Continue button, the user's voice |
| `--honu-violet-text` | `#5B3CE6` | Violet for text on light backgrounds |

Rule of thumb: black for actions, blue for "you picked this", one feature colour per flow.

## Type

- **Archivo**: UI and headings. Page titles are 800 weight, `clamp(40px, 5vw, 68–78px)`,
  letter-spacing `-0.045em`, line-height 1, lowercase sentence style ("the roast is served.").
  Section titles are 700 at 26–28px. Body text is 15–18px, line-height 1.45–1.5.
- **JetBrains Mono**: eyebrow labels, uppercase, 11–13px, 700, letter-spacing `0.08–0.12em`
  (e.g. `ROAST MY RESUME`, `QUESTION 3 OF 8`). Also file names, quoted resume lines and status text.

## Shape & depth

- Radius: 10px (small buttons), 12px (buttons, chips), 18px (cards), 22px (feature panels), 999px (pills).
- Cards: `border: 2px solid #111; box-shadow: 4px 4px 0 #111;`. Never soft blurred shadows.
- Pixel blocks use `filter: drop-shadow(5–6px 5–6px 0 #111)` for the same hard-shadow feel.
- The interview-setup side card uses a violet offset shadow (`6px 6px 0 #7B5CFF`) to tie it to the paid feature.

## Components (as used)

- **Primary button**: black bg, white text, 48–56px tall, radius 12–14px.
- **Secondary button**: transparent, 1.5–2px black border.
- **Segmented control** (spice level, length, style, filters): 44px buttons. Selected is black, or
  tomato for spice, with white text. Unselected is `#EDEDE7` with black text.
- **Option card** (landing): white, black outline. Selected gets a blue outline. Contains an icon
  tile 36px, title 18px/500, description 14px.
- **Badge / pill**: mono 11–12px 700 caps, 24–36px tall, e.g. violet `PAID` with a lock icon.
- **Before/after**: "before" struck through in muted ink with a tomato line, "after" on a yellow tint.
- **Meter**: row of rectangular blocks (burn meter 10 × 18×30px, score grid 5×2 of 12px squares).
- **Honu avatar**: 14×14 pixel grid of yellow glyph cells, black eyes and mouth, tomato cheeks.
  The mouth has three frames that cycle while speaking.

## Motion

Kept small: 0.12–0.2s transitions on colour, height (audio bars) and width (progress). Audio bars
and the avatar mouth animate on a ~120ms tick while someone is speaking.

## Layout

Pages are fluid: content max-width 1120–1180px, 24px side padding. Two-column areas use
`flex-wrap` with a `flex: 999 1 560px` main column and a `flex: 1 1 240–360px` side column, so they
stack on phones. Touch targets are at least 44px.
