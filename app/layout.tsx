// Root layout for Next.js application.
// Handles global providers, error boundaries, and site-wide structure.
// This is the entry point for all pages and wraps the app with Analytics, Header, Footer, etc.

// app/layout.tsx

import type { Metadata } from 'next';
import AnalyticsWrapper from './components/global/AnalyticsWrapper';
import BackgroundAnimation from './components/global/BackgroundAnimation';
import ErrorBoundary from '@/app/components/global/ErrorBoundary';
import Header from './components/global/Header';
import Footer from './components/global/Footer';
import HeroVariantScript from './components/home/HeroVariantScript';

import { Outfit } from 'next/font/google';
import './globals.css';

const outfit = Outfit({ subsets: ['latin'] });

export const metadata: Metadata = {
	robots: 'index,follow',
};

export default function RootLayout({
	children,
}: Readonly<{
	children: React.ReactNode;
}>) {
	return (
		// The hero A/B script sets `data-hero` on <html> before hydration.
		<html lang='en' suppressHydrationWarning>
			<head>
				<HeroVariantScript />
			</head>
			<body className={outfit.className}>
				<BackgroundAnimation />
				<ErrorBoundary>
					<AnalyticsWrapper>
						<div className='site'>
							<Header />

							{children}

							<Footer />
						</div>
					</AnalyticsWrapper>
				</ErrorBoundary>
			</body>
		</html>
	);
}
