import readline from 'readline';
import TwitchClient from './twitch.js';
import { config } from './config.js';
import { State } from './constants.js';

class CLIInterface {
  constructor(twitch) {
    this.twitch = twitch;
    this.rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout,
      prompt: '> ',
    });

    this.setupCommands();
    this.setupEvents();
  }

  setupCommands() {
    this.commands = {
      help: () => this.showHelp(),
      status: () => this.showStatus(),
      inventory: () => this.showInventory(),
      channels: () => this.showChannels(),
      start: () => this.startMining(),
      stop: () => this.stopMining(),
      quit: () => this.quit(),
      exit: () => this.quit(),
    };

    this.rl.on('line', (line) => {
      const [command, ...args] = line.trim().split(' ');
      const cmd = this.commands[command.toLowerCase()];

      if (cmd) {
        cmd(...args).catch(console.error);
      } else {
        console.log('Unknown command. Type "help" for available commands.');
      }

      this.rl.prompt();
    });
  }

  setupEvents() {
    this.twitch.on('started', () => {
      console.log('\n✓ Mining started');
    });

    this.twitch.on('watching', (channel) => {
      console.log(`\n▶ Watching: ${channel.name}`);
      if (channel.game) {
        console.log(`  Game: ${channel.game.name}`);
      }
    });

    this.twitch.on('drop_progress', ({ dropId, progress }) => {
      console.log(`\n📊 Drop progress: ${progress} minutes`);
    });

    this.twitch.on('drop_claimed', ({ dropId }) => {
      console.log('\n✓ Drop claimed!');
    });

    this.twitch.on('idle', () => {
      console.log('\n⏸ Idle - No campaigns to mine');
    });

    this.twitch.on('no_campaign', () => {
      console.log('\n⚠ No active campaigns found');
    });

    this.twitch.on('no_channel', () => {
      console.log('\n⚠ No suitable channels found');
    });

    this.twitch.on('error', (error) => {
      console.error('\n✗ Error:', error.message);
    });

    this.twitch.on('login_required', ({ verification_uri, user_code }) => {
      console.log('\n🔐 Login Required');
      console.log(`Visit: ${verification_uri}`);
      console.log(`Enter code: ${user_code}`);
    });

    this.twitch.on('logged_in', ({ userId }) => {
      console.log(`\n✓ Logged in as user ${userId}`);
    });
  }

  async showHelp() {
    console.log('\nAvailable commands:');
    console.log('  help       - Show this help message');
    console.log('  status     - Show current mining status');
    console.log('  inventory  - Show available drops');
    console.log('  channels   - Show tracked channels');
    console.log('  start      - Start mining');
    console.log('  stop       - Stop mining');
    console.log('  quit/exit  - Exit the program');
  }

  async showStatus() {
    const status = {
      state: this.twitch.state,
      watching: this.twitch.watchingChannel?.name || 'None',
      inventory: this.twitch.inventory.length,
      channels: this.twitch.channels.size,
      drops: this.twitch.drops.size,
    };

    console.log('\nStatus:');
    console.log(`  State: ${status.state}`);
    console.log(`  Watching: ${status.watching}`);
    console.log(`  Campaigns: ${status.inventory}`);
    console.log(`  Channels: ${status.channels}`);
    console.log(`  Drops: ${status.drops}`);
  }

  async showInventory() {
    if (this.twitch.inventory.length === 0) {
      console.log('\nNo active campaigns');
      return;
    }

    console.log('\nActive Campaigns:');
    for (const campaign of this.twitch.inventory) {
      console.log(`\n  ${campaign.name}`);
      console.log(`    Game: ${campaign.game?.name || 'Unknown'}`);
      console.log(`    Status: ${campaign.active ? 'Active' : campaign.upcoming ? 'Upcoming' : 'Expired'}`);
      console.log(`    Drops: ${campaign.drops.length}`);

      for (const drop of campaign.drops) {
        const progress = `${drop.currentMinutes}/${drop.requiredMinutes}`;
        console.log(`      - ${drop.name}: ${progress} minutes ${drop.claimed ? '✓' : ''}`);
      }
    }
  }

  async showChannels() {
    if (this.twitch.channels.size === 0) {
      console.log('\nNo tracked channels');
      return;
    }

    console.log('\nTracked Channels:');
    for (const channel of this.twitch.channels.values()) {
      const status = channel.online ? 'Online' : 'Offline';
      const game = channel.game?.name || 'N/A';
      const viewers = channel.viewers || 0;
      const drops = channel.dropsEnabled ? '✓' : '✗';

      console.log(`  ${channel.name} - ${status} - ${game} - ${viewers} viewers - Drops: ${drops}`);
    }
  }

  async startMining() {
    if (this.twitch.state !== State.IDLE) {
      console.log('Already running');
      return;
    }

    try {
      await this.twitch.initialize();
      this.twitch.run().catch(console.error);
    } catch (error) {
      console.error('Failed to start:', error.message);
    }
  }

  async stopMining() {
    this.twitch.close();
    console.log('Mining stopped');
  }

  async quit() {
    console.log('\nShutting down...');
    await this.twitch.shutdown();
    this.rl.close();
    process.exit(0);
  }

  start() {
    console.log('\nTwitch Drops Miner - CLI Edition');
    console.log('Type "help" for available commands\n');
    this.rl.prompt();
  }
}

async function main() {
  console.log('Initializing...');

  // Load configuration
  await config.loadConfig();
  await config.loadSettings();

  const twitch = new TwitchClient();
  const cli = new CLIInterface(twitch);
  cli.start();
}

main().catch(console.error);
