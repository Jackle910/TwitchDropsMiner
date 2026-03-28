from __future__ import annotations

import asyncio
from typing import TYPE_CHECKING

from yarl import URL

from translate import _
from utils import webopen

if TYPE_CHECKING:
    from twitch import Twitch


class CLILoginHandler:
    """
    CLI 登录处理类，替代 GUI 的 LoginForm。
    仅支持 OAuth 设备码登录流程。
    """

    def __init__(self, twitch: Twitch):
        self._twitch = twitch
        self._status: str = ""
        self._user_id: int | None = None

    async def ask_enter_code(self, page_url: URL, user_code: str) -> None:
        """
        显示 OAuth 设备码，提示用户去 Twitch 激活页面输入。
        """
        self._twitch.print("")
        self._twitch.print("=" * 60)
        self._twitch.print(_("gui", "login", "request"))
        self._twitch.print("-" * 60)
        self._twitch.print(f"用户代码 (User Code): {user_code}")
        self._twitch.print(f"激活链接: {page_url}")
        self._twitch.print("-" * 60)
        self._twitch.print("请在浏览器中打开上述链接并输入用户代码")
        self._twitch.print("=" * 60)
        self._twitch.print("")

        # 尝试自动打开浏览器
        try:
            webopen(page_url)
            self._twitch.print("已尝试自动打开浏览器...")
        except Exception:
            self._twitch.print("请手动复制链接到浏览器打开")

        # 等待用户完成授权
        self._twitch.print("等待授权完成...")

    def update(self, status: str, user_id: int | None):
        """
        更新登录状态显示。
        """
        self._status = status
        self._user_id = user_id

        user_str = str(user_id) if user_id is not None else "-"
        self._twitch.print(f"登录状态: {status}")
        if user_id is not None:
            self._twitch.print(f"用户 ID: {user_str}")
