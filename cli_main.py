#!/usr/bin/env python3
"""
Twitch Drops Miner - CLI 模式入口点

用法:
    python cli_main.py [选项]

选项:
    -c, --config <路径>     指定配置文件路径 (默认: config.yaml)
    -v, --verbose           增加日志详细程度 (可多次使用)
    --log                   启用日志文件输出
    --no-ansi               禁用 ANSI 颜色和表格
    --version               显示版本信息
    -h, --help              显示帮助信息
"""

from __future__ import annotations

import os
import sys
import signal
import asyncio
import logging
import argparse
import warnings
import traceback
from pathlib import Path
from multiprocessing import freeze_support

# 添加当前目录到路径
sys.path.insert(0, str(Path(__file__).parent))

from translate import _
from twitch import Twitch
from settings import Settings
from version import __version__
from exceptions import CaptchaRequired
from utils import lock_file
from constants import LOGGING_LEVELS, FILE_FORMATTER, LOG_PATH, LOCK_PATH
from cli_output import CLIOutputManager

warnings.simplefilter("default", ResourceWarning)

if sys.version_info < (3, 10):
    raise RuntimeError("Python 3.10 or higher is required")


class CLIParser(argparse.ArgumentParser):
    """自定义参数解析器，错误时打印到 stderr"""

    def error(self, message: str):
        self.print_usage(sys.stderr)
        print(f"error: {message}", file=sys.stderr)
        sys.exit(2)


def parse_args() -> argparse.Namespace:
    """解析命令行参数"""
    parser = CLIParser(
        prog="cli_main.py",
        description="Twitch Drops Miner - 命令行模式",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
示例:
    python cli_main.py                          # 使用默认配置启动
    python cli_main.py -c myconfig.yaml         # 使用指定配置文件
    python cli_main.py -vv --log                # 详细日志并保存到文件
        """,
    )

    parser.add_argument(
        "-c", "--config",
        type=Path,
        default=Path("config.yaml"),
        help="配置文件路径 (默认: config.yaml)",
    )
    parser.add_argument(
        "-v", "--verbose",
        action="count",
        default=0,
        help="增加日志详细程度 (可多次使用，如 -vvv)",
    )
    parser.add_argument(
        "--log",
        action="store_true",
        help="启用日志文件输出",
    )
    parser.add_argument(
        "--no-ansi",
        action="store_true",
        help="禁用 ANSI 颜色和表格",
    )
    parser.add_argument(
        "--version",
        action="version",
        version=f"Twitch Drops Miner CLI v{__version__}",
    )
    parser.add_argument(
        "--debug-ws",
        dest="debug_ws",
        action="store_true",
        help=argparse.SUPPRESS,
    )
    parser.add_argument(
        "--debug-gql",
        dest="debug_gql",
        action="store_true",
        help=argparse.SUPPRESS,
    )

    return parser.parse_args()


async def main():
    """主程序入口"""
    args = parse_args()

    # 检查配置文件
    if not args.config.exists():
        print(f"警告: 配置文件不存在: {args.config}", file=sys.stderr)
        print("将使用默认设置运行", file=sys.stderr)
        print("")

    # 加载设置
    try:
        settings = Settings.from_cli(args.config if args.config.exists() else None)
        # 覆盖命令行参数
        settings.log = args.log
    except Exception as e:
        print(f"加载设置失败: {e}", file=sys.stderr)
        sys.exit(4)

    # 设置日志级别
    if args.verbose > 0:
        settings._args._verbose = args.verbose
    if args.debug_ws:
        settings._args._debug_ws = True
    if args.debug_gql:
        settings._args._debug_gql = True

    # 设置语言
    try:
        _.set_language(settings.language)
    except ValueError:
        pass  # 使用默认语言

    # 配置日志
    if settings.logging_level > logging.DEBUG:
        logging.getLogger().addHandler(logging.NullHandler())

    logger = logging.getLogger("TwitchDrops")
    logger.setLevel(settings.logging_level)

    if settings.log:
        handler = logging.FileHandler(LOG_PATH)
        handler.setFormatter(FILE_FORMATTER)
        logger.addHandler(handler)

    logging.getLogger("TwitchDrops.gql").setLevel(settings.debug_gql)
    logging.getLogger("TwitchDrops.websocket").setLevel(settings.debug_ws)

    # 打印启动信息
    print("=" * 60)
    print(f"Twitch Drops Miner CLI v{__version__}")
    print("=" * 60)
    print("")

    # 创建 Twitch 客户端
    exit_status = 0
    client = Twitch(settings)

    # 替换 GUI 为 CLI 输出管理器
    client.gui = CLIOutputManager(client, use_ansi=not args.no_ansi)

    loop = asyncio.get_running_loop()

    # 设置信号处理
    def signal_handler(sig, frame):
        print("")
        print("收到中断信号，正在退出...")
        client.gui.close()

    signal.signal(signal.SIGINT, signal_handler)
    signal.signal(signal.SIGTERM, signal_handler)

    try:
        # 启动 CLI 交互循环
        client.gui.start()

        # 运行主程序
        await client.run()

    except CaptchaRequired:
        exit_status = 1
        client.prevent_close()
        client.print(_("error", "captcha"))

    except Exception:
        exit_status = 1
        client.prevent_close()
        client.print("发生致命错误:")
        client.print(traceback.format_exc())

    finally:
        # 清理
        client.print(_("gui", "status", "exiting"))
        await client.shutdown()

        if not client.gui.close_requested:
            client.gui.status_update(_("gui", "status", "terminated"))
            client.print(_("status", "terminated"))

        await client.gui.wait_until_closed()
        client.save(force=True)
        client.gui.stop()

    sys.exit(exit_status)


if __name__ == "__main__":
    freeze_support()
    
    # 使用 lock_file 检查是否已经在运行
    try:
        success, file = lock_file(LOCK_PATH)
        if not success:
            # 已经在运行 - 退出
            sys.exit(3)
        
        asyncio.run(main())
    finally:
        file.close()
