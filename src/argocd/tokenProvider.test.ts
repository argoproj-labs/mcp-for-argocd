import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { CommandTokenProvider, StaticTokenProvider, type TokenProvider } from './tokenProvider.js';
import { logger } from '../logging/logging.js';

// The command providers under test run real child processes. We use the current
// node binary with `-e` so the tests are hermetic and portable: no shell, no
// external tooling, and the "token" is whatever the inline script prints.
const nodeCmd = (script: string): string[] => [process.execPath, '-e', script];

// Counts how many times a command actually ran by having each run append a
// byte to a scratch file. The file lives in a throwaway temp dir. Each run
// prints a distinct token (`tok-1`, `tok-2`, …) so tests can tell them apart.
const withRunCounter = (): { command: string[]; runs: () => number; cleanup: () => void } => {
  const dir = mkdtempSync(join(tmpdir(), 'token-provider-test-'));
  const file = join(dir, 'runs');
  const path = JSON.stringify(file);
  const command = nodeCmd(
    `const fs = require('fs'); fs.appendFileSync(${path}, 'x'); process.stdout.write('tok-' + fs.readFileSync(${path}, 'utf8').length)`
  );
  return {
    command,
    runs: () => {
      try {
        return readFileSync(file, 'utf8').length;
      } catch {
        return 0;
      }
    },
    cleanup: () => rmSync(dir, { recursive: true, force: true })
  };
};

// --- StaticTokenProvider -------------------------------------------------

test('StaticTokenProvider returns the configured token', async () => {
  const provider = new StaticTokenProvider('static-token');
  assert.equal(await provider.getToken(), 'static-token');
});

test('StaticTokenProvider cannot be refreshed: invalidate reports false', () => {
  const provider: TokenProvider = new StaticTokenProvider('static-token');
  assert.equal(provider.invalidate('static-token'), false);
});

// --- CommandTokenProvider: happy path ------------------------------------

test('CommandTokenProvider returns the trimmed stdout of the command', async () => {
  const provider = new CommandTokenProvider({
    command: nodeCmd(`process.stdout.write('  cmd-token\\n')`)
  });
  assert.equal(await provider.getToken(), 'cmd-token');
});

test('CommandTokenProvider caches the token within the TTL', async () => {
  const counter = withRunCounter();
  try {
    const provider = new CommandTokenProvider({ command: counter.command, ttlSeconds: 60 });
    const first = await provider.getToken();
    const second = await provider.getToken();
    assert.equal(second, first);
    assert.equal(counter.runs(), 1);
  } finally {
    counter.cleanup();
  }
});

test('CommandTokenProvider re-runs the command once the TTL has elapsed', async () => {
  const counter = withRunCounter();
  try {
    let now = 1_000_000;
    const provider = new CommandTokenProvider(
      { command: counter.command, ttlSeconds: 30 },
      { now: () => now }
    );
    await provider.getToken();
    now += 29_000;
    await provider.getToken();
    assert.equal(counter.runs(), 1, 'still cached just before the TTL');
    now += 2_000;
    await provider.getToken();
    assert.equal(counter.runs(), 2, 'refreshed after the TTL');
  } finally {
    counter.cleanup();
  }
});

test('CommandTokenProvider coalesces concurrent cache misses into one execution', async () => {
  const counter = withRunCounter();
  try {
    const provider = new CommandTokenProvider({ command: counter.command });
    const tokens = await Promise.all([
      provider.getToken(),
      provider.getToken(),
      provider.getToken()
    ]);
    assert.equal(new Set(tokens).size, 1);
    assert.equal(counter.runs(), 1);
  } finally {
    counter.cleanup();
  }
});

test('CommandTokenProvider.invalidate drops the rejected token and reports true', async () => {
  const counter = withRunCounter();
  try {
    const provider = new CommandTokenProvider({ command: counter.command, ttlSeconds: 60 });
    const rejected = await provider.getToken();
    assert.equal(provider.invalidate(rejected), true);
    assert.notEqual(await provider.getToken(), rejected);
    assert.equal(counter.runs(), 2);
  } finally {
    counter.cleanup();
  }
});

test('CommandTokenProvider.invalidate keeps a token newer than the rejected one', async () => {
  // Two requests were sent with the same token and both get a 401. The first
  // 401 refreshes the token; the second arrives afterwards and must reuse that
  // refreshed token instead of discarding it and running the command again.
  const counter = withRunCounter();
  try {
    const provider = new CommandTokenProvider({ command: counter.command, ttlSeconds: 60 });
    const stale = await provider.getToken();

    assert.equal(provider.invalidate(stale), true);
    const fresh = await provider.getToken();
    assert.notEqual(fresh, stale);

    assert.equal(provider.invalidate(stale), true, 'still worth retrying: a newer token exists');
    assert.equal(await provider.getToken(), fresh);
    assert.equal(counter.runs(), 2);
  } finally {
    counter.cleanup();
  }
});

test('CommandTokenProvider.invalidate during a refresh joins it instead of starting another', async () => {
  const counter = withRunCounter();
  try {
    const provider = new CommandTokenProvider({ command: counter.command, ttlSeconds: 60 });
    const stale = await provider.getToken();

    provider.invalidate(stale);
    const first = provider.getToken();
    provider.invalidate(stale);
    const second = provider.getToken();

    assert.equal(await first, await second);
    assert.equal(counter.runs(), 2);
  } finally {
    counter.cleanup();
  }
});

test('CommandTokenProvider runs the command without a shell', async () => {
  // If a shell were involved, `$HOME` would be expanded. Passed via execFile it
  // reaches the script verbatim.
  const provider = new CommandTokenProvider({
    command: [process.execPath, '-e', `process.stdout.write(process.argv[1])`, '$HOME']
  });
  assert.equal(await provider.getToken(), '$HOME');
});

// --- CommandTokenProvider: fail closed -----------------------------------

test('CommandTokenProvider rejects when the command prints nothing', async () => {
  const provider = new CommandTokenProvider({ command: nodeCmd('') });
  await assert.rejects(() => provider.getToken(), /produced no output/);
});

test('CommandTokenProvider rejects output that is not a single token, without echoing it', async () => {
  // A helper that prints a status line next to the token, a token with inner
  // whitespace, or bytes that cannot go in a header: none may be cached or
  // sent, and none may be quoted in the error (the token is in there).
  const outputs = [
    'Refreshing session...\nleaked-secret\n',
    'leaked-secret trailing-word',
    'leaked-secret\u0000',
    'leaked-secret-\u00e9'
  ];
  for (const output of outputs) {
    const provider = new CommandTokenProvider({
      command: nodeCmd(`process.stdout.write(${JSON.stringify(output)})`)
    });
    await assert.rejects(
      () => provider.getToken(),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /not a single token/);
        assert.ok(!error.message.includes('leaked-secret'));
        return true;
      }
    );
  }
});

test('CommandTokenProvider rejects when the command exits non-zero, without echoing stderr', async () => {
  const provider = new CommandTokenProvider({
    command: nodeCmd(`process.stderr.write('password=hunter2'); process.exit(3)`)
  });
  await assert.rejects(
    () => provider.getToken(),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /exited with code 3/);
      assert.ok(!error.message.includes('hunter2'));
      return true;
    }
  );
});

test('CommandTokenProvider writes the stderr of a failed command to the server log', async () => {
  // The hint a helper prints ("run … login") is for the operator: it goes to
  // the server log rather than into the tool result.
  const warn = mock.method(logger, 'warn', () => {});
  try {
    const provider = new CommandTokenProvider({
      command: nodeCmd(`process.stderr.write('run login first'); process.exit(3)`)
    });
    await assert.rejects(() => provider.getToken(), /exited with code 3/);
    assert.equal(warn.mock.callCount(), 1);
    assert.match(JSON.stringify(warn.mock.calls[0].arguments), /run login first/);
  } finally {
    warn.mock.restore();
  }
});

test('CommandTokenProvider reports a signal-terminated command by signal only', async () => {
  // Node's own message for this case is "Command failed: <full command>\n
  // <stderr>", which would put the arguments and stderr into the tool error.
  const provider = new CommandTokenProvider({
    command: [
      ...nodeCmd(`process.stderr.write('password=hunter2'); process.kill(process.pid, 'SIGKILL')`),
      '--',
      '--audiences=secret-client-id'
    ]
  });
  await assert.rejects(
    () => provider.getToken(),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /terminated by SIGKILL/);
      assert.ok(!error.message.includes('secret-client-id'));
      assert.ok(!error.message.includes('hunter2'));
      return true;
    }
  );
});

test('CommandTokenProvider rejects a command that floods stdout, without echoing it', async () => {
  const provider = new CommandTokenProvider({
    command: nodeCmd(`process.stdout.write('leaked-secret'.repeat(200000))`)
  });
  await assert.rejects(
    () => provider.getToken(),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.match(error.message, /MAXBUFFER/);
      assert.ok(!error.message.includes('leaked-secret'));
      return true;
    }
  );
});

test('CommandTokenProvider rejects when the command cannot be started', async () => {
  const provider = new CommandTokenProvider({ command: ['/nonexistent/token-helper'] });
  await assert.rejects(() => provider.getToken(), /ENOENT/);
});

test('CommandTokenProvider rejects when the command exceeds its timeout', async () => {
  const provider = new CommandTokenProvider({
    command: nodeCmd(`setTimeout(() => {}, 10000)`),
    timeoutSeconds: 0.2
  });
  await assert.rejects(() => provider.getToken(), /timed out after 0.2s/);
});

test('CommandTokenProvider fails at the deadline and kills a helper that ignores SIGTERM', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'token-provider-test-'));
  const pidFile = join(dir, 'pid');
  const isRunning = (pid: number): boolean => {
    try {
      process.kill(pid, 0);
      return true;
    } catch {
      return false;
    }
  };
  try {
    const provider = new CommandTokenProvider({
      command: nodeCmd(
        `require('fs').writeFileSync(${JSON.stringify(pidFile)}, String(process.pid)); process.on('SIGTERM', () => {}); setTimeout(() => {}, 30000)`
      ),
      timeoutSeconds: 1
    });

    const started = Date.now();
    await assert.rejects(() => provider.getToken(), /timed out after 1s/);
    const elapsed = Date.now() - started;
    assert.ok(elapsed < 5000, `rejected ${elapsed}ms after starting, not when the helper exited`);

    const pid = Number(readFileSync(pidFile, 'utf8'));
    for (let attempt = 0; attempt < 50 && isRunning(pid); attempt += 1) {
      await sleep(100);
    }
    assert.equal(isRunning(pid), false, 'the helper is not left running');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('CommandTokenProvider does not cache a failure: the next call re-runs the command', async () => {
  const counter = withRunCounter();
  try {
    // Fails the first time it runs (file has no bytes yet), succeeds afterwards.
    const file = counter.command[2].match(/appendFileSync\((".*?")/)![1];
    const command = nodeCmd(
      `const fs = require('fs'); const first = !fs.existsSync(${file}); fs.appendFileSync(${file}, 'x'); if (first) process.exit(1); process.stdout.write('ok')`
    );
    const provider = new CommandTokenProvider({ command });
    await assert.rejects(() => provider.getToken());
    assert.equal(await provider.getToken(), 'ok');
    assert.equal(counter.runs(), 2);
  } finally {
    counter.cleanup();
  }
});

test('CommandTokenProvider error messages name the command but never its output', async () => {
  const provider = new CommandTokenProvider({
    command: nodeCmd(`process.stdout.write('leaked-secret'); process.exit(1)`)
  });
  await assert.rejects(
    () => provider.getToken(),
    (error: unknown) => {
      assert.ok(error instanceof Error);
      assert.ok(!error.message.includes('leaked-secret'));
      return true;
    }
  );
});

// --- CommandTokenProvider: option validation -----------------------------

test('CommandTokenProvider rejects an empty command', () => {
  assert.throws(() => new CommandTokenProvider({ command: [] }), /tokenCommand/);
});

test('CommandTokenProvider rejects a non-positive TTL or timeout', () => {
  assert.throws(
    () => new CommandTokenProvider({ command: ['x'], ttlSeconds: 0 }),
    /tokenTTLSeconds/
  );
  assert.throws(
    () => new CommandTokenProvider({ command: ['x'], timeoutSeconds: -1 }),
    /tokenCommandTimeoutSeconds/
  );
});

test('CommandTokenProvider.description names the executable only', () => {
  const provider = new CommandTokenProvider({
    command: ['gcloud', 'auth', 'print-identity-token', '--audiences=secret-client-id']
  });
  assert.equal(provider.description, 'command "gcloud"');
});
