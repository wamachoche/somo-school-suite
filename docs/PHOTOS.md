# Adding photos to the public site

The landing page has five framed picture slots. Each one shows an original
illustration until a real photo exists, then the photo covers it. No code change
is needed to swap one in.

## How a slot works

Put a JPEG with the exact name below into `public/photos/`, commit, and
redeploy. If the file is missing or fails to load, the illustration stays.

| File | Where it appears | Suggested subject | Shown at |
| --- | --- | --- | --- |
| `hero.jpg` | Under the report sheet in the hero | Learners and a teacher in a classroom | about 200 × 90 px, wide crop |
| `step-setup.jpg` | How it works, step 01 | An office or staffroom with school records | about 380 × 150 px |
| `step-marks.jpg` | How it works, step 02 | A teacher marking or entering marks | about 380 × 150 px |
| `step-home.jpg` | How it works, step 03 | A parent reading results on a phone | about 380 × 150 px |
| `campus.jpg` | Wide banner above the final call to action | A school campus on an ordinary day | about 1100 × 340 px, wide crop |

## Photos installed now

| File | What it shows |
| --- | --- |
| `hero.jpg` | An empty classroom with a green chalkboard and wooden desks |
| `step-setup.jpg` | A school building with open balconies around a courtyard tree |
| `step-marks.jpg` | Marked exam papers with scores written in red pen |
| `step-home.jpg` | Graduates throwing their caps into the air at sunset |
| `campus.jpg` | A school lawn with picnic tables beside brick buildings |

These were supplied by the site owner and cropped to fit. Confirm that the
school has the right to publish each one before the site goes to customers.
The photos are not of Somo customers, so the page must not suggest they are.

## Gallery above the final call to action

The wide `campus.jpg` slot now sits in a small gallery with five more pictures:
`life-courtyard.jpg`, `life-sunset.jpg`, `life-yard.jpg`, `life-classroom.jpg`
and `life-graduation.jpg`. Their captions and alt text live in the `GALLERY`
list in `src/site/Landing.jsx`. Replace a file with the same name to swap a
picture, or edit the list to add or remove one. They are stock pictures of
schools, and the section says so. The pictures were chosen to carry no visible
school names, logos or watermarks.

## Background pictures

Three pictures also sit behind text as decoration, set in `src/styles/extras.css`
under "background photos": the landing hero (`life-sunset.jpg`), the dark panel
on the sign-in, register and password pages (`life-courtyard.jpg`) and the title
banner on every page inside the workspace (`life-yard.jpg`). A gradient over each
keeps the text readable. To change one, edit the `url(...)` in that rule. Print
styles remove them.

## Rules for the photos

- **Use your own photos, or ones you have written permission to publish.** Do not
  copy images from other sites or from search results.
- **Get consent for anyone recognisable.** For children, get it from a parent or
  guardian in writing. The Kenya Data Protection Act treats pictures of people
  as personal data.
- **Do not imply a real customer.** The testimonials are labelled illustrative.
  Do not pair a photo of a named person with one of them.
- **Keep files small.** Export at 1600 px wide, JPEG quality 70 to 80, under
  200 KB each. Many users are on slow mobile connections.
- **Keep the crop safe.** Photos are cropped to fill their frame, so keep faces
  and the main subject near the centre.

## Changing the description for screen readers

Each slot has an `alt` text in `src/site/Landing.jsx`. If your photo shows
something different from the suggested subject, edit that text to describe what
the photo really shows.

## Why only `.jpg` and only this site

The site's content security policy allows images from the site itself only
(`img-src 'self' data: blob:`). Photos must be files in `public/photos/`. A link
to an image on another site will be blocked.
