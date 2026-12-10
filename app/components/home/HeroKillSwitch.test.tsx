import React from 'react';
import { render, fireEvent, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect, vi } from 'vitest';
import HeroIntro from './HeroIntro';
import HeroVariantScript from './HeroVariantScript';
import HeroVariantSync from './HeroVariantSync';
import { BOOKING_URL } from '@/utils/heroVariant';

vi.mock('@/utils/heroVariant', async (importOriginal) => ({
	...(await importOriginal<typeof import('@/utils/heroVariant')>()),
	HERO_TEST_ENABLED: false,
}));

describe('hero A/B kill switch (HERO_TEST_ENABLED = false)', () => {
	it('renders only variant A, without a UTM', () => {
		const { container } = render(<HeroIntro />);
		expect(container.querySelectorAll('[data-hero-variant]')).toHaveLength(1);
		expect(container.querySelector('[data-hero-variant="a"]')).toBeTruthy();
		expect(screen.getByText('Book some time').getAttribute('href')).toBe(
			BOOKING_URL
		);
	});

	it('emits no inline script', () => {
		expect(renderToStaticMarkup(<HeroVariantScript />)).toBe('');
	});

	it('sends no events', () => {
		window.dataLayer = [];
		const stop = (e: Event) => e.preventDefault();
		window.addEventListener('click', stop, true);
		render(
			<>
				<HeroIntro />
				<HeroVariantSync />
			</>
		);
		fireEvent.click(screen.getByText('See my work'));
		window.removeEventListener('click', stop, true);
		expect(window.dataLayer).toEqual([]);
	});
});
