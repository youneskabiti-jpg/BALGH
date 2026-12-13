import { startOwnerRelease } from './owner-release-server.mjs';

try {
  const app = await startOwnerRelease();
  for (const signal of ['SIGINT','SIGTERM']) process.once(signal, () => void app.close());
} catch {
  console.error('BALGH owner-only startup refused: check production service, TLS and dedicated credentials.');
  process.exitCode = 1;
}
