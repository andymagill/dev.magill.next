import { HERO_TEST_ENABLED, heroVariantScript } from '@/utils/heroVariant';

/**
 * Blocking inline script for the root layout `<head>`. Sets
 * `<html data-hero>` before first paint so only the assigned hero variant is
 * ever painted, including on later client-side navigation to `/`.
 */
export default function HeroVariantScript() {
	if (!HERO_TEST_ENABLED) return null;

	return (
		<script
			id='hero-variant'
			dangerouslySetInnerHTML={{ __html: heroVariantScript() }}
		/>
	);
}
