import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Barlow, Barlow_Semi_Condensed, IBM_Plex_Mono } from 'next/font/google';
import { Nav } from '@/components/Nav';
import { ArchMark } from '@/components/ui';
import './globals.css';

// Self-hosted at build time by next/font: no request to Google from the browser.
const sans = Barlow({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-sans',
  display: 'swap',
});
const narrow = Barlow_Semi_Condensed({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-narrow',
  display: 'swap',
});
const mono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: { default: 'Setu Dashboard', template: '%s · Setu' },
  description: 'Project overview, consent, audit and usage for a Setu project.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${narrow.variable} ${mono.variable}`}>
      <body>
        <div className="shell">
          <aside className="rail">
            <div className="brand">
              <ArchMark />
              <span className="brand-name">
                Setu
                <small>Project console</small>
              </span>
            </div>
            <Nav />
            <p className="rail-foot">
              Consent enforced in PostgreSQL: row-level security and masking views.
            </p>
          </aside>
          <main className="content">{children}</main>
        </div>
      </body>
    </html>
  );
}
