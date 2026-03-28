import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import path from 'path';
import { fileURLToPath } from 'url';
import { config } from './config.js';
import TwitchClient from './twitch.js';
import { State } from './constants.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

class WebServer {
  constructor(port = 3000) {
    this.app = express();
    this.port = port;
    this.twitch = new TwitchClient();
    this.setupMiddleware();
    this.setupRoutes();
  }

  setupMiddleware() {
    this.app.use(cors());
    this.app.use(express.json());
    this.app.use(express.urlencoded({ extended: true }));
    this.app.use(cookieParser());
    this.app.use(express.static(path.join(__dirname, '../public')));
  }

  setupRoutes() {
    // API Routes
    const apiRouter = express.Router();

    // Config endpoints
    apiRouter.get('/config', async (req, res) => {
      try {
        const settings = config.getAll();
        res.json({ success: true, data: settings });
      } catch (error) {
        res.status(500).json({ success: false, error: error.message });
      }
    });

    apiRouter.post('/config', async (req, res) => {
      try {
        const newSettings = req.body;
        config.update(newSettings);
        await config.saveSettings();

        // Update twitch client settings
        this.twitch.settings = config.getAll();

        res.json({ success: true, data: config.getAll() });
      } catch (error) {
        res.status(500).json({ success: false, error: error.message });
      }
    });

    // Status endpoint
    apiRouter.get('/status', (req, res) => {
      const status = {
        state: this.twitch.state,
        watching: this.twitch.watchingChannel?.toJSON() || null,
        inventory: this.twitch.inventory.length,
        channels: this.twitch.channels.size,
        drops: this.twitch.drops.size,
      };
      res.json({ success: true, data: status });
    });

    // Inventory endpoint
    apiRouter.get('/inventory', (req, res) => {
      const inventory = this.twitch.inventory.map(campaign => campaign.toJSON());
      res.json({ success: true, data: inventory });
    });

    // Channels endpoint
    apiRouter.get('/channels', (req, res) => {
      const channels = Array.from(this.twitch.channels.values()).map(ch => ch.toJSON());
      res.json({ success: true, data: channels });
    });

    // Start mining
    apiRouter.post('/start', async (req, res) => {
      try {
        if (this.twitch.state === State.EXIT) {
          return res.status(400).json({ success: false, error: 'Client is shutting down' });
        }

        if (!this.twitch.authState.loggedIn) {
          await this.twitch.initialize();
        }

        this.twitch.run().catch(error => {
          console.error('Mining error:', error);
        });

        res.json({ success: true, message: 'Mining started' });
      } catch (error) {
        res.status(500).json({ success: false, error: error.message });
      }
    });

    // Stop mining
    apiRouter.post('/stop', async (req, res) => {
      try {
        this.twitch.close();
        res.json({ success: true, message: 'Mining stopped' });
      } catch (error) {
        res.status(500).json({ success: false, error: error.message });
      }
    });

    // Login endpoint
    apiRouter.post('/login', async (req, res) => {
      try {
        const { code } = req.body;

        if (!code) {
          return res.status(400).json({ success: false, error: 'Code is required' });
        }

        // Emit the entered code
        this.twitch.emit('code_entered', code);

        res.json({ success: true, message: 'Code submitted' });
      } catch (error) {
        res.status(500).json({ success: false, error: error.message });
      }
    });

    // Claim drop
    apiRouter.post('/claim/:dropId', async (req, res) => {
      try {
        const dropId = req.params.dropId;
        const drop = this.twitch.drops.get(dropId);

        if (!drop) {
          return res.status(404).json({ success: false, error: 'Drop not found' });
        }

        const success = await drop.claim();
        res.json({ success, message: success ? 'Drop claimed' : 'Claim failed' });
      } catch (error) {
        res.status(500).json({ success: false, error: error.message });
      }
    });

    this.app.use('/api', apiRouter);

    // Serve index.html for all other routes (SPA support)
    this.app.get('*', (req, res) => {
      res.sendFile(path.join(__dirname, '../public/index.html'));
    });

    // Setup WebSocket events for real-time updates
    this.setupTwitchEvents();
  }

  setupTwitchEvents() {
    this.twitch.on('login_required', ({ verification_uri, user_code }) => {
      this.broadcast('login_required', { verification_uri, user_code });
    });

    this.twitch.on('logged_in', ({ userId }) => {
      this.broadcast('logged_in', { userId });
    });

    this.twitch.on('started', () => {
      this.broadcast('started');
    });

    this.twitch.on('idle', () => {
      this.broadcast('idle');
    });

    this.twitch.on('watching', (channel) => {
      this.broadcast('watching', channel.toJSON());
    });

    this.twitch.on('drop_progress', ({ dropId, progress }) => {
      this.broadcast('drop_progress', { dropId, progress });
    });

    this.twitch.on('drop_claimed', (dropId) => {
      this.broadcast('drop_claimed', { dropId });
    });

    this.twitch.on('inventory_fetched', (inventory) => {
      this.broadcast('inventory_fetched', inventory.map(c => c.toJSON()));
    });

    this.twitch.on('state_change', (state) => {
      this.broadcast('state_change', { state });
    });

    this.twitch.on('no_campaign', () => {
      this.broadcast('no_campaign');
    });

    this.twitch.on('no_channel', () => {
      this.broadcast('no_channel');
    });
  }

  broadcast(event, data) {
    // Store latest broadcast for new clients
    this.lastBroadcast = { event, data, timestamp: Date.now() };
  }

  async start() {
    // Load configuration
    await config.loadConfig();
    await config.loadSettings();

    return new Promise((resolve, reject) => {
      this.server = this.app.listen(this.port, () => {
        console.log(`Web server running on http://localhost:${this.port}`);
        console.log(`Configuration UI available at http://localhost:${this.port}`);
        resolve();
      }).on('error', reject);
    });
  }

  async stop() {
    if (this.server) {
      await this.twitch.shutdown();
      this.server.close();
    }
  }
}

export { WebServer };
export default WebServer;
