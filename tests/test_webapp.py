# -*- coding: utf-8 -*-
"""网页版回归：纯静态、零外网、localStorage 本地持久化、响应式断点与部署配置。"""
from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "webapp"
DEPLOY = ROOT / "deploy"


def test_webapp_files_exist():
    for name in ("index.html", "styles.css", "engine.js", "app.js",
                 "serve.py", "README.md"):
        assert (WEB / name).is_file(), f"缺少网页版文件：{name}"
    for name in ("nginx.conf", "nginx-docker.conf", "Dockerfile", "docker-compose.yml"):
        assert (DEPLOY / name).is_file(), f"缺少部署配置：{name}"


def test_no_network_code_or_external_resources():
    html = (WEB / "index.html").read_text(encoding="utf-8")
    js = (WEB / "app.js").read_text(encoding="utf-8") + (WEB / "engine.js").read_text(encoding="utf-8")
    css = (WEB / "styles.css").read_text(encoding="utf-8")
    assert "connect-src 'none'" in html, "CSP 必须禁止所有网络连接"
    assert "form-action 'none'" in html
    for token in ("fetch(", "XMLHttpRequest", "WebSocket", "sendBeacon", "https://", "http://"):
        assert token not in js, f"前端代码禁止出现网络能力或外链：{token}"
    for token in ("@import", "url(http", "cdn.", "fonts.googleapis"):
        assert token not in css, f"样式禁止外部资源：{token}"
    assert "<script src=" in html and "src=\"app.js\"" in html


def test_local_storage_only_keys():
    engine = (WEB / "engine.js").read_text(encoding="utf-8")
    app = (WEB / "app.js").read_text(encoding="utf-8")
    assert "moyu_webapp_cfg" in engine and "moyu_webapp_state" in engine
    assert engine.count("localStorage.setItem") == 2
    assert "localStorage.removeItem" in app, "清除本地数据必须真正删除键"


def test_responsive_breakpoints_and_touch_targets():
    css = (WEB / "styles.css").read_text(encoding="utf-8")
    assert "@media (max-width:900px)" in css, "平板断点缺失"
    assert "@media (max-width:680px)" in css, "手机断点缺失"
    assert "min-height:46px" in css or "min-height:44px" in css, "触控目标应不小于 44px"
    for signal in ("prefers-reduced-motion", "prefers-reduced-transparency", "prefers-contrast"):
        assert signal in css


def test_deployment_config_is_static_only():
    nginx = (DEPLOY / "nginx.conf").read_text(encoding="utf-8")
    docker = (DEPLOY / "Dockerfile").read_text(encoding="utf-8")
    assert "proxy_pass" not in nginx, "静态站点不应有后端代理"
    assert "location ~ /\\." in nginx, "必须拒绝隐藏文件访问"
    assert "COPY webapp/" in docker
    assert "nginx" in docker.lower()
    serve = (WEB / "serve.py").read_text(encoding="utf-8")
    assert "SimpleHTTPRequestHandler" in serve and "ThreadingHTTPServer" in serve
