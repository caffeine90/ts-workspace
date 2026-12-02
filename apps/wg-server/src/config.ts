import { z } from 'zod';

export const WireGuardServerConfigSchema = z.object({
  interface: z.object({
    privateKey: z.string().min(1).optional(),
    address: z.string().regex(
      /^\d{1,3}(\.\d{1,3}){3}\/\d{1,2}$/,
      'address must be CIDR like 10.0.0.1/24'
    ),
    listenPort: z.number().int().min(1).max(65535).default(51820),
    mtu: z.number().int().min(576).max(9000).default(1420),
    dns: z.string().optional(),
  }),
  peers: z
    .array(
      z.object({
        publicKey: z.string().min(1),
        allowedIPs: z.string(),
        persistentKeepalive: z
          .number()
          .int()
          .min(1)
          .max(65535)
          .optional(),
        presharedKey: z.string().optional(),
      })
    )
    .default([]),
});

export type WireGuardServerConfig = z.infer<
  typeof WireGuardServerConfigSchema
>;

export function generateServerConfig(config: WireGuardServerConfig): string {
  const { interface: iface, peers } = config;

  const lines: string[] = [
    '[Interface]',
    `PrivateKey = ${iface.privateKey ?? '<GENERATE_WITH_wg_genkey>'}`,
    `Address = ${iface.address}`,
    `ListenPort = ${iface.listenPort}`,
    `MTU = ${iface.mtu}`,
  ];

  if (iface.dns) {
    lines.push(`DNS = ${iface.dns}`);
  }

  for (const peer of peers) {
    lines.push('', '[Peer]');
    lines.push(`PublicKey = ${peer.publicKey}`);
    lines.push(`AllowedIPs = ${peer.allowedIPs}`);
    if (peer.persistentKeepalive) {
      lines.push(`PersistentKeepalive = ${peer.persistentKeepalive}`);
    }
    if (peer.presharedKey) {
      lines.push(`PresharedKey = ${peer.presharedKey}`);
    }
  }

  return lines.join('\n') + '\n';
}

export function generateClientConfig({
  clientPrivateKey,
  clientAddress,
  serverPublicKey,
  serverAddress,
  serverListenPort,
  dns,
  persistentKeepalive,
}: {
  clientPrivateKey: string;
  clientAddress: string;
  serverPublicKey: string;
  serverAddress: string;
  serverListenPort: number;
  dns?: string;
  persistentKeepalive?: number;
}): string {
  const lines: string[] = [
    '[Interface]',
    `PrivateKey = ${clientPrivateKey}`,
    `Address = ${clientAddress}`,
  ];
  if (dns) {
    lines.push(`DNS = ${dns}`);
  }

  lines.push('', '[Peer]');
  lines.push(`PublicKey = ${serverPublicKey}`);
  lines.push(`AllowedIPs = 0.0.0.0/0`);
  lines.push(`Endpoint = ${serverAddress}:${serverListenPort}`);
  if (persistentKeepalive) {
    lines.push(`PersistentKeepalive = ${persistentKeepalive}`);
  }

  return lines.join('\n') + '\n';
}
