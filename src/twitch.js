import axios from 'axios';
import { EventEmitter } from 'events';
import { config } from './config.js';
import {
  GQL_OPERATIONS,
  ClientType,
  State,
  MAX_CHANNELS,
  WATCH_INTERVAL,
  WEBSOCKET_TOPICS,
} from './constants.js';
import { WebsocketPool } from './websocket.js';
import { Channel } from './channel.js';
import { InventoryManager } from './inventory.js';
import { createNonce, CHARS_HEX_LOWER, chunk, ExponentialBackoff, RateLimiter } from './utils.js';

class AuthState {
  constructor(twitch) {
    this.twitch = twitch;
    this.userId = null;
    this.deviceId = null;
    this.sessionId = null;
    this.accessToken = null;
    this.clientVersion = null;
    this.loggedIn = false;
  }

  clear() {
    this.userId = null;
    this.deviceId = null;
    this.sessionId = null;
    this.accessToken = null;
    this.clientVersion = null;
    this.loggedIn = false;
  }

  hasAttrs(...attrs) {
    return attrs.every(attr => this[attr] !== null);
  }

  headers({ userAgent = '', gql = false } = {}) {
    const clientInfo = ClientType.ANDROID_APP;
    const headers = {
      'Accept': '*/*',
      'Accept-Encoding': 'gzip',
      'Accept-Language': 'en-US',
      'Pragma': 'no-cache',
      'Cache-Control': 'no-cache',
      'Client-Id': clientInfo.CLIENT_ID,
    };

    if (userAgent) {
      headers['User-Agent'] = userAgent;
    }
    if (this.sessionId) {
      headers['Client-Session-Id'] = this.sessionId;
    }
    if (this.deviceId) {
      headers['X-Device-Id'] = this.deviceId;
    }
    if (gql) {
      headers['Origin'] = clientInfo.CLIENT_URL;
      headers['Referer'] = clientInfo.CLIENT_URL;
      headers['Authorization'] = `OAuth ${this.accessToken}`;
    }

    return headers;
  }

  async oauthLogin() {
    const clientInfo = ClientType.ANDROID_APP;
    const headers = {
      'Accept': 'application/json',
      'Accept-Encoding': 'gzip',
      'Accept-Language': 'en-US',
      'Cache-Control': 'no-cache',
      'Client-Id': clientInfo.CLIENT_ID,
      'Host': 'id.twitch.tv',
      'Origin': clientInfo.CLIENT_URL,
      'Pragma': 'no-cache',
      'Referer': clientInfo.CLIENT_URL,
      'User-Agent': clientInfo.USER_AGENT,
      'X-Device-Id': this.deviceId,
    };

    const payload = {
      client_id: clientInfo.CLIENT_ID,
      scopes: '',
    };

    while (true) {
      try {
        const response = await axios.post(
          'https://id.twitch.tv/oauth2/device',
          payload,
          { headers }
        );

        const { device_code, user_code, interval, verification_uri, expires_in } = response.data;
        const expiresAt = Date.now() + expires_in * 1000;

        // Emit code for user to enter
        this.twitch.emit('login_required', { verification_uri, user_code });

        // Wait for user to enter code
        await new Promise((resolve, reject) => {
          this.twitch.once('code_entered', resolve);
          setTimeout(() => reject(new Error('Login timeout')), expires_in * 1000);
        });

        const tokenPayload = {
          client_id: clientInfo.CLIENT_ID,
          device_code,
          grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
        };

        while (true) {
          await new Promise(resolve => setTimeout(resolve, interval * 1000));

          try {
            const tokenResponse = await axios.post(
              'https://id.twitch.tv/oauth2/token',
              tokenPayload,
              { headers }
            );

            if (tokenResponse.status === 200) {
              this.accessToken = tokenResponse.data.access_token;
              return this.accessToken;
            }
          } catch (error) {
            if (error.response?.status !== 400) {
              throw error;
            }
            // Continue polling if user hasn't entered code yet
          }
        }
      } catch (error) {
        if (error.response?.status === 400) {
          // Device code expired, request new one
          continue;
        }
        throw error;
      }
    }
  }

  async validate() {
    if (!this.sessionId) {
      this.sessionId = createNonce(CHARS_HEX_LOWER, 16);
    }

    if (!this.hasAttrs('deviceId', 'accessToken', 'userId')) {
      const clientInfo = ClientType.ANDROID_APP;

      if (!this.deviceId) {
        try {
          const response = await axios.get(clientInfo.CLIENT_URL, {
            headers: this.headers(),
          });

          // Extract device ID from cookies
          const setCookie = response.headers['set-cookie'];
          if (setCookie) {
            const cookieStr = Array.isArray(setCookie) ? setCookie.join('; ') : setCookie;
            const match = cookieStr.match(/unique_id=([^;]+)/);
            if (match) {
              this.deviceId = match[1];
            }
          }
        } catch (error) {
          console.error('Failed to get device ID:', error.message);
          throw error;
        }
      }

      if (!this.hasAttrs('accessToken', 'userId')) {
        // Try OAuth login
        this.accessToken = await this.oauthLogin();

        // Validate token
        const validateResponse = await axios.get('https://id.twitch.tv/oauth2/validate', {
          headers: { 'Authorization': `OAuth ${this.accessToken}` },
        });

        this.userId = validateResponse.data.user_id;
        this.loggedIn = true;
        this.twitch.emit('logged_in', { userId: this.userId });
      }
    }
  }

  invalidate() {
    this.accessToken = null;
  }
}

class TwitchClient extends EventEmitter {
  constructor() {
    super();
    this.settings = config.getAll();
    this.state = State.IDLE;
    this.stateChange = new EventEmitter();
    this.wantedGames = [];
    this.inventory = [];
    this.drops = new Map();
    this.campaigns = new Map();
    this.mntTriggers = [];
    this.gqlLimiter = new RateLimiter({ capacity: 5, window: 1000 });

    this.clientType = ClientType.ANDROID_APP;
    this.session = null;
    this.authState = new AuthState(this);

    this.channels = new Map();
    this.watchingChannel = null;
    this.watchingTask = null;
    this.watchingRestart = new EventEmitter();

    this.websocket = new WebsocketPool(this);
    this.mntTask = null;

    this.inventoryManager = new InventoryManager(this);

    this._setupAxios();
  }

  _setupAxios() {
    const connectionQuality = Math.max(1, Math.min(6, this.settings.connection_quality || 1));

    this.session = axios.create({
      timeout: 10000 * connectionQuality,
      headers: {
        'User-Agent': this.clientType.USER_AGENT,
      },
    });

    // Add proxy if configured
    if (this.settings.proxy) {
      this.session.defaults.proxy = this.settings.proxy;
    }
  }

  async initialize() {
    await this.authState.validate();
    await this.websocket.start();

    // Add default topics
    const userId = this.authState.userId;
    this.websocket.addTopics([
      { category: 'User', name: 'Drops', targetId: userId, process: this.processDrops.bind(this) },
      { category: 'User', name: 'Notifications', targetId: userId, process: this.processNotifications.bind(this) },
    ]);

    this.changeState(State.INVENTORY_FETCH);
  }

  changeState(state) {
    if (this.state !== State.EXIT) {
      this.state = state;
      this.stateChange.emit('change', state);
    }
  }

  async run() {
    this.emit('started');

    while (true) {
      try {
        await this._run();
        break;
      } catch (error) {
        if (error.message === 'ReloadRequest') {
          await this.shutdown();
          continue;
        } else if (error.message === 'ExitRequest') {
          break;
        }
        throw error;
      }
    }
  }

  async _run() {
    this.emit('state_change', this.state);

    while (true) {
      switch (this.state) {
        case State.IDLE:
          this.emit('idle');
          this.stopWatching();
          await new Promise(resolve => {
            const handler = () => {
              this.stateChange.removeListener('change', handler);
              resolve();
            };
            this.stateChange.on('change', handler);
          });
          break;

        case State.INVENTORY_FETCH:
          await this.websocket.start();
          await this.fetchInventory();
          this.changeState(State.GAMES_UPDATE);
          break;

        case State.GAMES_UPDATE:
          // Claim drops from expired and active campaigns
          for (const campaign of this.inventory) {
            if (!campaign.upcoming) {
              for (const drop of campaign.drops) {
                if (drop.canClaim) {
                  await drop.claim();
                }
              }
            }
          }

          // Figure out which games we want
          this.wantedGames = [];
          const exclude = new Set(this.settings.exclude || []);
          const priority = this.settings.priority || [];
          const priorityMode = this.settings.priority_mode;
          const priorityOnly = priorityMode === 'priority_only';

          const sortedCampaigns = [...this.inventory];

          if (!priorityOnly) {
            if (priorityMode === 'ending_soonest') {
              sortedCampaigns.sort((a, b) => a.endsAt - b.endsAt);
            } else if (priorityMode === 'low_availability') {
              sortedCampaigns.sort((a, b) => a.availability - b.availability);
            }
          }

          sortedCampaigns.sort((a, b) => {
            const aIndex = priority.indexOf(a.game.name);
            const bIndex = priority.indexOf(b.game.name);
            const aPriority = aIndex === -1 ? MAX_INT : aIndex;
            const bPriority = bIndex === -1 ? MAX_INT : bIndex;
            return aPriority - bPriority;
          });

          const nextHour = Date.now() + 3600000;
          for (const campaign of sortedCampaigns) {
            const game = campaign.game;
            if (
              !this.wantedGames.find(g => g.id === game.id) &&
              !exclude.has(game.name) &&
              (!priorityOnly || priority.includes(game.name)) &&
              campaign.canEarnWithin(nextHour)
            ) {
              this.wantedGames.push(game);
            }
          }

          this.restartWatching();
          this.changeState(State.CHANNELS_CLEANUP);
          break;

        case State.CHANNELS_CLEANUP:
          this.emit('cleanup');
          // Remove channels that are offline or not streaming wanted games
          const toRemove = [];
          for (const [id, channel] of this.channels) {
            if (!channel.aclBased && (!channel.online || !channel.game || !this.wantedGames.find(g => g.id === channel.game.id))) {
              toRemove.push(channel);
            }
          }

          if (toRemove.length > 0) {
            for (const channel of toRemove) {
              this.channels.delete(channel.id);
            }
          }

          if (this.wantedGames.length > 0) {
            this.changeState(State.CHANNELS_FETCH);
          } else {
            this.emit('no_campaign');
            this.changeState(State.IDLE);
          }
          break;

        case State.CHANNELS_FETCH:
          this.emit('fetching_channels');

          // Gather channels from campaigns
          const newChannels = new Set();
          const aclChannels = new Set();
          const noAclGames = new Set();

          for (const campaign of this.inventory) {
            if (campaign.game && this.wantedGames.find(g => g.id === campaign.game.id) && campaign.canEarnWithin(Date.now() + 3600000)) {
              if (campaign.allowedChannels && campaign.allowedChannels.length > 0) {
                for (const ch of campaign.allowedChannels) {
                  aclChannels.add(ch);
                }
              } else {
                noAclGames.add(campaign.game);
              }
            }
          }

          // Add live streams for games without ACL
          for (const game of noAclGames) {
            const streams = await this.getLiveStreams(game, { limit: 20, dropsEnabled: true });
            for (const stream of streams) {
              newChannels.add(stream);
            }
          }

          // Sort channels by priority and viewers
          const sortedChannels = Array.from(newChannels).sort((a, b) => {
            const aPriority = this.getPriority(a);
            const bPriority = this.getPriority(b);
            if (aPriority !== bPriority) return aPriority - bPriority;
            return (b.viewers || 0) - (a.viewers || 0);
          });

          // Limit to max channels
          const limitedChannels = sortedChannels.slice(0, MAX_CHANNELS);

          // Update channels
          this.channels.clear();
          for (const channel of limitedChannels) {
            this.channels.set(channel.id, channel);
          }

          this.changeState(State.CHANNEL_SWITCH);
          break;

        case State.CHANNEL_SWITCH:
          this.emit('switching');

          // Find best channel to watch
          let newWatching = null;
          for (const channel of this.channels.values()) {
            if (this.canWatch(channel) && this.shouldSwitch(channel)) {
              newWatching = channel;
              break;
            }
          }

          if (newWatching) {
            this.watch(newWatching);
          } else if (this.watchingChannel && this.canWatch(this.watchingChannel)) {
            // Continue watching current channel
          } else {
            this.emit('no_channel');
            this.changeState(State.IDLE);
          }
          break;

        case State.EXIT:
          this.emit('exiting');
          return;
      }

      // Wait for state change
      await new Promise(resolve => {
        const handler = () => {
          this.stateChange.removeListener('change', handler);
          resolve();
        };
        this.stateChange.on('change', handler);
      });
    }
  }

  getPriority(channel) {
    if (!channel.game) return MAX_INT;
    const index = this.wantedGames.findIndex(g => g.id === channel.game.id);
    return index === -1 ? MAX_INT : index;
  }

  canWatch(channel) {
    if (!channel.online) return false;

    for (const campaign of this.inventory) {
      if (campaign.canEarn(channel)) {
        return true;
      }
    }
    return false;
  }

  shouldSwitch(channel) {
    if (!this.watchingChannel) return true;

    const channelPriority = this.getPriority(channel);
    const watchingPriority = this.getPriority(this.watchingChannel);

    return (
      channelPriority < watchingPriority ||
      (channelPriority === watchingPriority && channel.aclBased && !this.watchingChannel.aclBased)
    );
  }

  watch(channel) {
    this.watchingChannel = channel;
    this.emit('watching', channel);

    // Start watch loop
    if (this.watchingTask) {
      this.watchingTask.cancel?.();
    }
    this.watchingTask = this._watchLoop();
  }

  stopWatching() {
    this.watchingChannel = null;
    if (this.watchingTask) {
      this.watchingTask.cancel?.();
      this.watchingTask = null;
    }
  }

  restartWatching() {
    this.watchingRestart.emit('restart');
  }

  async _watchLoop() {
    const interval = WATCH_INTERVAL;

    while (true) {
      if (!this.watchingChannel || !this.watchingChannel.online) {
        this.stopWatching();
        break;
      }

      // Send watch payload
      try {
        await this.watchingChannel.sendWatch();
      } catch (error) {
        this.emit('watch_error', error.message);
      }

      // Wait for progress update
      await new Promise(resolve => setTimeout(resolve, 20000));

      // Sleep until next interval
      await new Promise(resolve => {
        const timeout = setTimeout(resolve, interval);
        this.watchingRestart.once('restart', () => {
          clearTimeout(timeout);
          resolve();
        });
      });
    }
  }

  async fetchInventory() {
    this.emit('fetching_inventory');

    try {
      // Fetch in-progress campaigns
      const inventoryResponse = await this.gqlRequest(GQL_OPERATIONS.Inventory);
      const inventory = inventoryResponse.data?.currentUser?.inventory || {};
      const ongoingCampaigns = inventory.dropCampaignsInProgress || [];
      const claimedBenefits = {};

      if (inventory.gameEventDrops) {
        for (const benefit of inventory.gameEventDrops) {
          claimedBenefits[benefit.id] = new Date(benefit.lastAwardedAt);
        }
      }

      const inventoryData = {};
      for (const campaign of ongoingCampaigns) {
        inventoryData[campaign.id] = campaign;
      }

      // Fetch available campaigns
      const campaignsResponse = await this.gqlRequest(GQL_OPERATIONS.Campaigns);
      const availableList = campaignsResponse.data?.currentUser?.dropCampaigns || [];
      const applicableStatuses = ['ACTIVE', 'UPCOMING'];

      const availableCampaigns = {};
      for (const campaign of availableList) {
        if (applicableStatuses.includes(campaign.status)) {
          availableCampaigns[campaign.id] = campaign;
        }
      }

      // Merge inventory and available campaigns
      const mergedData = { ...inventoryData, ...availableCampaigns };

      // Create campaign objects
      this.inventory = [];
      this.drops.clear();

      for (const [id, campaignData] of Object.entries(mergedData)) {
        if (!campaignData.game) continue; // Skip invalid campaigns

        const campaign = this.inventoryManager.createCampaign(campaignData, claimedBenefits);
        this.inventory.push(campaign);
        this.campaigns.set(id, campaign);

        for (const drop of campaign.drops) {
          this.drops.set(drop.id, drop);
        }
      }

      // Sort campaigns
      this.inventory.sort((a, b) => {
        if (a.active !== b.active) return b.active - a.active;
        return (a.upcoming ? a.startsAt : a.endsAt) - (b.upcoming ? b.startsAt : b.endsAt);
      });

      this.emit('inventory_fetched', this.inventory);
    } catch (error) {
      this.emit('inventory_error', error);
      throw error;
    }
  }

  async getLiveStreams(game, { limit = 20, dropsEnabled = true } = {}) {
    const filters = dropsEnabled ? ['DROPS_ENABLED'] : [];

    const variables = {
      limit,
      slug: game.slug,
      options: {
        includeRestricted: ['SUB_ONLY_LIVE'],
        systemFilters: filters,
      },
    };

    const operation = {
      ...GQL_OPERATIONS.GameDirectory,
      variables,
    };

    const response = await this.gqlRequest(operation);

    if (response.data?.game?.streams?.edges) {
      return response.data.game.streams.edges
        .filter(edge => edge.node?.broadcaster)
        .map(edge => new Channel(this, edge.node, dropsEnabled));
    }

    return [];
  }

  async gqlRequest(operation) {
    await this.gqlLimiter.acquire();

    const backoff = new ExponentialBackoff({ base: 2, maximum: 60000 });
    let retry = true;

    for (const delay of backoff) {
      try {
        const headers = this.authState.headers({
          userAgent: this.clientType.USER_AGENT,
          gql: true,
        });

        const response = await this.session.post(
          'https://gql.twitch.tv/gql',
          Array.isArray(operation) ? operation : [operation],
          { headers }
        );

        const data = response.data;

        // Handle errors
        if (Array.isArray(data)) {
          for (const item of data) {
            if (item.errors) {
              throw new Error(item.errors[0]?.message || 'GQL Error');
            }
          }
          return Array.isArray(operation) ? data : data[0];
        }

        if (data.errors) {
          throw new Error(data.errors[0]?.message || 'GQL Error');
        }

        return data;
      } catch (error) {
        if (!retry || error.message.includes('server error')) {
          throw error;
        }
        retry = false;
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }

    throw new Error('GQL request failed after retries');
  }

  async processDrops(userId, message) {
    const msgType = message.type;
    if (msgType !== 'drop-progress' && msgType !== 'drop-claim') {
      return;
    }

    const dropId = message.data.drop_id;
    const drop = this.drops.get(dropId);

    if (msgType === 'drop-claim') {
      if (drop) {
        await drop.claim();
        this.emit('drop_claimed', dropId);
        this.changeState(State.INVENTORY_FETCH);
      }
      return;
    }

    // drop-progress
    if (drop && this.watchingChannel && drop.canEarn(this.watchingChannel)) {
      drop.updateMinutes(message.data.current_progress_min);
      this.emit('drop_progress', { dropId, progress: message.data.current_progress_min });
    }
  }

  async processNotifications(userId, message) {
    if (message.type === 'create-notification') {
      const data = message.data.notification;
      if (['user_drop_reward_reminder_notification', 'quests_viewer_reward_campaign_earned_emote'].includes(data.type)) {
        this.changeState(State.INVENTORY_FETCH);

        // Delete notification
        try {
          await this.gqlRequest({
            ...GQL_OPERATIONS.NotificationsDelete,
            variables: { input: { id: data.id } },
          });
        } catch (error) {
          console.error('Failed to delete notification:', error);
        }
      }
    }
  }

  async shutdown() {
    this.stopWatching();

    if (this.mntTask) {
      this.mntTask.cancel?.();
      this.mntTask = null;
    }

    await this.websocket.stop();

    this.drops.clear();
    this.channels.clear();
    this.inventory = [];
    this.authState.clear();
    this.wantedGames = [];
    this.mntTriggers = [];

    this.emit('shutdown');
  }

  close() {
    this.changeState(State.EXIT);
  }
}

export { TwitchClient, AuthState };
export default TwitchClient;
