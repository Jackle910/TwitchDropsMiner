from __future__ import annotations

import os
import sys
import asyncio
import logging
import threading
from typing import TYPE_CHECKING, Any
from datetime import datetime
from collections import abc
from contextlib import suppress

from translate import _
from constants import State, MAX_WEBSOCKETS, WS_TOPICS_LIMIT
from cli_login import CLILoginHandler

if TYPE_CHECKING:
    from twitch import Twitch
    from channel import Channel
    from inventory import TimedDrop
    from utils import Game


# ANSI 颜色代码
class Colors:
    RESET = "\033[0m"
    BOLD = "\033[1m"
    DIM = "\033[2m"
    RED = "\033[31m"
    GREEN = "\033[32m"
    YELLOW = "\033[33m"
    BLUE = "\033[34m"
    MAGENTA = "\033[35m"
    CYAN = "\033[36m"
    WHITE = "\033[37m"
    BG_BLACK = "\033[40m"
    BG_RED = "\033[41m"
    BG_GREEN = "\033[42m"
    BG_YELLOW = "\033[43m"
    BG_BLUE = "\033[44m"


class _CLIOutputHandler(logging.Handler):
    """日志处理器，将日志输出到 CLI 输出管理器"""

    def __init__(self, output: CLIOutputManager):
        super().__init__()
        self._output = output

    def emit(self, record):
        self._output.print(self.format(record))


class CLIOutputManager:
    """
    CLI 输出管理器，替代 GUI 的 GUIManager。
    提供日志输出、ANSI 表格显示和交互式命令处理。
    """

    def __init__(self, twitch: Twitch, *, use_ansi: bool = True):
        self._twitch = twitch
        self._use_ansi = use_ansi and self._supports_ansi()
        self._close_requested = asyncio.Event()
        self._poll_task: asyncio.Task[None] | None = None
        self._input_task: asyncio.Task[None] | None = None
        self._channels: dict[str, Channel] = {}
        self._current_drop: TimedDrop | None = None
        self._status: str = ""
        self._websocket_status: dict[int, dict[str, Any]] = {
            i: {"status": "disconnected", "topics": 0}
            for i in range(MAX_WEBSOCKETS)
        }

        # 登录处理器
        self.login = CLILoginHandler(twitch)

        # WebSocket 状态（兼容 GUI 接口）
        self.websockets = self

        # 频道列表（兼容 GUI 接口）
        self.channels = self

        # 注册日志处理器
        self._handler = _CLIOutputHandler(self)
        self._handler.setFormatter(logging.Formatter("%(message)s"))
        logger = logging.getLogger("TwitchDrops")
        logger.addHandler(self._handler)

    def _supports_ansi(self) -> bool:
        """检查终端是否支持 ANSI 转义码"""
        if sys.platform == "win32":
            return os.environ.get("TERM") is not None or "ANSICON" in os.environ
        return hasattr(sys.stdout, "isatty") and sys.stdout.isatty()

    def _color(self, text: str, color: str) -> str:
        """为文本添加颜色（如果支持）"""
        if self._use_ansi:
            return f"{color}{text}{Colors.RESET}"
        return text

    # ==================== 核心控制方法 ====================

    @property
    def close_requested(self) -> bool:
        return self._close_requested.is_set()

    async def wait_until_closed(self):
        """等待关闭请求"""
        await self._close_requested.wait()

    def prevent_close(self):
        """阻止关闭"""
        self._close_requested.clear()

    def start(self):
        """启动 CLI 交互循环"""
        if self._poll_task is None:
            self._poll_task = asyncio.create_task(self._poll())
        if self._input_task is None:
            self._input_task = asyncio.create_task(self._input_loop())

    def stop(self):
        """停止 CLI 交互循环"""
        if self._poll_task is not None:
            self._poll_task.cancel()
            self._poll_task = None
        if self._input_task is not None:
            self._input_task.cancel()
            self._input_task = None
        logging.getLogger("TwitchDrops").removeHandler(self._handler)

    async def _poll(self):
        """主轮询循环，用于保持异步运行"""
        while not self._close_requested.is_set():
            await asyncio.sleep(0.1)

    async def _input_loop(self):
        """交互式输入循环"""
        self.print("")
        self.print("输入 'help' 查看可用命令，'quit' 退出程序")
        self.print("")

        while not self._close_requested.is_set():
            try:
                # 使用线程池执行阻塞的 input()
                loop = asyncio.get_running_loop()
                cmd = await loop.run_in_executor(None, lambda: input("> "))
                await self.handle_command(cmd.strip())
            except asyncio.CancelledError:
                break
            except EOFError:
                # 处理管道输入结束
                break
            except Exception as e:
                self.print(f"输入错误: {e}")

    def close(self, *args) -> int:
        """请求关闭"""
        self._close_requested.set()
        self._twitch.close()
        return 0

    # ==================== 输出方法 ====================

    def print(self, message: str):
        """打印普通消息"""
        timestamp = datetime.now().strftime("%H:%M:%S")
        print(f"[{timestamp}] {message}")

    def print_status(self):
        """打印当前状态"""
        self.print("")
        self.print("=" * 60)
        self.print(f"状态: {self._status}")
        if self._current_drop:
            drop = self._current_drop
            campaign = drop.campaign
            self.print(f"活动: {campaign.name}")
            self.print(f"游戏: {campaign.game.name}")
            self.print(f"掉落进度: {drop.progress:.1%}")
            self.print(f"活动进度: {campaign.progress:.1%}")
        self.print("=" * 60)
        self.print("")

    def print_channels(self):
        """打印频道列表表格"""
        self.print("")
        self.print("=" * 80)
        self.print(f"{'频道':<20} {'状态':<10} {'游戏':<25} {'观众':<8} {'掉落':<6}")
        self.print("-" * 80)

        for channel in self._channels.values():
            status = "在线" if channel.online else "离线"
            if channel.pending_online:
                status = "待确认"

            game = str(channel.game or "-")
            viewers = str(channel.viewers or "-")
            drops = "是" if channel.drops_enabled else "否"

            # 高亮正在观看的频道
            prefix = ">>> " if channel == self._twitch.watching_channel.value else "    "
            self.print(f"{prefix}{channel.name:<17} {status:<10} {game:<25} {viewers:<8} {drops:<6}")

        self.print("-" * 80)
        self.print("(>>> 表示当前正在观看的频道)")
        self.print("=" * 80)
        self.print("")

    def print_inventory(self):
        """打印掉落活动列表"""
        self.print("")
        self.print("=" * 80)
        self.print("掉落活动列表")
        self.print("-" * 80)

        for campaign in self._twitch.inventory:
            status = "进行中" if campaign.active else "未开始" if campaign.upcoming else "已结束"
            linked = "已链接" if campaign.linked else "未链接"

            self.print(f"活动: {campaign.name}")
            self.print(f"  游戏: {campaign.game.name}")
            self.print(f"  状态: {status} | 账户: {linked}")
            self.print(f"  时间: {campaign.starts_at.strftime('%Y-%m-%d')} ~ {campaign.ends_at.strftime('%Y-%m-%d')}")

            # 显示掉落详情
            for drop in campaign.drops:
                drop_status = "已领取" if drop.is_claimed else "可领取" if drop.can_claim else f"{drop.progress:.0%}"
                self.print(f"    - {drop.rewards_text()}: {drop_status}")

            self.print("")

        self.print("=" * 80)
        self.print("")

    def print_help(self):
        """打印帮助信息"""
        self.print("")
        self.print("=" * 60)
        self.print("可用命令:")
        self.print("-" * 60)
        self.print("  status     - 显示当前状态")
        self.print("  channels   - 显示频道列表")
        self.print("  inventory  - 显示掉落活动列表")
        self.print("  reload     - 重新加载配置和库存")
        self.print("  help       - 显示此帮助信息")
        self.print("  quit/exit  - 退出程序")
        self.print("=" * 60)
        self.print("")

    # ==================== 命令处理 ====================

    async def handle_command(self, cmd: str):
        """处理交互式命令"""
        if not cmd:
            return

        parts = cmd.lower().split()
        command = parts[0]

        if command in ("quit", "exit", "q"):
            self.print("正在退出...")
            self.close()

        elif command == "status":
            self.print_status()

        elif command == "channels":
            self.print_channels()

        elif command == "inventory":
            self.print_inventory()

        elif command == "reload":
            self.print("重新加载配置...")
            self._twitch.state_change(State.INVENTORY_FETCH)()

        elif command == "help":
            self.print_help()

        else:
            self.print(f"未知命令: {command}")
            self.print("输入 'help' 查看可用命令")

    # ==================== 状态更新方法 ====================

    def status_update(self, text: str):
        """更新状态栏"""
        self._status = text
        # 使用颜色高亮重要状态
        if "错误" in text or "error" in text.lower():
            self.print(self._color(f"[状态] {text}", Colors.RED))
        elif "成功" in text or "success" in text.lower():
            self.print(self._color(f"[状态] {text}", Colors.GREEN))
        elif "警告" in text or "warning" in text.lower():
            self.print(self._color(f"[状态] {text}", Colors.YELLOW))
        else:
            self.print(f"[状态] {text}")

    def websocket_update(self, idx: int, status: str | None = None, topics: int | None = None):
        """更新 WebSocket 状态"""
        if idx in self._websocket_status:
            if status is not None:
                self._websocket_status[idx]["status"] = status
            if topics is not None:
                self._websocket_status[idx]["topics"] = topics

    def update(self, idx: int, status: str | None = None, topics: int | None = None):
        """更新 WebSocket 状态（WebsocketStatus 的别名）"""
        self.websocket_update(idx, status, topics)

    def remove(self, idx):
        """移除 WebSocket 或 Channel
        注意：idx 可能是整数（WebSocket索引）或 Channel 对象
        """
        if isinstance(idx, int):
            # WebSocket 的 remove
            if idx in self._websocket_status:
                del self._websocket_status[idx]
        else:
            # Channel 的 remove
            self.channel_remove(idx)

    def display_drop(self, drop: TimedDrop | None, *, countdown: bool = True, subone: bool = False):
        """显示掉落信息"""
        self._current_drop = drop
        if drop:
            campaign = drop.campaign
            self.print(f"[掉落] {campaign.game.name} - {campaign.name}")
            self.print(f"       进度: {drop.progress:.1%} | 奖励: {drop.rewards_text()}")

    def clear_drop(self):
        """清除掉落显示"""
        self._current_drop = None

    def channel_add(self, channel: Channel):
        """添加频道到列表"""
        self._channels[channel.iid] = channel

    def channel_remove(self, channel: Channel):
        """从列表移除频道"""
        if channel.iid in self._channels:
            del self._channels[channel.iid]

    def channel_update(self, channel: Channel):
        """更新频道信息"""
        self._channels[channel.iid] = channel

    def set_watching(self, channel: Channel):
        """设置当前观看的频道"""
        self.print(f"[观看] 正在观看: {channel.name} ({channel.game or '未知游戏'})")

    # Channel 类调用的方法（兼容 GUI 的 ChannelList 接口）
    def display(self, channel: Channel, *, add: bool = False):
        """显示频道（ChannelList.display 的兼容方法）"""
        if add:
            self.channel_add(channel)
        else:
            self.channel_update(channel)

    def remove(self, channel: Channel):
        """移除频道（ChannelList.remove 的兼容方法）"""
        self.channel_remove(channel)

    def set_games(self, games: set[Game]):
        """设置游戏列表"""
        pass  # CLI 不需要显示游戏列表

    def grab_attention(self, *, sound: bool = True):
        """吸引用户注意"""
        if self._use_ansi:
            self.print(self._color("[!] 需要关注", Colors.BG_RED + Colors.WHITE))
        else:
            self.print("[!] 需要关注")

    def save(self, *, force: bool = False):
        """保存状态"""
        pass  # CLI 不需要额外保存

    def coro_unless_closed(self, coro: abc.Awaitable[Any]) -> Any:
        """除非关闭，否则运行协程"""
        async def wrapper():
            tasks = [
                asyncio.ensure_future(coro),
                asyncio.ensure_future(self._close_requested.wait())
            ]
            done, pending = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
            for task in pending:
                task.cancel()
            if self._close_requested.is_set():
                from exceptions import ExitRequest
                raise ExitRequest()
            return await next(iter(done))

        return wrapper()

    # 属性别名，兼容 twitch.py 中的调用
    @property
    def tray(self):
        """托盘图标占位"""
        return self

    def change_icon(self, icon: str):
        """更改图标（CLI 无实际效果）"""
        pass

    def update_title(self, drop: TimedDrop | None):
        """更新标题（CLI 无实际效果）"""
        pass
