/**
 * Homepage hero A/B test (issue #118).
 *
 * Both variants are pre-rendered in the static HTML. A blocking inline script
 * in the root layout (see `heroVariantScript`) picks the variant before first
 * paint and sets `<html data-hero="a|b">`; CSS in `app/globals.css` hides the
 * inactive block. React never renders differently per variant, so hydration is
 * unaffected. See docs/hero-ab-test.md for reading results and ending the test.
 */

export type HeroVariant = 'a' | 'b';
export type HeroCta = 'book' | 'work';

/**
 * Kill switch. `false` renders only variant A, emits no inline script and
 * sends no hero events.
 */
export const HERO_TEST_ENABLED = true;

/**
 * Whether new visitors are split 50/50. While `false` (baseline phase), every
 * visitor gets A and hero events are still tracked as `hero_variant: 'a'`, so a
 * baseline CTR can be collected. The `?hero=a|b` QA override still works.
 * Only turn this on once the baseline, sample size and run length are recorded
 * in issue #118.
 */
export const HERO_SPLIT_ENABLED = false;

export const HERO_COOKIE = 'hero_variant';
export const HERO_STORAGE_KEY = 'hero_variant';
export const HERO_QUERY_PARAM = 'hero';
/** 180 days, in seconds. */
export const HERO_COOKIE_MAX_AGE = 15552000;

export const BOOKING_URL =
	'https://calendar.google.com/calendar/appointments/schedules/AcZssZ1eVLAyEkJQ7H3o24pzhMevGobzhTexLeufmSBltUhQHxu49SAvt2Oog63LhckkwhbQYp8IiXOJ?gv=true';

/** Booking link for a variant. Internal links never get UTMs. */
export function bookingUrl(variant: HeroVariant): string {
	return `${BOOKING_URL}&utm_content=hero_${variant}`;
}

/**
 * Source of the pre-paint inline script. Order of precedence: `?hero=` query
 * override, cookie, localStorage mirror, then (only when the split is on) a
 * `crypto.getRandomValues` coin flip. Storage is written before the cookie so
 * that blocked storage falls back to A without persisting anything.
 */
export function heroVariantScript(splitEnabled = HERO_SPLIT_ENABLED): string {
	const assign = splitEnabled
		? "crypto.getRandomValues(new Uint8Array(1))[0]<128?'a':'b'"
		: "''";
	return (
		`(function(){var v='a';try{var d=document,` +
		`q=/[?&]${HERO_QUERY_PARAM}=([ab])(?:&|$)/.exec(location.search),` +
		`c=/(?:^|; )${HERO_COOKIE}=([ab])(?:;|$)/.exec(d.cookie),` +
		`s=localStorage.getItem('${HERO_STORAGE_KEY}');` +
		`v=q?q[1]:c?c[1]:s==='a'||s==='b'?s:${assign};` +
		`if(v){localStorage.setItem('${HERO_STORAGE_KEY}',v);` +
		`d.cookie='${HERO_COOKIE}='+v+'; Path=/; Max-Age=${HERO_COOKIE_MAX_AGE}; SameSite=Lax; Secure'}` +
		`else v='a'}catch(e){v='a'}document.documentElement.dataset.hero=v})()`
	);
}

/** The variant the pre-paint script chose; A when unset or unknown. */
export function getHeroVariant(): HeroVariant {
	if (typeof document === 'undefined') return 'a';
	return document.documentElement.dataset.hero === 'b' ? 'b' : 'a';
}

function pushDataLayer(data: Record<string, unknown>): void {
	try {
		// GTM loads after hydration and replays anything queued here.
		window.dataLayer = window.dataLayer || [];
		window.dataLayer.push(data);
	} catch {
		// Analytics must never break the page.
	}
}

function clarity(...args: unknown[]): void {
	try {
		// Clarity's official queue stub: calls made before GTM loads Clarity
		// are replayed once it does.
		window.clarity =
			window.clarity ||
			function (...queued: unknown[]) {
				(window.clarity!.q = window.clarity!.q || []).push(queued);
			};
		window.clarity(...args);
	} catch {
		// Analytics must never break the page.
	}
}

/** Report hero exposure to GA4 (via GTM) and tag the Clarity session. */
export function syncHeroVariant(variant: HeroVariant): void {
	pushDataLayer({ event: 'hero_variant_exposed', hero_variant: variant });
	clarity('set', 'hero_variant', variant);
}

/** Report a hero CTA click to GA4 (via GTM) and Clarity. */
export function trackHeroCta(
	cta: HeroCta,
	variant: HeroVariant,
	linkUrl?: string
): void {
	pushDataLayer({
		event: 'hero_cta_click',
		hero_variant: variant,
		cta,
		link_url: linkUrl,
	});
	clarity('event', `hero_cta_click_${cta}`);
}
