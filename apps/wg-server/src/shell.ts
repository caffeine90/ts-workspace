import { exec } from 'node:child_process';
import { promisify } from 'node:util';

const execAsync = promisify(exec);

// When running as root (e.g. inside a Docker container), skip `sudo`.
const isRoot = typeof process.getuid === 'function' && process.getuid() === 0;

export type ShellResult = {
  stdout: string;
  stderr: string;
  code: number;
};

export async function sh(
  command: string,
  options: { sudo?: boolean } = {}
): Promise<ShellResult> {
  const sudo = options.sudo ?? !isRoot;
  const full = sudo ? `sudo ${command}` : command;

  try {
    const { stdout, stderr } = await execAsync(full);
    return { stdout: stdout ?? '', stderr: stderr ?? '', code: 0 };
  } catch (err: any) {
    return {
      stdout: err.stdout ?? '',
      stderr: err.stderr ?? '',
      code: err.code ?? 1,
    };
  }
}

export async function shMust(
  command: string,
  options?: { sudo?: boolean }
): Promise<string> {
  const result = await sh(command, options);
  if (result.code !== 0) {
    throw new Error(
      `Command failed (exit ${result.code}): ${command}\n${result.stderr}`
    );
  }
  return result.stdout;
}
