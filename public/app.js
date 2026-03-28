// API Base URL
const API_BASE = '/api';

// Application state
const state = {
  config: {},
  status: {},
  inventory: [],
  channels: [],
  logs: [],
};

// DOM Elements
const elements = {
  tabs: document.querySelectorAll('.tab-btn'),
  tabContents: document.querySelectorAll('.tab-content'),
  configForm: document.getElementById('config-form'),
  resetBtn: document.getElementById('reset-btn'),
  startBtn: document.getElementById('start-btn'),
  stopBtn: document.getElementById('stop-btn'),
  loginSection: document.getElementById('login-section'),
  loginUrl: document.getElementById('login-url'),
  loginCode: document.getElementById('login-code'),
  loginCodeInput: document.getElementById('login-code-input'),
  submitCodeBtn: document.getElementById('submit-code-btn'),
  logContainer: document.getElementById('log-container'),
  inventoryList: document.getElementById('inventory-list'),
  channelsList: document.getElementById('channels-list'),
};

// Initialize application
async function init() {
  setupEventListeners();
  await loadConfig();
  await loadStatus();
  startPolling();
}

// Setup event listeners
function setupEventListeners() {
  // Tab switching
  elements.tabs.forEach(tab => {
    tab.addEventListener('click', () => switchTab(tab.dataset.tab));
  });

  // Form submission
  elements.configForm.addEventListener('submit', handleConfigSubmit);
  elements.resetBtn.addEventListener('click', handleReset);

  // Mining controls
  elements.startBtn.addEventListener('click', startMining);
  elements.stopBtn.addEventListener('click', stopMining);

  // Login code submission
  elements.submitCodeBtn.addEventListener('click', submitLoginCode);
  elements.loginCodeInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') submitLoginCode();
  });
}

// Tab switching
function switchTab(tabName) {
  elements.tabs.forEach(tab => tab.classList.remove('active'));
  elements.tabContents.forEach(content => content.classList.remove('active'));

  document.querySelector(`[data-tab="${tabName}"]`).classList.add('active');
  document.getElementById(tabName).classList.add('active');

  // Load data for the tab
  switch (tabName) {
    case 'inventory':
      loadInventory();
      break;
    case 'channels':
      loadChannels();
      break;
  }
}

// Load configuration
async function loadConfig() {
  try {
    const response = await fetch(`${API_BASE}/config`);
    const result = await response.json();

    if (result.success) {
      state.config = result.data;
      populateConfigForm();
    }
  } catch (error) {
    addLog('Failed to load configuration', 'error');
  }
}

// Populate form with config data
function populateConfigForm() {
  document.getElementById('language').value = state.config.language || 'English';
  document.getElementById('proxy').value = state.config.proxy || '';
  document.getElementById('priority_mode').value = state.config.priority_mode || 'priority_only';
  document.getElementById('priority').value = (state.config.priority || []).join(', ');
  document.getElementById('exclude').value = (state.config.exclude || []).join(', ');
  document.getElementById('connection_quality').value = state.config.connection_quality || 1;
  document.getElementById('enable_badges_emotes').checked = state.config.enable_badges_emotes || false;
  document.getElementById('available_drops_check').checked = state.config.available_drops_check || false;
}

// Handle config form submission
async function handleConfigSubmit(e) {
  e.preventDefault();

  const configData = {
    language: document.getElementById('language').value,
    proxy: document.getElementById('proxy').value,
    priority_mode: document.getElementById('priority_mode').value,
    priority: document.getElementById('priority').value.split(',').map(s => s.trim()).filter(s => s),
    exclude: document.getElementById('exclude').value.split(',').map(s => s.trim()).filter(s => s),
    connection_quality: parseInt(document.getElementById('connection_quality').value),
    enable_badges_emotes: document.getElementById('enable_badges_emotes').checked,
    available_drops_check: document.getElementById('available_drops_check').checked,
  };

  try {
    const response = await fetch(`${API_BASE}/config`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(configData),
    });

    const result = await response.json();

    if (result.success) {
      state.config = result.data;
      addLog('Configuration saved successfully', 'success');
    } else {
      addLog('Failed to save configuration: ' + result.error, 'error');
    }
  } catch (error) {
    addLog('Failed to save configuration: ' + error.message, 'error');
  }
}

// Handle reset
function handleReset() {
  if (confirm('Are you sure you want to reset all settings to defaults?')) {
    const defaultConfig = {
      language: 'English',
      proxy: '',
      priority_mode: 'priority_only',
      priority: [],
      exclude: [],
      connection_quality: 1,
      enable_badges_emotes: false,
      available_drops_check: false,
    };

    state.config = defaultConfig;
    populateConfigForm();
    addLog('Settings reset to defaults', 'warning');
  }
}

// Load status
async function loadStatus() {
  try {
    const response = await fetch(`${API_BASE}/status`);
    const result = await response.json();

    if (result.success) {
      state.status = result.data;
      updateStatusDisplay();
    }
  } catch (error) {
    console.error('Failed to load status:', error);
  }
}

// Update status display
function updateStatusDisplay() {
  document.getElementById('state-value').textContent = formatState(state.status.state);
  document.getElementById('watching-value').textContent = state.status.watching?.name || 'None';
  document.getElementById('campaigns-value').textContent = state.status.inventory || 0;
  document.getElementById('channels-value').textContent = state.status.channels || 0;
  document.getElementById('drops-value').textContent = state.status.drops || 0;
}

// Format state
function formatState(state) {
  const states = {
    'IDLE': 'Idle',
    'INVENTORY_FETCH': 'Fetching Inventory',
    'GAMES_UPDATE': 'Updating Games',
    'CHANNELS_FETCH': 'Fetching Channels',
    'CHANNELS_CLEANUP': 'Cleaning Up',
    'CHANNEL_SWITCH': 'Switching Channel',
    'EXIT': 'Exiting',
  };
  return states[state] || state;
}

// Start mining
async function startMining() {
  try {
    const response = await fetch(`${API_BASE}/start`, { method: 'POST' });
    const result = await response.json();

    if (result.success) {
      addLog('Mining started', 'success');
    } else {
      addLog('Failed to start mining: ' + result.error, 'error');
    }
  } catch (error) {
    addLog('Failed to start mining: ' + error.message, 'error');
  }
}

// Stop mining
async function stopMining() {
  try {
    const response = await fetch(`${API_BASE}/stop`, { method: 'POST' });
    const result = await response.json();

    if (result.success) {
      addLog('Mining stopped', 'info');
    } else {
      addLog('Failed to stop mining: ' + result.error, 'error');
    }
  } catch (error) {
    addLog('Failed to stop mining: ' + error.message, 'error');
  }
}

// Submit login code
async function submitLoginCode() {
  const code = elements.loginCodeInput.value.trim();

  if (!code) {
    addLog('Please enter a code', 'warning');
    return;
  }

  try {
    const response = await fetch(`${API_BASE}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    });

    const result = await response.json();

    if (result.success) {
      addLog('Code submitted successfully', 'success');
      elements.loginCodeInput.value = '';
      elements.loginSection.style.display = 'none';
    } else {
      addLog('Failed to submit code: ' + result.error, 'error');
    }
  } catch (error) {
    addLog('Failed to submit code: ' + error.message, 'error');
  }
}

// Load inventory
async function loadInventory() {
  try {
    const response = await fetch(`${API_BASE}/inventory`);
    const result = await response.json();

    if (result.success) {
      state.inventory = result.data;
      renderInventory();
    }
  } catch (error) {
    console.error('Failed to load inventory:', error);
  }
}

// Render inventory
function renderInventory() {
  if (state.inventory.length === 0) {
    elements.inventoryList.innerHTML = '<p>No active campaigns</p>';
    return;
  }

  elements.inventoryList.innerHTML = state.inventory.map(campaign => `
    <div class="campaign-card">
      <div class="campaign-header">
        <div>
          <div class="campaign-name">${campaign.name}</div>
          <div class="campaign-game">${campaign.game?.name || 'Unknown Game'}</div>
        </div>
        <span class="campaign-status ${getStatusClass(campaign)}">
          ${campaign.active ? 'Active' : campaign.upcoming ? 'Upcoming' : 'Expired'}
        </span>
      </div>
      <div class="drops-list">
        ${campaign.drops.map(drop => `
          <div class="drop-item">
            <span class="drop-name">${drop.name}</span>
            <span class="${drop.claimed ? 'drop-claimed' : 'drop-progress'}">
              ${drop.claimed ? '✓ Claimed' : `${drop.currentMinutes}/${drop.requiredMinutes} min`}
            </span>
          </div>
        `).join('')}
      </div>
    </div>
  `).join('');
}

// Get status class
function getStatusClass(campaign) {
  if (campaign.active) return 'status-active';
  if (campaign.upcoming) return 'status-upcoming';
  return 'status-expired';
}

// Load channels
async function loadChannels() {
  try {
    const response = await fetch(`${API_BASE}/channels`);
    const result = await response.json();

    if (result.success) {
      state.channels = result.data;
      renderChannels();
    }
  } catch (error) {
    console.error('Failed to load channels:', error);
  }
}

// Render channels
function renderChannels() {
  if (state.channels.length === 0) {
    elements.channelsList.innerHTML = '<p>No tracked channels</p>';
    return;
  }

  elements.channelsList.innerHTML = state.channels.map(channel => `
    <div class="channel-card">
      <div class="channel-header">
        <div class="channel-name">${channel.name}</div>
        <span class="channel-status ${channel.online ? 'status-online' : 'status-offline'}">
          ${channel.online ? 'Online' : 'Offline'}
        </span>
      </div>
      <div class="channel-info">
        <span>Game: ${channel.game?.name || 'N/A'}</span>
        <span>Viewers: ${channel.viewers || 0}</span>
        <span>Drops: ${channel.dropsEnabled ? '✓' : '✗'}</span>
      </div>
    </div>
  `).join('');
}

// Add log entry
function addLog(message, type = 'info') {
  const timestamp = new Date().toLocaleTimeString();
  const logEntry = { timestamp, message, type };

  state.logs.unshift(logEntry);
  if (state.logs.length > 50) state.logs.pop();

  renderLog(logEntry);
}

// Render log entry
function renderLog(entry) {
  const logHtml = `
    <div class="log-entry log-${entry.type}">
      <span class="log-time">[${entry.timestamp}]</span>
      ${entry.message}
    </div>
  `;

  elements.logContainer.insertAdjacentHTML('afterbegin', logHtml);

  // Limit log entries
  while (elements.logContainer.children.length > 50) {
    elements.logContainer.removeChild(elements.logContainer.lastChild);
  }
}

// Start polling
function startPolling() {
  // Poll status every 5 seconds
  setInterval(() => {
    loadStatus();
  }, 5000);
}

// Initialize when DOM is ready
document.addEventListener('DOMContentLoaded', init);
