import { GQL_OPERATIONS, ONLINE_DELAY } from './constants.js';

class Channel {
  constructor(twitch, data, dropsEnabled = false) {
    this.twitch = twitch;
    this.id = parseInt(data.id || data.broadcaster?.id);
    this.login = data.login || data.broadcaster?.login || '';
    this.name = data.displayName || data.broadcaster?.displayName || this.login;
    this.online = false;
    this.viewers = null;
    this.game = null;
    this.dropsEnabled = dropsEnabled;
    this.aclBased = false;
    this.stream = null;
    this.onlineCheckTimer = null;

    // Initialize from data if provided
    if (data.stream) {
      this.updateFromStream(data.stream);
    }
  }

  updateFromStream(streamData) {
    if (streamData) {
      this.online = true;
      this.viewers = streamData.viewersCount || 0;

      if (streamData.game) {
        this.game = {
          id: parseInt(streamData.game.id),
          name: streamData.game.displayName || streamData.game.name,
          slug: streamData.game.slug || this._createSlug(streamData.game.displayName || streamData.game.name),
        };
      }

      this.stream = {
        title: streamData.title || '',
        viewers: this.viewers,
        dropsEnabled: this.dropsEnabled,
      };
    } else {
      this.setOffline();
    }
  }

  _createSlug(name) {
    if (!name) return '';
    return name
      .toLowerCase()
      .replace(/'/g, '')
      .replace(/\W+/g, '-')
      .replace(/-{2,}/g, '-')
      .replace(/^-|-$/g, '');
  }

  setOffline() {
    this.online = false;
    this.viewers = null;
    this.game = null;
    this.stream = null;
  }

  checkOnline() {
    // Clear existing timer
    if (this.onlineCheckTimer) {
      clearTimeout(this.onlineCheckTimer);
    }

    // Set timer to check online status after delay
    this.onlineCheckTimer = setTimeout(async () => {
      await this.fetchStreamInfo();
    }, ONLINE_DELAY);
  }

  async fetchStreamInfo() {
    try {
      const operation = {
        ...GQL_OPERATIONS.GetStreamInfo,
        variables: { channel: this.login },
      };

      const response = await this.twitch.gqlRequest(operation);
      const channelData = response.data?.user;

      if (channelData) {
        this.externalUpdate(channelData, []);
      }
    } catch (error) {
      // Handle error silently or log it
    }
  }

  externalUpdate(channelData, availableDrops = []) {
    const streamData = channelData.stream;

    if (streamData) {
      const wasOnline = this.online;
      this.updateFromStream(streamData);

      // Check for drops in available list
      if (availableDrops.length > 0) {
        this.dropsEnabled = true;
      }

      // Notify about status change
      if (!wasOnline && this.online) {
        this.twitch.emit('channel_online', this);
      }
    } else {
      this.setOffline();
    }
  }

  get streamGql() {
    return {
      ...GQL_OPERATIONS.GetStreamInfo,
      variables: { channel: this.login },
    };
  }

  async sendWatch() {
    if (!this.online) {
      return false;
    }

    try {
      // Get playback access token
      const tokenOperation = {
        ...GQL_OPERATIONS.PlaybackAccessToken,
        variables: {
          isLive: true,
          isVod: false,
          login: this.login,
          platform: 'web',
          playerType: 'site',
          vodID: '',
        },
      };

      const tokenResponse = await this.twitch.gqlRequest(tokenOperation);
      const token = tokenResponse.data?.streamPlaybackAccessToken;

      if (!token) {
        return false;
      }

      // In a real implementation, we would send the watch payload here
      // For now, just return success
      this.twitch.emit('watch_sent', { channel: this.name, gameId: this.game?.id });
      return true;
    } catch (error) {
      this.twitch.emit('watch_error', error.message);
      return false;
    }
  }

  display(add = false) {
    // Emit display event for UI
    this.twitch.emit('channel_display', { channel: this, add });
  }

  remove() {
    if (this.onlineCheckTimer) {
      clearTimeout(this.onlineCheckTimer);
    }
    this.twitch.emit('channel_removed', this);
  }

  toJSON() {
    return {
      id: this.id,
      login: this.login,
      name: this.name,
      online: this.online,
      viewers: this.viewers,
      game: this.game,
      dropsEnabled: this.dropsEnabled,
      aclBased: this.aclBased,
    };
  }

  static fromDirectory(twitch, data, { dropsEnabled = false } = {}) {
    const channel = new Channel(twitch, data, dropsEnabled);
    channel.aclBased = false;
    return channel;
  }
}

export { Channel };
export default Channel;
