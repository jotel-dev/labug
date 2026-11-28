'use client';
import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  FlaskConical,
  LoaderCircle,
  LockKeyhole,
  Wallet,
  XCircle,
} from 'lucide-react';
import {
  FixturePaymentAdapter,
  fixtureRecipient,
  validateForm,
  type Account,
  type PaymentResult,
} from '@/lib/payment';
const fieldClass =
  'mt-2 h-12 w-full rounded-md border border-input bg-white px-3 font-mono text-sm focus-visible:ring-2 focus-visible:ring-primary';
export function PaymentForm() {
  const [adapter] = useState(() => new FixturePaymentAdapter());
  const [account, setAccount] = useState<Account | null>(null);
  const [recipient, setRecipient] = useState(fixtureRecipient);
  const [amount, setAmount] = useState('25');
  const [authorized, setAuthorized] = useState(false);
  const [pending, setPending] = useState(0);
  const [submissions, setSubmissions] = useState(0);
  const [result, setResult] = useState<PaymentResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  useEffect(() => {
    let active = true;
    void adapter.loadAccount().then((value) => {
      if (active) setAccount(value);
    });
    return () => {
      active = false;
    };
  }, [adapter]);
  async function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!authorized || !account || inFlight.current) return;
    const validation = validateForm({ recipient, amount });
    setError(validation);
    if (validation) return;
    inFlight.current = true;
    setPending((n) => n + 1);
    setResult(null);
    setSubmissions((n) => n + 1);
    try {
      setResult(await adapter.submit({ recipient, amount }));
    } catch {
      setError(
        'The adapter did not return a result. No successful payment can be asserted.',
      );
    } finally {
      inFlight.current = false;
      setPending((n) => n - 1);
    }
  }
  const succeeded = result?.status === 'succeeded';
  return (
    <div className="grid gap-10 lg:grid-cols-[1.25fr_1fr]">
      <section aria-labelledby="payment-title" className="rounded-xl border">
        <div className="flex items-center justify-between border-b px-6 py-5">
          <h2 id="payment-title" className="text-sm font-semibold">
            New payment
          </h2>
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <LockKeyhole size={13} aria-hidden="true" />
            Local session
          </span>
        </div>
        <form onSubmit={send} noValidate className="space-y-6 p-6 sm:p-8">
          <div>
            <div className="mb-3 flex items-center gap-2 text-sm font-medium">
              <Wallet size={16} aria-hidden="true" />
              Sender account
            </div>
            <div className="rounded-lg border bg-muted px-4 py-4">
              <p className="break-all font-mono text-sm">
                {account?.id ?? 'Loading fixture account…'}
              </p>
              <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-xs text-muted-foreground">
                  Simulated balance
                </span>
                <span className="font-mono text-lg font-medium">
                  {account?.balanceXlm ?? '—'}{' '}
                  <span className="text-xs text-muted-foreground">XLM</span>
                </span>
              </div>
              <p className="mt-3 text-xs text-muted-foreground">
                Not a funded Stellar account. No on-chain balance is verified.
              </p>
            </div>
          </div>
          <div className="flex justify-center text-muted-foreground">
            <ArrowDown size={18} aria-hidden="true" />
          </div>
          <div>
            <label htmlFor="recipient" className="text-sm font-medium">
              Recipient address
            </label>
            <input
              className={fieldClass}
              id="recipient"
              name="recipient"
              autoComplete="off"
              spellCheck={false}
              value={recipient}
              onChange={(event) => setRecipient(event.target.value)}
              aria-describedby="recipient-help"
            />
            <p
              id="recipient-help"
              className="mt-2 break-all text-xs text-muted-foreground"
            >
              Local fixture identifier:{' '}
              <span className="font-mono">{fixtureRecipient}</span>. No real
              address is connected.
            </p>
          </div>
          <div>
            <label htmlFor="amount" className="text-sm font-medium">
              Amount{' '}
              <span className="font-normal text-muted-foreground">(XLM)</span>
            </label>
            <input
              className={fieldClass + ' text-xl'}
              id="amount"
              name="amount"
              inputMode="decimal"
              autoComplete="off"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              aria-describedby="amount-help form-error"
              aria-invalid={error !== null}
            />
            <p id="amount-help" className="mt-2 text-xs text-muted-foreground">
              Positive amounts, up to 7 decimal places. Disposable fixture
              values only.
            </p>
          </div>
          <label className="flex items-start gap-3 border-t pt-5 text-xs leading-5 text-muted-foreground">
            <input
              className="mt-0.5 size-4 shrink-0 accent-primary"
              type="checkbox"
              checked={authorized}
              onChange={(event) => setAuthorized(event.target.checked)}
            />
            I am authorized to test this local demonstration fixture. I
            understand that all results are simulated and no real funds are
            involved.
          </label>
          {error && (
            <p
              id="form-error"
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800"
            >
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={!authorized || !account || pending > 0}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-md bg-primary text-sm font-medium text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {pending > 0 ? (
              <>
                <LoaderCircle
                  size={17}
                  className="animate-spin"
                  aria-hidden="true"
                />
                Sending simulated payment…
              </>
            ) : (
              <>
                Send simulated payment
                <ArrowUpRight size={17} aria-hidden="true" />
              </>
            )}
          </button>
        </form>
      </section>
      <aside className="space-y-8">
        <section aria-labelledby="result-title">
          <div className="flex items-center justify-between border-b pb-4">
            <h2 id="result-title" className="text-sm font-semibold">
              Payment result
            </h2>
            <span
              className="font-mono text-xs text-muted-foreground"
              data-testid="submission-count"
            >
              {submissions} submitted
            </span>
          </div>
          <div aria-live="polite" aria-atomic="true" className="py-7">
            {pending > 0 ? (
              <div role="status" className="flex items-start gap-3">
                <Clock3
                  size={20}
                  className="mt-1 text-blue-700"
                  aria-hidden="true"
                />
                <div>
                  <h3 className="font-medium">Pending</h3>
                  <p className="mt-2 text-sm text-muted-foreground">
                    {pending} simulated request{pending === 1 ? '' : 's'} in
                    progress.
                  </p>
                </div>
              </div>
            ) : result ? (
              <div role="status">
                <div className="flex items-center gap-2">
                  {succeeded ? (
                    <CheckCircle2
                      size={21}
                      className="text-emerald-700"
                      aria-hidden="true"
                    />
                  ) : (
                    <XCircle
                      size={21}
                      className="text-red-700"
                      aria-hidden="true"
                    />
                  )}
                  <h3 className="font-medium" data-testid="payment-status">
                    {succeeded
                      ? 'Simulated payment successful'
                      : 'Simulated payment failed'}
                  </h3>
                </div>
                <p className="mt-3 text-sm leading-6 text-muted-foreground">
                  {result.message}
                </p>
                <dl className="mt-6 space-y-4 border-t pt-5 text-xs">
                  <div>
                    <dt className="text-muted-foreground">Local request ID</dt>
                    <dd className="mt-1 font-mono" data-testid="request-id">
                      {result.requestId}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Transaction hash</dt>
                    <dd className="mt-1 font-mono">
                      {result.mode === 'testnet' && result.transactionHash
                        ? result.transactionHash
                        : 'Not available — no Stellar transaction submitted'}
                    </dd>
                  </div>
                </dl>
              </div>
            ) : (
              <div>
                <div className="mb-4 flex size-11 items-center justify-center rounded-full border">
                  <ArrowUpRight
                    size={19}
                    className="text-muted-foreground"
                    aria-hidden="true"
                  />
                </div>
                <h3 className="font-medium">Ready when you are.</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  Authorize the fixture and send a payment to see its outcome
                  here.
                </p>
              </div>
            )}
          </div>
        </section>
        <section className="border-t pt-6">
          <h2 className="flex items-center gap-2 text-sm font-medium">
            <FlaskConical size={16} aria-hidden="true" />A contained testing
            environment
          </h2>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            This is a demonstration target for authorized testing. The adapter
            runs entirely in your browser. It cannot sign, fund or broadcast a
            transaction.
          </p>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            Live testnet payments stay disabled until verified accounts and the
            Stellar integration are available.
          </p>
        </section>
      </aside>
    </div>
  );
}
