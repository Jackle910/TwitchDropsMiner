import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Base paths
export const WORKING_DIR = process.cwd();
export const CACHE_PATH = path.join(WORKING_DIR, 'cache');
export const LOG_PATH = path.join(WORKING_DIR, 'log.txt');
export const COOKIES_PATH = path.join(WORKING_DIR, 'cookies.json');
export const SETTINGS_PATH = path.join(WORKING_DIR, 'settings.json');
export const CONFIG_PATH = path.join(WORKING_DIR, 'config.yaml');

// Constants
export const MAX_INT = Number.MAX_SAFE_INTEGER;
export const BASE_TOPICS = 2;
export const MAX_WEBSOCKETS = 8;
export const WS_TOPICS_LIMIT = 50;
export const TOPICS_PER_CHANNEL = 2;
export const MAX_TOPICS = (MAX_WEBSOCKETS * WS_TOPICS_LIMIT) - BASE_TOPICS;
export const MAX_CHANNELS = Math.floor(MAX_TOPICS / TOPICS_PER_CHANNEL);

// Intervals and delays
export const PING_INTERVAL = 3 * 60 * 1000; // 3 minutes
export const PING_TIMEOUT = 10 * 1000; // 10 seconds
export const ONLINE_DELAY = 120 * 1000; // 120 seconds
export const WATCH_INTERVAL = 59 * 1000; // 59 seconds

// Default language
export const DEFAULT_LANG = 'English';

// Priority modes
export const PriorityMode = {
  PRIORITY_ONLY: 'priority_only',
  ENDING_SOONEST: 'ending_soonest',
  LOW_AVAILABILITY: 'low_availability',
};

// Client types
export const ClientType = {
  WEB: {
    CLIENT_URL: 'https://www.twitch.tv',
    CLIENT_ID: 'kimne78kx3ncx6brgo4mv6wki5h1ko',
    USER_AGENT: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36',
  },
  MOBILE_WEB: {
    CLIENT_URL: 'https://m.twitch.tv',
    CLIENT_ID: 'r8s4dac0uhzifbpu9sjdiwzctle17ff',
    USER_AGENT: 'Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.7204.158 Mobile Safari/537.36',
  },
  ANDROID_APP: {
    CLIENT_URL: 'https://www.twitch.tv',
    CLIENT_ID: 'kd1unb4b3q4t58fwlpcbzcbnm76a8fp',
    USER_AGENT: 'Dalvik/2.1.0 (Linux; U; Android 16; SM-S911B Build/TP1A.220624.014) tv.twitch.android.app/25.3.0/2503006',
  },
};

// GQL Operations
export const GQL_OPERATIONS = {
  GetStreamInfo: {
    operationName: 'VideoPlayerStreamInfoOverlayChannel',
    extensions: {
      persistedQuery: {
        version: 1,
        sha256Hash: '198492e0857f6aedead9665c81c5a06d67b25b58034649687124083ff288597d',
      },
    },
  },
  ClaimCommunityPoints: {
    operationName: 'ClaimCommunityPoints',
    extensions: {
      persistedQuery: {
        version: 1,
        sha256Hash: '46aaeebe02c99afdf4fc97c7c0cba964124bf6b0af229395f1f6d1feed05b3d0',
      },
    },
  },
  ClaimDrop: {
    operationName: 'DropsPage_ClaimDropRewards',
    extensions: {
      persistedQuery: {
        version: 1,
        sha256Hash: 'a455deea71bdc9015b78eb49f4acfbce8baa7ccbedd28e549bb025bd0f751930',
      },
    },
  },
  ChannelPointsContext: {
    operationName: 'ChannelPointsContext',
    extensions: {
      persistedQuery: {
        version: 1,
        sha256Hash: '374314de591e69925fce3ddc2bcf085796f56ebb8cad67a0daa3165c03adc345',
      },
    },
  },
  Inventory: {
    operationName: 'Inventory',
    extensions: {
      persistedQuery: {
        version: 1,
        sha256Hash: 'd86775d0ef16a63a33ad52e80eaff963b2d5b72fada7c991504a57496e1d8e4b',
      },
    },
    variables: {
      fetchRewardCampaigns: false,
    },
  },
  CurrentDrop: {
    operationName: 'DropCurrentSessionContext',
    extensions: {
      persistedQuery: {
        version: 1,
        sha256Hash: '4d06b702d25d652afb9ef835d2a550031f1cf762b193523a92166f40ea3d142b',
      },
    },
  },
  Campaigns: {
    operationName: 'ViewerDropsDashboard',
    extensions: {
      persistedQuery: {
        version: 1,
        sha256Hash: '5a4da2ab3d5b47c9f9ce864e727b2cb346af1e3ea8b897fe8f704a97ff017619',
      },
    },
    variables: {
      fetchRewardCampaigns: false,
    },
  },
  CampaignDetails: {
    operationName: 'DropCampaignDetails',
    extensions: {
      persistedQuery: {
        version: 1,
        sha256Hash: '039277bf98f3130929262cc7c6efd9c141ca3749cb6dca442fc8ead9a53f77c1',
      },
    },
  },
  AvailableDrops: {
    operationName: 'DropsHighlightService_AvailableDrops',
    extensions: {
      persistedQuery: {
        version: 1,
        sha256Hash: '782dad0f032942260171d2d80a654f88bdd0c5a9dddc392e9bc92218a0f42d20',
      },
    },
  },
  PlaybackAccessToken: {
    operationName: 'PlaybackAccessToken',
    extensions: {
      persistedQuery: {
        version: 1,
        sha256Hash: 'ed230aa1e33e07eebb8928504583da78a5173989fadfb1ac94be06a04f3cdbe9',
      },
    },
  },
  GameDirectory: {
    operationName: 'DirectoryPage_Game',
    extensions: {
      persistedQuery: {
        version: 1,
        sha256Hash: '76cb069d835b8a02914c08dc42c421d0dafda8af5b113a3f19141824b901402f',
      },
    },
  },
  SlugRedirect: {
    operationName: 'DirectoryGameRedirect',
    extensions: {
      persistedQuery: {
        version: 1,
        sha256Hash: '1f0300090caceec51f33c5e20647aceff9017f740f223c3c532ba6fa59f6b6cc',
      },
    },
  },
  NotificationsDelete: {
    operationName: 'OnsiteNotifications_DeleteNotification',
    extensions: {
      persistedQuery: {
        version: 1,
        sha256Hash: '13d463c831f28ffe17dccf55b3148ed8b3edbbd0ebadd56352f1ff0160616816',
      },
    },
  },
};

// Websocket topics
export const WEBSOCKET_TOPICS = {
  User: {
    Presence: 'presence',
    Drops: 'user-drop-events',
    Notifications: 'onsite-notifications',
    CommunityPoints: 'community-points-user-v1',
  },
  Channel: {
    Drops: 'channel-drop-events',
    StreamState: 'video-playback-by-id',
    StreamUpdate: 'broadcast-settings-update',
    CommunityPoints: 'community-points-channel-v1',
  },
};

// States
export const State = {
  IDLE: 'IDLE',
  INVENTORY_FETCH: 'INVENTORY_FETCH',
  GAMES_UPDATE: 'GAMES_UPDATE',
  CHANNELS_FETCH: 'CHANNELS_FETCH',
  CHANNELS_CLEANUP: 'CHANNELS_CLEANUP',
  CHANNEL_SWITCH: 'CHANNEL_SWITCH',
  EXIT: 'EXIT',
};
