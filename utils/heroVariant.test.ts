import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
	BOOKING_URL,
	HERO_COOKIE,
	HERO_STORAGE_KEY,
	bookingUrl,
	getHeroVariant,
	heroVariantScript,
	syncHeroVariant,
	trackHeroCta,
} from './heroVariant';

function clearCookie() {
	document.cookie = `${HERO_COOKIE}=; Path=/; Max-Age=0`;
}

/** Runs the inline script the way the browser would, at a given URL. */
function runScript({ search = '', split = true } = {}) {
	window.history.replaceState(null, '', `/${search}`);
	new Function(heroVariantScript(split))();
	return document.documentElement.dataset.hero;
}

/** Mocks the first random byte the coin flip reads. */
function mockRandomByte(byte: number) {
	return vi
		.spyOn(crypto, 'getRandomValues')
		.mockImplementation(<T extends ArrayBufferView | null>(array: T): T => {
			(array as unknown as Uint8Array)[0] = byte;
			return array;
		});
}

// jsdom drops `Secure` cookies on http://localhost, so capture what the script
// writes instead of reading `document.cookie` back.
function captureCookieWrites() {
	const writes: string[] = [];
	const desc = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie')!;
	vi.spyOn(document, 'cookie', 'set').mockImplementation((value: string) => {
		writes.push(value);
		desc.set!.call(document, value.replace('; Secure', ''));
	});
	return writes;
}

beforeEach(() => {
	clearCookie();
	localStorage.clear();
	delete document.documentElement.dataset.hero;
});

afterEach(() => {
	vi.restoreAllMocks();
	window.history.replaceState(null, '', '/');
});

describe('heroVariantScript (pre-paint assignment)', () => {
	it('stays small enough to inline in <head>', () => {
		expect(heroVariantScript(true).length).toBeLessThan(500);
	});

	it.each([
		[0, 'a'],
		[127, 'a'],
		[128, 'b'],
		[255, 'b'],
	])('assigns a new visitor by RNG byte %i → %s (50/50 split)', (byte, v) => {
		mockRandomByte(byte);
		expect(runScript()).toBe(v);
	});

	it('persists the assignment in a 180-day cookie and the storage mirror', () => {
		const writes = captureCookieWrites();
		mockRandomByte(200);
		expect(runScript()).toBe('b');
		expect(writes).toEqual([
			'hero_variant=b; Path=/; Max-Age=15552000; SameSite=Lax; Secure',
		]);
		expect(localStorage.getItem(HERO_STORAGE_KEY)).toBe('b');
	});

	it('keeps a returning visitor on their cookie variant', () => {
		captureCookieWrites();
		const rng = mockRandomByte(0);
		document.cookie = `${HERO_COOKIE}=b; Path=/`;
		expect(runScript()).toBe('b');
		expect(rng).not.toHaveBeenCalled();
	});

	it('falls back to the localStorage mirror when the cookie is gone', () => {
		captureCookieWrites();
		mockRandomByte(0);
		localStorage.setItem(HERO_STORAGE_KEY, 'b');
		expect(runScript()).toBe('b');
	});

	it('ignores unknown stored values', () => {
		captureCookieWrites();
		mockRandomByte(0);
		document.cookie = `${HERO_COOKIE}=z; Path=/`;
		localStorage.setItem(HERO_STORAGE_KEY, 'zz');
		expect(runScript()).toBe('a');
		expect(localStorage.getItem(HERO_STORAGE_KEY)).toBe('a');
	});

	it.each(['a', 'b'])('?hero=%s forces and persists the variant', (v) => {
		const writes = captureCookieWrites();
		document.cookie = `${HERO_COOKIE}=${v === 'a' ? 'b' : 'a'}; Path=/`;
		expect(runScript({ search: `?utm_source=x&hero=${v}` })).toBe(v);
		expect(writes.at(-1)).toContain(`hero_variant=${v};`);
		expect(localStorage.getItem(HERO_STORAGE_KEY)).toBe(v);
	});

	it('falls back to A without persisting when storage is blocked', () => {
		const writes = captureCookieWrites();
		mockRandomByte(255);
		vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
			throw new DOMException('blocked', 'SecurityError');
		});
		expect(runScript()).toBe('a');
		expect(writes).toEqual([]);
	});

	describe('with the split off (baseline phase)', () => {
		it('shows A to new visitors without assigning or persisting', () => {
			const writes = captureCookieWrites();
			const rng = mockRandomByte(255);
			expect(runScript({ split: false })).toBe('a');
			expect(rng).not.toHaveBeenCalled();
			expect(writes).toEqual([]);
			expect(localStorage.getItem(HERO_STORAGE_KEY)).toBeNull();
		});

		it('still honors the ?hero=b QA override', () => {
			captureCookieWrites();
			expect(runScript({ search: '?hero=b', split: false })).toBe('b');
		});
	});
});

describe('bookingUrl', () => {
	it('keeps gv=true and adds the variant as utm_content', () => {
		expect(bookingUrl('a')).toBe(`${BOOKING_URL}&utm_content=hero_a`);
		const url = new URL(bookingUrl('b'));
		expect(url.searchParams.get('gv')).toBe('true');
		expect(url.searchParams.get('utm_content')).toBe('hero_b');
	});
});

describe('getHeroVariant', () => {
	it('defaults to A and reads the root attribute', () => {
		expect(getHeroVariant()).toBe('a');
		document.documentElement.dataset.hero = 'b';
		expect(getHeroVariant()).toBe('b');
		document.documentElement.dataset.hero = 'x';
		expect(getHeroVariant()).toBe('a');
	});
});

describe('analytics sync', () => {
	beforeEach(() => {
		// @ts-expect-error -- simulating GTM not loaded yet / blocked
		delete window.dataLayer;
		delete window.clarity;
	});

	it('does not throw with dataLayer and clarity undefined, and queues both', () => {
		expect(() => syncHeroVariant('b')).not.toThrow();
		expect(window.dataLayer).toEqual([
			{ event: 'hero_variant_exposed', hero_variant: 'b' },
		]);
		// Clarity's queue stub replays this once GTM loads Clarity.
		expect(window.clarity?.q).toEqual([['set', 'hero_variant', 'b']]);
	});

	it('uses an already-loaded Clarity', () => {
		const clarity = vi.fn();
		window.clarity = clarity;
		window.dataLayer = [{ event: 'pageview' }];
		trackHeroCta('book', 'a', 'https://example.com/');
		expect(clarity).toHaveBeenCalledWith('event', 'hero_cta_click_book');
		expect(window.dataLayer.at(-1)).toEqual({
			event: 'hero_cta_click',
			hero_variant: 'a',
			cta: 'book',
			link_url: 'https://example.com/',
		});
	});

	it('swallows errors thrown by a broken analytics global', () => {
		window.clarity = () => {
			throw new Error('clarity exploded');
		};
		expect(() => trackHeroCta('work', 'b')).not.toThrow();
		expect(window.dataLayer).toHaveLength(1);
	});
});
