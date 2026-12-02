import { SSHManager } from './ssh.ts';
import { generateServerConfig, generateClientConfig } from './config.ts';
import type { SetupOptions, WireGuardConfig, ServerConfig } from './types.ts';

export class WireGuardSetup {
  private ssh: SSHManager;
  private options: SetupOptions;

  constructor(ssh: SSHManager, options: SetupOptions) {
    this.ssh = ssh;
    this.options = options;
  }

  async run(): Promise<void> {
    console.log('🔧 Starting WireGuard server setup...');

    if (this.options.installWireGuard) {
      await this.installWireGuard();
    }

    if (this.options.enableIPForward) {
      await this.enableIPForwarding();
    }

    await this.generateKeys();
    await this.writeConfig();

    if (this.options.configureFirewall) {
      await this.configureFirewall();
    }

    if (this.options.startService) {
      await this.startService();
    }

    if (this.options.enableOnBoot) {
      await this.enableOnBoot();
    }

    console.log('✅ WireGuard server setup complete!');
    await this.showStatus();
  }

  private async installWireGuard(): Promise<void> {
    console.log('📦 Installing WireGuard...');

    const { stdout } = await this.ssh.exec('which apt || which dnf || which pacman || which yum');

    if (stdout.includes('apt')) {
      await this.ssh.exec('apt update && apt install -y wireguard wireguard-tools');
    } else if (stdout.includes('dnf')) {
      await this.ssh.exec('dnf install -y wireguard-tools');
    } else if (stdout.includes('pacman')) {
      await this.ssh.exec('pacman -S --noconfirm wireguard-tools');
    } else if (stdout.includes('yum')) {
      await this.ssh.exec('yum install -y wireguard-tools');
    } else {
      throw new Error('Unsupported package manager');
    }

    console.log('✅ WireGuard installed');
  }

  private async enableIPForwarding(): Promise<void> {
    console.log('🔀 Enabling IP forwarding...');

    await this.ssh.exec(`sysctl -w net.ipv4.ip_forward=1`);
    await this.ssh.exec(`sysctl -w net.ipv6.conf.all.forwarding=1`);

    // Make persistent
    await this.ssh.exec(`grep -q '^net.ipv4.ip_forward=1' /etc/sysctl.conf || echo 'net.ipv4.ip_forward=1' >> /etc/sysctl.conf`);
    await this.ssh.exec(`grep -q '^net.ipv6.conf.all.forwarding=1' /etc/sysctl.conf || echo 'net.ipv6.conf.all.forwarding=1' >> /etc/sysctl.conf`);

    await this.ssh.exec('sysctl -p');
    console.log('✅ IP forwarding enabled');
  }

  private async generateKeys(): Promise<void> {
    console.log('🔑 Generating WireGuard keys...');

    const { stdout: privateKey } = await this.ssh.exec('wg genkey');
    const { stdout: publicKey } = await this.ssh.exec(`echo "${privateKey.trim()}" | wg pubkey`);
    const { stdout: presharedKey } = await this.ssh.exec('wg genpsk');

    // Update config with generated keys
    this.options.wireguard.interface.privateKey = privateKey.trim();

    // If peers don't have public keys yet, this is a server-only setup
    // Client keys would be generated separately

    console.log('✅ Keys generated');
    console.log(`   Public Key: ${publicKey.trim()}`);
    console.log(`   Preshared Key: ${presharedKey.trim()}`);
  }

  private async writeConfig(): Promise<void> {
    console.log('📝 Writing WireGuard configuration...');

    const config = generateServerConfig(this.options.wireguard);
    const configPath = '/etc/wireguard/wg0.conf';

    await this.ssh.exec(`mkdir -p /etc/wireguard`);
    await this.ssh.exec(`cat > ${configPath} << 'EOF'\n${config}\nEOF`);
    await this.ssh.exec(`chmod 600 ${configPath}`);

    console.log(`✅ Configuration written to ${configPath}`);
  }

  private async configureFirewall(): Promise<void> {
    console.log('🔥 Configuring firewall...');

    const { interface: wgConfig } = this.options.wireguard;
    const { firewallInterface } = this.options;
    const port = wgConfig.listenPort;

    // Detect firewall tool
    const { stdout: fw } = await this.ssh.exec('which ufw || which firewall-cmd || which iptables');

    if (fw.includes('ufw')) {
      await this.ssh.exec(`ufw allow ${port}/udp`);
      await this.ssh.exec(`ufw route allow in on wg0 out on ${firewallInterface}`);
      await this.ssh.exec(`ufw route allow in on ${firewallInterface} out on wg0`);
    } else if (fw.includes('firewall-cmd')) {
      await this.ssh.exec(`firewall-cmd --permanent --add-port=${port}/udp`);
      await this.ssh.exec(`firewall-cmd --permanent --add-masquerade`);
      await this.ssh.exec(`firewall-cmd --permanent --zone=trusted --add-interface=wg0`);
      await this.ssh.exec(`firewall-cmd --reload`);
    } else {
      // iptables fallback
      await this.ssh.exec(`iptables -A INPUT -p udp --dport ${port} -j ACCEPT`);
      await this.ssh.exec(`iptables -A FORWARD -i wg0 -o ${firewallInterface} -j ACCEPT`);
      await this.ssh.exec(`iptables -A FORWARD -i ${firewallInterface} -o wg0 -j ACCEPT`);
      await this.ssh.exec(`iptables -t nat -A POSTROUTING -o ${firewallInterface} -j MASQUERADE`);

      // Save iptables rules
      await this.ssh.exec('which netfilter-persistent && netfilter-persistent save || iptables-save > /etc/iptables/rules.v4');
    }

    console.log('✅ Firewall configured');
  }

  private async startService(): Promise<void> {
    console.log('🚀 Starting WireGuard service...');

    await this.ssh.exec('systemctl start wg-quick@wg0');

    // Wait a moment for service to start
    await new Promise(r => setTimeout(r, 2000));

    const { stdout, code } = await this.ssh.exec('systemctl is-active wg-quick@wg0');
    if (code !== 0 || !stdout.includes('active')) {
      throw new Error('WireGuard service failed to start');
    }

    console.log('✅ WireGuard service started');
  }

  private async enableOnBoot(): Promise<void> {
    console.log('🔄 Enabling WireGuard on boot...');

    await this.ssh.exec('systemctl enable wg-quick@wg0');
    console.log('✅ WireGuard enabled on boot');
  }

  async showStatus(): Promise<void> {
    console.log('\n📊 WireGuard Status:');
    const { stdout } = await this.ssh.exec('wg show');
    console.log(stdout);
  }

  async generateClientConfigs(outputDir: string): Promise<void> {
    console.log('📱 Generating client configurations...');

    const { interface: wgConfig, peers } = this.options.wireguard;
    const serverPublicKey = (await this.ssh.exec(`cat /etc/wireguard/wg0.conf | grep -A1 '\\[Interface\\]' | grep PrivateKey | cut -d' ' -f3 | wg pubkey`)).stdout.trim();

    for (let i = 0; i < peers.length; i++) {
      const peer = peers[i];
      const { stdout: clientPrivateKey } = await this.ssh.exec('wg genkey');
      const clientAddress = this.calculateClientAddress(wgConfig.address, i + 2);

      const clientConfig = generateClientConfig(
        clientPrivateKey.trim(),
        clientAddress,
        serverPublicKey,
        peer.endpoint || `${this.options.server.host}:${wgConfig.listenPort}`,
        wgConfig.address.split('/')[0] + '/24',
        wgConfig.dns,
        peer.persistentKeepalive
      );

      const clientConfigPath = `${outputDir}/client-${i + 1}.conf`;
      await this.ssh.exec(`cat > ${clientConfigPath} << 'EOF'\n${clientConfig}\nEOF`);
      console.log(`   Generated: ${clientConfigPath}`);
    }
  }

  private calculateClientAddress(serverAddress: string, index: number): string {
    const [ip, cidr] = serverAddress.split('/');
    const parts = ip.split('.').map(Number);
    parts[3] = index;
    return `${parts.join('.')}/${cidr}`;
  }
}

export async function setupWireGuard(options: SetupOptions): Promise<void> {
  const ssh = await import('./ssh.js').then(m => m.createSSHManager(options.server));

  try {
    const setup = new WireGuardSetup(ssh, options);
    await setup.run();
  } finally {
    await ssh.disconnect();
  }
}