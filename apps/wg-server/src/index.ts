#!/usr/bin/env node --experimental-strip-types --experimental-specifier-resolution=node

import { Command } from 'commander';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { fileURLToPath } from 'url';
import { z } from 'zod';
import {
  WireGuardServerConfigSchema,
  generateClientConfig,
} from './config.ts';
import { setupWireGuard, WireGuardServer } from './wg.ts';
import { shMust } from './shell.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = resolve(__filename, '..');

const packageJson = JSON.parse(
  readFileSync(resolve(__dirname, '../package.json'), 'utf-8')
);

const program = new Command();

program
  .name('wg-server')
  .description('Set up and configure a WireGuard server using standard shell tools')
  .version(packageJson.version);

program
  .command('setup')
  .description('Install, configure, and start a WireGuard server')
  .requiredOption(
    '--address <cidr>',
    'WireGuard interface address (e.g., 10.0.0.1/24)'
  )
  .option('--port <port>', 'WireGuard listen port', '51820')
  .option('--mtu <mtu>', 'WireGuard MTU', '1420')
  .option('--dns <dns>', 'WireGuard DNS server')
  .option('--private-key <key>', 'Existing server private key (wg genkey otherwise)')
  .option('--peer-public-key <key>', 'Peer public key')
  .option('--peer-allowed-ips <ips>', 'Peer allowed IPs (e.g., 10.0.0.2/32)')
  .option('--peer-keepalive <seconds>', 'Peer persistent keepalive', '25')
  .option('--no-install', 'Skip wireguard-tools installation')
  .option('--no-ip-forward', 'Skip IP forwarding')
  .option('--no-firewall', 'Skip firewall configuration')
  .option('--no-start', 'Do not bring the interface up')
  .option('--no-enable', 'Do not enable on boot')
  .option('--no-sudo', 'Run commands without sudo')
  .action(async (options) => {
    try {
      const config = WireGuardServerConfigSchema.parse({
        interface: {
          privateKey: options.privateKey,
          address: options.address,
          listenPort: parseInt(options.port, 10),
          mtu: parseInt(options.mtu, 10),
          dns: options.dns,
        },
        peers: options.peerPublicKey
          ? [
              {
                publicKey: options.peerPublicKey,
                allowedIPs: options.peerAllowedIps ?? `${options.address.split('/')[0].replace(/\d+$/, '')}2/32`,
                persistentKeepalive: parseInt(options.peerKeepalive, 10),
              },
            ]
          : [],
      });

      const server = new WireGuardServer(config);

      if (options.install) await server.ensureInstalled();
      await server.generateKeys();
      await server.writeConfig();
      if (options.ipForward) await server.enableIPForwarding();
      if (options.firewall) await server.configureFirewall();
      if (options.start) await server.up();
      if (options.enable) await server.enableOnBoot();
      await server.status();
    } catch (error) {
      console.error(
        '❌ Setup failed:',
        error instanceof Error ? error.message : error
      );
      process.exit(1);
    }
  });

program
  .command('up')
  .description('Bring the wg0 interface up')
  .action(async () => {
    await shMust('wg-quick up wg0');
    console.log('✅ wg0 is up');
  });

program
  .command('down')
  .description('Bring the wg0 interface down')
  .action(async () => {
    await shMust('wg-quick down wg0');
    console.log('✅ wg0 is down');
  });

program
  .command('status')
  .description('Show WireGuard status (wg show)')
  .action(async () => {
    console.log(await shMust('wg show'));
  });

program
  .command('gen-keys')
  .description('Generate a WireGuard key pair')
  .action(async () => {
    const privateKey = (await shMust('wg genkey', { sudo: false })).trim();
    const publicKey = (
      await shMust(`printf '%s' "${privateKey}" | wg pubkey`, { sudo: false })
    ).trim();
    console.log(`PrivateKey: ${privateKey}`);
    console.log(`PublicKey:  ${publicKey}`);
  });

program
  .command('client <client-public-key> <client-allowed-ips>')
  .description('Generate a client configuration snippet')
  .option('--server-address <addr:port>', 'Server endpoint (host:port)')
  .option('--server-public-key <key>', 'Server public key')
  .option('--client-address <cidr>', 'Client address (e.g., 10.0.0.2/32)')
  .option('--dns <dns>', 'Client DNS')
  .option('--keepalive <seconds>', 'Persistent keepalive', '25')
  .action((clientPublicKey, clientAllowedIPs, options) => {
    const schema = z.object({
      serverAddress: z.string(),
      serverPublicKey: z.string().min(1),
      clientAddress: z.string(),
      dns: z.string().optional(),
      keepalive: z.coerce.number().optional(),
    });

    const parsed = schema.parse({
      serverAddress: options.serverAddress,
      serverPublicKey: options.serverPublicKey,
      clientAddress: options.clientAddress,
      dns: options.dns,
      keepalive: options.keepalive,
    });

    if (!parsed.serverPublicKey || !parsed.clientAddress) {
      console.error('❌ --server-public-key and --client-address are required');
      process.exit(1);
    }

    const [, serverPort] = parsed.serverAddress.split(':');
    console.log(
      generateClientConfig({
        clientPrivateKey: '<GENERATE_WITH_wg_genkey_on_client>',
        clientAddress: parsed.clientAddress,
        serverPublicKey: parsed.serverPublicKey,
        serverAddress: parsed.serverAddress.split(':')[0],
        serverListenPort: parseInt(serverPort ?? '51820', 10),
        dns: parsed.dns,
        persistentKeepalive: parsed.keepalive,
      })
    );
  });

program.parse();
