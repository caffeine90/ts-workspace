#!/usr/bin/env node --experimental-strip-types --experimental-specifier-resolution=node

import { Command } from 'commander';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { fileURLToPath } from 'url';
import { SetupOptionsSchema, ServerConfigSchema, WireGuardConfigSchema } from './types.ts';
import { setupWireGuard } from './setup.ts';
import { loadConfig } from './config-loader.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = resolve(__filename, '..');

const packageJson = JSON.parse(readFileSync(resolve(__dirname, '../package.json'), 'utf-8'));

const program = new Command();

program
  .name('wireguard-setup')
  .description('WireGuard server setup via SSH')
  .version(packageJson.version);

program
  .command('setup')
  .description('Setup WireGuard server')
  .requiredOption('-H, --host <host>', 'SSH host')
  .requiredOption('-u, --user <user>', 'SSH user')
  .option('-p, --port <port>', 'SSH port', '22')
  .option('-k, --key <path>', 'SSH private key path')
  .option('--passphrase <passphrase>', 'SSH key passphrase')
  .option('--no-sudo', 'Disable sudo')
  .requiredOption('--wg-address <address>', 'WireGuard interface address (e.g., 10.0.0.1/24)')
  .requiredOption('--wg-port <port>', 'WireGuard listen port', '51820')
  .requiredOption('--peer-public-key <key>', 'Peer public key')
  .requiredOption('--peer-allowed-ips <ips>', 'Peer allowed IPs (e.g., 10.0.0.2/32)')
  .option('--peer-endpoint <endpoint>', 'Peer endpoint (host:port)')
  .option('--peer-keepalive <seconds>', 'Peer persistent keepalive', '25')
  .option('--wg-dns <dns>', 'WireGuard DNS server')
  .option('--firewall-interface <interface>', 'Firewall external interface', 'eth0')
  .option('--no-install', 'Skip WireGuard installation')
  .option('--no-ip-forward', 'Skip IP forwarding')
  .option('--no-firewall', 'Skip firewall configuration')
  .option('--no-start', 'Do not start service')
  .option('--no-enable', 'Do not enable on boot')
  .action(async (options) => {
    try {
      const serverConfig = ServerConfigSchema.parse({
        host: options.host,
        user: options.user,
        port: parseInt(options.port, 10),
        privateKeyPath: options.key,
        passphrase: options.passphrase,
        sudo: options.sudo,
      });

      const wireguardConfig = WireGuardConfigSchema.parse({
        interface: {
          privateKey: '', // Will be generated
          address: options.wgAddress,
          listenPort: parseInt(options.wgPort, 10),
          dns: options.wgDns,
        },
        peers: [{
          publicKey: options.peerPublicKey,
          allowedIPs: options.peerAllowedIps,
          endpoint: options.peerEndpoint,
          persistentKeepalive: parseInt(options.peerKeepalive, 10),
        }],
      });

      const setupOptions = SetupOptionsSchema.parse({
        server: serverConfig,
        wireguard: wireguardConfig,
        installWireGuard: options.install,
        enableIPForward: options.ipForward,
        configureFirewall: options.firewall,
        firewallInterface: options.firewallInterface,
        startService: options.start,
        enableOnBoot: options.enable,
      });

      await setupWireGuard(setupOptions);
    } catch (error) {
      console.error('❌ Setup failed:', error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

program
  .command('generate-keys')
  .description('Generate WireGuard key pair (run on target machine)')
  .action(async () => {
    console.log('Run this on the target machine:');
    console.log('  wg genkey | tee privatekey | wg pubkey > publickey');
  });

program
  .command('config <file>')
  .description('Setup WireGuard from config file')
  .action(async (file) => {
    try {
      const options = loadConfig(file);
      await setupWireGuard(options);
    } catch (error) {
      console.error('❌ Setup failed:', error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

program.parse();