"""Shared visual styling: validated status palette + stat-tile component.

Palette values are the dataviz skill's reference instance (already validated
for CVD-safe contrast) — status hues are used only as decorative accents
(left border + low-opacity background wash), never as text color, since
warning/serious fall below readable text contrast on a light surface by
design. Values stay in primary ink so they're always legible.

IMPORTANT: every HTML/CSS string passed to st.markdown here is built with
NO leading whitespace per line. Streamlit's markdown renderer treats 4+
leading spaces as a Markdown "indented code block" and prints it as literal
text instead of parsing it as HTML — the natural indentation of Python
source code triggers this if you write multi-line HTML the "readable" way.
"""
import streamlit as st

STATUS_COLORS = {
    "good": "#0ca30c",
    "warning": "#fab219",
    "serious": "#ec835a",
    "critical": "#d03b3b",
    "neutral": "#2a78d6",
}

_BASE_CSS = (
    "<style>"
    ".stat-row{display:flex;flex-wrap:wrap;gap:12px;margin-bottom:8px;}"
    ".stat-tile{flex:1 1 160px;border-radius:12px;border:1px solid rgba(11,11,11,0.10);"
    "padding:14px 18px;display:flex;flex-direction:column;gap:4px;}"
    ".stat-tile .stat-icon-label{font-size:0.85rem;color:#52514e;display:flex;"
    "align-items:center;gap:6px;}"
    ".stat-tile .stat-value{font-size:2rem;font-weight:600;color:#0b0b0b;line-height:1.1;}"
    "</style>"
)

_INJECTED = False


def inject_base_css():
    """Idempotent — safe to call at the top of every page."""
    global _INJECTED
    if _INJECTED:
        return

    st.markdown(_BASE_CSS, unsafe_allow_html=True)
    _INJECTED = True


def render_stat_tiles(tiles):
    """tiles: list of dicts {label, value, icon, status} — status is a key
    into STATUS_COLORS, used only for the accent border/wash, never text."""
    inject_base_css()

    cards = []
    for t in tiles:
        color = STATUS_COLORS.get(t.get("status", "neutral"), STATUS_COLORS["neutral"])
        cards.append(
            '<div class="stat-tile" style="border-left:4px solid {color};background:{color}0D;">'
            '<div class="stat-icon-label">{icon} {label}</div>'
            '<div class="stat-value">{value}</div>'
            '</div>'.format(
                color=color,
                icon=t.get("icon", ""),
                label=t["label"],
                value=t["value"]
            )
        )

    html = '<div class="stat-row">' + "".join(cards) + '</div>'
    st.markdown(html, unsafe_allow_html=True)
