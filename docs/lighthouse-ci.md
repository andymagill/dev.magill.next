# Lighthouse CI

Every pull request to `master` gets Lighthouse reports for performance, accessibility, best practices and SEO, checked against budgets (issue #120). A regression shows up as a failed check with a report link.

## What runs

| Piece                              | Role                                                                                                                          |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `lighthouserc.cjs`                 | URLs, run count, Lighthouse settings and every budget (assertion). One file for both form factors                             |
| `scripts/lhci.mjs` (`pnpm lhci`)   | Builds, then runs `lhci collect` → `assert` → `upload` for mobile and desktop, and writes a score summary                     |
| `.github/workflows/lighthouse.yml` | On pull requests to `master`: one job per form factor (`Lighthouse (mobile)`, `Lighthouse (desktop)`), each a pass/fail check |

- **Pages:** `/`, `/?hero=a`, `/?hero=b`, `/projects`, `/blog`, `/post/building-a-flexible-modal-component-in-react` (code blocks and an inline image) and `/404`.
- **Form factors:** mobile (Lighthouse's default: Moto G Power emulation, simulated slow 4G and 4× CPU throttling) and desktop (`preset: desktop`).
- **Runs:** 3 per page. Assertions use the median run (`aggregationMethod: 'median-run'`).
- **Color scheme:** light, forced with `--blink-settings=preferredColorScheme=1`. Headless Chrome otherwise follows the OS theme, so a dark-mode laptop would audit the dark theme while CI audits the light one. Dark mode isn't audited.
- **Server:** the static `out/` build is served with `serve`, which gives the same clean URLs as Cloudflare Pages (`/blog` → `blog.html`).
- **Analytics:** GTM only loads when `NEXT_PUBLIC_GTM_ID` is set at build time. CI and local builds don't set it, and the config also blocks the GTM, GA4 and Clarity hosts, so lab runs never send hero test events or pageviews. Third-party analytics cost is therefore not measured here; Cloudflare Web Analytics covers it in the field.

## Run it locally

```sh
pnpm lhci                          # build, then mobile + desktop (~20 min on a laptop)
pnpm lhci --no-build               # reuse the current out/ build
pnpm lhci --no-build --form-factor=mobile
pnpm lhci --upload=public          # also upload to temporary-public-storage, like CI
```

Chrome must be installed (`CHROME_PATH` overrides the one found). The exit code is non-zero when an `error`-level assertion fails. Port 4173 must be free (`LHCI_PORT` overrides it).

On Windows, `next build` writes Next's segment prefetch files under folders (`blog/__next.blog/__PAGE__.txt`) instead of dotted names (`blog/__next.blog.__PAGE__.txt`), so link prefetches 404 and `errors-in-console` fails. `pnpm lhci` copies those files to the dotted names before running. Linux builds (CI, Cloudflare) are not affected.

## Read the reports

- **On a PR:** open the check's run. The job summary has a score table for each page (median run) with a link to the full HTML report, followed by any failed assertions. Report links come from Lighthouse's `temporary-public-storage` and expire after about 7 days. The site is public, so they expose nothing private.
- **Artifacts:** every run also uploads `lighthouse-mobile` and `lighthouse-desktop` artifacts (kept 14 days) with all HTML and JSON reports, `manifest.json` and `assertion-results.json`. Use them if the public links have expired or the upload failed.
- **Locally:** reports land in `.lighthouseci/reports/<form-factor>/` (open the `.html` files), and the summary in `.lighthouseci/reports/summary.md`.

A ❌ `error` row fails the check. A ⚠️ `warn` row is reported but doesn't fail it.

## Budgets

All assertions live in `lighthouserc.cjs`, set per page group: `home` (`/`, `/?hero=a`, `/?hero=b`), `pages` (`/projects`, `/blog` and any other page), `post` and `notFound`. They come from the [baseline](#baseline):

- **Deterministic checks are `error`s, set at the baseline**, so any regression fails the check:
  - Accessibility score: 100 for `home` and `post`, 98 for `pages` and `notFound` (`heading-order` on `/projects` and `/blog`, `landmark-one-main` on `/404`, both pre-existing).
  - SEO score: 100 (not asserted on `/404`, which is `noindex` and has no description by design).
  - CLS: ≤ 0.02 for `home` (the hero guardrail from #118), ≤ 0.1 elsewhere.
  - Audits: `image-alt`, `color-contrast`, `document-title`, `meta-description`, `is-crawlable`, `errors-in-console` and `unsized-images` must pass. `unsized-images` only warns on posts, because Markdown images have no width and height yet.
- **Timings and scores that vary are `warn`s:**
  - Performance score floor: 0.80–0.90 on mobile depending on the group, 0.95 on desktop.
  - Best practices floor: 0.95 (`image-aspect-ratio` fails on the homepage on desktop and on `/blog`, pre-existing).
  - LCP, FCP, Speed Index and TBT limits per group and form factor: the baseline median plus about 25% headroom, rounded up (the `timing` table).

### Change a budget

1. Edit the number in `lighthouserc.cjs`: `timing` for timings and the performance floor, `strict` for accessibility and CLS, `assertionsFor()` for levels (`'warn'` / `'error'`) and audits.
2. Run `pnpm lhci --no-build` (or push and let CI run) and check the summary.
3. Say why in the PR. Loosen a budget only for an accepted trade-off; otherwise fix the regression.

Timing budgets start as `warn` because they vary between machines; the baseline came from a laptop, and GitHub's runners are slower. After a few weeks of PRs where a warning budget held, tighten it to what CI measures and move it to `error`.

### Add a URL

1. Add the path to `paths` in `lighthouserc.cjs`. It must exist in the static build (`out/`).
2. It falls into the `pages` group unless it matches another group's pattern. For different budgets, add a group to `groups`, `timing` and `strict`. The config throws if a URL matches no group or more than one.
3. Run `pnpm lhci --no-build` and check its numbers against the budgets.

Each URL adds about 3 × 20 s per form factor to the CI run.

## Baseline

Medians of 3 runs, measured on 2026-12-10 on a Windows laptop (Lighthouse 13.8.0, Chrome, simulated throttling). The post is `/post/building-a-flexible-modal-component-in-react`.

These runs came before the color scheme was forced, so they audited the laptop's dark theme. In light mode, `master` also fails `color-contrast` on posts with code blocks (accessibility 96): plain code text was `rgba(128, 128, 128, 0.2)` and five token colors were below 4.5:1. This change fixes that in `app/styles/highlight.css`.

### `master` (489b7ef)

Mobile:

| Page        | Perf | A11y |  BP | SEO |    LCP |    FCP |    TBT |     SI |       CLS |
| ----------- | ---: | ---: | --: | --: | -----: | -----: | -----: | -----: | --------: |
| `/`         |   88 |  100 | 100 | 100 | 914 ms | 914 ms |  50 ms | 1.04 s | **0.234** |
| `/?hero=a`  |   88 |  100 | 100 | 100 | 913 ms | 913 ms |  52 ms | 1.02 s | **0.234** |
| `/?hero=b`  |   88 |  100 | 100 | 100 | 915 ms | 915 ms |  71 ms | 1.07 s | **0.234** |
| `/projects` |   94 |   98 | 100 | 100 | 2.88 s | 918 ms | 121 ms | 1.73 s |     0.000 |
| `/blog`     |   66 |   98 |  96 | 100 | 2.67 s | 932 ms | 444 ms | 1.68 s |     0.000 |
| post        |   97 |  100 | 100 | 100 | 913 ms | 913 ms | 191 ms | 1.58 s |     0.035 |
| `/404`      |   97 |   98 | 100 |  54 | 763 ms | 763 ms | 183 ms | 1.35 s |     0.000 |

Desktop:

| Page        | Perf | A11y |  BP | SEO |    LCP |    FCP |   TBT |     SI |   CLS |
| ----------- | ---: | ---: | --: | --: | -----: | -----: | ----: | -----: | ----: |
| `/`         |  100 |  100 |  96 | 100 | 261 ms | 261 ms | 15 ms | 609 ms | 0.000 |
| `/?hero=a`  |  100 |  100 |  96 | 100 | 258 ms | 258 ms |  5 ms | 624 ms | 0.000 |
| `/?hero=b`  |  100 |  100 |  96 | 100 | 261 ms | 261 ms |  7 ms | 543 ms | 0.000 |
| `/projects` |  100 |   98 | 100 | 100 | 586 ms | 257 ms |  5 ms | 542 ms | 0.000 |
| `/blog`     |  100 |   98 |  96 | 100 | 258 ms | 258 ms | 17 ms | 392 ms | 0.000 |
| post        |  100 |  100 | 100 | 100 | 260 ms | 260 ms | 16 ms | 562 ms | 0.015 |
| `/404`      |  100 |   98 | 100 |  54 | 218 ms | 218 ms | 13 ms | 300 ms | 0.000 |

On mobile, the homepage hero shifted by 0.234: the portrait's container shrink-wrapped its lazy-loaded image, so it had no width until the image arrived and then pushed the intro text down. The `master` homepage fails the `home` CLS budget. This change gives the container a definite width (`app/page.tsx`).

### This change (hero test #118 + portrait fix)

Mobile:

| Page        | Perf | A11y |  BP | SEO |    LCP |    FCP |    TBT |     SI |   CLS |
| ----------- | ---: | ---: | --: | --: | -----: | -----: | -----: | -----: | ----: |
| `/`         |   97 |  100 | 100 | 100 | 924 ms | 924 ms | 204 ms | 1.57 s | 0.000 |
| `/?hero=a`  |   99 |  100 | 100 | 100 | 915 ms | 915 ms | 129 ms | 1.38 s | 0.000 |
| `/?hero=b`  |  100 |  100 | 100 | 100 | 912 ms | 912 ms |  39 ms | 999 ms | 0.000 |
| `/projects` |   86 |   98 | 100 | 100 | 2.88 s | 916 ms | 388 ms | 1.41 s | 0.000 |
| `/blog`     |   98 |   98 |  96 | 100 | 2.42 s | 911 ms |  58 ms | 911 ms | 0.000 |
| post        |   97 |  100 | 100 | 100 | 914 ms | 914 ms | 188 ms | 1.59 s | 0.000 |
| `/404`      |   92 |   98 | 100 |  54 | 763 ms | 763 ms | 357 ms | 1.20 s | 0.000 |

Desktop:

| Page        | Perf | A11y |  BP | SEO |    LCP |    FCP |   TBT |     SI |   CLS |
| ----------- | ---: | ---: | --: | --: | -----: | -----: | ----: | -----: | ----: |
| `/`         |  100 |  100 |  96 | 100 | 263 ms | 263 ms |  3 ms | 525 ms | 0.000 |
| `/?hero=a`  |  100 |  100 |  96 | 100 | 258 ms | 258 ms | 14 ms | 594 ms | 0.000 |
| `/?hero=b`  |  100 |  100 |  96 | 100 | 256 ms | 256 ms | 16 ms | 592 ms | 0.000 |
| `/projects` |  100 |   98 | 100 | 100 | 590 ms | 258 ms | 21 ms | 622 ms | 0.000 |
| `/blog`     |  100 |   98 |  96 | 100 | 260 ms | 260 ms | 12 ms | 478 ms | 0.000 |
| post        |  100 |  100 | 100 | 100 | 256 ms | 256 ms | 24 ms | 599 ms | 0.015 |
| `/404`      |  100 |   98 | 100 |  54 | 211 ms | 211 ms |  3 ms | 354 ms | 0.000 |

TBT is the noisiest metric: the same page ranged from 57 ms to 2.1 s between runs on mobile.

### Known failures (pre-existing, not fixed here)

| Audit                         | Pages                      | Effect                        |
| ----------------------------- | -------------------------- | ----------------------------- |
| `unsized-images`              | posts with Markdown images | Warning; CLS 0.015 on desktop |
| `heading-order`               | `/projects`, `/blog`       | Accessibility 98              |
| `image-aspect-ratio`          | `/blog`, `/` (desktop)     | Best practices 96             |
| `landmark-one-main`           | `/404`                     | Accessibility 98              |
| `label-content-name-mismatch` | posts (narration button)   | Not scored                    |
| `bf-cache`                    | some runs                  | Not scored                    |

The homepage portrait is also `loading="lazy"` although it's above the fold.

## Not covered

- Client-side navigation: Lighthouse only measures hard loads, so it can't catch layout shift or flicker when navigating to `/` with hero variant B stored (possible follow-up: a Playwright check).
- Field data: real-user Core Web Vitals come from Cloudflare Web Analytics after deploy.
- History and trends: there is no LHCI server. Compare runs through the PR checks, or open a follow-up if trends become useful.
