#!/usr/bin/env node
/**
 * Lighthouse CI runner. See docs/lighthouse-ci.md.
 *
 *   pnpm lhci                         build, then mobile + desktop
 *   pnpm lhci --no-build              reuse the existing out/ build
 *   pnpm lhci --form-factor=desktop   one form factor only
 *   pnpm lhci --upload=public         also upload to temporary-public-storage
 *   pnpm lhci --dist=../other/out     audit another static build
 *
 * For each form factor: `lhci collect` → `lhci assert` → `lhci upload`
 * (filesystem, plus temporary-public-storage with --upload=public). Reports
 * go to .lighthouseci/reports/<form-factor>/, a score table to
 * .lighthouseci/reports/summary.md and, in GitHub Actions, the job summary.
 * Exits non-zero if any `error`-level assertion failed.
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const FORM_FACTORS = ['mobile', 'desktop'];
const LHCI_DIR = '.lighthouseci';
const REPORTS_DIR = path.join(LHCI_DIR, 'reports');

const CATEGORIES = [
	['performance', 'Perf'],
	['accessibility', 'A11y'],
	['best-practices', 'BP'],
	['seo', 'SEO'],
];

const METRICS = [
	['largest-contentful-paint', 'LCP', 'ms'],
	['cumulative-layout-shift', 'CLS', 'unitless'],
	['total-blocking-time', 'TBT', 'ms'],
	['first-contentful-paint', 'FCP', 'ms'],
	['speed-index', 'SI', 'ms'],
];

function parseArgs(argv) {
	const opts = { build: true, formFactors: FORM_FACTORS, upload: 'none' };
	for (const arg of argv) {
		const [key, value] = arg.split('=');
		if (key === '--no-build') opts.build = false;
		else if (key === '--form-factor' && FORM_FACTORS.includes(value))
			opts.formFactors = [value];
		else if (key === '--upload' && ['none', 'public'].includes(value))
			opts.upload = value;
		else if (key === '--dist' && value) opts.dist = value;
		else {
			console.error(`Unknown or invalid argument: ${arg}`);
			process.exit(2);
		}
	}
	return opts;
}

const require = createRequire(import.meta.url);
const LHCI_BIN = path.join(
	path.dirname(require.resolve('@lhci/cli/package.json')),
	require('@lhci/cli/package.json').bin.lhci
);

function run(command, args, env = {}) {
	console.log(`\n$ ${[command, ...args].join(' ')}`);
	const result = spawnSync(command, args, {
		stdio: 'inherit',
		shell: true,
		env: { ...process.env, ...env },
	});
	return result.status ?? 1;
}

/** Runs the LHCI CLI with node directly, so no shell touches its arguments. */
function lhci(args, env) {
	console.log(`\n$ lhci ${args.join(' ')}`);
	const result = spawnSync(process.execPath, [LHCI_BIN, ...args], {
		stdio: 'inherit',
		env: { ...process.env, ...env },
	});
	return result.status ?? 1;
}

/**
 * Next 16 names segment prefetch files from OS paths, so on Windows
 * `blog/__PAGE__` is written as `blog/__next.blog/__PAGE__.txt` instead of
 * `blog/__next.blog.__PAGE__.txt`. The client requests the dotted name, gets
 * a 404, and Lighthouse fails `errors-in-console`. Linux builds (CI,
 * Cloudflare) are unaffected, so this does nothing there.
 */
function flattenSegmentDirs(dir) {
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		if (!entry.isDirectory()) continue;
		const full = path.join(dir, entry.name);
		if (entry.name.startsWith('__next.')) {
			for (const file of fs.readdirSync(full, { recursive: true })) {
				const src = path.join(full, file);
				if (!fs.statSync(src).isFile()) continue;
				const dotted = `${entry.name}.${file.split(path.sep).join('.')}`;
				fs.copyFileSync(src, path.join(dir, dotted));
			}
		} else {
			flattenSegmentDirs(full);
		}
	}
}

function readJson(file, fallback) {
	try {
		return JSON.parse(fs.readFileSync(file, 'utf8'));
	} catch {
		return fallback;
	}
}

function formatMetric(value, unit) {
	if (typeof value !== 'number') return '–';
	if (unit === 'unitless') return value.toFixed(3);
	return value >= 1000
		? `${(value / 1000).toFixed(2)} s`
		: `${Math.round(value)} ms`;
}

function formatScore(score) {
	if (typeof score !== 'number') return '–';
	const pct = Math.round(score * 100);
	const icon = pct >= 90 ? '🟢' : pct >= 50 ? '🟠' : '🔴';
	return `${icon} ${pct}`;
}

/** Markdown score table and failed assertions for one form factor. */
function summarize(formFactor) {
	const dir = path.join(REPORTS_DIR, formFactor);
	const manifest = readJson(path.join(dir, 'manifest.json'), []);
	const links = readJson(path.join(dir, 'links.json'), {});
	const assertions = readJson(path.join(dir, 'assertion-results.json'), []);
	const lines = [`### Lighthouse: ${formFactor}`, ''];

	const header = [
		'Page',
		...CATEGORIES.map(([, label]) => label),
		...METRICS.map(([, label]) => label),
		'Report',
	];
	lines.push(`| ${header.join(' | ')} |`);
	lines.push(`| ${header.map(() => '---').join(' | ')} |`);

	for (const entry of manifest.filter((e) => e.isRepresentativeRun)) {
		const lhr = readJson(entry.jsonPath, null);
		const page = new URL(entry.url);
		const report = links[entry.url]
			? `[report](${links[entry.url]})`
			: `\`${path.relative(process.cwd(), entry.htmlPath).split(path.sep).join('/')}\``;
		lines.push(
			`| \`${page.pathname}${page.search}\` | ${[
				...CATEGORIES.map(([id]) => formatScore(entry.summary[id])),
				...METRICS.map(([id, , unit]) =>
					formatMetric(lhr?.audits[id]?.numericValue, unit)
				),
				report,
			].join(' | ')} |`
		);
	}

	const failed = assertions.filter((a) => !a.passed);
	lines.push('');
	if (failed.length === 0) {
		lines.push('All assertions passed.');
	} else {
		lines.push('| Level | Page | Assertion | Expected | Actual |');
		lines.push('| --- | --- | --- | --- | --- |');
		for (const a of failed.sort((x, y) => x.level.localeCompare(y.level))) {
			const page = new URL(a.url);
			const actual =
				typeof a.actual === 'number' ? +a.actual.toFixed(3) : a.actual;
			lines.push(
				`| ${a.level === 'error' ? '❌ error' : '⚠️ warn'} | \`${page.pathname}${page.search}\` | \`${a.name === 'auditRan' ? a.auditId : `${a.auditId}${a.auditProperty ? `.${a.auditProperty}` : ''} ${a.name}`}\` | ${a.operator} ${a.expected} | ${actual} |`
			);
		}
	}
	return lines.join('\n');
}

const opts = parseArgs(process.argv.slice(2));
const dist = path.resolve(opts.dist ?? 'out');

if (opts.build && !opts.dist) {
	if (run('pnpm', ['build']) !== 0) process.exit(1);
}
if (!fs.existsSync(path.join(dist, 'index.html'))) {
	console.error(`No static build at ${dist}. Run without --no-build.`);
	process.exit(1);
}
flattenSegmentDirs(dist);

fs.rmSync(REPORTS_DIR, { recursive: true, force: true });
const env = { LHCI_DIST_DIR: path.relative(process.cwd(), dist) || '.' };
let failed = false;

for (const formFactor of opts.formFactors) {
	const ffEnv = { ...env, LHCI_FORM_FACTOR: formFactor };
	const outDir = path.join(REPORTS_DIR, formFactor);

	if (lhci(['collect'], ffEnv) !== 0) {
		console.error(`lhci collect failed for ${formFactor}.`);
		process.exit(1);
	}
	if (lhci(['assert'], ffEnv) !== 0) failed = true;

	lhci(['upload', '--target=filesystem', `--outputDir=${outDir}`], ffEnv);
	const assertionResults = path.join(LHCI_DIR, 'assertion-results.json');
	if (fs.existsSync(assertionResults)) {
		fs.copyFileSync(
			assertionResults,
			path.join(outDir, 'assertion-results.json')
		);
	}

	if (opts.upload === 'public') {
		const linksFile = path.join(LHCI_DIR, 'links.json');
		fs.rmSync(linksFile, { force: true });
		// A storage outage shouldn't fail the check; the filesystem reports
		// are still uploaded as a workflow artifact.
		if (
			lhci(['upload', '--target=temporary-public-storage'], ffEnv) !== 0 ||
			!fs.existsSync(linksFile)
		) {
			console.warn('Upload to temporary-public-storage failed; continuing.');
		} else {
			fs.copyFileSync(linksFile, path.join(outDir, 'links.json'));
		}
	}
}

const summary = opts.formFactors.map(summarize).join('\n\n') + '\n';
fs.writeFileSync(path.join(REPORTS_DIR, 'summary.md'), summary);
if (process.env.GITHUB_STEP_SUMMARY) {
	fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
}
console.log(`\n${summary}`);
console.log(
	failed
		? 'Lighthouse CI: assertions failed (see above).'
		: 'Lighthouse CI: all error-level assertions passed.'
);
process.exit(failed ? 1 : 0);
