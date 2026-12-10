import type { Server } from 'node:http';
import { logger } from '../logging/logging.js';

// How long a stopping listener waits for in-flight requests and open streams
// before it drops their sockets.
export const DEFAULT_SHUTDOWN_GRACE_MS = 5_000;

// Hard limit on the whole shutdown, after which the process exits anyway. Kept
// below Docker's default 10 s stop timeout, so `docker stop` sees a clean exit
// instead of escalating to SIGKILL.
export const DEFAULT_SHUTDOWN_TIMEOUT_MS = 8_000;

export type Closable = { close: () => Promise<void> };

// Stop a listener: refuse new connections, close every open MCP session (which
// ends its SSE stream cleanly for the client), then wait for the remaining
// requests. Whatever is still open after graceMs is dropped.
export const closeListener = async (
  server: Server,
  sessions: Closable[],
  graceMs: number = DEFAULT_SHUTDOWN_GRACE_MS
): Promise<void> => {
  // Already stopped, or never bound: close() would only report that as an error.
  if (!server.listening) return;
  const closed = new Promise<void>((resolve) => server.close(() => resolve()));

  const results = await Promise.allSettled(sessions.map((session) => session.close()));
  for (const result of results) {
    if (result.status === 'rejected') {
      logger.warn(`Failed to close an MCP session: ${String(result.reason)}`);
    }
  }

  // Keep-alive sockets with no request in flight would otherwise hold close() open.
  server.closeIdleConnections();
  const timer = setTimeout(() => {
    logger.warn('Dropping connections still open after the shutdown grace period');
    server.closeAllConnections();
  }, graceMs);
  timer.unref();
  await closed;
  clearTimeout(timer);
};

type SignalTarget = Pick<NodeJS.Process, 'on' | 'off'>;

export type ShutdownSignalOptions = {
  signals?: NodeJS.Signals[];
  timeoutMs?: number;
  // Injectable for tests; default to the real process.
  target?: SignalTarget;
  exit?: (code: number) => void;
};

// Run `shutdown` on SIGTERM/SIGINT, then exit. In a container the server is PID 1,
// and the kernel drops signals PID 1 has no handler for, so without this
// `docker stop` waits out its timeout and kills the process.
//
// A second signal, or a shutdown that outlives timeoutMs, exits at once with 1.
// Returns a function that removes the handlers.
export const handleShutdownSignals = (
  shutdown: () => Promise<void>,
  {
    signals = ['SIGTERM', 'SIGINT'],
    timeoutMs = DEFAULT_SHUTDOWN_TIMEOUT_MS,
    target = process,
    exit = (code) => process.exit(code)
  }: ShutdownSignalOptions = {}
): (() => void) => {
  let shuttingDown = false;
  let exited = false;

  const exitOnce = (code: number) => {
    if (exited) return;
    exited = true;
    // The logger writes asynchronously; flush so the shutdown lines are not lost.
    logger.flush(() => exit(code));
  };

  const onSignal = (signal: NodeJS.Signals) => {
    if (shuttingDown) {
      logger.warn(`Received ${signal} again, exiting immediately`);
      exitOnce(1);
      return;
    }
    shuttingDown = true;
    logger.info(`Received ${signal}, shutting down`);

    const timer = setTimeout(() => {
      logger.error(`Shutdown did not finish within ${timeoutMs} ms, exiting`);
      exitOnce(1);
    }, timeoutMs);
    timer.unref();

    shutdown().then(
      () => {
        clearTimeout(timer);
        logger.info('Shutdown complete');
        exitOnce(0);
      },
      (err) => {
        clearTimeout(timer);
        logger.error(`Shutdown failed: ${err instanceof Error ? err.message : String(err)}`);
        exitOnce(1);
      }
    );
  };

  for (const signal of signals) target.on(signal, onSignal);
  return () => {
    for (const signal of signals) target.off(signal, onSignal);
  };
};
