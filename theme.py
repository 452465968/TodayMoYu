# -*- coding: utf-8 -*-
"""今天摸了吗 · 主题 / 柔光渐变背景 / 样式表"""
from __future__ import annotations

import sys

from PySide6.QtCore import Qt, QPointF
from PySide6.QtGui import QColor, QFont, QLinearGradient, QPainter, QRadialGradient, QPainterPath
from PySide6.QtWidgets import QWidget

# Apple Liquid Glass 令牌（来自 naplesblue/apple-design-skill）：
# 冷灰底 #F5F5F7、白色统一面板、hairline #E8E8ED、单一强调色、
# 层级靠字重/字号/灰度，不靠彩色卡片。三套主题只切换「一个强调色」，
# 底层中性色完全一致，因此切换主题不会破坏信息层级。
_THEME_NEUTRALS: dict[str, str] = {
    "stops": "#F5F5F7|#FFFFFF|#F5F5F7",
    "glow1": "#E8F0FE", "glow2": "#F0EDFC", "glow3": "#E6F4FF",
    "text": "#1D1D1F", "muted": "#6E6E73",
    "button": "#1D1D1F", "button_hover": "#424245",
    "card": "#FFFFFF", "border": "#E8E8ED",
    "track": "#E8E8ED",        # 进度条 / 开关关闭态的语义灰
    "hairline": "rgba(0,0,0,0.07)",
}


def _theme(name: str, accent: str, accent_soft: str, accent2: str,
           accent2_soft: str) -> dict[str, str]:
    return {
        **_THEME_NEUTRALS,
        "name": name,
        "accent": accent, "accent_soft": accent_soft,
        "accent2": accent2, "accent2_soft": accent2_soft,
    }


THEMES: dict[str, dict[str, str]] = {
    "aurora": _theme("极光蓝", "#0071E3", "#E8F1FC", "#0066CC", "#DCEAFB"),
    "peach": _theme("暖阳橙", "#FF6B00", "#FFF0E5", "#D95600", "#FBE2D1"),
    "mint": _theme("薄荷绿", "#0A8A55", "#E3F5EC", "#087046", "#D3ECDF"),
}


def theme(key: str) -> dict[str, str]:
    return THEMES.get(key, THEMES["aurora"])


# --------------------------------------------------------------------------- #
# 自定义配色：只替换色相，明度 / 饱和度沿用原主题，因此对比度不会被破坏
# --------------------------------------------------------------------------- #
def _hsl(h: float, s: float, l: float) -> str:
    c = QColor.fromHslF((h % 360.0) / 360.0, max(0.0, min(1.0, s)),
                        max(0.0, min(1.0, l)))
    return c.name().upper()


def recolor(color: str, hue: int | None) -> str:
    """把颜色换成指定色相，保留原色的饱和度与明度。"""
    if hue is None or hue < 0:
        return color
    c = QColor(color)
    h, s, l, _a = c.getHslF()
    if h < 0:            # 灰色没有色相，给一个中等饱和度避免变成"没有颜色"
        s = max(s, 0.28)
    return _hsl(hue, s, l)


def palette(key: str, accent_hue: int = -1, accent2_hue: int = -1,
            bg_hue: int = -1) -> dict[str, str]:
    """在主题基础上重算配色。

    * 主色 / 副色：换色相，保留饱和度与明度 → 文字对比度不变；
      `*_soft` 是同一色系的高明度版本，用作浅底 / 选中态。
    * 背景：换色相后把底色压到高明度（近白），光斑提高饱和度，
      保持「柔光渐变」质感，同时避免整窗变成浓烈的纯色块。
    * 按钮色跟随主色但压暗，保证白字仍然清晰。
    """
    t = dict(theme(key))
    if accent_hue >= 0:
        t["accent"] = recolor(t["accent"], accent_hue)
        t["accent_soft"] = recolor(t["accent_soft"], accent_hue)
        t["button"] = _hsl(accent_hue, 0.30, 0.20)
        t["button_hover"] = _hsl(accent_hue, 0.32, 0.28)
    if accent2_hue >= 0:
        t["accent2"] = recolor(t["accent2"], accent2_hue)
        t["accent2_soft"] = recolor(t["accent2_soft"], accent2_hue)
    if bg_hue >= 0:
        stops = t["stops"].split("|")
        # 三档近白底色：同一色相的轻微明度差，形成细腻渐变
        t["stops"] = "|".join([
            _hsl(bg_hue + 8, 0.55, 0.975),
            _hsl(bg_hue - 6, 0.45, 0.968),
            _hsl(bg_hue + 18, 0.50, 0.978),
        ][:len(stops)] or stops)
        t["glow1"] = _hsl(bg_hue + 4, 0.62, 0.86)
        t["glow2"] = _hsl(bg_hue - 12, 0.58, 0.88)
        t["glow3"] = _hsl(bg_hue + 26, 0.55, 0.87)
    return t


def palette_for(cfg, widget: bool = False) -> dict[str, str]:
    """按 Settings 里的配色设置取调色板（主界面 / 小组件各一套）。"""
    from core import effective_hues
    a, a2, bg = effective_hues(cfg, widget=widget)
    return palette(cfg.theme, a, a2, bg)


def ui_font() -> str:
    if sys.platform == "win32":
        return '"Microsoft YaHei UI","Microsoft YaHei","Segoe UI"'
    if sys.platform == "darwin":
        return '"PingFang SC","Helvetica Neue"'
    return '"Noto Sans CJK SC","WenQuanYi Micro Hei","DejaVu Sans"'


def num_font() -> str:
    if sys.platform == "win32":
        return '"Consolas","Cascadia Mono","Microsoft YaHei UI"'
    if sys.platform == "darwin":
        return '"SF Mono","Menlo","PingFang SC"'
    return '"DejaVu Sans Mono","Noto Sans CJK SC"'


def make_font(size: int, bold: bool = False, numbers: bool = False) -> QFont:
    f = QFont()
    family = (num_font() if numbers else ui_font()).split(",")[0].strip('"')
    f.setFamilies([family, "Microsoft YaHei UI", "PingFang SC", "Segoe UI", "sans-serif"])
    f.setPixelSize(size)
    f.setBold(bold)
    # Apple 字体细节：大字号负字距、数字等宽紧凑，正文保持自然字距
    if size >= 20:
        f.setLetterSpacing(QFont.SpacingType.AbsoluteSpacing,
                           -max(0.4, size * 0.018) if numbers else -max(0.3, size * 0.012))
    return f


class SoftGradient(QWidget):
    """Stripe 风格的柔光渐变背景：线性底色 + 多个低饱和径向光斑。

    刻意不使用纯白底：整体是连续的浅色渐变，卡片用半透明白叠在渐变上。
    """

    def __init__(self, parent: QWidget | None = None, theme_key: str = "aurora",
                 radius: int = 18, glow: bool = True):
        super().__init__(parent)
        self.t = theme(theme_key)
        self.radius = radius
        self.glow = glow
        self.alpha = 1.0          # 背景通透度（1.0 = 不透明）
        self.setAttribute(Qt.WA_StyledBackground, False)

    def set_theme(self, key: str) -> None:
        self.t = theme(key)
        self.update()

    def set_palette(self, pal: dict[str, str]) -> None:
        """直接套用一份（可能经过自定义配色推导的）调色板。"""
        self.t = dict(pal)
        self.update()

    def set_alpha(self, value: float) -> None:
        """直接把通透度做进绘制层，跨平台一致；文字子控件不受影响，始终清晰。"""
        self.alpha = min(1.0, max(0.0, float(value)))
        self.update()

    def paintEvent(self, event) -> None:  # noqa: N802
        p = QPainter(self)
        p.setRenderHint(QPainter.Antialiasing, True)
        w, h = self.width(), self.height()

        path = QPainterPath()
        path.addRoundedRect(0.5, 0.5, w - 1, h - 1, self.radius, self.radius)
        p.setClipPath(path)
        p.setOpacity(self.alpha)

        stops = self.t["stops"].split("|")
        base = QLinearGradient(QPointF(0, 0), QPointF(w, h))
        for i, color in enumerate(stops):
            base.setColorAt(i / max(1, len(stops) - 1), QColor(color))
        p.fillRect(self.rect(), base)

        if self.glow:
            blobs = [
                # 玻璃只是点缀：光斑保持极淡，不制造彩色渐变洗屏
                (0.10, 0.02, 0.85, self.t["glow1"], 0.30),
                (0.95, 0.18, 0.75, self.t["glow2"], 0.22),
                (0.25, 1.00, 0.95, self.t["glow3"], 0.20),
            ]
            for fx, fy, scale, color, alpha in blobs:
                cx, cy = w * fx, h * fy
                r = max(w, h) * scale
                g = QRadialGradient(QPointF(cx, cy), r)
                c = QColor(color)
                c.setAlphaF(alpha)
                g.setColorAt(0, c)
                c2 = QColor(color)
                c2.setAlphaF(0.0)
                g.setColorAt(1, c2)
                p.fillRect(self.rect(), g)

        # 统一面板的 hairline 描边（rgba(0,0,0,.07)），不靠厚重白边制造层次
        p.setOpacity(1.0)
        stroke = QColor(0, 0, 0, 18)
        p.setPen(stroke)
        p.drawPath(path)
        p.end()


def qss(t: dict[str, str], *, card_alpha: float = 0.44, scale: float = 1.0) -> str:
    """生成 Qt 样式表。scale 用于桌面小组件整体缩放字号。"""
    def px(v: float) -> int:
        return max(8, int(round(v * scale)))

    # Apple 令牌：ground #F5F5F7 / surface #FFFFFF / hairline rgba(0,0,0,.07)
    # 统一面板代替多张彩色卡片；强调色只出现在金额与主按钮。
    card_bg = f"rgba(255,255,255,{card_alpha:.2f})" if card_alpha < 1 else t["card"]
    hairline = t.get("hairline", "rgba(0,0,0,0.07)")
    track = t.get("track", "#E8E8ED")
    return f"""
    QWidget {{ font-family: {ui_font()}; color: {t['text']}; }}
    QLabel {{ background: transparent; }}
    #Card, #UnifiedPanel {{
        background: {card_bg};
        border: 1px solid {hairline};
        border-radius: {px(18)}px;
    }}
    #PanelSeparator {{ background: {hairline}; border: none; }}
    #Title {{ font-size: {px(14)}px; font-weight: 600; color: {t['text']}; }}
    #DateLine {{ font-size: {px(13)}px; color: {t['muted']}; }}
    #Status {{ font-size: {px(24)}px; font-weight: 700; color: {t['text']}; }}
    #Countdown {{ font-size: {px(13)}px; color: {t['muted']}; }}
    #FieldLabel {{ font-size: {px(12)}px; color: {t['muted']}; font-weight: 550; }}
    #Money {{ font-size: {px(42)}px; font-weight: 700; color: {t['accent']};
              font-family: {num_font()}; }}
    #MoneySign {{ font-size: {px(24)}px; font-weight: 700; color: {t['accent']};
                  font-family: {num_font()}; }}
    #Duration {{ font-size: {px(34)}px; font-weight: 700; color: {t['text']};
                 font-family: {num_font()}; }}
    #Hint {{ font-size: {px(12)}px; color: {t['muted']}; }}
    #Fun {{ font-size: {px(13)}px; color: {t['text']}; }}
    #StatKey {{ font-size: {px(13)}px; color: {t['muted']}; }}
    #StatValue {{ font-size: {px(16)}px; font-weight: 700; color: {t['text']};
                  font-family: {num_font()}; }}
    #Brand {{ font-size: {px(12)}px; color: {t['muted']}; }}
    QPushButton#Primary {{
        background: {t['accent']}; color: #FFFFFF; border: none;
        border-radius: {px(999)}px; font-size: {px(14)}px; font-weight: 600;
        padding: {px(11)}px {px(14)}px;
    }}
    QPushButton#Primary:hover {{ background: {t['accent2']}; }}
    QPushButton#Primary:pressed {{ background: {t['button']}; }}
    QPushButton#Ghost {{
        background: #FFFFFF; color: {t['text']};
        border: 1px solid {hairline};
        border-radius: {px(999)}px; font-size: {px(12)}px; padding: {px(8)}px {px(10)}px;
    }}
    QPushButton#Ghost:hover {{ background: #FBFCFD; }}
    QPushButton#Ghost:pressed {{ background: {track}; }}
    QPushButton#Ghost:checked {{ background: {t['accent_soft']}; color: {t['accent']}; }}
    QPushButton#WinBtn {{
        background: transparent; color: {t['muted']}; border: none;
        font-size: {px(13)}px; border-radius: {px(999)}px;
    }}
    QPushButton#WinBtn:hover {{ background: #F5F5F7; color: {t['text']}; }}
    QPushButton#WinBtn:pressed {{ background: {track}; }}
    QProgressBar {{
        background: {track}; border: none;
        border-radius: {px(4)}px; height: {px(8)}px; text-align: center;
    }}
    QProgressBar::chunk {{ background: {t['accent']}; border-radius: {px(4)}px; }}
    /* 主界面内容滚动区：完全透明，小窗口下出现细滚动条而不是裁切内容 */
    QScrollArea {{ background: transparent; border: none; }}
    QScrollArea > QWidget > QWidget {{ background: transparent; }}
    QScrollBar:vertical {{ background: transparent; width: {px(7)}px; margin: 0; }}
    QScrollBar::handle:vertical {{
        background: rgba(120,132,170,0.38); border-radius: {px(3)}px;
        min-height: 28px;
    }}
    QScrollBar::handle:vertical:hover {{ background: rgba(120,132,170,0.55); }}
    QScrollBar::add-line:vertical, QScrollBar::sub-line:vertical {{ height: 0; }}
    QScrollBar::add-page:vertical, QScrollBar::sub-page:vertical {{ background: transparent; }}
    QToolTip {{
        background: {t['button']}; color: #FFFFFF; border: none;
        padding: 5px 8px; border-radius: 6px; font-size: {px(12)}px;
    }}
    /* 键盘焦点必须可见，且不能只靠颜色传达状态 */
    QPushButton:focus, QRadioButton:focus, QCheckBox:focus {{
        outline: 2px solid {t['accent2']};
    }}
    QPushButton:focus:pressed {{ outline: 2px solid {t['accent']}; }}
    """


def settings_qss(t: dict[str, str]) -> str:
    """设置窗口：冷灰底 + 白色统一面板 + hairline + pill 控件 + 单一强调色。"""
    hairline = t.get("hairline", "rgba(0,0,0,0.07)")
    track = t.get("track", "#E8E8ED")
    return f"""
    QDialog {{ background: #F5F5F7; font-family: {ui_font()}; color: {t['text']}; }}
    QLabel {{ background: transparent; font-size: 13px; }}
    QLabel#GroupTitle {{ font-size: 20px; font-weight: 700; color: {t['text']}; }}
    QLabel#Help {{ font-size: 12px; color: {t['muted']}; }}
    QGroupBox {{
        background: #FFFFFF;
        border: 1px solid {hairline};
        border-radius: 18px; margin-top: 15px; padding: 12px 14px 10px 14px;
        font-size: 13px;
    }}
    QGroupBox::title {{ subcontrol-origin: margin; subcontrol-position: top left;
        left: 14px; padding: 0 5px; color: {t['text']}; font-weight: 600; }}
    QLineEdit, QDoubleSpinBox, QSpinBox, QComboBox, QTimeEdit, QPlainTextEdit {{
        background: #FFFFFF; border: 1px solid {hairline};
        border-radius: 10px; padding: 6px 9px; font-size: 13px; color: {t['text']};
        selection-background-color: {t['accent_soft']};
    }}
    QLineEdit:focus, QSpinBox:focus, QComboBox:focus, QTimeEdit:focus {{
        border: 1px solid {t['accent']};
    }}
    QComboBox::drop-down {{ border: none; width: 20px; }}
    QCheckBox {{ font-size: 13px; spacing: 8px; background: transparent; }}
    QCheckBox::indicator {{ width: 18px; height: 18px; border-radius: 6px;
        border: 1px solid {track}; background: #FFFFFF; }}
    QCheckBox::indicator:checked {{ background: {t['accent']}; border-color: {t['accent']}; }}
    QRadioButton {{ font-size: 13px; background: transparent; spacing: 6px; }}
    QTabWidget::pane {{ border: none; background: transparent; }}
    QTabBar::tab {{ background: transparent; color: {t['muted']};
        padding: 8px 18px; margin-right: 4px; border-radius: 999px; font-size: 13px; }}
    QTabBar::tab:selected {{ background: #FFFFFF; color: {t['text']}; font-weight: 700; }}
    QPushButton {{ background: #FFFFFF; color: {t['text']};
        border: 1px solid {hairline}; border-radius: 999px;
        padding: 8px 16px; font-size: 13px; }}
    QPushButton:hover {{ background: #FBFCFD; }}
    QPushButton:pressed {{ background: {track}; }}
    QPushButton:focus {{ outline: 2px solid {t['accent']}; }}
    QPushButton#Save {{ background: {t['accent']}; color: #FFFFFF; border: none; font-weight: 600; }}
    QPushButton#Save:hover {{ background: {t['accent2']}; }}
    QScrollArea {{ background: transparent; border: none; }}
    QScrollBar:vertical {{ background: transparent; width: 8px; }}
    QScrollBar::handle:vertical {{ background: {track}; border-radius: 4px; }}
    """
