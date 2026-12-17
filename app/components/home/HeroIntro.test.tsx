import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import HeroIntro, { HERO_COPY } from './HeroIntro';
import HeroVariantSync from './HeroVariantSync';

function variantBlock(container: HTMLElement, v: 'a' | 'b') {
	return container.querySelector<HTMLElement>(`[data-hero-variant="${v}"]`)!;
}

describe('HeroIntro', () => {
	it('renders both variants with their own headline and copy', () => {
		const { container } = render(<HeroIntro />);
		for (const v of ['a', 'b'] as const) {
			const block = variantBlock(container, v);
			expect(
				block.querySelector('h1, [role="heading"][aria-level="1"]')?.textContent
			).toContain(HERO_COPY[v].lead);
			expect(block.textContent).toContain(HERO_COPY[v].subcopy);
		}
		// Control comes first in the source, so it's the no-JS / crawler default.
		expect(
			container.querySelector<HTMLElement>('[data-hero-variant]')?.dataset
				.heroVariant
		).toBe('a');
	});

	it('puts exactly one <h1> in the DOM, on the control', () => {
		// Crawlers (Ahrefs, Google) read the static HTML, where both blocks exist.
		const { container } = render(<HeroIntro />);
		const h1s = container.querySelectorAll('h1');
		expect(h1s).toHaveLength(1);
		expect(h1s[0].closest('[data-hero-variant]')).toBe(
			variantBlock(container, 'a')
		);
	});

	it('tags each booking link with its variant and leaves "See my work" alone', () => {
		const { container } = render(<HeroIntro />);
		for (const v of ['a', 'b'] as const) {
			const block = variantBlock(container, v);
			const book = new URL(
				block.querySelector<HTMLAnchorElement>('[data-hero-cta="book"]')!.href
			);
			expect(book.searchParams.get('gv')).toBe('true');
			expect(book.searchParams.get('utm_content')).toBe(`hero_${v}`);
			expect(
				block.querySelector('[data-hero-cta="work"]')?.getAttribute('href')
			).toBe('/projects');
		}
	});
});

// jsdom can't navigate; stop link clicks before they try.
const preventNavigation = (e: Event) => e.preventDefault();

describe('HeroVariantSync', () => {
	afterEach(() => {
		window.removeEventListener('click', preventNavigation, true);
		delete document.documentElement.dataset.hero;
	});

	beforeEach(() => {
		window.addEventListener('click', preventNavigation, true);
		window.dataLayer = [];
		delete window.clarity;
		document.documentElement.dataset.hero = 'b';
	});

	it('reports exposure once, even under StrictMode', () => {
		render(
			<React.StrictMode>
				<HeroVariantSync />
			</React.StrictMode>
		);
		expect(
			window.dataLayer.filter((e) => e.event === 'hero_variant_exposed')
		).toEqual([{ event: 'hero_variant_exposed', hero_variant: 'b' }]);
	});

	it('tracks CTA clicks with the clicked block’s variant', () => {
		const { container } = render(
			<>
				<HeroIntro />
				<HeroVariantSync />
			</>
		);
		const book = variantBlock(container, 'b').querySelector(
			'[data-hero-cta="book"]'
		)!;
		fireEvent.click(book);
		fireEvent.click(screen.getAllByText('See my work')[1]);

		const clicks = window.dataLayer.filter((e) => e.event === 'hero_cta_click');
		expect(clicks).toEqual([
			expect.objectContaining({
				hero_variant: 'b',
				cta: 'book',
				link_url: expect.stringContaining('utm_content=hero_b'),
			}),
			expect.objectContaining({
				hero_variant: 'b',
				cta: 'work',
				link_url: '/projects',
			}),
		]);
	});

	it('ignores clicks outside the hero CTAs', () => {
		render(
			<>
				<button>Elsewhere</button>
				<HeroVariantSync />
			</>
		);
		fireEvent.click(screen.getByText('Elsewhere'));
		expect(window.dataLayer.some((e) => e.event === 'hero_cta_click')).toBe(
			false
		);
	});
});
