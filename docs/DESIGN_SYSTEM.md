# Champs Mayhem design system

Paste this into UI prompts. The look is an esports broadcast HUD: dense, calm, readable at a glance.

## Hard constraints
- React 19, strict TypeScript, Tailwind CSS 4. Change presentation only.
- Do not alter `useReducer` state, dispatch calls, props, effects, refs or ARIA attributes.
- Reuse existing class names before adding new ones. Tokens live in `@theme` in `styles.css`.

## Color
| Token | Hex | Use |
|---|---|---|
| `bg` | #0c1421 | Page |
| `surface` | #131e2f | Panels, cards |
| `raised` | #1b293d | Hover, nested tiles |
| `line` | #2d3d55 | Borders, dividers |
| `bone` | #f2efe8 | Primary text |
| `muted` | #9eabbf | Secondary text |
| `coral` | #ff6464 | Actions, selection, focus, brand |
| `mint` | #5bd9b1 | Your team, wins |
| `rival` | #b7a1ff | Opponent, losses |
| `gold` | #ecc36c | Champion, MVP, power rating |

No new hex values. Never signal win or loss by color alone; include text.

## Type
- `font-display` (Barlow Condensed 700/800): headings, team names, scores, primary buttons.
- `font-body` (Barlow 400–700): everything read as prose or labels.
- `font-data` (Barlow Semi Condensed): compact stats, always `tabular-nums`.
- Body 0.875–1rem. Nothing below 0.625rem.
- Sentence case. All caps only for `h1` display lines.

## Shape and space
- Square corners (2px maximum on pills). No soft drop shadows on cards.
- One signature cut: bottom-right on primary buttons (8px), top-right on team cards (16px).
- Clipped elements need an inset focus ring (negative `outline-offset`).
- Spacing steps: 4, 8, 12, 16, 24, 32, 48px.
- Borders are 1px. A 3px top bar marks a panel's side or state.
- Dashed border means an empty slot.

## Components
- One `.primary` per view. Secondary is `.outline`; tertiary is `.text-button`.
- `.outline` collides with Tailwind's utility; keep the reset in `styles.css`.
- Interactive states: default, hover (coral border), focus-visible, disabled, selected.
- Touch targets at least 44px.

## Motion
- Only in response to play: offer reveal, score change, disclosure. 150–400ms.
- Respect `prefers-reduced-motion`.

## Writing
- Name the action: “Reroll”, “Start Champions”, “Skip”. Keep the same name throughout.
