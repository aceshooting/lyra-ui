import { spawn } from 'node:child_process';
import { isAbsolute, win32 as pathWin32 } from 'node:path';
import { preserveCleanupFailure } from './peer-workspace.mjs';

export const DEFAULT_COMMAND_OUTPUT_BYTES = 2 * 1024 * 1024;
const PROCESS_KILL_GRACE_MS = 1_000;

function delay(milliseconds) {
  return new Promise((resolveWait) => setTimeout(resolveWait, milliseconds));
}

function observeChildClose(child) {
  let closed = false;
  let closeValue;
  let resolveClose;
  const promise = new Promise((resolveWait) => {
    resolveClose = resolveWait;
  });
  const onClose = (code, signal) => {
    closed = true;
    closeValue = { code, signal };
    resolveClose(closeValue);
  };
  child.once('close', onClose);
  return {
    dispose() {
      child.off('close', onClose);
    },
    get closed() {
      return closed;
    },
    get value() {
      return closeValue;
    },
    promise,
  };
}

async function waitBounded(promise, timeoutMs) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((resolveTimeout) => {
        timer = setTimeout(() => resolveTimeout(undefined), timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

function safeWindowsSystemRoot(systemRoot) {
  if (
    typeof systemRoot !== 'string' ||
    !pathWin32.isAbsolute(systemRoot) ||
    /[\u0000\r\n"%!^&|<>()]/u.test(systemRoot)
  ) {
    throw new Error('Windows process cleanup requires one safe absolute SystemRoot.');
  }
  return systemRoot.replace(/[\\/]+$/u, '');
}

function processGroupExists(pid, killImpl) {
  try {
    killImpl(-pid, 0);
    return true;
  } catch (error) {
    if (error?.code === 'ESRCH') return false;
    throw error;
  }
}

async function waitForProcessGroupGone(pid, killImpl, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (processGroupExists(pid, killImpl)) {
    if (Date.now() >= deadline) return false;
    await delay(Math.min(20, Math.max(1, deadline - Date.now())));
  }
  return true;
}

export async function terminateProcessTree(
  child,
  graceMs = PROCESS_KILL_GRACE_MS,
  {
    closeObserver: suppliedCloseObserver,
    killImpl = process.kill,
    platform = process.platform,
    spawnImpl = spawn,
    systemRoot = process.env.SystemRoot,
  } = {},
) {
  if (!Number.isSafeInteger(graceMs) || graceMs <= 0) {
    throw new Error('Process-tree termination grace must be a positive integer.');
  }
  if (!child?.pid) return;
  const closeObserver = suppliedCloseObserver ?? observeChildClose(child);
  const ownsObserver = suppliedCloseObserver === undefined;
  try {
    if (platform === 'win32') {
      const taskkill = pathWin32.join(safeWindowsSystemRoot(systemRoot), 'System32', 'taskkill.exe');
      let killer;
      try {
        killer = spawnImpl(taskkill, ['/pid', String(child.pid), '/t', '/f'], {
          detached: false,
          stdio: 'ignore',
          windowsHide: true,
        });
      } catch (spawnError) {
        let targetKillError;
        try {
          if (child.kill('SIGKILL') === false) {
            targetKillError = new Error('Windows target process refused SIGKILL fallback.');
          }
        } catch (error) {
          targetKillError = error;
        }
        const targetResult = await waitBounded(closeObserver.promise, graceMs);
        const error = new Error(`Windows taskkill helper could not start for process ${child.pid}.`);
        preserveCleanupFailure(error, spawnError);
        if (!targetResult) {
          preserveCleanupFailure(
            error,
            targetKillError ?? new Error('Windows target did not close after taskkill spawn failure.'),
          );
        } else if (targetKillError) {
          preserveCleanupFailure(error, targetKillError);
        }
        throw error;
      }
      const killerClose = observeChildClose(killer);
      let killerError;
      const onKillerError = (error) => {
        killerError = error;
      };
      killer.once('error', onKillerError);
      let killerResult;
      try {
        killerResult = await waitBounded(killerClose.promise, graceMs);
        if (!killerResult) {
          let killed;
          try {
            killed = killer.kill('SIGKILL');
          } catch (error) {
            killerError = error;
          }
          if (killed === false && !killerError) {
            killerError = new Error('Windows taskkill helper refused SIGKILL cleanup.');
          }
          killerResult = await waitBounded(killerClose.promise, graceMs);
          if (!killerResult) {
            killerError ??= new Error('Windows taskkill helper remained open after SIGKILL.');
            try {
              killer.unref?.();
            } catch (unrefError) {
              killerError = new AggregateError(
                [killerError, unrefError],
                'Windows taskkill helper cleanup and handle release both failed.',
              );
            }
          }
        }
      } finally {
        killer.off('error', onKillerError);
        killerClose.dispose();
      }

      let targetResult = await waitBounded(closeObserver.promise, graceMs);
      if (!targetResult) {
        try {
          if (child.kill('SIGKILL') === false) {
            killerError ??= new Error('Windows target process refused SIGKILL fallback.');
          }
        } catch (error) {
          killerError ??= error;
        }
        targetResult = await waitBounded(closeObserver.promise, graceMs);
      }
      if (!targetResult) {
        const error = new Error('Windows process tree did not close after bounded taskkill and SIGKILL fallback.');
        if (killerError) preserveCleanupFailure(error, killerError);
        throw error;
      }
      const helperSucceeded = !killerError && killerResult?.code === 0;
      if (!helperSucceeded) {
        const helperFailure = new Error(
          `Windows taskkill helper did not complete successfully for process ${child.pid}.`,
        );
        if (killerError) preserveCleanupFailure(helperFailure, killerError);
        throw helperFailure;
      }
      return;
    }

    try {
      killImpl(-child.pid, 'SIGTERM');
    } catch (error) {
      if (error?.code !== 'ESRCH') throw error;
    }
    await waitBounded(closeObserver.promise, graceMs);
    if (processGroupExists(child.pid, killImpl)) {
      try {
        killImpl(-child.pid, 'SIGKILL');
      } catch (error) {
        if (error?.code !== 'ESRCH') throw error;
      }
    }
    if (!(await waitForProcessGroupGone(child.pid, killImpl, graceMs))) {
      throw new Error(`POSIX process group ${child.pid} survived bounded SIGKILL cleanup.`);
    }
    if (!closeObserver.closed && !(await waitBounded(closeObserver.promise, graceMs))) {
      throw new Error(`Process ${child.pid} did not emit close after its process group exited.`);
    }
  } catch (error) {
    if (!closeObserver.closed) {
      try {
        child.unref?.();
      } catch (unrefError) {
        preserveCleanupFailure(error, unrefError);
      }
    }
    throw error;
  } finally {
    if (ownsObserver) closeObserver.dispose();
  }
}

const UNSAFE_CMD_TOKEN = /[\u0000\r\n"%!^&|<>()]/u;

export function createPortableSpawnPlan(
  command,
  args,
  {
    comspec = process.env.ComSpec,
    platform = process.platform,
  } = {},
) {
  if (platform !== 'win32' || !/\.(?:cmd|bat)$/iu.test(command)) {
    return Object.freeze({
      args: Object.freeze([...args]),
      command,
      windowsVerbatimArguments: false,
    });
  }
  if (!pathWin32.isAbsolute(command) || UNSAFE_CMD_TOKEN.test(command)) {
    throw new Error(`Unsafe Windows cmd shim path ${JSON.stringify(command)}.`);
  }
  if (
    typeof comspec !== 'string' ||
    !pathWin32.isAbsolute(comspec) ||
    pathWin32.basename(comspec).toLowerCase() !== 'cmd.exe' ||
    UNSAFE_CMD_TOKEN.test(comspec)
  ) {
    throw new Error(`Unsafe Windows ComSpec ${JSON.stringify(comspec)}.`);
  }
  for (const argument of args) {
    if (argument.length === 0 || argument.endsWith('\\') || UNSAFE_CMD_TOKEN.test(argument)) {
      throw new Error(`Unsafe Windows cmd argument contains a metacharacter: ${JSON.stringify(argument)}.`);
    }
  }
  const commandLine = `""${command}"${args.length ? ` ${args.map((argument) => `"${argument}"`).join(' ')}` : ''}"`;
  return Object.freeze({
    args: Object.freeze(['/d', '/s', '/v:off', '/c', commandLine]),
    command: comspec,
    windowsVerbatimArguments: true,
  });
}

function commandFailureMessage(label, detail, stdout, stderr) {
  const evidence = [stdout.trim(), stderr.trim()].filter(Boolean).join('\n');
  return `${label} ${detail}.${evidence ? `\nBounded command output:\n${evidence}` : ''}`;
}

export function runBoundedCommand(
  {
    args = [],
    capture = false,
    command,
    cwd,
    env,
    label,
    maxOutputBytes = DEFAULT_COMMAND_OUTPUT_BYTES,
    signal,
    timeoutMs,
  },
  { spawnImpl = spawn, terminateTreeImpl = terminateProcessTree } = {},
) {
  if (typeof command !== 'string' || command.length === 0) throw new TypeError('Bounded command is required.');
  if (!Array.isArray(args) || args.some((argument) => typeof argument !== 'string')) {
    throw new TypeError('Bounded command arguments must be strings.');
  }
  if (!isAbsolute(cwd)) throw new Error(`Bounded command cwd must be absolute: ${cwd}.`);
  if (typeof label !== 'string' || label.length === 0) throw new TypeError('Bounded command label is required.');
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0) throw new Error(`${label} timeout must be positive.`);
  if (!Number.isSafeInteger(maxOutputBytes) || maxOutputBytes <= 0) {
    throw new Error(`${label} output limit must be positive.`);
  }
  if (signal !== undefined && !(signal instanceof AbortSignal)) {
    throw new TypeError(`${label} signal must be an AbortSignal.`);
  }
  if (signal?.aborted) {
    return Promise.reject(new Error(`${label} aborted before spawn.`, { cause: signal.reason }));
  }

  return new Promise((resolveRun, rejectRun) => {
    let settled = false;
    let stoppingError;
    let stopPromise;
    let deadline;
    let outputBytes = 0;
    const outputChunks = [];
    const errorChunks = [];
    const invocation = createPortableSpawnPlan(command, args, {
      comspec: env?.ComSpec,
      platform: process.platform,
    });
    let child;
    try {
      child = spawnImpl(invocation.command, invocation.args, {
        cwd,
        detached: process.platform !== 'win32',
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
        windowsVerbatimArguments: invocation.windowsVerbatimArguments,
      });
    } catch (error) {
      rejectRun(error);
      return;
    }
    const closeObserver = observeChildClose(child);

    const outputText = () => Buffer.concat(outputChunks).toString('utf8');
    const errorText = () => Buffer.concat(errorChunks).toString('utf8');
    let onStreamError;
    const dispose = () => {
      clearTimeout(deadline);
      signal?.removeEventListener('abort', onAbort);
      child.off('error', onChildError);
      closeObserver.dispose();
      child.stdout?.off('data', onStdoutData);
      child.stderr?.off('data', onStderrData);
      child.stdout?.off('error', onStreamError);
      child.stderr?.off('error', onStreamError);
      child.stdout?.destroy();
      child.stderr?.destroy();
    };
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      dispose();
      if (error) rejectRun(error);
      else resolveRun(value);
    };
    const stop = (error) => {
      if (stopPromise) return stopPromise;
      stoppingError = error;
      stopPromise = Promise.resolve()
        .then(() =>
          terminateTreeImpl(child, PROCESS_KILL_GRACE_MS, { closeObserver }),
        )
        .catch((terminationError) => {
          preserveCleanupFailure(stoppingError, terminationError);
        })
        .then(() => finish(stoppingError));
      return stopPromise;
    };
    const collect = (target, chunk) => {
      if (stoppingError) return;
      const bytes = Buffer.from(chunk);
      const remaining = Math.max(0, maxOutputBytes - outputBytes);
      if (remaining > 0) target.push(Buffer.from(bytes.subarray(0, remaining)));
      outputBytes += bytes.length;
      if (outputBytes > maxOutputBytes) {
        stop(
          new Error(
            commandFailureMessage(
              label,
              `exceeded bounded output limit ${maxOutputBytes} bytes`,
              outputText(),
              errorText(),
            ),
          ),
        );
        return;
      }
    };
    const onStdoutData = (chunk) => collect(outputChunks, chunk);
    const onStderrData = (chunk) => collect(errorChunks, chunk);
    const onChildError = (error) => {
      if (!stoppingError) stop(error);
    };
    onStreamError = (error) => {
      if (!stoppingError) stop(error);
    };
    const onClose = ({ code, signal: closeSignal }) => {
      if (stoppingError) return;
      const stdout = outputText();
      const stderr = errorText();
      if (code !== 0) {
        void stop(
          new Error(
            commandFailureMessage(
              label,
              closeSignal ? `failed from signal ${closeSignal}` : `failed with exit code ${code}`,
              stdout,
              stderr,
            ),
          ),
        );
        return;
      }
      const finishSuccess = () => {
        if (!capture) {
          try {
            if (stdout) process.stdout.write(stdout);
            if (stderr) process.stderr.write(stderr);
          } catch (writeError) {
            finish(writeError);
            return;
          }
        }
        finish(undefined, capture ? stdout.trim() : undefined);
      };
      if (process.platform !== 'win32') {
        clearTimeout(deadline);
        stopPromise = Promise.resolve()
          .then(() => delay(Math.min(50, PROCESS_KILL_GRACE_MS)))
          .then(() => terminateTreeImpl(child, PROCESS_KILL_GRACE_MS, { closeObserver }))
          .then(finishSuccess, (cleanupError) => finish(cleanupError));
        return;
      }
      finishSuccess();
    };
    const onAbort = () => {
      stop(new Error(`${label} aborted.`, { cause: signal.reason }));
    };
    child.stdout?.on('error', onStreamError);
    child.stderr?.on('error', onStreamError);
    child.stdout?.on('data', onStdoutData);
    child.stderr?.on('data', onStderrData);
    child.once('error', onChildError);
    void closeObserver.promise.then(onClose);
    signal?.addEventListener('abort', onAbort, { once: true });
    deadline = setTimeout(() => {
      stop(
        new Error(
          commandFailureMessage(
            label,
            `timed out after ${timeoutMs} ms`,
            outputText(),
            errorText(),
          ),
        ),
      );
    }, timeoutMs);
    if (signal?.aborted) onAbort();
  });
}
