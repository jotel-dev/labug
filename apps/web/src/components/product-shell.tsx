import Link from 'next/link';
import {
  ArrowUpRight,
  FileCheck2,
  LayoutDashboard,
  Plus,
  Terminal,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { Navigation } from '@/components/navigation';
import { FixtureNotice } from '@/components/product-ui';
import { sourceHref, type SourceMode } from '@/lib/product-services';
export function ProductShell({
  source,
  children,
}: {
  source: SourceMode;
  children: ReactNode;
}) {
  return (
    <>
      <Navigation source={source} />
      <div className="mx-auto grid max-w-[1600px] lg:grid-cols-[196px_minmax(0,1fr)]">
        <aside className="border-b bg-muted/40 px-4 py-3 lg:min-h-[calc(100vh-80px)] lg:border-b-0 lg:border-r lg:px-5 lg:py-8">
          <nav
            aria-label="Product navigation"
            className="flex flex-wrap gap-1 lg:flex-col"
          >
            <Link
              className="flex min-h-11 items-center gap-2 rounded-md px-3 text-sm hover:bg-accent"
              href={sourceHref('/dashboard', source)}
            >
              <LayoutDashboard className="size-4" aria-hidden="true" />
              Overview
            </Link>
            <Link
              className="flex min-h-11 items-center gap-2 rounded-md px-3 text-sm hover:bg-accent"
              href={sourceHref('/scans/new', source)}
            >
              <Plus className="size-4" aria-hidden="true" />
              New scan
            </Link>
            <Link
              className="flex min-h-11 items-center gap-2 rounded-md px-3 text-sm hover:bg-accent"
              href={sourceHref('/verify', source)}
            >
              <FileCheck2 className="size-4" aria-hidden="true" />
              Verify evidence
            </Link>
            {source === 'api' && (
              <a
                className="flex min-h-11 items-center gap-2 rounded-md px-3 text-sm hover:bg-accent"
                href="/connect"
              >
                Connect local backend
              </a>
            )}
            <a
              className="flex min-h-11 items-center gap-2 rounded-md px-3 text-sm text-muted-foreground hover:bg-accent"
              href="https://github.com/jotel-dev/labug"
              target="_blank"
              rel="noreferrer"
            >
              <Terminal className="size-4" aria-hidden="true" />
              Source
              <ArrowUpRight className="ml-auto size-3" aria-hidden="true" />
            </a>
          </nav>
          <p className="mt-6 hidden border-t pt-4 text-xs leading-5 text-muted-foreground lg:block">
            Independent testing.
            <br />
            Human-reviewed changes.
            <br />
            Stellar testnet only.
          </p>
        </aside>
        <main id="main" className="min-w-0 px-4 py-7 sm:px-8 lg:px-10 lg:py-9">
          {source === 'fixture' && (
            <div className="mb-7">
              <FixtureNotice />
              <Link
                href="/dashboard?mode=api"
                className="mt-2 inline-flex min-h-11 items-center text-xs text-muted-foreground underline underline-offset-4"
              >
                Exit simulation · use API mode
              </Link>
            </div>
          )}
          {children}
        </main>
      </div>
    </>
  );
}
