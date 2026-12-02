'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const ITEMS = [
  { href: '/', label: 'Overview' },
  { href: '/consents', label: 'Consents' },
  { href: '/audit', label: 'Audit' },
  { href: '/usage', label: 'Usage' },
  { href: '/events', label: 'Live events' },
];

export function Nav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Primary" className="nav">
      {ITEMS.map((item) => {
        const active = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={active ? 'nav-link active' : 'nav-link'}
            aria-current={active ? 'page' : undefined}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
