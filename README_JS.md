# Twitch Drops Miner - JavaScript Web Edition

A web-based Twitch Drops miner with a modern configuration interface. This is a complete rewrite of the original Python application in JavaScript/Node.js.

## Features

- **Web-based Configuration UI**: Easy-to-use interface for configuring all settings
- **Real-time Status Monitoring**: Watch mining progress, drops, and channel status in real-time
- **CLI Mode**: Command-line interface for terminal-based operation
- **Priority System**: Configure game priorities and exclusion lists
- **Multiple Priority Modes**:
  - Priority Only: Only mine prioritized games
  - Ending Soonest: Focus on campaigns ending soon
  - Low Availability: Focus on campaigns with limited availability
- **Automatic Drop Claiming**: Automatically claims drops when progress is complete
- **WebSocket Support**: Real-time updates from Twitch PubSub

## Installation

### Prerequisites

- Node.js 16 or higher
- npm or yarn

### Setup

1. Install dependencies:

```bash
npm install
```

2. Configure settings (optional):

Edit `config.yaml` or use the web interface after starting the server.

## Usage

### Web Server Mode (Recommended)

Start the web server:

```bash
npm start
```

Or with custom port:

```bash
PORT=8080 npm start
```

Then open your browser to: http://localhost:3000

### CLI Mode

Run in command-line mode:

```bash
npm run cli
```

Available CLI commands:
- `help` - Show available commands
- `status` - Show current mining status
- `inventory` - Show available drops
- `channels` - Show tracked channels
- `start` - Start mining
- `stop` - Stop mining
- `quit` / `exit` - Exit the program

## Configuration

### Using the Web Interface

1. Open http://localhost:3000 in your browser
2. Navigate to the "Configuration" tab
3. Adjust settings as needed
4. Click "Save Configuration"

### Using config.yaml

Copy `config.yaml` and edit the settings:

```yaml
# Language setting
language: English

# HTTP Proxy (optional)
proxy: ""

# Priority mode: priority_only, ending_soonest, low_availability
priority_mode: priority_only

# Priority games (mined first)
priority:
  - "Rainbow Six Siege"
  - "Apex Legends"

# Excluded games (never mined)
exclude:
  - "Fortnite"

# Advanced settings
enable_badges_emotes: false
available_drops_check: false
connection_quality: 1
```

## Project Structure

```
TwitchDropsMiner/
├── src/
│   ├── index.js          # Web server entry point
│   ├── cli.js            # CLI entry point
│   ├── server.js         # Express server setup
│   ├── twitch.js         # Twitch API client
│   ├── websocket.js      # WebSocket pool manager
│   ├── channel.js        # Channel management
│   ├── inventory.js      # Campaign and drop management
│   ├── config.js         # Configuration manager
│   ├── utils.js          # Utility functions
│   └── constants.js      # Constants and GQL operations
├── public/
│   ├── index.html        # Web UI main page
│   ├── styles.css        # Stylesheet
│   └── app.js            # Frontend JavaScript
├── config.yaml           # Configuration file
├── package.json          # Node.js dependencies
└── README_JS.md          # This file
```

## API Endpoints

The web server exposes the following REST API endpoints:

- `GET /api/config` - Get current configuration
- `POST /api/config` - Update configuration
- `GET /api/status` - Get mining status
- `GET /api/inventory` - Get active campaigns
- `GET /api/channels` - Get tracked channels
- `POST /api/start` - Start mining
- `POST /api/stop` - Stop mining
- `POST /api/login` - Submit login code
- `POST /api/claim/:dropId` - Claim a specific drop

## Development

### Running in Development Mode

```bash
npm run dev
```

This uses nodemon for automatic restarts on file changes.

### Adding New Features

1. Backend logic goes in `src/`
2. Frontend code goes in `public/`
3. API routes are defined in `src/server.js`

## Differences from Python Version

- **Web Interface**: Added modern web-based configuration UI
- **Real-time Updates**: WebSocket-based live updates in the browser
- **Modular Architecture**: Cleaner separation of concerns
- **REST API**: Full API for programmatic access
- **No GUI Dependencies**: Removed tkinter/pystray dependencies
- **Cross-platform**: Works on any platform with Node.js

## Troubleshooting

### Port Already in Use

If port 3000 is already in use, specify a different port:

```bash
PORT=3001 npm start
```

### Login Issues

If you encounter login issues:
1. Make sure you're logged into Twitch in your browser
2. Use the OAuth device flow as prompted
3. Enter the code shown in the interface at the provided URL

### Connection Issues

If you experience connection problems:
1. Check your internet connection
2. Try increasing the `connection_quality` setting (1-6)
3. Configure a proxy if needed in your region

## License

MIT License - See original project license

## Credits

This is a JavaScript rewrite of the original [TwitchDropsMiner](https://github.com/DevilXD/TwitchDropsMiner) by DevilXD.

## Support

For issues and questions, please refer to the original project's support channels or create an issue in this repository.
