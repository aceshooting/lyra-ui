import { spawn } from 'node:child_process';

/** The display of this session, or a private one that ends with this process. */
export async function privateDisplay() {
  if (process.env.DISPLAY) return process.env.DISPLAY;
  const display = spawn('Xvfb', ['-displayfd', '3', '-screen', '0', '1280x1024x24', '-nolisten', 'tcp'], {
    stdio: ['ignore', 'ignore', 'ignore', 'pipe'],
  });
  const stop = () => display.kill('SIGTERM');
  process.on('exit', stop);
  for (const event of ['error', 'exit']) display.once(event, () => process.off('exit', stop));
  const name = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      stop();
      reject(new Error('Test display startup timeout'));
    }, 5000);
    display.once('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    display.once('exit', (code, signal) => {
      clearTimeout(timer);
      reject(new Error(`Xvfb ended before it named a display (${signal ?? `exit code ${code}`})`));
    });
    let value = '';
    display.stdio[3].on('data', (chunk) => {
      value += chunk;
      if (value.includes('\n')) {
        clearTimeout(timer);
        resolve(`:${value.trim()}`);
      }
    });
  });
  // The test runner exits when nothing is left to do, which must not wait for the display.
  display.unref();
  display.stdio[3].unref();
  return name;
}
