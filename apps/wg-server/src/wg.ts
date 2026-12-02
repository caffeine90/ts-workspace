import { sh, shMust } from './shell.ts';
import { generateServerConfig } from './config.ts';
import type { WireGuardServerConfig } from './config.ts';

const WG_CONFIG_PATH = '/etc/wireguard/wg0.conf';
const WG_INTERFACE = 'wg0';

export class WireGuardServer {
  private config: WireGuardServerConfig;

  constructor(config: WireGuardServerConfig) {
    this.config = config;
  }

  async run(): Promise<void> {
    console.log('🔧 Starting WireGuard server setup...');

    await this.ensureInstalled();
    await this.generateKeys();
    await this.writeConfig();

    if (this.config.interface.dns === undefined) {
      // nothing extra
    }

    await this.enableIPForwarding();
    await this.configureFirewall();
    await this.up();
    await this.enableOnBoot();

    console.log('✅ WireGuard server setup complete!');
    await this.status();
  }

  async ensureInstalled(): Promise<void> {
    console.log('📦 Ensuring WireGuard tools are installed...');

    const { code } = await sh('which wg', { sudo: false });
    if (code === 0) {
      console.log('✅ wireguard-tools already installed');
      return;
    }

    const { stdout: pm } = await sh(
      'which apt || which dnf || which pacman || which yum',
      { sudo: false }
    );

    if (pm.includes('apt')) {
      await shMust('apt update && apt install -y wireguard wireguard-tools');
    } else if (pm.includes('dnf')) {
      await shMust('dnf install -y wireguard-tools');
    } else if (pm.includes('pacman')) {
      await shMust('pacman -S --noconfirm wireguard-tools');
    } else if (pm.includes('yum')) {
      await shMust('yum install -y wireguard-tools');
    } else {
      throw new Error(
        'WireGuard is not installed and no supported package manager (apt/dnf/pacman/yum) was found'
      );
    }

    console.log('✅ WireGuard installed');
  }

  async generateKeys(): Promise<void> {
    console.log('🔑 Generating WireGuard server keys...');

    if (this.config.interface.privateKey) {
      console.log('   Using provided private key');
      return;
    }

    const privateKey = (await shMust('wg genkey', { sudo: false })).trim();
    const publicKey = (
      await shMust(`printf '%s' "${privateKey}" | wg pubkey`, { sudo: false })
    ).trim();

    this.config.interface.privateKey = privateKey;

    console.log('✅ Keys generated');
    console.log(`   Public key: ${publicKey}`);
  }

  async writeConfig(): Promise<void> {
    console.log(`📝 Writing WireGuard configuration to ${WG_CONFIG_PATH}...`);

    const config = generateServerConfig(this.config);

    await shMust(`mkdir -p /etc/wireguard`);
    await shMust(`cat > ${WG_CONFIG_PATH} <<'EOF'\n${config}EOF`);
    await shMust(`chmod 600 ${WG_CONFIG_PATH}`);

    console.log(`✅ Configuration written to ${WG_CONFIG_PATH}`);
  }

  async enableIPForwarding(): Promise<void> {
    console.log('🔀 Enabling IP forwarding...');

    await shMust(`sysctl -w net.ipv4.ip_forward=1`);
    await shMust(`sysctl -w net.ipv6.conf.all.forwarding=1`);

    await shMust(
      `grep -q '^net.ipv4.ip_forward=1' /etc/sysctl.conf || echo 'net.ipv4.ip_forward=1' >> /etc/sysctl.conf`
    );
    await shMust(
      `grep -q '^net.ipv6.conf.all.forwarding=1' /etc/sysctl.conf || echo 'net.ipv6.conf.all.forwarding=1' >> /etc/sysctl.conf`
    );

    await shMust('sysctl -p');
    console.log('✅ IP forwarding enabled');
  }

  async configureFirewall(): Promise<void> {
    console.log('🔥 Configuring firewall...');

    const port = this.config.interface.listenPort;
    const external = 'eth0';

    const { stdout: fw } = await sh(
      'which ufw || which firewall-cmd || which iptables',
      { sudo: false }
    );

    if (fw.includes('ufw')) {
      await shMust(`ufw allow ${port}/udp`);
      await shMust(`ufw route allow in on ${WG_INTERFACE} out on ${external}`);
      await shMust(`ufw route allow in on ${external} out on ${WG_INTERFACE}`);
    } else if (fw.includes('firewall-cmd')) {
      await shMust(`firewall-cmd --permanent --add-port=${port}/udp`);
      await shMust(`firewall-cmd --permanent --add-masquerade`);
      await shMust(
        `firewall-cmd --permanent --zone=trusted --add-interface=${WG_INTERFACE}`
      );
      await shMust('firewall-cmd --reload');
    } else {
      // iptables fallback
      await shMust(`iptables -A INPUT -p udp --dport ${port} -j ACCEPT`);
      await shMust(`iptables -A FORWARD -i ${WG_INTERFACE} -o ${external} -j ACCEPT`);
      await shMust(`iptables -A FORWARD -i ${external} -o ${WG_INTERFACE} -j ACCEPT`);
      await shMust(
        `iptables -t nat -A POSTROUTING -o ${external} -j MASQUERADE`
      );
      await shMust(
        'which netfilter-persistent && netfilter-persistent save || iptables-save > /etc/iptables/rules.v4'
      );
    }

    console.log('✅ Firewall configured');
  }

  async up(): Promise<void> {
    console.log(`🚀 Bringing up ${WG_INTERFACE}...`);
    await shMust(`wg-quick up ${WG_INTERFACE}`);
    console.log(`✅ ${WG_INTERFACE} is up`);
  }

  async down(): Promise<void> {
    console.log(`🛑 Bringing down ${WG_INTERFACE}...`);
    await shMust(`wg-quick down ${WG_INTERFACE}`);
    console.log(`✅ ${WG_INTERFACE} is down`);
  }

  async start(): Promise<void> {
    console.log(`🚀 Starting wg-quick@${WG_INTERFACE} service...`);
    await shMust(`systemctl start wg-quick@${WG_INTERFACE}`);
    await new Promise((r) => setTimeout(r, 1500));
    const state = (await shMust(`systemctl is-active wg-quick@${WG_INTERFACE}`)).trim();
    if (!state.includes('active')) {
      throw new Error(`WireGuard service is not active (state: ${state})`);
    }
    console.log(`✅ wg-quick@${WG_INTERFACE} is active`);
  }

  async enableOnBoot(): Promise<void> {
    console.log(`🔄 Enabling wg-quick@${WG_INTERFACE} on boot...`);
    await shMust(`systemctl enable wg-quick@${WG_INTERFACE}`);
    console.log('✅ Enabled on boot');
  }

  async status(): Promise<void> {
    console.log('\n📊 WireGuard status:');
    const stdout = await shMust(`wg show`);
    console.log(stdout);
  }
}

export async function setupWireGuard(
  config: WireGuardServerConfig
): Promise<void> {
  const server = new WireGuardServer(config);
  await server.run();
}
