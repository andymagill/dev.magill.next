# Homepage hero A/B test

Tracks issue #118: a 50/50 test of the homepage hero copy, comparing **A (control, "Software Developer" intro)** with **B (Forward-Deployed Engineer positioning and outcomes)**. CTAs, portrait and layout are the same in both.

## How it works

| Piece                                   | Role                                                                                                                                                                                                                                    |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `utils/heroVariant.ts`                  | Flags, cookie name, booking UTM builder, the inline script source, and the GA4/Clarity helpers                                                                                                                                          |
| `app/components/home/HeroVariantScript` | Blocking inline `<script>` in the root layout `<head>`. Picks the variant before first paint and sets `<html data-hero="a\|b">`                                                                                                         |
| `app/components/home/HeroIntro`         | Renders both variant blocks (`data-hero-variant="a"` / `"b"`) into the static HTML, each with its own `utm_content` on "Book some time". Only A's headline is an `<h1>`; B's is `role="heading" aria-level="1"`, so crawlers see one H1 |
| `app/globals.css` (end of file)         | Hides the inactive block. A is the default, so no JS, a blocked script, or a crawler gets A                                                                                                                                             |
| `app/components/home/HeroVariantSync`   | On the homepage only: pushes `hero_variant_exposed` once per view, sets the Clarity tag, and tracks CTA clicks through one delegated listener                                                                                           |

Assignment order: `?hero=a|b` (QA override, persisted) → `hero_variant` cookie (180 days) → `localStorage` mirror → 50/50 coin flip (`crypto.getRandomValues`). If storage is blocked, the visitor sees A and nothing is stored.

## Flags (`utils/heroVariant.ts`)

| `HERO_TEST_ENABLED` | `HERO_SPLIT_ENABLED` | Result                                                                                                                                           |
| ------------------- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `false`             | any                  | **Kill switch.** Only A is rendered, with the original booking URL. No script, no cookie, no events                                              |
| `true`              | `false`              | **Baseline (current).** Everyone gets A. Events fire with `hero_variant: 'a'`, so the baseline CTR can be measured. `?hero=b` still works for QA |
| `true`              | `true`               | **Test running.** New visitors are split 50/50                                                                                                   |

Only set `HERO_SPLIT_ENABLED = true` after the baseline, minimum lift, sample size per variant and run length are recorded in issue #118. Don't stop early on interim results.

## GTM and GA4 setup (outside the repo)

1. Data Layer Variables: `hero_variant`, `cta`, `link_url`.
2. Custom Event triggers: `hero_variant_exposed` and `hero_cta_click`.
3. GA4 event tags for both events, with `hero_variant` and `cta` as event parameters. On the `hero_variant_exposed` tag, also set the user property `hero_variant`.
4. The Google tag should fire on **Initialization – All Pages**. The app can push these events before GTM finishes loading, and GTM replays them in order.
5. In GA4 admin, register `hero_variant` as a user-scoped custom dimension and `cta` as an event-scoped one.
6. Clarity: the app calls `clarity('set', 'hero_variant', v)` itself, using Clarity's queue stub until GTM loads it. **Don't** add a GTM Custom HTML tag that does the same.

## QA

- `/?hero=a` and `/?hero=b` force and persist a variant. Clear the `hero_variant` cookie and `localStorage` key to get re-assigned.
- Hard loads are covered by [Lighthouse CI](lighthouse-ci.md): every PR audits `/?hero=a` and `/?hero=b` on mobile and desktop, with a CLS budget of 0.02 for the homepage hero and `errors-in-console` as an error. Check the `Lighthouse (mobile)` and `Lighthouse (desktop)` checks instead of running Lighthouse by hand.
- Still manual: for each variant, check that only that copy is painted on client-side navigation back to `/` (Lighthouse only measures hard loads), with no flicker or layout shift (performance trace with B forced), and no hydration warnings.
- In GTM Preview and GA4 DebugView, confirm `hero_variant_exposed` fires once per homepage view and `hero_cta_click` carries `hero_variant` and `cta`.
- The visible "Book some time" link has `gv=true` and `utm_content=hero_<variant>`. "See my work" has no UTM.

## Reading results

- **Primary metric (GA4 Exploration):** users with `hero_cta_click` ÷ users with `hero_variant_exposed`, broken down by `hero_variant`. Report `cta = book` and `cta = work` separately and combined.
- **Bookings:** `cta = book` clicks per variant are the source of truth for booking intent. `utm_content` only helps if Google Calendar appointment pages keep query parameters through to the booking, which hasn't been confirmed.
- **Clarity:** filter sessions by the `hero_variant` custom tag to compare scroll depth, engagement time and recordings. The `hero_cta_click_book` / `hero_cta_click_work` Clarity events mark clicks.
- **Guardrails:** Cloudflare Web Analytics for homepage pageviews and Core Web Vitals (it can't split by variant). GA4 and Cloudflare homepage totals should stay consistent.

## Ending the test

1. Pick the winner and record the result in issue #118 (or a follow-up).
2. Move the winning copy into `app/page.tsx` (or keep `HeroIntro` with one variant) and use the plain `BOOKING_URL`. If B wins, make its headline a real `<h1>` again.
3. Delete `HeroVariantScript`, `HeroVariantSync`, `utils/heroVariant.ts` and their tests, the `<head>` script and `suppressHydrationWarning` in `app/layout.tsx`, the `[data-hero-variant]` rules in `app/globals.css`, and the `clarity` type in `AnalyticsWrapper.tsx` if nothing else uses it.
4. Remove the GTM hero tags, triggers and variables. The `hero_variant` cookie expires on its own.
