import Link from 'next/link';

import {
	BOOKING_URL,
	HERO_TEST_ENABLED,
	bookingUrl,
	type HeroVariant,
} from '@/utils/heroVariant';

interface HeroCopy {
	/** Bold first line of the headline. */
	lead: string;
	/** Rest of the headline, after a line break. */
	rest: string;
	subcopy: string;
}

export const HERO_COPY: Record<HeroVariant, HeroCopy> = {
	a: {
		lead: 'Hey there! I’m Andrew Magill.',
		rest: "I'm a Software Developer with deep experience converting ambitious goals into scalable solutions.",
		subcopy:
			'15+ years of hands-on implementation experience delivering exceptional outcomes across Ecommerce, Pharmaceutical Marketing, and B2B healthcare.',
	},
	b: {
		lead: 'Turning complex requirements into production systems—fast.',
		rest: 'I’m Andrew Magill, a Solutions & Forward-Deployed Engineer.',
		subcopy:
			'15+ years shipping compliant platforms, third-party integrations, and automated workflows across B2B healthcare, pharma, and ecommerce.',
	},
};

function HeroVariantBlock({
	variant,
	bookingHref,
}: {
	variant: HeroVariant;
	bookingHref: string;
}) {
	const { lead, rest, subcopy } = HERO_COPY[variant];
	const headline = (
		<>
			<strong>{lead}</strong>
			<br />
			{rest}
		</>
	);

	// No display utilities on this wrapper: visibility comes from the
	// `[data-hero-variant]` rules in app/globals.css.
	return (
		<div data-hero-variant={variant}>
			{/*
			 * Both blocks are in the static HTML, so only the control gets a real
			 * <h1>: crawlers read the DOM and must see exactly one. B's headline is
			 * an ARIA level-1 heading styled to match (the Hero's h1 size is
			 * inherited from the wrapper), so it's still the page heading for
			 * assistive tech when B is shown and A is display:none.
			 */}
			{variant === 'a' ? (
				<h1>{headline}</h1>
			) : (
				<p role='heading' aria-level={1} className='mb-4 font-bold'>
					{headline}
				</p>
			)}{' '}
			<p className='mt-6 mb-0 inline'>{subcopy}</p>
			<div className='mt-6 flex flex-wrap gap-3'>
				<a
					href={bookingHref}
					target='_blank'
					rel='noopener noreferrer'
					className='btn'
					data-hero-cta='book'
				>
					Book some time
				</a>
				<Link href='/projects' className='btn btn-outline' data-hero-cta='work'>
					See my work
				</Link>
			</div>
		</div>
	);
}

/**
 * Homepage intro copy. While the A/B test is on, both variants are rendered
 * and the pre-paint script plus CSS show only the assigned one; A is the
 * default without JS.
 */
export default function HeroIntro() {
	return (
		<div className='basis-[67%] text-[clamp(1.5rem,2.5vw,2rem)]'>
			{HERO_TEST_ENABLED ? (
				<>
					<HeroVariantBlock variant='a' bookingHref={bookingUrl('a')} />
					<HeroVariantBlock variant='b' bookingHref={bookingUrl('b')} />
				</>
			) : (
				<HeroVariantBlock variant='a' bookingHref={BOOKING_URL} />
			)}
		</div>
	);
}
