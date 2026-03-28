import WebSocket from 'ws';
import { EventEmitter } from 'events';
import { WEBSOCKET_TOPICS, PING_INTERVAL, PING_TIMEOUT, MAX_WEBSOCKETS, WS_TOPICS_LIMIT } from './constants.js';
import { jsonMinify } from './utils.js';

class WebsocketConnection extends EventEmitter {
  constructor(twitch, index = 0) {
    super();
    this.twitch = twitch;
    this.index = index;
    this.ws = null;
    this.topics = new Map();
    this.connected = false;
    this.reconnectAttempts = 0;
    this.maxReconnectAttempts = 10;
    this.pingTimer = null;
    this.pongTimeout = null;
  }

  async connect() {
    return new Promise((resolve, reject) => {
      try {
        this.ws = new WebSocket('wss://pubsub-edge.twitch.tv/v1');

        this.ws.on('open', () => {
          this.connected = true;
          this.reconnectAttempts = 0;
          this.emit('connected');
          this.startPing();
          this.resubscribeTopics();
          resolve();
        });

        this.ws.on('message', (data) => {
          this.handleMessage(data);
        });

        this.ws.on('close', () => {
          this.connected = false;
          this.stopPing();
          this.emit('disconnected');
          this.reconnect();
        });

        this.ws.on('error', (error) => {
          this.emit('error', error);
          if (!this.connected) {
            reject(error);
          }
        });
      } catch (error) {
        reject(error);
      }
    });
  }

  handleMessage(data) {
    try {
      const message = JSON.parse(data.toString());
      const messageType = message.type;

      switch (messageType) {
        case 'MESSAGE':
          this.handlePubSubMessage(message);
          break;
        case 'PONG':
          this.handlePong();
          break;
        case 'RESPONSE':
          this.handleResponse(message);
          break;
        default:
          // Ignore unknown message types
          break;
      }
    } catch (error) {
      this.emit('message_error', error);
    }
  }

  handlePubSubMessage(message) {
    const data = message.data;
    if (!data) return;

    const topic = data.topic;
    const messageData = JSON.parse(data.message);

    // Find and call the topic processor
    for (const [topicId, topicInfo] of this.topics) {
      if (topic === topicId) {
        try {
          topicInfo.process(topicInfo.targetId, messageData);
        } catch (error) {
          this.emit('process_error', error);
        }
        break;
      }
    }
  }

  handlePong() {
    if (this.pongTimeout) {
      clearTimeout(this.pongTimeout);
      this.pongTimeout = null;
    }
  }

  handleResponse(message) {
    // Handle subscription confirmations, etc.
    if (message.error) {
      this.emit('response_error', message.error);
    }
  }

  addTopic(topic) {
    const topicId = this.buildTopicId(topic);
    this.topics.set(topicId, topic);

    if (this.connected) {
      this.subscribe(topic);
    }

    return topicId;
  }

  removeTopic(topicId) {
    const topic = this.topics.get(topicId);
    if (topic) {
      this.topics.delete(topicId);
      if (this.connected) {
        this.unsubscribe(topicId);
      }
    }
  }

  buildTopicId(topic) {
    const topics = WEBSOCKET_TOPICS[topic.category];
    if (!topics || !topics[topic.name]) {
      throw new Error(`Unknown topic: ${topic.category}.${topic.name}`);
    }
    return `${topics[topic.name]}.${topic.targetId}`;
  }

  subscribe(topic) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    const topicId = this.buildTopicId(topic);
    const authData = this.twitch.authState.accessToken ? {
      type: 'LISTEN',
      nonce: createNonce(),
      data: {
        topics: [topicId],
        auth_token: this.twitch.authState.accessToken,
      },
    } : {
      type: 'LISTEN',
      nonce: createNonce(),
      data: {
        topics: [topicId],
      },
    };

    this.ws.send(JSON.stringify(authData));
  }

  unsubscribe(topicId) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    this.ws.send(JSON.stringify({
      type: 'UNLISTEN',
      nonce: createNonce(),
      data: {
        topics: [topicId],
      },
    }));
  }

  resubscribeTopics() {
    for (const [topicId, topic] of this.topics) {
      this.subscribe(topic);
    }
  }

  startPing() {
    this.sendPing();
    this.pingTimer = setInterval(() => {
      this.sendPing();
    }, PING_INTERVAL);
  }

  stopPing() {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
    if (this.pongTimeout) {
      clearTimeout(this.pongTimeout);
      this.pongTimeout = null;
    }
  }

  sendPing() {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;

    this.ws.send(JSON.stringify({
      type: 'PING',
    }));

    // Set timeout for pong response
    if (this.pongTimeout) {
      clearTimeout(this.pongTimeout);
    }
    this.pongTimeout = setTimeout(() => {
      this.emit('ping_timeout');
      this.ws.close();
    }, PING_TIMEOUT);
  }

  async reconnect() {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      this.emit('reconnect_failed');
      return;
    }

    this.reconnectAttempts++;
    const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts), 30000);

    this.emit('reconnecting', { attempt: this.reconnectAttempts, delay });

    setTimeout(async () => {
      try {
        await this.connect();
      } catch (error) {
        // Reconnect will be triggered by close event
      }
    }, delay);
  }

  async disconnect() {
    this.stopPing();
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.connected = false;
  }
}

class WebsocketPool extends EventEmitter {
  constructor(twitch) {
    super();
    this.twitch = twitch;
    this.connections = [];
    this.allTopics = new Map();
  }

  async start() {
    if (this.connections.length === 0) {
      // Create initial connection
      const connection = new WebsocketConnection(this.twitch, 0);
      this.connections.push(connection);

      connection.on('connected', () => {
        this.emit('connected');
      });

      connection.on('disconnected', () => {
        this.emit('disconnected');
      });

      await connection.connect();
    }
  }

  addTopics(topics) {
    const addedTopics = [];

    for (const topic of topics) {
      const topicId = this.buildTopicId(topic);
      this.allTopics.set(topicId, topic);

      // Find connection with fewest topics
      let bestConnection = this.connections[0];
      let minTopics = bestConnection.topics.size;

      for (const connection of this.connections) {
        if (connection.topics.size < minTopics && connection.topics.size < WS_TOPICS_LIMIT) {
          bestConnection = connection;
          minTopics = connection.topics.size;
        }
      }

      // Add topic to best connection
      bestConnection.addTopic(topic);
      addedTopics.push(topicId);
    }

    return addedTopics;
  }

  removeTopics(topicIds) {
    for (const topicId of topicIds) {
      this.allTopics.delete(topicId);

      for (const connection of this.connections) {
        connection.removeTopic(topicId);
      }
    }
  }

  buildTopicId(topic) {
    const topics = WEBSOCKET_TOPICS[topic.category];
    if (!topics || !topics[topic.name]) {
      throw new Error(`Unknown topic: ${topic.category}.${topic.name}`);
    }
    return `${topics[topic.name]}.${topic.targetId}`;
  }

  async stop() {
    for (const connection of this.connections) {
      await connection.disconnect();
    }
    this.connections = [];
    this.allTopics.clear();
  }
}

function createNonce(length = 30) {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let result = '';
  for (let i = 0; i < length; i++) {
    result += chars[Math.floor(Math.random() * chars.length)];
  }
  return result;
}

export { WebsocketPool, WebsocketConnection };
export default WebsocketPool;
