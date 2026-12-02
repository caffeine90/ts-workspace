import { NodeSSH } from 'node-ssh';
import type { ServerConfig, SetupOptions } from './types.ts';

export class SSHManager {
  private ssh: NodeSSH;
  private connected = false;

  constructor() {
    this.ssh = new NodeSSH();
  }

  async connect(config: ServerConfig): Promise<void> {
    if (this.connected) return;

    const connectConfig: Record<string, unknown> = {
      host: config.host,
      username: config.user,
      port: config.port,
    };

    if (config.privateKeyPath) {
      connectConfig.privateKey = config.privateKeyPath;
    }
    if (config.passphrase) {
      connectConfig.passphrase = config.passphrase;
    }

    await this.ssh.connect(connectConfig);
    this.connected = true;
  }

  async disconnect(): Promise<void> {
    if (this.connected) {
      this.ssh.dispose();
      this.connected = false;
    }
  }

  async exec(command: string, options?: { sudo?: boolean; cwd?: string }): Promise<{ stdout: string; stderr: string; code: number }> {
    if (!this.connected) throw new Error('Not connected');

    const sudo = options?.sudo ?? true;
    const fullCommand = sudo ? `sudo ${command}` : command;

    const result = await this.ssh.execCommand(fullCommand, {
      cwd: options?.cwd,
    });

    return {
      stdout: result.stdout,
      stderr: result.stderr,
      code: result.code ?? 1,
    };
  }

  async execStream(command: string, options?: { sudo?: boolean; onStdout?: (data: string) => void; onStderr?: (data: string) => void }): Promise<number> {
    if (!this.connected) throw new Error('Not connected');

    const sudo = options?.sudo ?? true;
    const fullCommand = sudo ? `sudo ${command}` : command;

    const stream = await this.ssh.requestShell({ term: 'xterm-256color' });

    return new Promise((resolve, reject) => {
      let output = '';
      stream.on('data', (data: Buffer) => {
        const str = data.toString();
        output += str;
        if (str.includes('Password:') || str.includes('password:')) {
          // Handle sudo password prompt if needed
        }
        options?.onStdout?.(str);
      });

      stream.on('close', (code: number) => {
        resolve(code);
      });

      stream.on('error', reject);

      stream.write(`${fullCommand}\n`);
      stream.end();
    });
  }

  async putFile(localPath: string, remotePath: string): Promise<void> {
    if (!this.connected) throw new Error('Not connected');
    await this.ssh.putFile(localPath, remotePath);
  }

  async putFiles(files: { local: string; remote: string }[]): Promise<void> {
    for (const file of files) {
      await this.putFile(file.local, file.remote);
    }
  }

  isConnected(): boolean {
    return this.connected;
  }

  getSSH(): NodeSSH {
    return this.ssh;
  }
}

export async function createSSHManager(config: ServerConfig): Promise<SSHManager> {
  const manager = new SSHManager();
  await manager.connect(config);
  return manager;
}