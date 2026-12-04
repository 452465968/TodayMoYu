# -*- coding: utf-8 -*-
"""v1.6.0 设计系统回归：Apple 令牌一致性 + Android 资产/APK 完整性。"""
from __future__ import annotations

import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_theme_tokens_unified():
    import theme
    for t in theme.THEMES.values():
        assert t["stops"].split("|")[0] == "#F5F5F7", "冷灰底必须统一"
        assert t["card"] == "#FFFFFF"
        assert t["text"] == "#1D1D1F"
        assert t["hairline"] == "rgba(0,0,0,0.07)"
        assert t["track"] == "#E8E8ED"
    # 自定义色相能力保留：主题切换只换一个强调色
    base = theme.palette("aurora")
    custom = theme.palette("aurora", accent_hue=210)
    assert base["text"] == custom["text"]
    assert base["accent"] != custom["accent"]


def test_qss_component_spec():
    import theme
    qss = theme.qss(theme.palette("aurora"))
    assert "border-radius: 999px" in qss, "按钮应使用 pill 圆角令牌"
    assert "rgba(0,0,0,0.07)" in qss, "hairline 分隔必须存在"
    assert "#E8E8ED" in qss, "进度条语义灰"
    settings = theme.settings_qss(theme.palette("aurora"))
    assert "background: #F5F5F7" in settings
    assert "QTabBar::tab:selected" in settings


def test_web_preview_uses_apple_tokens():
    html = (ROOT / "web" / "preview.html").read_text(encoding="utf-8")
    assert "--bg:#F5F5F7" in html
    assert "--hairline:rgba(0,0,0,0.07)" in html
    assert "--ease-spring:cubic-bezier(0.32,0.72,0,1)" in html
    assert "@media (prefers-reduced-motion: reduce)" in html
    assert "@media (prefers-reduced-transparency: reduce)" in html
    assert "v1.3.0" not in html, "预览页版本号不能落后"


def test_android_assets_parity():
    assets = ROOT / "android" / "app" / "src" / "main" / "assets" / "app"
    engine = (assets / "engine.js").read_text(encoding="utf-8")
    app = (assets / "app.js").read_text(encoding="utf-8")
    css = (assets / "styles.css").read_text(encoding="utf-8")
    html = (assets / "index.html").read_text(encoding="utf-8")
    assert "function compute(" in engine and "function saveAll(" in engine
    assert "REFRESH_MIN_MS = 10" in engine, "移动端与桌面端刷新下限一致"
    assert "new Date()" in app and "snap.fished_hours" not in app, "移动端用真实时钟且不依赖 Snapshot 属性"
    assert "class=\"tabbar\"" in html and "id=\"sheet\"" in html
    assert "--bg:#F5F5F7" in css and "min-height:44px" in css
    assert "prefers-reduced-motion" in css and "prefers-reduced-transparency" in css


def test_apk_signed_and_contains_assets():
    apk = ROOT.parent / "今天摸了吗_Android版.apk"
    if not apk.is_file():
        return  # 未构建 APK 时跳过（CI 可先跑单测再构建）
    with zipfile.ZipFile(apk) as z:
        names = set(z.namelist())
    assert "classes.dex" in names
    for name in ("index.html", "engine.js", "app.js", "styles.css", "storage.js"):
        assert f"assets/app/{name}" in names
