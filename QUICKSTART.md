# 快速开始指南 - Twitch Drops Miner JavaScript 版

## 项目概述

这是一个完整的 JavaScript 重写版本的 Twitch Drops Miner，将原来的 Python 项目转换为现代的 Node.js 应用，并提供了 Web 配置界面。

## 主要改进

1. **Web 配置界面**：现代化的响应式 UI，无需安装额外的 GUI 依赖
2. **实时状态监控**：通过 WebSocket 实现实时数据更新
3. **REST API**：完整的 API 接口，支持程序化控制
4. **双模式运行**：支持 Web 服务器模式和 CLI 命令行模式
5. **跨平台支持**：可在任何支持 Node.js 的系统上运行

## 快速启动

### 方法 1：使用启动脚本（推荐）

```bash
./start.sh
```

### 方法 2：手动启动

```bash
# 安装依赖（如果还没安装）
npm install

# 启动 Web 服务器
npm start
```

然后在浏览器中打开：http://localhost:3000

### 方法 3：CLI 模式

```bash
npm run cli
```

## 功能特性

### Web 界面功能

1. **配置标签页**
   - 语言选择
   - HTTP 代理设置
   - 优先级模式配置
   - 游戏优先级和排除列表
   - 高级设置（徽章、表情、连接质量等）

2. **状态标签页**
   - 实时挖矿状态
   - 当前观看频道
   - 活动战役数量
   - 追踪频道数量
   - 活动日志

3. **库存标签页**
   - 查看所有活动战役
   - 查看每个战役的掉落进度
   - 自动领取已完成的掉落

4. **频道标签页**
   - 查看所有追踪的频道
   - 频道在线状态
   - 观众数量
   - 是否启用掉落

### CLI 命令

- `help` - 显示帮助信息
- `status` - 显示当前状态
- `inventory` - 显示库存和掉落
- `channels` - 显示追踪频道
- `start` - 开始挖矿
- `stop` - 停止挖矿
- `quit` / `exit` - 退出程序

## 配置说明

### 优先级模式

1. **priority_only**（仅优先级）
   - 只挖掘优先级列表中的游戏
   - 适合有明确目标游戏的用户

2. **ending_soonest**（即将结束）
   - 优先挖掘最快结束的活动
   - 适合不想错过任何活动的用户

3. **low_availability**（低可用性）
   - 优先挖掘可用性较低的活动
   - 适合稀有活动优先的用户

### 配置文件

配置文件位于 `config.yaml`，支持以下选项：

```yaml
# 基础设置
language: English              # 界面语言
proxy: ""                      # HTTP 代理（可选）

# 优先级设置
priority_mode: priority_only   # 优先级模式
priority:                      # 优先级游戏列表
  - "Rainbow Six Siege"
  - "Apex Legends"
exclude:                       # 排除的游戏列表
  - "Fortnite"

# 高级设置
enable_badges_emotes: false    # 启用徽章和表情挖掘
available_drops_check: false   # 检查可用掉落
connection_quality: 1          # 连接质量（1-6）
```

## API 端点

如果需要程序化控制，可以使用以下 API：

- `GET /api/config` - 获取配置
- `POST /api/config` - 更新配置
- `GET /api/status` - 获取状态
- `GET /api/inventory` - 获取库存
- `GET /api/channels` - 获取频道
- `POST /api/start` - 开始挖矿
- `POST /api/stop` - 停止挖矿
- `POST /api/login` - 提交登录代码
- `POST /api/claim/:dropId` - 领取掉落

示例：

```bash
# 获取当前状态
curl http://localhost:3000/api/status

# 更新配置
curl -X POST http://localhost:3000/api/config \
  -H "Content-Type: application/json" \
  -d '{"priority_mode":"ending_soonest"}'

# 开始挖矿
curl -X POST http://localhost:3000/api/start
```

## 项目结构

```
TwitchDropsMiner/
├── src/                    # 后端源代码
│   ├── index.js           # Web 服务器入口
│   ├── cli.js             # CLI 入口
│   ├── server.js          # Express 服务器
│   ├── twitch.js          # Twitch API 客户端
│   ├── websocket.js       # WebSocket 管理
│   ├── channel.js         # 频道管理
│   ├── inventory.js       # 库存管理
│   ├── config.js          # 配置管理
│   ├── utils.js           # 工具函数
│   └── constants.js       # 常量定义
├── public/                # Web 前端文件
│   ├── index.html         # 主页面
│   ├── styles.css         # 样式表
│   └── app.js             # 前端逻辑
├── config.yaml            # 配置文件
├── package.json           # 依赖配置
└── README_JS.md           # 详细文档
```

## 常见问题

### Q: 端口 3000 已被占用怎么办？

A: 使用环境变量指定其他端口：
```bash
PORT=8080 npm start
```

### Q: 如何登录 Twitch？

A: 启动程序后，在状态页面会显示登录代码和 URL。访问该 URL 并输入代码即可完成登录。

### Q: 为什么没有掉落进度？

A: 确保：
1. 已正确配置优先级游戏
2. Twitch 账号有活动的掉落战役
3. 频道在线且启用了掉落

### Q: 如何查看日志？

A: 在 Web 界面的状态页面有实时活动日志。也可以在终端查看服务器输出。

## 技术栈

- **后端**：Node.js + Express
- **WebSocket**：ws 库
- **HTTP 客户端**：Axios
- **配置管理**：js-yaml
- **前端**：原生 JavaScript + CSS

## 下一步

1. 启动服务器：`npm start`
2. 打开浏览器：http://localhost:3000
3. 在"配置"页面设置您的优先级游戏
4. 点击"开始挖矿"按钮
5. 按照提示完成 Twitch 登录

祝您挖矿愉快！
