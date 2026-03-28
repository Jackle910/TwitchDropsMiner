from __future__ import annotations

from typing import Any, TypedDict, TYPE_CHECKING
from pathlib import Path

from yarl import URL

from utils import json_load, json_save
from constants import SETTINGS_PATH, DEFAULT_LANG, PriorityMode

if TYPE_CHECKING:
    from main import ParsedArgs


class SettingsFile(TypedDict):
    proxy: URL
    language: str
    dark_mode: bool
    exclude: set[str]
    priority: list[str]
    autostart_tray: bool
    connection_quality: int
    tray_notifications: bool
    enable_badges_emotes: bool
    available_drops_check: bool
    priority_mode: PriorityMode


default_settings: SettingsFile = {
    "proxy": URL(),
    "priority": [],
    "exclude": set(),
    "dark_mode": False,
    "autostart_tray": False,
    "connection_quality": 1,
    "language": DEFAULT_LANG,
    "tray_notifications": True,
    "enable_badges_emotes": False,
    "available_drops_check": False,
    "priority_mode": PriorityMode.PRIORITY_ONLY,
}


class Settings:
    # from args
    log: bool
    tray: bool
    dump: bool
    # args properties
    debug_ws: int
    debug_gql: int
    logging_level: int
    # from settings file
    proxy: URL
    language: str
    dark_mode: bool
    exclude: set[str]
    priority: list[str]
    autostart_tray: bool
    connection_quality: int
    tray_notifications: bool
    enable_badges_emotes: bool
    available_drops_check: bool
    priority_mode: PriorityMode

    PASSTHROUGH = ("_settings", "_args", "_altered", "_cli_mode")

    def __init__(self, args: ParsedArgs, *, cli_mode: bool = False):
        self._cli_mode: bool = cli_mode
        self._settings: SettingsFile = json_load(SETTINGS_PATH, default_settings)
        self._args: ParsedArgs = args
        self._altered: bool = False

    @classmethod
    def from_cli(cls, config_path: Path | None = None) -> "Settings":
        """
        从 CLI 配置文件创建 Settings 实例。
        用于 CLI 模式，不依赖 GUI 的 ParsedArgs。
        """
        import argparse

        # 创建模拟的 ParsedArgs
        class CLIParsedArgs:
            def __init__(self):
                self._verbose = 0
                self._debug_ws = False
                self._debug_gql = False
                self.log = False
                self.tray = False
                self.dump = False

            @property
            def logging_level(self) -> int:
                from constants import LOGGING_LEVELS
                return LOGGING_LEVELS[min(self._verbose, 4)]

            @property
            def debug_ws(self) -> int:
                import logging
                if self._debug_ws:
                    return logging.DEBUG
                return logging.NOTSET

            @property
            def debug_gql(self) -> int:
                import logging
                if self._debug_gql:
                    return logging.DEBUG
                return logging.NOTSET

        args = CLIParsedArgs()
        instance = cls(args, cli_mode=True)

        # 如果指定了配置文件，从 YAML 加载
        if config_path is not None and config_path.exists():
            instance._load_from_yaml(config_path)

        return instance

    def _load_from_yaml(self, config_path: Path) -> None:
        """从 YAML 配置文件加载设置"""
        try:
            import yaml
            with open(config_path, 'r', encoding='utf-8') as f:
                config = yaml.safe_load(f)

            if not config:
                return

            # 映射 YAML 字段到设置
            field_mapping = {
                'proxy': lambda v: URL(v) if v else URL(),
                'language': str,
                'dark_mode': bool,
                'exclude': set,
                'priority': list,
                'autostart_tray': bool,
                'connection_quality': int,
                'tray_notifications': bool,
                'enable_badges_emotes': bool,
                'available_drops_check': bool,
                'priority_mode': lambda v: PriorityMode[v.upper()] if isinstance(v, str) else v,
            }

            for key, converter in field_mapping.items():
                if key in config:
                    try:
                        value = converter(config[key])
                        self._settings[key] = value  # type: ignore[literal-required]
                    except (ValueError, KeyError):
                        pass  # 忽略无效的转换

            self._altered = True

        except ImportError:
            # PyYAML 未安装，使用 JSON 配置
            pass
        except Exception:
            # 其他错误，忽略
            pass

    # default logic of reading settings is to check args first, then the settings file
    def __getattr__(self, name: str, /) -> Any:
        if name in self.PASSTHROUGH:
            # passthrough
            return getattr(super(), name)
        elif hasattr(self._args, name):
            return getattr(self._args, name)
        elif name in self._settings:
            return self._settings[name]  # type: ignore[literal-required]
        return getattr(super(), name)

    def __setattr__(self, name: str, value: Any, /) -> None:
        if name in self.PASSTHROUGH:
            # passthrough
            return super().__setattr__(name, value)
        elif name in self._settings:
            self._settings[name] = value  # type: ignore[literal-required]
            self._altered = True
            return
        elif name in ('log', 'tray', 'dump', 'debug_ws', 'debug_gql', 'logging_level'):
            # CLI 模式下允许设置这些属性
            return super().__setattr__(name, value)
        raise TypeError(f"{name} is missing a custom setter")

    def __delattr__(self, name: str, /) -> None:
        raise RuntimeError("settings can't be deleted")

    def alter(self) -> None:
        self._altered = True

    def save(self, *, force: bool = False) -> None:
        if self._altered or force:
            json_save(SETTINGS_PATH, self._settings, sort=True)
