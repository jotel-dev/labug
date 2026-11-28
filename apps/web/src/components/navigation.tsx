'use client';
import { useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowUpRight, Menu, X } from 'lucide-react';
import { Wordmark } from '@/components/brand';
import { sourceHref, type SourceMode } from '@/lib/product-services';
import { Button } from '@/components/ui/button';
const links = [
  { href: '/dashboard', label: 'Workspace' },
  { href: '/verify', label: 'Verify evidence' },
  { href: '/foundation', label: 'Design system' },
];
export function Navigation({ source = 'api' }: { source?: SourceMode }) {
  const [open, setOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const pathname = usePathname();
  const paymentLabHref =
    process.env['NEXT_PUBLIC_DEMO_URL'] ??
    (source === 'fixture'
      ? '/dashboard?mode=fixture'
      : 'http://127.0.0.1:3001');
  const paymentLabExternal = paymentLabHref.startsWith('http');
  return (
    <header
      className="border-b bg-white"
      onKeyDown={(event) => {
        if (open && event.key === 'Escape') {
          setOpen(false);
          menuButton.current?.focus();
        }
      }}
    >
      <div className="mx-auto flex h-20 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:gap-8 lg:px-10">
        <Link
          href="/"
          aria-label="Labug home"
          className="flex min-h-11 items-center gap-2.5 text-xl font-semibold tracking-tight"
        >
          <Wordmark />
          <span className="ml-2 rounded border px-1.5 py-0.5 font-mono text-[10px] font-normal tracking-wide text-muted-foreground">
            TESTNET
          </span>
        </Link>
        <nav
          aria-label="Main navigation"
          className="hidden items-center gap-4 text-sm md:flex lg:gap-8"
        >
          {links.map((link) => (
            <Link
              key={link.href}
              href={sourceHref(link.href, source)}
              aria-current={pathname === link.href ? 'page' : undefined}
              className={`inline-flex min-h-11 items-center ${
                pathname === link.href
                  ? 'font-medium text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {link.label}
            </Link>
          ))}
        </nav>
        {paymentLabExternal ? (
          <a
            href={paymentLabHref}
            target="_blank"
            rel="noreferrer"
            className="ml-auto hidden min-h-11 items-center gap-1 text-sm text-muted-foreground hover:text-primary lg:flex"
          >
            Open payment lab
            <ArrowUpRight size={15} aria-hidden="true" />
          </a>
        ) : (
          <Link
            href={paymentLabHref}
            className="ml-auto hidden min-h-11 items-center gap-1 text-sm text-muted-foreground hover:text-primary lg:flex"
          >
            Open payment lab
            <ArrowUpRight size={15} aria-hidden="true" />
          </Link>
        )}
        <Button
          ref={menuButton}
          variant="ghost"
          size="icon"
          className="md:hidden"
          aria-label={open ? 'Close navigation' : 'Open navigation'}
          aria-expanded={open}
          aria-controls="mobile-navigation"
          onClick={() => setOpen(!open)}
        >
          {open ? <X /> : <Menu />}
        </Button>
      </div>
      {open && (
        <nav
          id="mobile-navigation"
          aria-label="Mobile navigation"
          className="space-y-1 border-t px-6 py-4 md:hidden"
        >
          {links.map((link) => (
            <Link
              onClick={() => setOpen(false)}
              key={link.href}
              href={sourceHref(link.href, source)}
              aria-current={pathname === link.href ? 'page' : undefined}
              className="block rounded-md px-3 py-3 text-sm hover:bg-muted"
            >
              {link.label}
            </Link>
          ))}
          {paymentLabExternal ? (
            <a
              className="block rounded-md px-3 py-3 text-sm"
              href={paymentLabHref}
              target="_blank"
              rel="noreferrer"
            >
              Open payment lab
            </a>
          ) : (
            <Link
              onClick={() => setOpen(false)}
              className="block rounded-md px-3 py-3 text-sm hover:bg-muted"
              href={paymentLabHref}
            >
              Open payment lab
            </Link>
          )}
        </nav>
      )}
    </header>
  );
}
