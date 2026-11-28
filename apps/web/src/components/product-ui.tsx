import type { ReactNode } from 'react';
import { CircleDashed, FlaskConical, Info } from 'lucide-react';
import { Status, type tones } from '@/components/status';
import type { ScanStatus, BugReport } from '@labug/shared/v1';
export function PageHeading({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-5">
      <div className="min-w-0">
        <p className="eyebrow break-words">{eyebrow}</p>
        <h1 className="mt-2 break-words text-3xl font-semibold tracking-[-0.04em] sm:text-[2rem]">
          {title}
        </h1>
        {description && (
          <p className="mt-3 max-w-2xl break-words text-sm leading-6 text-muted-foreground [overflow-wrap:anywhere]">
            {description}
          </p>
        )}
      </div>
      {actions}
    </div>
  );
}
export function FixtureNotice() {
  return (
    <aside className="fixture-notice" aria-label="Simulated experience">
      <FlaskConical className="size-4 shrink-0" aria-hidden="true" />
      <p>
        <strong>Simulated walkthrough.</strong> Generic fixture data only. No
        browser exploration, tests, source changes or Stellar transactions are
        executed.
      </p>
    </aside>
  );
}
export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="py-12 text-center">
      <CircleDashed
        className="mx-auto mb-4 size-7 text-muted-foreground"
        aria-hidden="true"
      />
      <h2 className="text-lg font-medium tracking-tight">{title}</h2>
      <div className="mx-auto mt-2 max-w-lg text-sm leading-6 text-muted-foreground">
        {children}
      </div>
      {action && (
        <div className="mt-5 flex flex-wrap justify-center gap-3">{action}</div>
      )}
    </div>
  );
}
export function Notice({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-3 border-l-2 border-primary bg-accent/50 p-4 text-sm leading-6">
      <Info className="mt-1 size-4 shrink-0 text-primary" aria-hidden="true" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
export function JobStatus({ status }: { status: ScanStatus }) {
  const palette: Record<ScanStatus, keyof typeof tones> = {
    queued: 'neutral',
    running: 'info',
    completed: 'success',
    failed: 'danger',
    cancelled: 'neutral',
  };
  return (
    <Status tone={palette[status]}>
      {status[0]?.toUpperCase()}
      {status.slice(1)}
    </Status>
  );
}
export function Severity({ value }: { value: BugReport['severity'] }) {
  return (
    <Status
      tone={
        value === 'critical' || value === 'high'
          ? 'danger'
          : value === 'medium'
            ? 'warning'
            : 'info'
      }
    >
      {value[0]?.toUpperCase()}
      {value.slice(1)}
    </Status>
  );
}
