import { ArrowUpRight, Terminal } from 'lucide-react';
import { CopyButton } from '@/components/copy-button';

const commands = [
  {
    name: 'npm installation preview',
    label: 'npm · publication pending',
    command: 'npm install -D @labug/cli',
    note: 'The current workspace name is private. Public package identity and publication must be confirmed before using this registry command.',
  },
  {
    name: 'local installation',
    label: 'Install from source',
    command:
      'git clone https://github.com/jotel-dev/labug.git\ncd labug\npnpm install --frozen-lockfile --ignore-scripts\npnpm build',
    note: 'Use Node 24.15.0 and pnpm 12.16.1. Run from the cloned repository root.',
  },
  {
    name: 'project initialization',
    label: 'Initialize your project',
    command: 'node apps/cli/dist/bin.js init',
    note: 'Creates a secret-free configuration template. Current scan commands still require explicit target, repository, commit and owner flags.',
  },
  {
    name: 'scan command',
    label: 'Authorized scan reference',
    command:
      'node apps/cli/dist/bin.js scan --target <authorized-url> --repo <https-repository-url> --commit <40-hex-commit> --actor <owner-id> --confirm',
    note: 'Replace placeholders before use. Live submission remains pending verified restricted execution and shared backend admission; do not bypass the isolation gate.',
  },
  {
    name: 'evidence verification',
    label: 'Verify registered evidence',
    command: 'node apps/cli/dist/bin.js verify <testnet-transaction-hash>',
    note: 'Requires an actual testnet registration and backend verification adapter. For a supplied evidence bundle, use verify <proof-id> --proof. Integrity does not establish software correctness.',
  },
];

export function DeveloperInstallation() {
  return (
    <section
      id="developers"
      aria-labelledby="developer-install-title"
      className="mt-16 border-t pt-8"
    >
      <Terminal className="mb-4 size-5 text-primary" aria-hidden="true" />
      <h2
        id="developer-install-title"
        className="text-xl font-medium tracking-tight"
      >
        One workflow. Your preferred interface.
      </h2>
      <p className="mt-3 max-w-2xl text-sm leading-7 text-muted-foreground">
        Run Labug from your terminal and inspect authorized work in the
        dashboard. CLI and web use the same API. Persistent shared history and
        automatic dashboard links are awaiting the agreed backend integration.
      </p>
      <p className="mt-3 border-l-2 border-primary pl-3 text-sm leading-6">
        <strong>npm publication pending.</strong> Use the local installation
        below today. The registry command is a publication preview, not a
        verified release.
      </p>
      <div className="mt-6 divide-y border-y">
        {commands.map(({ name, label, command, note }) => (
          <div
            key={name}
            className="grid min-w-0 gap-3 py-5 md:grid-cols-[180px_minmax(0,1fr)]"
          >
            <h3 className="text-sm font-medium">{label}</h3>
            <div className="min-w-0">
              <div className="flex min-w-0 items-start gap-2">
                <pre
                  className="min-w-0 flex-1 overflow-auto whitespace-pre-wrap break-all py-2 font-mono text-xs leading-6"
                  aria-label={name}
                  tabIndex={0}
                >
                  <code>{command}</code>
                </pre>
                <CopyButton value={command} label={`Copy ${name}`} />
              </div>
              <p className="mt-1 max-w-3xl text-xs leading-6 text-muted-foreground">
                {note}
              </p>
            </div>
          </div>
        ))}
      </div>
      <a
        className="mt-4 inline-flex min-h-11 items-center gap-2 text-sm text-primary hover:underline"
        href="https://github.com/jotel-dev/labug/blob/main/docs/engine/CLI.md"
        target="_blank"
        rel="noreferrer"
      >
        Developer CLI documentation{' '}
        <ArrowUpRight className="size-4" aria-hidden="true" />
      </a>
      <p className="mt-1 max-w-3xl text-xs leading-6 text-muted-foreground">
        Keep LABUG_API_TOKEN in the trusted CLI process and use the same backend
        and owner identity as the web workspace. Tokens never belong in
        dashboard URLs.
      </p>
    </section>
  );
}
