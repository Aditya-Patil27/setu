import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Nav } from '@/components/Nav';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Setu Dashboard', template: '%s · Setu' },
  description: 'Project overview, consent, audit and usage for a Setu project.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <div className="shell">
          <aside className="sidebar">
            <div className="brand">
              <span className="brand-mark" aria-hidden="true">
                S
              </span>
              <span>
                Setu
                <small>Project dashboard</small>
              </span>
            </div>
            <Nav />
            <p className="sidebar-foot small">DPDP-compliant backend platform</p>
          </aside>
          <main className="content">{children}</main>
        </div>
      </body>
    </html>
  );
}
