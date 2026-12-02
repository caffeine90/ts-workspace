import { z } from 'zod';

export const WireGuardConfigSchema = z.object({
  interface: z.object({
    privateKey: z.string().min(1),
    address: z.string().regex(/^\d{1,3}(\.\d{1,3}){3}\/\d{1,2}$/),
    listenPort: z.number().int().min(1).max(65535).default(51820),
    mtu: z.number().int().min(576).max(9000).default(1420),
    dns: z.string().optional(),
    table: z.enum(['auto', 'off']).default('auto'),
    preUp: z.array(z.string()).default([]),
    postUp: z.array(z.string()).default([]),
    preDown: z.array(z.string()).default([]),
    postDown: z.array(z.string()).default([]),
  }),
  peers: z.array(z.object({
    publicKey: z.string().min(1),
    allowedIPs: z.string().regex(/^\d{1,3}(\.\d{1,3}){3}\/\d{1,2}$/),
    endpoint: z.string().optional(),
    persistentKeepalive: z.number().int().min(1).max(65535).optional(),
    presharedKey: z.string().optional(),
  })).min(1),
});

export type WireGuardConfig = z.infer<typeof WireGuardConfigSchema>;

export const ServerConfigSchema = z.object({
  host: z.string().min(1),
  user: z.string().min(1),
  port: z.number().int().min(1).max(65535).default(22),
  privateKeyPath: z.string().optional(),
  passphrase: z.string().optional(),
  sudo: z.boolean().default(true),
});

export type ServerConfig = z.infer<typeof ServerConfigSchema>;

export const SetupOptionsSchema = z.object({
  server: ServerConfigSchema,
  wireguard: WireGuardConfigSchema,
  installWireGuard: z.boolean().default(true),
  enableIPForward: z.boolean().default(true),
  configureFirewall: z.boolean().default(true),
  firewallInterface: z.string().default('eth0'),
  startService: z.boolean().default(true),
  enableOnBoot: z.boolean().default(true),
});

export type SetupOptions = z.infer<typeof SetupOptionsSchema>;