#!/usr/bin/env python3
"""Generate illustrative Cockpit UI mockups for README/storefronts.

No real server, account, session, or credential data is used.
"""
from __future__ import annotations

from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "screenshots"
OUT.mkdir(parents=True, exist_ok=True)

BG = "#0b0d12"
SIDEBAR = "#10131a"
PANEL = "#161a23"
PANEL2 = "#1b202b"
BORDER = "#2a3040"
TEXT = "#e6e9f0"
MUTED = "#8b93a7"
GREEN = "#2da44e"
AMBER = "#bf8700"
RED = "#cf222e"
BLUE = "#4c8dff"
PURPLE = "#a371f7"

FONT = "/System/Library/Fonts/Supplemental/Arial.ttf"
BOLD = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"


def font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(BOLD if bold else FONT, size)


def rr(d: ImageDraw.ImageDraw, xy, radius=10, fill=None, outline=None, width=1):
    d.rounded_rectangle(xy, radius=radius, fill=fill, outline=outline, width=width)


def text(d, xy, value, size=14, color=TEXT, bold=False, anchor=None):
    d.text(xy, value, font=font(size, bold), fill=color, anchor=anchor)


def base(title: str) -> tuple[Image.Image, ImageDraw.ImageDraw]:
    im = Image.new("RGB", (1280, 800), BG)
    d = ImageDraw.Draw(im)
    d.rectangle((0, 0, 1280, 34), fill="#151821")
    for i, c in enumerate(("#ff5f57", "#febc2e", "#28c840")):
        d.ellipse((14 + i * 18, 13, 24 + i * 18, 23), fill=c)
    text(d, (78, 9), "DeepSeek Harness", 13, MUTED, True)
    text(d, (205, 9), "/", 13, "#4b5160")
    text(d, (220, 9), title, 13, TEXT, True)
    rr(d, (1120, 7, 1266, 27), 5, fill="#2a1f10", outline="#5c421a")
    text(d, (1140, 11), "DEMO DATA", 10, AMBER, True)

    d.rectangle((0, 34, 208, 800), fill=SIDEBAR)
    d.line((208, 34, 208, 800), fill=BORDER)
    text(d, (20, 56), "WORKSPACE", 10, "#596176", True)
    for i, (name, active) in enumerate([("demo-gpu", True), ("lab-eu", False), ("notebook", False)]):
        y = 78 + i * 38
        if active:
            rr(d, (10, y - 6, 196, y + 26), 7, fill="#1b2430")
        d.ellipse((20, y + 4, 28, y + 12), fill=GREEN if active else "#555d70")
        text(d, (38, y), name, 13, TEXT if active else MUTED, active)
    text(d, (20, 218), "SESSIONS", 10, "#596176", True)
    for i, name in enumerate(["GPU training", "Eval runner", "Jupyter notes"]):
        text(d, (20, 240 + i * 26), "· " + name, 12, MUTED)
    text(d, (20, 738), "Cockpit v0.1.0-rc.7", 10, "#4b5160")
    text(d, (20, 758), "Illustrative mockup", 10, "#4b5160")
    return im, d


def header(d, title: str, subtitle: str) -> None:
    text(d, (236, 58), title, 22, TEXT, True)
    text(d, (236, 88), subtitle, 12, MUTED)
    rr(d, (236, 116, 1244, 117), 0, fill=BORDER)


def chip(d, xy, label, color=GREEN):
    x, y = xy
    w = 8 * len(label) + 24
    rr(d, (x, y, x + w, y + 24), 12, fill="#141b16", outline="#24402b")
    d.ellipse((x + 9, y + 8, x + 17, y + 16), fill=color)
    text(d, (x + 23, y + 5), label, 11, TEXT)


def tabs(d, labels, active=0):
    x = 236
    for i, label in enumerate(labels):
        w = 82 + 8 * len(label)
        if i == active:
            rr(d, (x, 128, x + w, 158), 6, fill="#1b2430")
            text(d, (x + 14, 136), label, 12, TEXT, True)
        else:
            text(d, (x + 14, 136), label, 12, MUTED)
        x += w + 6


def chart(d, xy, points, color=BLUE, fill_alpha=False):
    x0, y0, x1, y1 = xy
    h = y1 - y0
    for tick in range(0, 101, 20):
        y = y1 - (tick / 100) * h
        d.line((x0, y, x1, y), fill="#222836")
    path = []
    for i, value in enumerate(points):
        x = x0 + i * (x1 - x0) / max(1, len(points) - 1)
        y = y1 - (max(0, min(100, value)) / 100) * h
        path.append((x, y))
    if len(path) > 1:
        d.line(path, fill=color, width=3, joint="curve")
        d.ellipse((path[-1][0] - 4, path[-1][1] - 4, path[-1][0] + 4, path[-1][1] + 4), fill=color)
    for i, (label, x) in enumerate([("0%", x0), ("100%", x0)]):
        pass
    text(d, (x0 - 30, y0 - 2), "100%", 9, "#596176")
    text(d, (x0 - 22, y1 - 8), "0%", 9, "#596176")


def folder_icon(d, x, y, color="#f0b85a"):
    d.polygon([(x, y + 3), (x + 6, y + 3), (x + 8, y + 6), (x + 15, y + 6), (x + 15, y + 14), (x, y + 14)], fill=color)
    d.rectangle((x + 2, y + 9, x + 13, y + 15), fill=color)


def file_icon(d, x, y, color="#9aa3b5"):
    d.rectangle((x + 2, y + 2, x + 14, y + 16), outline=color, width=1)
    d.line((x + 10, y + 2, x + 14, y + 6), fill=color)
    d.line((x + 5, y + 9, x + 11, y + 9), fill=color)
    d.line((x + 5, y + 12, x + 11, y + 12), fill=color)


def icon_refresh(d, x, y):
    d.arc((x + 2, y + 2, x + 16, y + 16), 30, 300, fill=TEXT, width=2)
    d.polygon([(x + 14, y + 2), (x + 18, y + 6), (x + 13, y + 7)], fill=TEXT)


def icon_folder_plus(d, x, y):
    folder_icon(d, x + 1, y + 3, TEXT)
    d.line((x + 9, y + 10, x + 9, y + 17), fill=GREEN, width=2)
    d.line((x + 6, y + 13, x + 12, y + 13), fill=GREEN, width=2)


def icon_upload(d, x, y):
    d.line((x + 8, y + 3, x + 8, y + 14), fill=TEXT, width=2)
    d.line((x + 4, y + 7, x + 8, y + 3), fill=TEXT, width=2)
    d.line((x + 12, y + 7, x + 8, y + 3), fill=TEXT, width=2)
    d.line((x + 3, y + 16, x + 14, y + 16), fill=TEXT, width=2)


def icon_search(d, x, y):
    d.ellipse((x + 3, y + 3, x + 12, y + 12), outline=TEXT, width=2)
    d.line((x + 11, y + 11, x + 16, y + 16), fill=TEXT, width=2)


def monitor():
    im, d = base("Cockpit · Monitor")
    header(d, "Remote Compute Cockpit", "demo-gpu · online · 42 ms")
    chip(d, (1100, 58), "online", GREEN)
    tabs(d, ["Monitor", "Jobs", "Planner", "Remote files", "Tunnel"], 0)
    rr(d, (236, 174, 1244, 372), 12, fill=PANEL, outline=BORDER)
    text(d, (256, 190), "CPU", 11, MUTED, True)
    text(d, (256, 208), "37%", 38, TEXT, True)
    text(d, (360, 218), "load 1.84 / 2.10 / 2.35", 11, MUTED)
    rr(d, (256, 268, 1224, 276), 4, fill="#242b3a")
    rr(d, (256, 268, 256 + 968 * 0.37, 276), 4, fill=BLUE)
    chart(d, (256, 290, 1224, 354), [12, 19, 24, 22, 28, 31, 29, 35, 34, 37, 41, 38, 37], BLUE)
    rr(d, (236, 388, 1244, 586), 12, fill=PANEL, outline=BORDER)
    text(d, (256, 404), "GPU 0 · NVIDIA GeForce RTX 3080 Ti", 11, MUTED, True)
    text(d, (256, 422), "0%", 38, TEXT, True)
    text(d, (350, 435), "27°C · 17.5 W · 0 / 12 GiB (0%)", 11, MUTED)
    rr(d, (256, 482, 1224, 490), 4, fill="#242b3a")
    chart(d, (256, 504, 1224, 568), [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], GREEN)
    cards = [("Memory", "17%", "68.5 / 404 GB", BLUE), ("Disk", "31%", "10.0 / 32 GB · system", AMBER), ("Network", "↓ 2.1 MB/s", "↑ 340 KB/s", PURPLE), ("Uptime", "2h 18m", "Linux · PID 1", MUTED)]
    for i, (name, value, sub, color) in enumerate(cards):
        x = 236 + i * 254
        rr(d, (x, 604, x + 240, 734), 10, fill=PANEL, outline=BORDER)
        text(d, (x + 16, 618), name.upper(), 10, MUTED)
        text(d, (x + 16, 640), value, 22, TEXT, True)
        text(d, (x + 16, 676), sub, 10, MUTED)
    text(d, (236, 760), "Illustrative UI mockup · no real server or session data", 10, "#596176")
    return im


def jobs():
    im, d = base("Cockpit · Jobs")
    header(d, "Background jobs", "demo-gpu · durable tmux/nohup jobs")
    chip(d, (1100, 58), "online", GREEN)
    tabs(d, ["Monitor", "Jobs", "Planner", "Remote files", "Tunnel"], 1)
    items = [
        ("train.py --config demo.yaml", "completed", "exit 0 · 01:42:18", GREEN),
        ("python eval.py --split test", "failed", "exit 1 · 00:03:41", RED),
        ("jupyter lab --no-browser", "running", "pid 2234 · 00:18:07", BLUE),
    ]
    y = 174
    for command, status, meta, color in items:
        rr(d, (236, y, 1244, y + 128), 10, fill=PANEL, outline=BORDER)
        d.ellipse((256, y + 20, 268, y + 32), fill=color)
        text(d, (278, y + 16), status.upper(), 10, color, True)
        text(d, (350, y + 14), command, 13, TEXT, True)
        text(d, (256, y + 44), meta, 11, MUTED)
        text(d, (256, y + 68), "Logs are bounded, redacted and marked as untrusted remote output.", 10, "#596176")
        labels = ["Logs", "Stop", "Restart"] if status == "running" else ["Logs", "Stop", "Restart", "Delete"]
        for j, label in enumerate(labels):
            x = 860 + j * 88
            rr(d, (x, y + 80, x + 76, y + 108), 6, fill=None, outline="#3a4356")
            text(d, (x + 18, y + 86), label, 10, TEXT if label != "Delete" else "#cf222e", label == "Delete")
        y += 144
    text(d, (236, 620), "tmux is used when available; nohup is the fallback. Records survive a DSH restart.", 11, MUTED)
    text(d, (236, 760), "Illustrative UI mockup · no real server or session data", 10, "#596176")
    return im


def planner():
    im, d = base("Cockpit · Planner")
    header(d, "Planner", "demo-gpu · plans are automatic by default")
    chip(d, (1100, 58), "online", GREEN)
    tabs(d, ["Monitor", "Jobs", "Planner", "Remote files", "Tunnel"], 2)
    rr(d, (236, 174, 1244, 742), 12, fill=PANEL, outline=BORDER)
    text(d, (256, 190), "nightly eval", 16, TEXT, True)
    text(d, (256, 214), "running · 3 steps · target: session demo-eval", 10, MUTED)
    rr(d, (1080, 190, 1224, 218), 6, fill="#12251a", outline="#2a5b35")
    text(d, (1100, 196), "READY → RUN", 9, GREEN, True)
    text(d, (256, 246), "Ready steps run automatically; manual is the only explicit stop point.", 10, MUTED)
    steps = [
        ("1", "Run training", "shell · manual", "completed", "exit 0", GREEN, "python train.py"),
        ("2", "Wait for GPU", "prompt · gpu-idle 0 / 20000 MiB / 30s", "completed", "gpu idle → done", AMBER, "nvidia-smi and report free memory"),
        ("3", "Summarize eval", "prompt · after-success", "sent", "waiting for report", BLUE, "Read eval.log and summarize accuracy"),
    ]
    y = 280
    for number, title, meta, status, outcome, color, body in steps:
        rr(d, (256, y, 1224, y + 132), 8, fill=PANEL2, outline="#2a3040")
        d.ellipse((274, y + 16, 298, y + 40), fill="#232a38")
        text(d, (282, y + 22), number, 10, TEXT, True, anchor="ma")
        text(d, (312, y + 14), title, 13, TEXT, True)
        text(d, (312, y + 36), meta, 10, MUTED)
        text(d, (1068, y + 16), status.upper(), 9, color, True)
        text(d, (312, y + 62), body, 11, "#c7ccd8")
        text(d, (312, y + 86), outcome, 10, MUTED)
        text(d, (1080, y + 62), "✎  ↑  ↓  🗑", 13, MUTED)
        y += 148
    rr(d, (256, 700, 1224, 730), 6, fill="#121722")
    text(d, (272, 706), "Import plan · Markdown template · edit/reorder/delete steps · kill all · resume", 10, MUTED)
    text(d, (236, 760), "Illustrative UI mockup · no real server or session data", 10, "#596176")
    return im


def files():
    im, d = base("Cockpit · Remote files")
    header(d, "Remote files · demo-gpu", "SFTP · /root")
    rr(d, (1060, 58, 1244, 88), 6, fill="#2a1f10", outline="#5c421a")
    text(d, (1080, 64), "Jupyter", 12, "#f0b85a", True)
    tabs(d, ["Monitor", "Jobs", "Planner", "Remote files", "Tunnel"], 3)
    rr(d, (236, 174, 1244, 742), 12, fill=PANEL, outline=BORDER)
    icon_drawers = [icon_refresh, icon_folder_plus, icon_upload, icon_search]
    for i, drawer in enumerate(icon_drawers):
        x = 256 + i * 42
        rr(d, (x, 190, x + 34, 224), 6, fill=None, outline="#3a4356")
        drawer(d, x + 8, 198)
    text(d, (256, 244), "/  root  autodl-tmp  runs", 11, BLUE)
    rr(d, (256, 272, 636, 700), 8, fill="#121722", outline="#2a3040")
    files = [(True, "runs", ""), (True, "checkpoints", ""), (False, "eval.log", "12 KiB"), (False, "README.md", "3 KiB"), (False, "train.py", "8 KiB")]
    for i, (is_folder, name, size) in enumerate(files):
        y = 286 + i * 44
        if i == 3:
            rr(d, (264, y - 6, 628, y + 30), 5, fill="#1b2430")
        if is_folder:
            folder_icon(d, 274, y)
        else:
            file_icon(d, 274, y)
        text(d, (304, y), name, 12, TEXT, True)
        text(d, (570, y + 2), size, 10, MUTED)
    rr(d, (652, 272, 1224, 700), 8, fill="#121722", outline="#2a3040")
    text(d, (672, 288), "README.md", 13, TEXT, True)
    text(d, (1130, 290), "3 KiB", 10, MUTED)
    lines = ["# Remote cockpit", "", "This is a demo Markdown file.", "It can be previewed and edited in the right sidebar.", "", "## Features", "- SSH servers", "- GPU telemetry", "- Durable jobs", "- JupyterLab"]
    for i, line in enumerate(lines):
        text(d, (672, 326 + i * 28), line, 12, "#c7ccd8" if not line.startswith("#") else BLUE, line.startswith("#"))
    text(d, (256, 716), "Click a text file to open it in its own right-sidebar tab; edit and save over SFTP.", 10, MUTED)
    text(d, (236, 760), "Illustrative UI mockup · no real server or session data", 10, "#596176")
    return im


def jupyter():
    im, d = base("Cockpit · Tunnel / Jupyter")
    header(d, "JupyterLab", "demo-gpu · right-sidebar browser tab · http://127.0.0.1:55133/jupyter/lab")
    chip(d, (1100, 58), "tunnel active", GREEN)
    tabs(d, ["Monitor", "Jobs", "Planner", "Remote files", "Tunnel"], 4)
    rr(d, (236, 174, 1244, 742), 12, fill="#ffffff", outline="#d0d5dd")
    d.rectangle((236, 174, 1244, 214), fill="#f6f7f9")
    text(d, (256, 184), "JupyterLab", 14, "#1f2937", True)
    text(d, (1100, 186), "Kernel: Python 3", 10, "#6b7280")
    d.rectangle((236, 214, 500, 742), fill="#f3f4f6")
    text(d, (254, 230), "File Browser", 11, "#374151", True)
    for i, name in enumerate(["runs", "checkpoints", "eval.log", "README.md", "train.py"]):
        y = 258 + i * 28
        if i < 2:
            folder_icon(d, 254, y + 1, "#b45309")
        else:
            file_icon(d, 254, y + 1, "#6b7280")
        text(d, (276, y), name, 11, "#374151")
    text(d, (254, 468), "Launcher", 10, "#6b7280")
    rr(d, (254, 492, 480, 540), 6, fill="#ffffff", outline="#d1d5db")
    text(d, (268, 502), "Notebook · Python 3", 11, "#1f2937")
    text(d, (268, 520), "Console · Python 3", 11, "#1f2937")
    text(d, (520, 232), "train.ipynb", 13, "#1f2937", True)
    rr(d, (520, 256, 1218, 330), 5, fill="#f8fafc", outline="#d1d5db")
    text(d, (536, 270), "In [1]:", 10, "#6b7280")
    text(d, (620, 270), "import torch; print(torch.cuda.get_device_name(0))", 11, "#111827")
    rr(d, (520, 342, 1218, 416), 5, fill="#f8fafc", outline="#d1d5db")
    text(d, (536, 356), "Out[1]:", 10, "#6b7280")
    text(d, (620, 356), "NVIDIA GeForce RTX 3080 Ti", 11, "#111827")
    rr(d, (520, 428, 1218, 502), 5, fill="#f8fafc", outline="#d1d5db")
    text(d, (536, 442), "In [2]:", 10, "#6b7280")
    text(d, (620, 442), "%run train.py --epochs 10", 11, "#111827")
    text(d, (520, 530), "JupyterLab is opened through the Cockpit tunnel;", 11, "#374151")
    text(d, (520, 550), "the token is kept in the URL and discovery is cached.", 11, "#374151")
    text(d, (236, 760), "Illustrative UI mockup · no real server or session data", 10, "#596176")
    return im


def main():
    frames = {
        "monitor": monitor(),
        "jobs": jobs(),
        "planner": planner(),
        "files": files(),
        "jupyter": jupyter(),
    }
    for name, im in frames.items():
        im.save(OUT / f"{name}.png", optimize=True)
        print(OUT / f"{name}.png")
    gif_frames = [frames[name].resize((960, 600)) for name in ("monitor", "planner", "files", "jupyter")]
    gif_frames[0].save(
        ROOT / "assets" / "cockpit-demo.gif",
        save_all=True,
        append_images=gif_frames[1:],
        duration=1300,
        loop=0,
        optimize=True,
    )
    print(ROOT / "assets" / "cockpit-demo.gif")


if __name__ == "__main__":
    main()
