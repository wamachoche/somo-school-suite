# Site motion

All motion lives in `src/lib/motion.js` (engine) and `src/styles/motion.css` (looks). No extra packages.

| # | Feature | What it does |
|---|---------|--------------|
| 1 | Section transitions | Alternate sections and the call-to-action band open with a wipe as they scroll in. |
| 2 | Page transitions | A "Somo." curtain closes on an internal link, the route changes, then it lifts. Inside the workspace the old page slides away, a colour bar sweeps across the top and the new page flows in panel by panel. |
| 3 | Parallax | Hero photo, floating sheet, stamp and gallery photos drift at different speeds. |
| 4 | Scroll animations | Headings, cards, steps, plans and FAQ rise in with a stagger; numbers count up; a progress bar and back-to-top ring track the scroll; the nav highlights the section in view. |
| 5 | Cursor interactions | Ring cursor that changes to "View" on photos, grows on links, leans buttons towards the pointer, tilts the hero sheet, spotlights cards. Mouse and pen only. |
| 6 | Media showcase | Click any gallery or screen photo for a full-screen viewer: grow-from-thumbnail, arrows, thumbnails, swipe, click-to-zoom, keyboard (Esc, arrows, Home, End), focus trap. |
| 7 | Micro interactions | Button ripple, logo hover, FAQ open animation, heading highlight sweep. |

## Safety rules

- Everything animated is keyed to `html.motion`, which is only added when the visitor has not chosen "reduce motion". With it off, the page shows normally and the photo viewer still works.
- The engine only adds classes, CSS variables and its own elements next to `#root`. It never replaces React-managed DOM.
- Reveal attributes are removed after each animation, so the final state equals the normal state.
- Nothing needs inline scripts or styles beyond what the Content-Security-Policy allows.

## Testing

`node --test tests/motion.test.js` covers the pure helpers. The browser behaviour was checked in Chromium on a static copy of the landing page (desktop, reduced-motion, phone).
