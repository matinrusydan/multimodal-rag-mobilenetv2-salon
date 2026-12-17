"""Editorial anthropometric overlay renderer for /ai/analyze visual previews.

Renders the segmented hair silhouette, head-unit reference lines (y_top, W_cranial,
1 HU / C7, y_shoulder, y_bottom, and vertical HU span), and a clean studio specimen
footer directly onto the user's EXIF-normalized input photo.
"""

from __future__ import annotations

import base64
import io
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps

# Editorial studio palette (matches TIEN SALON porcelain + schematic reference)
BG_PORCELAIN = (250, 246, 240)
HAIRLINE = (226, 212, 220)
BURGUNDY = (136, 14, 79)
CHARCOAL = (30, 41, 59)
SLATE = (100, 116, 139)
CRIMSON = (185, 28, 28)
COBALT = (29, 78, 216)
INK = (34, 21, 28)

_FONT_CANDIDATES_REGULAR = (
    r"C:\Windows\Fonts\segoeui.ttf",
    r"C:\Windows\Fonts\arial.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
)

_FONT_CANDIDATES_BOLD = (
    r"C:\Windows\Fonts\segoeuib.ttf",
    r"C:\Windows\Fonts\arialbd.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
)

_TYPE_DISPLAY = {
    "lurus": "Lurus",
    "bergelombang": "Bergelombang",
    "keriting": "Keriting",
    "sangat-keriting": "Sangat Keriting",
}

_LENGTH_DISPLAY = {
    "pendek": "Pendek",
    "pendek-menengah": "Pendek-Sebahu",
    "menengah": "Sedang",
    "panjang": "Panjang",
}

_VOLUME_DISPLAY = {
    "tipis": "Tipis",
    "sedang": "Sedang",
    "tebal": "Tebal",
}

_COLOR_DISPLAY = {
    "hitam": "Hitam",
    "gelap": "Gelap",
    "abu-gelap": "Abu Gelap",
    "cokelat": "Cokelat",
    "abu": "Abu-abu",
    "cokelat-terang": "Cokelat Terang",
    "pirang": "Pirang",
    "terang": "Terang",
}

_TEXTURE_DISPLAY = {
    "halus": "Halus",
    "sedang": "Sedang",
    "kasar": "Kasar",
}

_TIED_DISPLAY = {
    "ponytail": "Kuncir",
    "bun": "Cepol",
    "braid": "Kepang",
    "half-up": "Setengah Ikat",
    "loose": "Terurai",
}


def _load_font(
    size: int, *, bold: bool = False
) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    """Resolve a clean sans-serif TrueType font, falling back to Pillow's vector default."""
    candidates = _FONT_CANDIDATES_BOLD if bold else _FONT_CANDIDATES_REGULAR
    for raw_path in candidates:
        font_path = Path(raw_path)
        if font_path.is_file():
            try:
                return ImageFont.truetype(str(font_path), size=size)
            except OSError:
                continue
    try:
        return ImageFont.load_default(size=size)
    except TypeError:
        return ImageFont.load_default()


def _fmt_id_decimal(value: float, digits: int = 2) -> str:
    """Format a float with Indonesian comma decimal separator."""
    return f"{value:.{digits}f}".replace(".", ",")


def _draw_dashed_hline(
    draw: ImageDraw.ImageDraw,
    y: int,
    x0: int,
    x1: int,
    color: tuple[int, int, int, int],
    width: int = 2,
    dash: int = 9,
    gap: int = 6,
) -> None:
    x = x0
    while x < x1:
        end = min(x + dash, x1)
        draw.line([(x, y), (end, y)], fill=color, width=width)
        x += dash + gap


def _draw_dotted_hline(
    draw: ImageDraw.ImageDraw,
    y: int,
    x0: int,
    x1: int,
    color: tuple[int, int, int, int],
    step: int = 6,
) -> None:
    for x in range(x0, x1, step):
        draw.ellipse([(x - 1, y - 1), (x + 1, y + 1)], fill=color)


def _draw_arrow_h(
    draw: ImageDraw.ImageDraw,
    y: int,
    x0: int,
    x1: int,
    color: tuple[int, int, int, int],
    width: int = 2,
) -> None:
    if x1 - x0 < 16:
        return
    draw.line([(x0, y - 6), (x0, y + 6)], fill=color, width=1)
    draw.line([(x1, y - 6), (x1, y + 6)], fill=color, width=1)
    draw.line([(x0 + 3, y), (x1 - 3, y)], fill=color, width=width)
    draw.polygon([(x0 + 1, y), (x0 + 8, y - 4), (x0 + 8, y + 4)], fill=color)
    draw.polygon([(x1 - 1, y), (x1 - 8, y - 4), (x1 - 8, y + 4)], fill=color)


def _draw_arrow_v(
    draw: ImageDraw.ImageDraw,
    x: int,
    y0: int,
    y1: int,
    color: tuple[int, int, int, int],
    width: int = 2,
) -> None:
    if y1 - y0 < 18:
        return
    draw.line([(x - 5, y0), (x + 5, y0)], fill=color, width=1)
    draw.line([(x - 5, y1), (x + 5, y1)], fill=color, width=1)
    draw.line([(x, y0 + 3), (x, y1 - 3)], fill=color, width=width)
    draw.polygon([(x, y0 + 1), (x - 4, y0 + 8), (x + 4, y0 + 8)], fill=color)
    draw.polygon([(x, y1 - 1), (x - 4, y1 - 8), (x + 4, y1 - 8)], fill=color)


def _draw_anchor_dot(
    draw: ImageDraw.ImageDraw,
    x: int,
    y: int,
    fill: tuple[int, int, int, int],
    radius: int = 4,
) -> None:
    draw.ellipse(
        [(x - radius - 1, y - radius - 1), (x + radius + 1, y + radius + 1)],
        fill=(255, 255, 255, 240),
    )
    draw.ellipse(
        [(x - radius, y - radius), (x + radius, y + radius)],
        fill=fill,
    )


def _draw_tag(
    draw: ImageDraw.ImageDraw,
    x: int,
    y: int,
    text: str,
    accent: tuple[int, int, int],
    font: ImageFont.FreeTypeFont | ImageFont.ImageFont,
    *,
    align_right: bool = False,
) -> tuple[int, int, int, int]:
    bbox = draw.textbbox((0, 0), text, font=font)
    tw = int(bbox[2] - bbox[0])
    th = int(bbox[3] - bbox[1])
    pad_x = 7
    pad_y = 4
    accent_bar = 3
    box_w = tw + pad_x * 2 + accent_bar
    box_h = th + pad_y * 2

    left = x - box_w if align_right else x
    top = y
    right = left + box_w
    bottom = top + box_h

    draw.rounded_rectangle(
        [(left, top), (right, bottom)],
        radius=3,
        fill=(255, 255, 255, 232),
        outline=(accent[0], accent[1], accent[2], 115),
        width=1,
    )
    draw.rectangle(
        [(left + 1, top + 1), (left + accent_bar, bottom - 1)],
        fill=(accent[0], accent[1], accent[2], 235),
    )
    draw.text(
        (left + accent_bar + pad_x - bbox[0], top + pad_y - bbox[1]),
        text,
        fill=(accent[0], accent[1], accent[2], 255),
        font=font,
    )
    return (left, top, right, bottom)


def _resolve_vertical_positions(
    targets: list[tuple[int, str, tuple[int, int, int]]],
    img_h: int,
    tag_h: int = 22,
    min_gap: int = 4,
) -> list[tuple[int, int, str, tuple[int, int, int]]]:
    """Place left-side label tags near their reference lines without overlaps."""
    if not targets:
        return []
    ordered = sorted(targets, key=lambda item: item[0])
    placed_y: list[int] = []
    min_step = tag_h + min_gap

    for target_y, _, _ in ordered:
        # Prefer sitting slightly above the reference line when space allows
        desired = max(8, min(img_h - tag_h - 8, target_y - tag_h - 3))
        if placed_y and desired < placed_y[-1] + min_step:
            desired = placed_y[-1] + min_step
        placed_y.append(desired)

    # Pull upward if the bottom-most label overflows the photo frame
    max_y = img_h - tag_h - 8
    if placed_y[-1] > max_y:
        placed_y[-1] = max_y
        for idx in range(len(placed_y) - 2, -1, -1):
            if placed_y[idx] > placed_y[idx + 1] - min_step:
                placed_y[idx] = max(8, placed_y[idx + 1] - min_step)

    return [
        (ordered[i][0], placed_y[i], ordered[i][1], ordered[i][2])
        for i in range(len(ordered))
    ]


def _apply_hair_mask_layer(base_rgb: np.ndarray, mask_bin: np.ndarray) -> np.ndarray:
    """Apply subtle architectural hatch + anti-aliased contour over segmented hair."""
    out = base_rgb.astype(np.float32).copy()
    if not np.any(mask_bin):
        return base_rgb.copy()

    hair_pixels = base_rgb[mask_bin]
    mean_luma = float(
        (
            0.299 * hair_pixels[:, 0]
            + 0.587 * hair_pixels[:, 1]
            + 0.114 * hair_pixels[:, 2]
        ).mean()
    )

    # Soft cool-slate tint wash matching the technical diagram
    tint = np.array([71.0, 85.0, 105.0], dtype=np.float32)
    out[mask_bin] = out[mask_bin] * 0.86 + tint * 0.14

    # Crisp 45-degree diagonal hatching inside hair mask (adaptive contrast)
    h, w = mask_bin.shape
    yy, xx = np.indices((h, w))
    hatch = (((xx + yy) % 14) == 0) & mask_bin
    if mean_luma < 115.0:
        hatch_color = np.array([241.0, 245.0, 249.0], dtype=np.float32)
        hatch_alpha = 0.28
    else:
        hatch_color = np.array([30.0, 41.0, 59.0], dtype=np.float32)
        hatch_alpha = 0.24
    out[hatch] = out[hatch] * (1.0 - hatch_alpha) + hatch_color * hatch_alpha

    rendered = np.clip(out, 0, 255).astype(np.uint8)

    # Smooth contour outline with subtle light halo for legibility on dark backgrounds
    smooth_mask = cv2.GaussianBlur(mask_bin.astype(np.uint8) * 255, (5, 5), 0)
    _, clean_bin = cv2.threshold(smooth_mask, 127, 255, cv2.THRESH_BINARY)
    contours, _ = cv2.findContours(
        clean_bin, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE
    )
    if contours:
        bgr = cv2.cvtColor(rendered, cv2.COLOR_RGB2BGR)
        cv2.drawContours(
            bgr, contours, -1, (255, 255, 255), thickness=3, lineType=cv2.LINE_AA
        )
        cv2.drawContours(
            bgr, contours, -1, (59, 41, 30), thickness=2, lineType=cv2.LINE_AA
        )
        rendered = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)

    return rendered


def render_analysis_preview(
    image: Image.Image,
    hair_mask: np.ndarray,
    *,
    hair_type: str,
    hair_type_confidence: float | None,
    hair_length: str,
    hair_volume: str | None = None,
    hair_color: str | None = None,
    hair_texture: str | None = None,
    tied_style: str | None = None,
    tied: bool | None = None,
    head_units: float | None = None,
    shoulder_ratio: float | None = None,
    hair_coverage: float | None = None,
    keypoints: dict[str, Any] | None = None,
) -> str:
    """Render an editorial annotated preview image and return a JPEG base64 data URI."""
    base = ImageOps.exif_transpose(image).convert("RGB")
    orig_w, orig_h = base.size

    # Normalize output resolution for sharp rendering and fast chat payload
    target_w = max(520, min(720, orig_w))
    scale = target_w / max(1, orig_w)
    out_w = target_w
    out_h = max(320, round(orig_h * scale))
    if out_h > 860:
        scale = 860 / max(1, orig_h)
        out_h = 860
        out_w = max(440, round(orig_w * scale))

    resized_im = base.resize((out_w, out_h), Image.Resampling.LANCZOS)
    sx = out_w / max(1, orig_w)
    sy = out_h / max(1, orig_h)

    mask_u8 = (np.asarray(hair_mask) > 0).astype(np.uint8) * 255
    mask_resized = cv2.resize(mask_u8, (out_w, out_h), interpolation=cv2.INTER_LINEAR)
    mask_bin = mask_resized > 127

    photo_rgb = _apply_hair_mask_layer(np.asarray(resized_im), mask_bin)
    photo_rgba = Image.fromarray(photo_rgb, mode="RGB").convert("RGBA")
    overlay = Image.new("RGBA", (out_w, out_h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    font_tag = _load_font(12, bold=True)
    font_small = _load_font(11, bold=False)
    font_label = _load_font(11, bold=True)
    font_value = _load_font(15, bold=True)
    font_value_sm = _load_font(13, bold=True)

    # Locate cranial center horizontally from upper 25% of hair mask
    ys_m, xs_m = np.nonzero(mask_bin)
    if len(xs_m) > 0:
        y_min_m = int(ys_m.min())
        upper_cut = y_min_m + max(12, int(0.25 * out_h))
        upper_xs = xs_m[ys_m <= upper_cut]
        x_center = (
            int(np.median(upper_xs)) if len(upper_xs) > 0 else int(np.median(xs_m))
        )
    else:
        x_center = out_w // 2

    kp = keypoints or {}
    y_top_raw = kp.get("y_head_top")
    y_end_raw = kp.get("y_hair_end")
    y_sh_raw = kp.get("y_shoulder")
    w_cr_raw = kp.get("cranial_width")
    h_head_raw = kp.get("head_height_estimate")

    y_top = round(float(y_top_raw) * sy) if y_top_raw is not None else None
    y_end = round(float(y_end_raw) * sy) if y_end_raw is not None else None
    y_sh = round(float(y_sh_raw) * sy) if y_sh_raw is not None else None
    w_cr = float(w_cr_raw) * sx if w_cr_raw is not None else None
    h_head = float(h_head_raw) * sy if h_head_raw is not None else None

    line_x_end = out_w - 34
    label_targets: list[tuple[int, str, tuple[int, int, int]]] = []

    if y_top is not None and 0 <= y_top < out_h:
        draw.line([(0, y_top), (line_x_end, y_top)], fill=(*CHARCOAL, 220), width=2)
        label_targets.append((y_top, "Puncak kepala", CHARCOAL))

        if w_cr is not None and w_cr >= 24:
            bx0 = max(14, round(x_center - w_cr / 2.0))
            bx1 = min(line_x_end - 8, round(x_center + w_cr / 2.0))
            bracket_y = y_top - 16 if y_top >= 36 else min(out_h - 14, y_top + 16)
            _draw_arrow_h(draw, bracket_y, bx0, bx1, (*CHARCOAL, 215), width=2)
            mid_bx = (bx0 + bx1) // 2
            tb = draw.textbbox((0, 0), "W_cranial", font=font_small)
            tw = int(tb[2] - tb[0])
            th = int(tb[3] - tb[1])
            tx = max(8, min(line_x_end - tw - 12, mid_bx - tw // 2))
            ty = bracket_y - th - 6 if bracket_y >= th + 10 else bracket_y + 5
            draw.rounded_rectangle(
                [(tx - 4, ty - 2), (tx + tw + 4, ty + th + 3)],
                radius=2,
                fill=(255, 255, 255, 224),
            )
            draw.text(
                (tx - tb[0], ty - tb[1]),
                "W_cranial",
                fill=(*CHARCOAL, 245),
                font=font_small,
            )

    # 1 HU / Cervical base reference line (only if distinct from shoulder and inside frame)
    if y_top is not None and h_head is not None and h_head >= 20:
        y_c7 = round(y_top + h_head)
        far_from_sh = y_sh is None or abs(y_c7 - y_sh) >= 20
        far_from_end = y_end is None or abs(y_c7 - y_end) >= 16
        if 12 < y_c7 < out_h - 12 and far_from_sh and far_from_end:
            _draw_dotted_hline(draw, y_c7, 0, line_x_end, (*SLATE, 210), step=6)
            _draw_anchor_dot(draw, x_center, y_c7, (*COBALT, 235), radius=4)
            label_targets.append((y_c7, "Batas kepala (1 HU)", SLATE))

    if y_sh is not None and 8 <= y_sh < out_h - 6:
        _draw_dashed_hline(draw, y_sh, 0, line_x_end, (*CRIMSON, 225), width=2)
        half_sh = int(max((w_cr or 0.0) * 0.78, out_w * 0.21))
        lx = max(24, x_center - half_sh)
        rx = min(line_x_end - 18, x_center + half_sh)
        _draw_anchor_dot(draw, lx, y_sh, (*CRIMSON, 240), radius=4)
        _draw_anchor_dot(draw, rx, y_sh, (*CRIMSON, 240), radius=4)
        label_targets.append((y_sh, "Garis bahu", CRIMSON))

    if y_end is not None and 0 <= y_end < out_h:
        draw.line([(0, y_end), (line_x_end, y_end)], fill=(*COBALT, 230), width=2)
        label_targets.append((y_end, "Ujung rambut", COBALT))

    # Draw collision-free left labels with subtle leader ticks when shifted
    for target_y, placed_y, text, accent in _resolve_vertical_positions(
        label_targets, out_h
    ):
        box = _draw_tag(draw, 12, placed_y, text, accent, font_tag)
        mid_tag_y = (box[1] + box[3]) // 2
        if abs(mid_tag_y - target_y) > 14:
            draw.line(
                [(8, mid_tag_y), (8, target_y), (12, target_y)],
                fill=(*accent, 190),
                width=1,
            )

    # Right-margin vertical hair span arrow (relative head units only, never cm)
    if y_top is not None and y_end is not None and y_end - y_top >= 24:
        arrow_x = out_w - 18
        _draw_arrow_v(draw, arrow_x, y_top, y_end, (*COBALT, 235), width=2)
        span_text = (
            f"{_fmt_id_decimal(head_units)} HU"
            if head_units is not None
            else _LENGTH_DISPLAY.get(hair_length, hair_length.title())
        )
        mid_span_y = max(12, min(out_h - 32, (y_top + y_end) // 2 - 11))
        _draw_tag(
            draw, arrow_x - 8, mid_span_y, span_text, COBALT, font_tag, align_right=True
        )

    composited = Image.alpha_composite(photo_rgba, overlay).convert("RGB")

    # Attach clean editorial studio specimen footer below the annotated photo
    footer_h = 102
    canvas = Image.new("RGB", (out_w, out_h + footer_h), BG_PORCELAIN)
    canvas.paste(composited, (0, 0))
    fdraw = ImageDraw.Draw(canvas)

    # Top hairline separator
    fdraw.line([(0, out_h), (out_w, out_h)], fill=HAIRLINE, width=1)

    # Footer header bar
    header_y = out_h + 10
    fdraw.text(
        (16, header_y),
        "TIEN SALON  ·  ANALISIS GEOMETRI RAMBUT",
        fill=BURGUNDY,
        font=font_label,
    )

    ratio_bits: list[str] = []
    if head_units is not None:
        ratio_bits.append(f"{_fmt_id_decimal(head_units)} HU")
    if shoulder_ratio is not None:
        ratio_bits.append(f"{_fmt_id_decimal(shoulder_ratio)}x bahu")
    if not ratio_bits and hair_coverage is not None:
        ratio_bits.append(f"Area {round(hair_coverage * 100)}%")
    if ratio_bits:
        ratio_str = " · ".join(ratio_bits)
        rb = fdraw.textbbox((0, 0), ratio_str, font=font_small)
        rw = int(rb[2] - rb[0])
        fdraw.text(
            (out_w - 16 - rw, header_y - 1), ratio_str, fill=SLATE, font=font_small
        )

    # Inner horizontal divider
    div_y = out_h + 33
    fdraw.line([(16, div_y), (out_w - 16, div_y)], fill=HAIRLINE, width=1)

    # 4 clean typographic columns
    type_val = _TYPE_DISPLAY.get(hair_type, hair_type.title())
    if hair_type_confidence is not None:
        type_val = f"{type_val} ({round(hair_type_confidence * 100)}%)"

    length_val = _LENGTH_DISPLAY.get(hair_length, hair_length.title())

    if hair_volume:
        col3_label = "VOLUME"
        col3_val = _VOLUME_DISPLAY.get(hair_volume, hair_volume.title())
    elif tied:
        col3_label = "TATANAN"
        col3_val = _TIED_DISPLAY.get(tied_style or "", "Terikat")
    elif hair_coverage is not None:
        col3_label = "CAKUPAN"
        col3_val = f"{round(hair_coverage * 100)}% area"
    else:
        col3_label = "VOLUME"
        col3_val = "-"

    visual_bits: list[str] = []
    if hair_color:
        visual_bits.append(_COLOR_DISPLAY.get(hair_color, hair_color.title()))
    if hair_texture:
        visual_bits.append(_TEXTURE_DISPLAY.get(hair_texture, hair_texture.title()))
    visual_val = " · ".join(visual_bits) if visual_bits else "-"

    columns = (
        ("JENIS RAMBUT", type_val),
        ("PANJANG", length_val),
        (col3_label, col3_val),
        ("VISUAL", visual_val),
    )

    inner_w = out_w - 32
    col_w = inner_w / len(columns)
    val_baseline_y = div_y + 44
    for idx, (col_label, col_val) in enumerate(columns):
        cx = round(16 + idx * col_w)
        if idx > 0:
            fdraw.line(
                [(cx, div_y + 10), (cx, out_h + footer_h - 12)],
                fill=HAIRLINE,
                width=1,
            )
        pad_l = 0 if idx == 0 else 12
        avail_w = col_w - pad_l - 8
        val_font = font_value
        vb = fdraw.textbbox((0, 0), col_val, font=val_font)
        if (vb[2] - vb[0]) > avail_w:
            val_font = font_value_sm
        fdraw.text((cx + pad_l, div_y + 12), col_label, fill=SLATE, font=font_label)
        if isinstance(val_font, ImageFont.FreeTypeFont):
            fdraw.text(
                (cx + pad_l, val_baseline_y),
                col_val,
                fill=INK,
                font=val_font,
                anchor="ls",
            )
        else:
            fdraw.text((cx + pad_l, div_y + 30), col_val, fill=INK, font=val_font)

    buf = io.BytesIO()
    canvas.save(buf, format="JPEG", quality=88, optimize=True)
    encoded = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/jpeg;base64,{encoded}"
