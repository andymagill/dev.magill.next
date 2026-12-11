/**
 * Lighthouse CI configuration. See docs/lighthouse-ci.md.
 *
 * One file drives both form factors: `scripts/lhci.mjs` sets
 * LHCI_FORM_FACTOR to `mobile` or `desktop` and runs collect → assert →
 * upload once for each. Running `lhci` directly uses mobile.
 */

const formFactor =
	process.env.LHCI_FORM_FACTOR === 'desktop' ? 'desktop' : 'mobile';
const port = Number(process.env.LHCI_PORT) || 4173;
const distDir = process.env.LHCI_DIST_DIR || 'out';
const origin = `http://localhost:${port}`;

/** Pages to audit, as paths on the static `out/` build. */
const paths = [
	'/',
	'/?hero=a',
	'/?hero=b',
	'/projects',
	'/blog',
	'/post/building-a-flexible-modal-component-in-react',
	'/404',
];

/**
 * Page groups. Every URL must match exactly one `pattern` (checked below).
 * `pages` is the catch-all for anything that isn't the homepage, a post or
 * the 404 page.
 */
const groups = {
	home: '^https?://[^/]+/(\\?.*)?$',
	post: '^https?://[^/]+/post/',
	notFound: '^https?://[^/]+/404$',
	pages: '^https?://[^/]+/(?!post/|404$)[^?]',
};

/**
 * Timing budgets (ms) and the performance score floor, per form factor and
 * group. Derived from the baseline in docs/lighthouse-ci.md: the median run's
 * value plus ~25% headroom, rounded up. They warn rather than fail, because
 * timings vary between machines.
 */
const timing = {
	mobile: {
		home: { performance: 0.9, lcp: 1200, fcp: 1200, si: 2000, tbt: 300 },
		pages: { performance: 0.8, lcp: 3600, fcp: 1200, si: 2200, tbt: 500 },
		post: { performance: 0.9, lcp: 1200, fcp: 1200, si: 2000, tbt: 300 },
		notFound: { performance: 0.85, lcp: 1000, fcp: 1000, si: 1700, tbt: 450 },
	},
	desktop: {
		home: { performance: 0.95, lcp: 400, fcp: 400, si: 800, tbt: 100 },
		pages: { performance: 0.95, lcp: 800, fcp: 400, si: 800, tbt: 100 },
		post: { performance: 0.95, lcp: 400, fcp: 400, si: 800, tbt: 100 },
		notFound: { performance: 0.95, lcp: 400, fcp: 400, si: 500, tbt: 100 },
	},
}[formFactor];

/**
 * Deterministic budgets: the same on both form factors and set at the
 * baseline, so any regression fails the check.
 */
const strict = {
	// Hero guardrail from #118: the pre-paint variant swap must not shift.
	home: { accessibility: 1, cls: 0.02 },
	// heading-order fails on /projects and /blog (pre-existing).
	pages: { accessibility: 0.98, cls: 0.1 },
	post: { accessibility: 1, cls: 0.1 },
	// landmark-one-main fails on the 404 page (pre-existing).
	notFound: { accessibility: 0.98, cls: 0.1 },
};

/** Assert on the median of the runs, as picked by LHCI (performance + FCP). */
const median = (level, options) => [
	level,
	{ aggregationMethod: 'median-run', ...options },
];
const pass = (level = 'error') => median(level, { minScore: 1 });

function assertionsFor(group) {
	const t = timing[group];
	const s = strict[group];
	const assertions = {
		'categories:performance': median('warn', { minScore: t.performance }),
		'categories:accessibility': median('error', { minScore: s.accessibility }),
		// image-aspect-ratio fails on the homepage (desktop) and /blog (pre-existing).
		'categories:best-practices': median('warn', { minScore: 0.95 }),
		'categories:seo': median('error', { minScore: 1 }),

		'largest-contentful-paint': median('warn', { maxNumericValue: t.lcp }),
		'first-contentful-paint': median('warn', { maxNumericValue: t.fcp }),
		'speed-index': median('warn', { maxNumericValue: t.si }),
		'total-blocking-time': median('warn', { maxNumericValue: t.tbt }),
		'cumulative-layout-shift': median('error', { maxNumericValue: s.cls }),

		'image-alt': pass(),
		'color-contrast': pass(),
		'document-title': pass(),
		'meta-description': pass(),
		'is-crawlable': pass(),
		'errors-in-console': pass(),
		'unsized-images': pass(),
	};

	if (group === 'post') {
		// Markdown images have no width/height yet (pre-existing).
		assertions['unsized-images'] = pass('warn');
	}
	if (group === 'notFound') {
		// The 404 page is noindex and has no description, by design.
		delete assertions['categories:seo'];
		delete assertions['meta-description'];
		delete assertions['is-crawlable'];
	}
	return assertions;
}

const urls = paths.map((p) => origin + p);
for (const url of urls) {
	const matches = Object.keys(groups).filter((g) =>
		new RegExp(groups[g]).test(url)
	);
	if (matches.length !== 1) {
		throw new Error(
			`lighthouserc: ${url} matches ${matches.length} groups (${matches.join(', ') || 'none'}); it must match exactly one.`
		);
	}
}

/**
 * Analytics hosts are blocked so lab runs never reach GA4 or Clarity
 * (they would skew the hero test). GTM only loads when NEXT_PUBLIC_GTM_ID
 * is set at build time, which CI doesn't do; this is a safety net.
 */
const blockedUrlPatterns = [
	'*googletagmanager.com*',
	'*google-analytics.com*',
	'*analytics.google.com*',
	'*clarity.ms*',
];

module.exports = {
	ci: {
		collect: {
			// `serve` gives the same clean URLs as Cloudflare Pages
			// (/blog → blog.html), which LHCI's built-in static server doesn't.
			startServerCommand: `serve ${distDir} --listen ${port} --no-clipboard --no-port-switching --no-request-logging`,
			startServerReadyPattern: 'Accepting connections',
			startServerReadyTimeout: 30000,
			url: urls,
			numberOfRuns: 3,
			settings: {
				...(formFactor === 'desktop' ? { preset: 'desktop' } : {}),
				blockedUrlPatterns,
				// CI containers have no sandbox and a small /dev/shm. Headless
				// Chrome follows the OS theme, so force the light scheme: local
				// runs then match CI instead of auditing dark mode on a dark OS.
				chromeFlags:
					'--no-sandbox --disable-dev-shm-usage --blink-settings=preferredColorScheme=1',
			},
		},
		assert: {
			assertMatrix: Object.entries(groups).map(([group, pattern]) => ({
				matchingUrlPattern: pattern,
				assertions: assertionsFor(group),
			})),
		},
	},
};
