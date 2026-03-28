import fs from 'fs/promises';
import yaml from 'js-yaml';
import path from 'path';
import { CONFIG_PATH, SETTINGS_PATH, DEFAULT_LANG, PriorityMode } from './constants.js';

const defaultSettings = {
  proxy: '',
  language: DEFAULT_LANG,
  dark_mode: false,
  exclude: [],
  priority: [],
  autostart_tray: false,
  connection_quality: 1,
  tray_notifications: true,
  enable_badges_emotes: false,
  available_drops_check: false,
  priority_mode: PriorityMode.PRIORITY_ONLY,
};

class Config {
  constructor() {
    this.settings = { ...defaultSettings };
    this.config = {};
  }

  async loadConfig(configPath = CONFIG_PATH) {
    try {
      const configContent = await fs.readFile(configPath, 'utf-8');
      this.config = yaml.load(configContent) || {};

      // Map YAML fields to settings
      const fieldMapping = {
        proxy: (v) => v || '',
        language: (v) => v || DEFAULT_LANG,
        dark_mode: (v) => Boolean(v),
        exclude: (v) => Array.isArray(v) ? v : [],
        priority: (v) => Array.isArray(v) ? v : [],
        autostart_tray: (v) => Boolean(v),
        connection_quality: (v) => Math.max(1, Math.min(6, parseInt(v) || 1)),
        tray_notifications: (v) => Boolean(v),
        enable_badges_emotes: (v) => Boolean(v),
        available_drops_check: (v) => Boolean(v),
        priority_mode: (v) => {
          const mode = String(v).toUpperCase();
          if (mode === 'ENDING_SOONEST') return PriorityMode.ENDING_SOONEST;
          if (mode === 'LOW_AVAILABILITY') return PriorityMode.LOW_AVAILABILITY;
          return PriorityMode.PRIORITY_ONLY;
        },
      };

      for (const [key, converter] of Object.entries(fieldMapping)) {
        if (key in this.config) {
          try {
            this.settings[key] = converter(this.config[key]);
          } catch (error) {
            console.warn(`Failed to convert config value for ${key}:`, error);
          }
        }
      }
    } catch (error) {
      if (error.code !== 'ENOENT') {
        console.warn('Failed to load config file:', error.message);
      }
    }

    return this.settings;
  }

  async loadSettings(settingsPath = SETTINGS_PATH) {
    try {
      const settingsContent = await fs.readFile(settingsPath, 'utf-8');
      const loadedSettings = JSON.parse(settingsContent);
      this.settings = { ...defaultSettings, ...loadedSettings };
    } catch (error) {
      if (error.code !== 'ENOENT') {
        console.warn('Failed to load settings file:', error.message);
      }
      // Use defaults if file doesn't exist
      this.settings = { ...defaultSettings };
    }

    return this.settings;
  }

  async saveSettings(settingsPath = SETTINGS_PATH) {
    try {
      await fs.writeFile(settingsPath, JSON.stringify(this.settings, null, 2), 'utf-8');
    } catch (error) {
      console.error('Failed to save settings:', error.message);
      throw error;
    }
  }

  get(key) {
    return this.settings[key];
  }

  set(key, value) {
    this.settings[key] = value;
  }

  getAll() {
    return { ...this.settings };
  }

  update(newSettings) {
    this.settings = { ...this.settings, ...newSettings };
  }
}

// Export singleton instance
export const config = new Config();
export default config;
