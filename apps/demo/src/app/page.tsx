import Link from 'next/link';
import { ArrowUpLeft, FlaskConical } from 'lucide-react';
import { PaymentForm } from '@/components/payment-form';
export default function Demo() {
  return (
    <>
      <div className="border-b border-amber-200 bg-amber-50 px-6 py-3 text-center text-xs leading-5 text-amber-950">
        <strong>TESTNET DEMONSTRATION FIXTURE</strong>
        <span className="mx-2">·</span>Simulated adapter. Disposable values. No
        real funds or live transactions.
      </div>
      <header className="mx-auto flex max-w-5xl items-center justify-between gap-5 px-6 py-7">
        <Link
          href="/"
          className="flex items-center gap-2 text-base font-semibold tracking-tight"
        >
          <FlaskConical size={21} className="text-primary" aria-hidden="true" />
          labug
          <span className="font-normal text-muted-foreground">
            / payment lab
          </span>
        </Link>
        <a
          href="http://127.0.0.1:3000"
          className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-primary"
        >
          <ArrowUpLeft size={14} aria-hidden="true" />
          Back to workspace
        </a>
      </header>
      <main id="main" className="mx-auto max-w-5xl px-6 pb-16 pt-8">
        <div className="mb-10">
          <p className="text-xs font-medium uppercase tracking-widest text-primary">
            Stellar payment experience
          </p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
            A small payment. A clear outcome.
          </h1>
          <p className="mt-4 max-w-xl text-sm leading-6 text-muted-foreground">
            An isolated payment interface for exploring user journeys,
            validating forms and checking outcomes. Nothing here moves real
            money.
          </p>
        </div>
        <PaymentForm />
        <footer className="mt-12 border-t pt-5 text-xs leading-5 text-muted-foreground">
          Local demonstration only · Live Stellar testnet integration awaits
          verified helpers from Member 2.
        </footer>
      </main>
    </>
  );
}
