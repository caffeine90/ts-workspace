import type { WireGuardConfig } from './types.ts';

export function generateServerConfig(config: WireGuardConfig): string {
  const lines: string[] = [];

  // [Interface] section
  lines.push('[Interface]');
  lines.push(`PrivateKey = ${config.interface.privateKey}`);
  lines.push(`Address = ${config.interface.address}`);
  lines.push(`ListenPort = ${config.interface.listenPort}`);
  lines.push(`MTU = ${config.interface.mtu}`);

  if (config.interface.dns) {
    lines.push(`DNS = ${config.interface.dns}`);
  }

  lines.push(`Table = ${config.interface.table}`);

  if (config.interface.preUp.length > 0) {
    lines.push(`PreUp = ${config.interface.preUp.join('; ')}`);
  }
  if (config.interface.postUp.length > 0) {
    lines.push(`PostUp = ${config.interface.postUp.join('; ')}`);
  }
  if (config.interface.preDown.length > 0) {
    lines.push(`PreDown = ${config.interface.preDown.join('; ')}`);
  }
  if (config.interface.postDown.length > 0) {
    lines.push(`PostDown = ${config.interface.postDown.join('; ')}`);
  }

  lines.push('');

  // [Peer] sections
  for (const peer of config.peers) {
    lines.push('[Peer]');
    lines.push(`PublicKey = ${peer.publicKey}`);
    lines.push(`AllowedIPs = ${peer.allowedIPs}`);

    if (peer.endpoint) {
      lines.push(`Endpoint = ${peer.endpoint}`);
    }
    if (peer.persistentKeepalive) {
      lines.push(`PersistentKeepalive = ${peer.persistentKeepalive}`);
    }
    if (peer.presharedKey) {
      lines.push(`PresharedKey = ${peer.presharedKey}`);
    }

    lines.push('');
  }

  return lines.join('\n');
}

export function generateClientConfig(
  clientPrivateKey: string,
  clientAddress: string,
  serverPublicKey: string,
  serverEndpoint: string,
  serverAllowedIPs: string,
  dns?: string,
  persistentKeepalive = 25
): string {
  const lines: string[] = [];

  lines.push('[Interface]');
  lines.push(`PrivateKey = ${clientPrivateKey}`);
  lines.push(`Address = ${clientAddress}`);
  if (dns) {
    lines.push(`DNS = ${dns}`);
  }

  lines.push('');
  lines.push('[Peer]');
  lines.push(`PublicKey = ${serverPublicKey}`);
  lines.push(`AllowedIPs = ${serverAllowedIPs}`);
  lines.push(`Endpoint = ${serverEndpoint}`);
  lines.push(`PersistentKeepalive = ${persistentKeepalive}`);

  return lines.join('\n');
}

export function parseConfig(configText: string): Partial<WireGuardConfig> {
  const result: Partial<WireGuardConfig> = {
    interface: {
      privateKey: '',
      address: '',
      listenPort: 51820,
      mtu: 1420,
      table: 'auto',
      preUp: [],
      postUp: [],
      preDown: [],
      postDown: [],
    },
    peers: [],
  };

  let currentSection = '';
  let currentPeer: Record<string, string> = {};

  for (const line of configText.split('\n')) {
    const trimmed = line.trim();

    if (!trimmed || trimmed.startsWith('#')) continue;

    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      if (currentSection === 'Peer' && Object.keys(currentPeer).length > 0) {
        result.peers?.push(currentPeer as any);
      }
      currentSection = trimmed.slice(1, -1);
      currentPeer = {};
      continue;
    }

    const [key, ...valueParts] = trimmed.split('=');
    const value = valueParts.join('=').trim();

    if (currentSection === 'Interface') {
      switch (key.trim()) {
        case 'PrivateKey':
          result.interface!.privateKey = value;
          break;
        case 'Address':
          result.interface!.address = value;
          break;
        case 'ListenPort':
          result.interface!.listenPort = parseInt(value, 10);
          break;
        case 'MTU':
          result.interface!.mtu = parseInt(value, 10);
          break;
        case 'DNS':
          result.interface!.dns = value;
          break;
        case 'Table':
          result.interface!.table = value as 'auto' | 'off';
          break;
        case 'PreUp':
          result.interface!.preUp = value.split(';').map(s => s.trim());
          break;
        case 'PostUp':
          result.interface!.postUp = value.split(';').map(s => s.trim());
          break;
        case 'PreDown':
          result.interface!.preDown = value.split(';').map(s => s.trim());
          break;
        case 'PostDown':
          result.interface!.postDown = value.split(';').map(s => s.trim());
          break;
      }
    } else if (currentSection === 'Peer') {
      currentPeer[key.trim()] = value;
    }
  }

  if (currentSection === 'Peer' && Object.keys(currentPeer).length > 0) {
    result.peers?.push(currentPeer as any);
  }

  return result;
}

export function generateKeyPair(): { privateKey: string; publicKey: string } {
  // This would need to be run via SSH on the target machine
  // For now, return placeholder - actual generation happens remotely
  return { privateKey: '', publicKey: '' };
}