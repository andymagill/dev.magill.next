'use client';

import { useEffect, useRef } from 'react';

import {
	HERO_TEST_ENABLED,
	getHeroVariant,
	syncHeroVariant,
	trackHeroCta,
	type HeroCta,
	type HeroVariant,
} from '@/utils/heroVariant';

/**
 * Reports hero exposure once per homepage view and tracks hero CTA clicks with
 * a delegated listener, so the CTAs stay plain `<a>` / `<Link>` elements.
 * Renders nothing.
 */
export default function HeroVariantSync() {
	const exposed = useRef(false);

	useEffect(() => {
		if (!HERO_TEST_ENABLED) return;

		if (!exposed.current) {
			exposed.current = true;
			syncHeroVariant(getHeroVariant());
		}

		const onClick = (event: MouseEvent) => {
			const target = event.target;
			if (!(target instanceof Element)) return;
			const link = target.closest<HTMLElement>('[data-hero-cta]');
			if (!link) return;
			const cta = link.dataset.heroCta as HeroCta;
			const variant = (link.closest<HTMLElement>('[data-hero-variant]')?.dataset
				.heroVariant ?? getHeroVariant()) as HeroVariant;
			trackHeroCta(cta, variant, link.getAttribute('href') ?? undefined);
		};

		document.addEventListener('click', onClick);
		return () => document.removeEventListener('click', onClick);
	}, []);

	return null;
}
