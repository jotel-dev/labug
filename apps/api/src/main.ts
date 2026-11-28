import {
  ArtifactStore,
  AutonomousBugExplorer,
  createConfiguredAiProvider,
  DisabledExecutionSandbox,
  DockerExecutionSandbox,
  loadServerDotEnv,
  PlaywrightBrowserRunner,
  resolveAiCredentials,
} from '@labug/core';
import { loadApiConfig } from './config.js';
import { buildApiServer } from './server.js';
import { LabugSqliteStore } from './store.js';

export async function startApiServer(): Promise<void> {
  loadServerDotEnv();
  const config = loadApiConfig();
  const store = new LabugSqliteStore(config.databasePath);
  const artifacts = new ArtifactStore(config.engine.artifactRootDir);
  const browser = new PlaywrightBrowserRunner();
  const ai = createConfiguredAiProvider(config.engine, resolveAiCredentials());
  const sandbox =
    config.engine.sandboxMode === 'docker'
      ? new DockerExecutionSandbox(config.engine.dockerImage)
      : new DisabledExecutionSandbox();
  const explorer = new AutonomousBugExplorer(
    ai,
    browser,
    config.engine.maxActionsPerScan,
  );

  const server = await buildApiServer({
    config,
    store,
    artifacts,
    ai,
    browser,
    sandbox,
    explorer,
  });

  const shutdown = async () => {
    await server.close();
    process.exit(0);
  };
  process.once('SIGINT', () => void shutdown());
  process.once('SIGTERM', () => void shutdown());

  const browserReady = await browser.isAvailable();
  const sandboxReady = await sandbox.isAvailable();

  await server.listen({ host: config.host, port: config.port });
  console.log(
    JSON.stringify({
      service: 'labug-api',
      url: `http://${config.host}:${String(config.port)}`,
      aiProvider: ai.id,
      aiModel: ai.model,
      aiAvailable: ai.isAvailable(),
      browserAvailable: browserReady,
      sandboxKind: sandbox.kind,
      sandboxAvailable: sandboxReady,
      stellarAvailable: false,
      localDemoAllowed: config.engine.allowLocalDemoOrigin,
    }),
  );
}

if (
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'))
) {
  void startApiServer();
}
