import { readFileSync } from 'fs';
import { resolve } from 'path';
import { parse } from 'yaml';
import { SetupOptionsSchema, type SetupOptions } from './types.ts';

export function loadConfig(configPath: string): SetupOptions {
  const content = readFileSync(resolve(configPath), 'utf-8');
  const parsed = parse(content);

  // Flatten the config structure
  const options: SetupOptions = {
    server: parsed.server,
    wireguard: parsed.wireguard,
    installWireGuard: parsed.options?.installWireGuard ?? true,
    enableIPForward: parsed.options?.enableIPForward ?? true,
    configureFirewall: parsed.options?.configureFirewall ?? true,
    firewallInterface: parsed.options?.firewallInterface ?? 'eth0',
    startService: parsed.options?.startService ?? true,
    enableOnBoot: parsed.options?.enableOnBoot ?? true,
  };

  return SetupOptionsSchema.parse(options);
}