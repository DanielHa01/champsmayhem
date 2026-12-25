# Pre-release screenshots

Captured from the production build with the prepared dataset. Screenshots use actual frozen runs and no fabricated historical statistics. `390` and `1440` filenames are mobile/desktop CSS widths; the tutorial and PNG exports additionally use the configured 360px mobile browser context.

| Screen | Mobile | Desktop |
|---|---|---|
| Draft | [390px](draft-390.png) | [1440px](draft-1440.png) |
| Roster review | [390px](review-390.png) | [1440px](review-1440.png) |
| Tournament preview | [390px](tournament-390.png) | [1440px](tournament-1440.png) |
| Match recap | [390px](tournament-live-390.png) | [1440px](tournament-live-1440.png) |
| Results | [390px](resume-run-390.png) | [1440px](resume-run-1440.png) |
| Achievements | [390px](achievements-390.png) | [1440px](achievements-1440.png) |
| Hall of Fame | [390px](hall-of-fame-390.png) | [1440px](hall-of-fame-1440.png) |
| Settings | [390px](settings-390.png) | [1440px](settings-1440.png) |
| Feedback | [390px](feedback-390.png) | [1440px](feedback-1440.png) |
| Tutorial | [Mobile](tutorial-mobile.png) | [Desktop](tutorial-desktop.png) |
| Dedicated result PNG | [Mobile-generated](result-export-mobile.png) | [Desktop-generated](result-export-desktop.png) |

Both PNG exports are exactly 1200×675. The website shown is the local preview origin; configure `VITE_SITE_URL` for the intended public URL. Portraits outside the viewport remain lazy-loaded in production; collection screenshot capture eagerly decodes the visible batch for complete visual evidence. Match screenshots use reduced-motion recap presentation; active reveal behavior is covered by the browser timer/commentary checks.
