import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { GitCommitSchema } from '@labug/shared/v1';
import { EngineError } from './ids.js';
import type { GitHistoryProvider } from './bisect.js';
import type { PatchApplyAdapter } from './patcher.js';
import type { WorkspaceSnapshotSwitcher } from './sabotage.js';
import { redactSecrets, resolveSafeWorkspacePath } from './security.js';

const execFileAsync = promisify(execFile);

const GIT_SAFETY_ARGS = [
  '-c',
  'core.hooksPath=/dev/null',
  '-c',
  'protocol.ext.allow=never',
  '-c',
  'core.fsmonitor=false',
  '-c',
  'core.autocrlf=false',
];

async function runGit(
  cwd: string,
  args: readonly string[],
  timeoutMs = 30_000,
): Promise<string> {
  try {
    const { stdout } = await execFileAsync(
      'git',
      [...GIT_SAFETY_ARGS, ...args],
      {
        cwd,
        timeout: timeoutMs,
        windowsHide: true,
        maxBuffer: 1024 * 1024,
      },
    );
    return stdout.trim();
  } catch (caught: unknown) {
    const msg = caught instanceof Error ? caught.message : 'Git command failed';
    throw new EngineError('EXECUTION_FAILED', redactSecrets(msg));
  }
}

/**
 * Isolated Git checkout manager implementing PatchApplyAdapter,
 * WorkspaceSnapshotSwitcher, and GitHistoryProvider without mutating
 * the source repository checkout.
 */
export class LocalGitWorkspaceAdapter
  implements PatchApplyAdapter, WorkspaceSnapshotSwitcher, GitHistoryProvider
{
  async createDisposableClone(
    sourceRepoDir: string,
    baseCommit: string,
  ): Promise<string> {
    const commit = GitCommitSchema.parse(baseCommit);
    const sourceResolved = resolve(sourceRepoDir);
    if (!existsSync(sourceResolved)) {
      throw new EngineError(
        'NOT_FOUND',
        'Source repository directory does not exist',
      );
    }
    const cloneDir = mkdtempSync(join(tmpdir(), 'labug-disposable-repo-'));
    try {
      await runGit(tmpdir(), [
        'clone',
        '--no-hardlinks',
        sourceResolved,
        cloneDir,
      ]);
      await runGit(cloneDir, ['checkout', '--force', commit]);
      await runGit(cloneDir, ['clean', '-fd']);
      return cloneDir;
    } catch (err) {
      rmSync(cloneDir, { recursive: true, force: true });
      throw err;
    }
  }

  destroyDisposableClone(workspaceDir: string): void {
    rmSync(workspaceDir, { recursive: true, force: true });
  }

  async checkoutRevision(workspaceDir: string, commit: string): Promise<void> {
    const valid = GitCommitSchema.parse(commit);
    await runGit(workspaceDir, ['checkout', '--force', valid]);
    await runGit(workspaceDir, ['clean', '-fd']);
  }

  async applyPatchInWorkspace(
    workspaceDir: string,
    unifiedDiff: string,
    changedPaths: readonly string[],
  ): Promise<{ readonly patchCommit: string }> {
    for (const relPath of changedPaths) {
      resolveSafeWorkspacePath(workspaceDir, relPath);
    }
    const patchTmpDir = mkdtempSync(join(tmpdir(), 'labug-patch-file-'));
    const patchFile = join(patchTmpDir, 'candidate.patch');
    try {
      writeFileSync(patchFile, unifiedDiff, 'utf8');
      await runGit(workspaceDir, ['apply', '--check', patchFile]);
      await runGit(workspaceDir, ['apply', patchFile]);
      await runGit(workspaceDir, ['add', '--', ...changedPaths]);
      await runGit(workspaceDir, [
        '-c',
        'user.name=Labug Engine',
        '-c',
        'user.email=engine@labug.local',
        'commit',
        '--no-gpg-sign',
        '--no-verify',
        '-m',
        'labug: candidate isolated patch',
      ]);
      const sha = await runGit(workspaceDir, ['rev-parse', 'HEAD']);
      return { patchCommit: GitCommitSchema.parse(sha) };
    } finally {
      rmSync(patchTmpDir, { recursive: true, force: true });
    }
  }

  async listLinearCommits(
    workspaceDir: string,
    goodCommit: string,
    badCommit: string,
  ): Promise<readonly string[]> {
    const good = GitCommitSchema.parse(goodCommit);
    const bad = GitCommitSchema.parse(badCommit);
    const raw = await runGit(workspaceDir, [
      'rev-list',
      '--reverse',
      '--first-parent',
      `${good}..${bad}`,
    ]);
    const tail = raw
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
      .map((line) => GitCommitSchema.parse(line));
    return [good, ...tail];
  }
}
