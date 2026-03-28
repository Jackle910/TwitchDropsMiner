import crypto from 'crypto';

export const CHARS_ASCII = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
export const CHARS_HEX_LOWER = '0123456789abcdef';
export const CHARS_HEX_UPPER = '0123456789ABCDEF';

export function createNonce(chars, length) {
  const bytes = crypto.randomBytes(length);
  let result = '';
  for (let i = 0; i < length; i++) {
    result += chars[bytes[i] % chars.length];
  }
  return result;
}

export function chunk(array, chunkLength) {
  const result = [];
  for (let i = 0; i < array.length; i += chunkLength) {
    result.push(array.slice(i, i + chunkLength));
  }
  return result;
}

export function timestamp(dateString) {
  return new Date(dateString);
}

export function deduplicate(array) {
  return [...new Set(array)];
}

export class ExponentialBackoff {
  constructor({ base = 2, variance = 0.1, shift = 0, maximum = 300000 } = {}) {
    if (base <= 1) {
      throw new Error('Base has to be greater than 1');
    }
    this.steps = 0;
    this.base = base;
    this.shift = shift;
    this.maximum = maximum;

    if (Array.isArray(variance)) {
      this.varianceMin = variance[0];
      this.varianceMax = variance[1];
    } else {
      this.varianceMin = 1 - variance;
      this.varianceMax = 1 + variance;
    }
  }

  get exp() {
    return Math.max(0, this.steps - 1);
  }

  [Symbol.iterator]() {
    return this;
  }

  next() {
    const value = (
      Math.pow(this.base, this.steps) *
      (this.varianceMin + Math.random() * (this.varianceMax - this.varianceMin)) +
      this.shift
    );

    const result = Math.min(value, this.maximum);
    this.steps++;
    return { value: result, done: false };
  }

  reset() {
    this.steps = 0;
  }
}

export class RateLimiter {
  constructor({ capacity, window }) {
    this.total = 0;
    this.concurrent = 0;
    this.window = window;
    this.capacity = capacity;
    this.resetTask = null;
    this.queue = [];
  }

  _canProceed() {
    return Math.max(this.total, this.concurrent) < this.capacity;
  }

  async acquire() {
    return new Promise((resolve) => {
      const check = () => {
        if (this._canProceed()) {
          this.total++;
          this.concurrent++;

          if (this.resetTask === null) {
            this.resetTask = setTimeout(() => this._reset(), this.window);
          }

          resolve();
        } else {
          setTimeout(check, 100);
        }
      };
      check();
    });
  }

  async release() {
    this.concurrent--;
  }

  async _reset() {
    this.resetTask = null;
    this.total = 0;
  }
}

export class AwaitableValue {
  constructor() {
    this.value = null;
    this.hasValue = false;
    this.resolvers = [];
  }

  wait() {
    if (this.hasValue) {
      return Promise.resolve(this.value);
    }
    return new Promise(resolve => {
      this.resolvers.push(resolve);
    });
  }

  getWithDefault(defaultValue) {
    return this.hasValue ? this.value : defaultValue;
  }

  set(value) {
    this.value = value;
    this.hasValue = true;
    for (const resolver of this.resolvers) {
      resolver(value);
    }
    this.resolvers = [];
  }

  clear() {
    this.value = null;
    this.hasValue = false;
    this.resolvers = [];
  }
}

export function jsonMinify(data) {
  return JSON.stringify(data, null, 0);
}

export function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export class Game {
  static SPECIAL_EVENTS_GAME_ID = 509663;

  constructor(data) {
    this.id = parseInt(data.id);
    this.name = data.displayName || data.name;
    this.slug = data.slug || this._createSlug(this.name);
  }

  _createSlug(name) {
    return name
      .toLowerCase()
      .replace(/'/g, '')
      .replace(/\W+/g, '-')
      .replace(/-{2,}/g, '-')
      .replace(/^-|-$/g, '');
  }

  isSpecialEvents() {
    return this.id === Game.SPECIAL_EVENTS_GAME_ID;
  }

  toString() {
    return this.name;
  }

  toJSON() {
    return {
      id: this.id,
      name: this.name,
      slug: this.slug,
    };
  }
}
