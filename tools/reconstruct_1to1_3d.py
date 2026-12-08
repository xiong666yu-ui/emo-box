# -*- coding: utf-8 -*-
"""
Exact 1:1 Orthographic 3-View (Front / Side / Back) -> Articulated 3D Mesh + Unified Multi-View UV Baker
Reconstructs the exact 3D geometry & unified UV texture from orthographic 3-view turnaround sheet,
renders a Front/Side/Back 1:1 verification comparison sheet, exports Three.js geometry (nailong_3d_model.js),
and renders 12 animated 3D walk-cycle sprites (walk3d_sprites.h) for Wio Terminal!
"""
import json
import math
import os
import time
import cv2
import numpy as np
from PIL import Image

t0 = time.time()

import argparse

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_parser = argparse.ArgumentParser(description="1:1 Orthographic 3-View -> 3D Mesh + UV + Wio RGB565 Sprite Baker")
_parser.add_argument(
    "--input",
    default=os.path.join(REPO_ROOT, "docs", "media", "05_3view_turnaround_sheet.jpg"),
    help="Path to orthographic 3-view turnaround sheet (Front | Side | Back)",
)
_args = _parser.parse_args()

SRC_3VIEW    = _args.input
WEB_DIR      = os.path.join(REPO_ROOT, "web")
ASSETS_DIR   = os.path.join(WEB_DIR, "assets")
OUT_MODEL_JS = os.path.join(WEB_DIR, "nailong_3d_model.js")
OUT_UV_PNG   = os.path.join(ASSETS_DIR, "nailong_3view_uv.png")
OUT_WIO_H    = os.path.join(REPO_ROOT, "firmware", "wio_terminal", "emo_wio", "walk3d_sprites.h")
VERIFY_IMG   = os.path.join(REPO_ROOT, "docs", "media", "04_1to1_3view_3d_reconstruction.png")

os.makedirs(ASSETS_DIR, exist_ok=True)

im_rgb = cv2.cvtColor(cv2.imread(SRC_3VIEW), cv2.COLOR_BGR2RGB)
im_hsv = cv2.cvtColor(im_rgb, cv2.COLOR_RGB2HSV)

Y0, Y1 = 180, 580
H_SPAN = Y1 - Y0  # 400 px


def segment_view(x_start, x_end):
    sub_rgb = im_rgb[Y0:Y1, x_start:x_end].copy()
    sub_hsv = im_hsv[Y0:Y1, x_start:x_end]
    sat = sub_hsv[:, :, 1]
    val = sub_hsv[:, :, 2]

    # Golden clay has high saturation (>42); do NOT apply large MORPH_CLOSE so narrow armpit gaps stay crisp!
    mask = ((sat > 42) & (val > 50)).astype(np.uint8) * 255
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)))

    n, lbl, st, _ = cv2.connectedComponentsWithStats(mask, 8)
    best = 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA]))
    clean = np.zeros_like(mask)
    clean[lbl == best] = 255

    # Fill enclosed dark eye sockets in upper head (y < 165) only, keeping armpits & crotch open!
    pad = np.pad(clean, 2, mode="constant", constant_values=0)
    ff = pad.copy()
    cv2.floodFill(ff, None, (0, 0), 128)
    holes = (ff[2:-2, 2:-2] == 0)
    head_zone = np.zeros_like(holes)
    head_zone[:165, :] = True
    clean[holes & head_zone] = 255

    return sub_rgb, clean


front_rgb, front_mask = segment_view(20, 372)
side_rgb,  side_mask  = segment_view(382, 650)
back_rgb,  back_mask  = segment_view(660, 1012)

fy_idx, fx_idx = np.where(front_mask > 0)
front_cx = 0.5 * float(fx_idx.min() + fx_idx.max())
top_y = int(fy_idx.min())
bot_y = int(fy_idx.max())
char_h_px = float(bot_y - top_y)  # ~393 px -> 2.40 world units tall
WORLD_H = 2.40
PX_TO_WORLD = WORLD_H / char_h_px

by_idx, bx_idx = np.where(back_mask > 0)
back_cx = 0.5 * float(bx_idx.min() + bx_idx.max())

ankle_rows = side_mask[bot_y - 35:bot_y - 8, :]
_, ax_idx = np.where(ankle_rows > 0)
side_ankle_cx = 0.5 * float(ax_idx.min() + ax_idx.max())

fcx_i = int(round(front_cx))
crotch_y = bot_y - 40
for r in range(bot_y - 5, int(top_y + char_h_px * 0.65), -1):
    if front_mask[r, fcx_i] > 0:
        crotch_y = r
        break


def get_runs_1d(bool_row):
    padded = np.concatenate([[False], bool_row, [False]])
    diffs = np.diff(padded.astype(np.int8))
    starts = np.where(diffs == 1)[0]
    ends   = np.where(diffs == -1)[0] - 1
    return list(zip(starts.tolist(), ends.tolist()))


rx_outer   = np.zeros(H_SPAN, dtype=np.float32)
rx_central = np.zeros(H_SPAN, dtype=np.float32)
arm_detached = {}

z_front_px = np.zeros(H_SPAN, dtype=np.float32)
z_back_px  = np.zeros(H_SPAN, dtype=np.float32)

for r in range(top_y, bot_y + 1):
    runs = get_runs_1d(front_mask[r, :] > 0)
    if runs:
        rx_outer[r] = 0.5 * (runs[-1][1] - runs[0][0])
        central = None
        for s, e in runs:
            if s <= fcx_i <= e:
                central = (s, e)
                break
        if central is not None:
            rx_central[r] = 0.5 * (central[1] - central[0])
        else:
            rx_central[r] = rx_outer[r]

        if central is not None and len(runs) >= 3 and r < crotch_y - 15:
            ra_s, ra_e = runs[-1]
            if ra_s > central[1]:
                arm_detached[r] = (float(ra_s) - front_cx, float(ra_e) - front_cx)

    zs = np.where(side_mask[r, :] > 0)[0]
    if len(zs) > 0:
        z_front_px[r] = side_ankle_cx - float(zs.min())
        z_back_px[r]  = side_ankle_cx - float(zs.max())

det_rows = sorted(arm_detached.keys())
r_armpit  = det_rows[0] if det_rows else int(top_y + char_h_px * 0.52)
r_arm_tip = det_rows[-1] if det_rows else int(top_y + char_h_px * 0.68)

# Scan DOWNWARD from temple/cheek (r = top_y + 95) to find exact neck-to-shoulder flare start!
# Along the head/cheek (r=95..142), slope d(rx_outer)/dr drops down to ~0.12..0.28 at the neck,
# then JUMPS > 0.52 as the A-pose shoulders flare outward!
r_sh_top = int(top_y + char_h_px * 0.35)
for r in range(top_y + 105, r_armpit - 20):
    slope = (rx_outer[r + 6] - rx_outer[r]) / 6.0
    if slope > 0.52:
        r_sh_top = r - 2
        break

r_belly_join = min(crotch_y - 30, r_armpit + 6)
print(f"Exact Anatomy Rows: shoulder_start={r_sh_top} (rx={rx_outer[r_sh_top]:.1f}px), armpit_split={r_armpit} (rx={rx_central[r_armpit]:.1f}px), arm_tip={r_arm_tip}")

# Smooth Hermite torso contour from true neck-shoulder `r_sh_top` (~140) to true belly `r_belly_join` (~235)!
rx_torso = rx_central.copy()
w0 = float(rx_torso[r_sh_top])
w1 = float(rx_torso[r_belly_join])
s0 = float(rx_torso[r_sh_top] - rx_torso[r_sh_top - 10]) / 10.0
s1 = float(rx_torso[r_belly_join + 10] - rx_torso[r_belly_join]) / 10.0
span_sh = float(max(1, r_belly_join - r_sh_top))
for r in range(r_sh_top, r_belly_join + 1):
    u = (r - r_sh_top) / span_sh
    h00 = 2*u**3 - 3*u**2 + 1
    h10 = u**3 - 2*u**2 + u
    h01 = -2*u**3 + 3*u**2
    h11 = u**3 - u**2
    rx_torso[r] = h00 * w0 + h10 * (s0 * span_sh) + h01 * w1 + h11 * (s1 * span_sh)

# Close pelvis cleanly RIGHT AT crotch_y + 1 so it NEVER droops into the gap between the legs!
pelvis_end  = crotch_y + 1
r_cap_start = crotch_y - 12
w_crotch  = float(rx_torso[r_cap_start])
zf_crotch = float(z_front_px[r_cap_start])
zb_crotch = float(z_back_px[r_cap_start])
for r in range(r_cap_start, pelvis_end + 1):
    u = (r - r_cap_start) / float(max(1, pelvis_end - r_cap_start))
    cap = math.sqrt(max(0.0, 1.0 - u * u))
    rx_torso[r]   = w_crotch * cap
    z_m = 0.5 * (zf_crotch + zb_crotch)
    z_r = 0.5 * (zf_crotch - zb_crotch) * cap
    z_front_px[r] = z_m + z_r
    z_back_px[r]  = z_m - z_r

kernel_1d = np.array([1, 2, 4, 2, 1], dtype=np.float32) / 10.0
rx_smooth = np.convolve(rx_torso, kernel_1d, mode="same")
zf_smooth = np.convolve(z_front_px, kernel_1d, mode="same")
zb_smooth = np.convolve(z_back_px, kernel_1d, mode="same")
rx_smooth[top_y] = 0.5
rx_smooth[pelvis_end] = 0.15

# ============================================================================
# 2. Unified 512x512 Multi-View UV Atlas (Zero Arm Ghosting, Zero Crotch White Bleed!)
# ============================================================================
UV_W, UV_H = 512, 512
uv_img = np.full((UV_H, UV_W, 3), [240, 204, 52], dtype=np.uint8)

TORSO_Y0, TORSO_Y1 = 2, 357
LEG_Y0,   LEG_Y1   = 364, 435
ARM_Y0,   ARM_Y1   = 442, 509

u_grid = np.linspace(0.0, 2.0 * math.pi, UV_W, endpoint=False, dtype=np.float32)
sin_u  = np.sin(u_grid)
cos_u  = np.cos(u_grid)

# Safe color-sampling bounds strictly inside the central torso of FRONT and BACK views (up to crotch_y - 8)!
max_color_row = crotch_y - 8
for ty in range(TORSO_Y0, TORSO_Y1 + 1):
    vn = (ty - TORSO_Y0) / float(TORSO_Y1 - TORSO_Y0)
    r_geom = top_y + vn * (pelvis_end - top_y)
    # Clamp color row to [top_y + 2 .. crotch_y - 8] so pelvis cap gets warm under-belly golden shadow, NEVER crotch white!
    r_col = int(np.clip(round(r_geom), top_y + 2, max_color_row))
    rx_c  = float(rx_smooth[r_col])

    # Strictly stay 5px inside the central torso width `rx_c` so we NEVER sample the armpit gap or background!
    safe_rx = max(2.0, rx_c - 5.0)

    fx = np.clip(np.round(front_cx + safe_rx * sin_u), 0, front_rgb.shape[1] - 1).astype(np.int32)
    bx = np.clip(np.round(back_cx  - safe_rx * sin_u), 0, back_rgb.shape[1] - 1).astype(np.int32)

    c_front = front_rgb[r_col, fx].astype(np.float32)
    c_back  = back_rgb[r_col, bx].astype(np.float32)

    # Strict hemisphere transition across [-0.08 .. +0.18] in cos_u so the back & side-back (cos_u <= -0.08)
    # are 100.0% pure BACK VIEW with ZERO ghosting from the front eyes!
    t_fb = np.clip((cos_u - (-0.08)) / (0.18 - (-0.08)), 0.0, 1.0)
    wf = t_fb * t_fb * (3.0 - 2.0 * t_fb)
    wb = 1.0 - wf
    col = c_front * wf[:, None] + c_back * wb[:, None]
    uv_img[ty, :] = np.clip(col, 0, 255).astype(np.uint8)

uv_img[0:TORSO_Y0, :] = uv_img[TORSO_Y0, :]
uv_img[TORSO_Y1 + 1:TORSO_Y1 + 4, :] = uv_img[TORSO_Y1, :]

# Bake Band B: Right Leg (clamp bottom color sample at `bot_y - 4` so sole never picks up white floor anti-aliasing!)
r_leg_top = crotch_y - 10
for ty in range(LEG_Y0, LEG_Y1 + 1):
    vn = (ty - LEG_Y0) / float(LEG_Y1 - LEG_Y0)
    r_i = int(np.clip(round(r_leg_top + vn * ((bot_y - 4) - r_leg_top)), r_leg_top, bot_y - 4))

    xs_r = np.where(front_mask[r_i, fcx_i:] > 0)[0] + fcx_i
    bx_l = np.where(back_mask[r_i, :int(round(back_cx))] > 0)[0]

    if len(xs_r) >= 6 and len(bx_l) >= 6:
        fl_min, fl_max = xs_r[3], xs_r[-4]
        bl_min, bl_max = bx_l[3], bx_l[-4]

        fx = np.clip(np.round(0.5 * (fl_min + fl_max) + 0.46 * (fl_max - fl_min) * sin_u), fl_min, fl_max).astype(np.int32)
        bx = np.clip(np.round(0.5 * (bl_min + bl_max) - 0.46 * (bl_max - bl_min) * sin_u), bl_min, bl_max).astype(np.int32)

        cf = front_rgb[r_i, fx].astype(np.float32)
        cb = back_rgb[r_i, bx].astype(np.float32)
        wf = 0.5 + 0.5 * np.sin(np.clip(cos_u, -1.0, 1.0) * (math.pi * 0.5))
        col = cf * wf[:, None] + cb * (1.0 - wf)[:, None]
        uv_img[ty, :] = np.clip(col, 0, 255).astype(np.uint8)
    else:
        uv_img[ty, :] = uv_img[max(LEG_Y0, ty - 1), :]

uv_img[LEG_Y0 - 3:LEG_Y0, :] = uv_img[LEG_Y0, :]
uv_img[LEG_Y1 + 1:LEG_Y1 + 4, :] = uv_img[LEG_Y1, :]

# Bake Band C: Stubby A-Pose Arm (sampled cleanly inside arm silhouette in Front & Back views!)
for ty in range(ARM_Y0, ARM_Y1 + 1):
    vn = (ty - ARM_Y0) / float(ARM_Y1 - ARM_Y0)
    r_i = int(np.clip(round((r_sh_top + 6) + vn * ((r_arm_tip - 3) - (r_sh_top + 6))), r_sh_top + 6, r_arm_tip - 3))
    runs_f = get_runs_1d(front_mask[r_i, :] > 0)
    runs_b = get_runs_1d(back_mask[r_i, :] > 0)
    if runs_f and runs_b:
        fa_s, fa_e = runs_f[-1]
        ba_s, ba_e = runs_b[0]
        if len(runs_f) < 3:
            fa_s = int(fa_e - max(14, 0.22 * (fa_e - fa_s)))
        if len(runs_b) < 3:
            ba_e = int(ba_s + max(14, 0.22 * (ba_e - ba_s)))
        m_f = min(4, max(1, (fa_e - fa_s) // 4))
        m_b = min(4, max(1, (ba_e - ba_s) // 4))
        fl0, fl1 = fa_s + m_f, max(fa_s + m_f, fa_e - m_f)
        bl0, bl1 = ba_s + m_b, max(ba_s + m_b, ba_e - m_b)

        fx = np.clip(np.round(0.5 * (fl0 + fl1) + 0.44 * (fl1 - fl0) * sin_u), fl0, fl1).astype(np.int32)
        bx = np.clip(np.round(0.5 * (bl0 + bl1) - 0.44 * (bl1 - bl0) * sin_u), bl0, bl1).astype(np.int32)
        cf = front_rgb[r_i, fx].astype(np.float32)
        cb = back_rgb[r_i, bx].astype(np.float32)
        wf = 0.5 + 0.5 * cos_u
        col = cf * wf[:, None] + cb * (1.0 - wf)[:, None]
        uv_img[ty, :] = np.clip(col, 0, 255).astype(np.uint8)

uv_img[ARM_Y0 - 3:ARM_Y0, :] = uv_img[ARM_Y0, :]
uv_img[ARM_Y1 + 1:, :] = uv_img[ARM_Y1, :]

Image.fromarray(uv_img).save(OUT_UV_PNG)


# ============================================================================
# 3. Build 1:1 3D Meshes (Torso + Articulated Legs + Continuous A-Pose Arms)
# ============================================================================
def atlas_v(ty_row):
    return float(1.0 - (ty_row / float(UV_H - 1)))


N_RINGS = 56
N_SEGS  = 48
r_samples = np.linspace(top_y, pelvis_end, N_RINGS)

positions, uvs, indices = [], [], []
for i, r_f in enumerate(r_samples):
    r_idx = int(np.clip(round(r_f), top_y, pelvis_end))
    vn = i / float(N_RINGS - 1)
    ty_row = TORSO_Y0 + vn * (TORSO_Y1 - TORSO_Y0)

    y_world = float((bot_y - r_f) * PX_TO_WORLD)
    rx_w = max(0.004, float(rx_smooth[r_idx] * PX_TO_WORLD))
    zf_w = float(zf_smooth[r_idx] * PX_TO_WORLD)
    zb_w = float(zb_smooth[r_idx] * PX_TO_WORLD)
    z_mid = 0.5 * (zf_w + zb_w)
    rz_w  = max(0.004, 0.5 * (zf_w - zb_w))

    for j in range(N_SEGS + 1):
        th = (j / float(N_SEGS)) * 2.0 * math.pi
        sin_t = math.sin(th)
        cos_t = math.cos(th)

        x_w = rx_w * sin_t
        z_w = z_mid + rz_w * cos_t

        # Sculpted 3D eye-socket recess on +Z front face
        if cos_t > 0.45 and (top_y + 42) < r_f < (top_y + 155):
            fx_px = int(np.clip(round(front_cx + (x_w / PX_TO_WORLD)), 0, front_rgb.shape[1] - 1))
            fy_px = int(np.clip(round(r_f), 0, H_SPAN - 1))
            luma_p = float(front_rgb[fy_px, fx_px].mean())
            if luma_p < 95.0:
                z_w -= 0.024 * (cos_t - 0.45)

        positions.extend([round(float(x_w), 4), round(float(y_world), 4), round(float(z_w), 4)])
        uvs.extend([round(float(j / float(N_SEGS)), 4), round(atlas_v(ty_row), 4)])

for i in range(N_RINGS - 1):
    for j in range(N_SEGS):
        a = i * (N_SEGS + 1) + j
        b = a + 1
        c = (i + 1) * (N_SEGS + 1) + j
        d = c + 1
        indices.extend([int(a), int(c), int(b), int(b), int(c), int(d)])

# Build Right Leg Mesh
leg_rings = []
for k, r_f in enumerate(np.linspace(r_leg_top, bot_y, 18)):
    r_i = int(round(r_f))
    xs_right = np.where(front_mask[r_i, fcx_i:] > 0)[0]
    zs_leg   = np.where(side_mask[r_i, :] > 0)[0]
    if len(xs_right) > 0 and len(zs_leg) > 0:
        lx_min = float(xs_right.min()) * PX_TO_WORLD
        lx_max = float(xs_right.max()) * PX_TO_WORLD
        if r_i <= crotch_y:
            lx_min = max(lx_min, 0.065)
        leg_cx = 0.5 * (lx_min + lx_max)
        leg_rx = max(0.02, 0.5 * (lx_max - lx_min))
        lz_f   = float(side_ankle_cx - zs_leg.min()) * PX_TO_WORLD
        lz_b   = float(side_ankle_cx - zs_leg.max()) * PX_TO_WORLD
        if r_i < crotch_y + 4:
            zs_ank = np.where(side_mask[min(bot_y - 6, crotch_y + 8), :] > 0)[0]
            lz_f = float(side_ankle_cx - zs_ank.min()) * PX_TO_WORLD * 1.08
            lz_b = float(side_ankle_cx - zs_ank.max()) * PX_TO_WORLD * 1.08
        leg_cz = 0.5 * (lz_f + lz_b)
        leg_rz = max(0.02, 0.5 * (lz_f - lz_b))
        leg_y  = float(bot_y - r_f) * PX_TO_WORLD
        leg_rings.append((leg_cx, leg_y, leg_cz, leg_rx, leg_rz))

hip_pivot_x = float(leg_rings[2][0])
hip_pivot_y = float((bot_y - crotch_y) * PX_TO_WORLD + 0.06)
hip_pivot_z = float(leg_rings[2][2])

L_SEGS = 28
leg_pos, leg_uv, leg_idx = [], [], []
for i, (lcx, ly, lcz, lrx, lrz) in enumerate(leg_rings):
    vn = i / float(len(leg_rings) - 1)
    ty_row = LEG_Y0 + vn * (LEG_Y1 - LEG_Y0)
    if i == len(leg_rings) - 1:
        lrx *= 0.88
        lrz *= 0.88
    for j in range(L_SEGS + 1):
        th = (j / float(L_SEGS)) * 2.0 * math.pi
        px = (lcx - hip_pivot_x) + lrx * math.sin(th)
        py = ly - hip_pivot_y
        pz = (lcz - hip_pivot_z) + lrz * math.cos(th)
        leg_pos.extend([round(float(px), 4), round(float(py), 4), round(float(pz), 4)])
        leg_uv.extend([round(float(j / float(L_SEGS)), 4), round(atlas_v(ty_row), 4)])

sole_y = float(leg_rings[-1][1] - hip_pivot_y)
leg_pos.extend([0.0, round(sole_y, 4), 0.0])
leg_uv.extend([0.5, round(atlas_v(LEG_Y1), 4)])
sole_center_idx = len(leg_rings) * (L_SEGS + 1)

for i in range(len(leg_rings) - 1):
    for j in range(L_SEGS):
        a = i * (L_SEGS + 1) + j
        b = a + 1
        c = (i + 1) * (L_SEGS + 1) + j
        d = c + 1
        leg_idx.extend([int(a), int(c), int(b), int(b), int(c), int(d)])
last_ring = (len(leg_rings) - 1) * (L_SEGS + 1)
for j in range(L_SEGS):
    leg_idx.extend([int(last_ring + j), int(sole_center_idx), int(last_ring + j + 1)])

# Build Continuous Seamless A-Pose Arm from Shoulder (`r_sh_top + 4`) to Tip (`r_arm_tip`)!
r_arm_start = r_sh_top + 4
sh_pivot_r  = r_sh_top + 18
sh_pivot_x  = float((rx_smooth[sh_pivot_r] - 12.0) * PX_TO_WORLD)
sh_pivot_y  = float((bot_y - sh_pivot_r) * PX_TO_WORLD)
sh_pivot_z  = -0.02

# Smoothly construct inner & outer X edges of the right arm across [r_arm_start .. r_arm_tip],
# then apply 1D smoothing so there is ZERO step discontinuity at `r_armpit`!
N_ARM = 26
arm_r_grid = np.linspace(r_arm_start, r_arm_tip, N_ARM)
arm_in_px  = np.zeros(N_ARM, dtype=np.float32)
arm_out_px = np.zeros(N_ARM, dtype=np.float32)

# Width of arm right at armpit split
pit_w = (arm_detached[r_armpit][1] - arm_detached[r_armpit][0]) if r_armpit in arm_detached else 36.0

for k, r_f in enumerate(arm_r_grid):
    r_i = int(round(r_f))
    out_dx = float(rx_outer[r_i])
    if r_i in arm_detached:
        in_dx, out_dx = arm_detached[r_i]
    elif r_f < r_armpit:
        # Smoothly emerge from inside torso shoulder (`rx_smooth - 18px`) down to `arm_detached[r_armpit][0]`!
        u_sh = (r_f - r_arm_start) / float(max(1.0, r_armpit - r_arm_start))
        start_in = float(rx_smooth[r_arm_start]) - 22.0
        end_in   = arm_detached[r_armpit][0] if r_armpit in arm_detached else (float(rx_smooth[r_armpit]) + 4.0)
        in_dx = (1.0 - u_sh**1.35) * start_in + (u_sh**1.35) * end_in
    else:
        # Near very bottom tip if single-pixel rounding
        in_dx = max(float(rx_smooth[r_i]) + 8.0, out_dx - 14.0)
    arm_in_px[k]  = in_dx
    arm_out_px[k] = out_dx

# Smooth `arm_in_px` and `arm_out_px` gently so shoulder->armpit->tip is one organic clay tube!
arm_in_smooth  = np.convolve(np.pad(arm_in_px,  2, mode="edge"), [0.15, 0.2, 0.3, 0.2, 0.15], mode="valid")
arm_out_smooth = np.convolve(np.pad(arm_out_px, 2, mode="edge"), [0.15, 0.2, 0.3, 0.2, 0.15], mode="valid")
# Taper top shoulder cap inside torso & bottom paw tip cleanly
arm_in_smooth[0] = float(rx_smooth[r_arm_start]) - 26.0

arm_rings = []
for k, r_f in enumerate(arm_r_grid):
    vn = k / float(N_ARM - 1)
    # Smoothly emerge from inside torso over top 28% so SIDE VIEW shoulder has zero horizontal step!
    emerge = min(1.0, vn / 0.28)
    emerge_s = emerge * emerge * (3.0 - 2.0 * emerge)
    acx_raw = 0.5 * float(arm_in_smooth[k] + arm_out_smooth[k]) * PX_TO_WORLD
    acx_in  = float(rx_smooth[int(round(r_f))] - 24.0) * PX_TO_WORLD
    acx = acx_in * (1.0 - emerge_s) + acx_raw * emerge_s
    arx = max(0.015, 0.5 * float(arm_out_smooth[k] - arm_in_smooth[k]) * PX_TO_WORLD) * (0.45 + 0.55 * emerge_s)
    if k == N_ARM - 1:
        arx *= 0.42
    ay = float(bot_y - r_f) * PX_TO_WORLD
    az = -0.015 - 0.03 * math.sin(vn * math.pi * 0.85)
    arz = max(0.02, min(0.180, 0.172 * (1.0 - 0.55 * (vn ** 1.6)))) * (0.25 + 0.75 * emerge_s)
    if k == N_ARM - 1:
        arz *= 0.45
    arm_rings.append((acx, ay, az, arx, arz))

arm_pos, arm_uv, arm_idx = [], [], []
# Cap top of arm inside torso so no open ring ever peeks out
top_cap_x = float(arm_rings[0][0] - sh_pivot_x - 0.04)
top_cap_y = float(arm_rings[0][1] - sh_pivot_y + 0.02)
top_cap_z = float(arm_rings[0][2] - sh_pivot_z)

for i, (acx, ay, az, arx, arz) in enumerate(arm_rings):
    vn = i / float(len(arm_rings) - 1)
    ty_row = ARM_Y0 + vn * (ARM_Y1 - ARM_Y0)
    for j in range(L_SEGS + 1):
        th = (j / float(L_SEGS)) * 2.0 * math.pi
        px = (acx - sh_pivot_x) + arx * math.sin(th)
        py = ay - sh_pivot_y
        pz = (az - sh_pivot_z) + arz * math.cos(th)
        arm_pos.extend([round(float(px), 4), round(float(py), 4), round(float(pz), 4)])
        arm_uv.extend([round(float(j / float(L_SEGS)), 4), round(atlas_v(ty_row), 4)])

top_cap_idx = len(arm_rings) * (L_SEGS + 1)
arm_pos.extend([round(top_cap_x, 4), round(top_cap_y, 4), round(top_cap_z, 4)])
arm_uv.extend([0.5, round(atlas_v(ARM_Y0), 4)])

tip_x = float(arm_rings[-1][0] - sh_pivot_x)
tip_y = float(arm_rings[-1][1] - sh_pivot_y - 0.012)
tip_z = float(arm_rings[-1][2] - sh_pivot_z)
tip_idx = top_cap_idx + 1
arm_pos.extend([round(tip_x, 4), round(tip_y, 4), round(tip_z, 4)])
arm_uv.extend([0.5, round(atlas_v(ARM_Y1), 4)])

for j in range(L_SEGS):
    arm_idx.extend([int(top_cap_idx), int(j), int(j + 1)])
for i in range(len(arm_rings) - 1):
    for j in range(L_SEGS):
        a = i * (L_SEGS + 1) + j
        b = a + 1
        c = (i + 1) * (L_SEGS + 1) + j
        d = c + 1
        arm_idx.extend([int(a), int(c), int(b), int(b), int(c), int(d)])
last_a = (len(arm_rings) - 1) * (L_SEGS + 1)
for j in range(L_SEGS):
    arm_idx.extend([int(last_a + j), int(tip_idx), int(last_a + j + 1)])

model_bundle = {
    "torso": {"position": positions, "uv": uvs, "index": indices},
    "legR":  {
        "pivot": [round(hip_pivot_x, 4), round(hip_pivot_y, 4), round(hip_pivot_z, 4)],
        "position": leg_pos, "uv": leg_uv, "index": leg_idx
    },
    "armR":  {
        "pivot": [round(sh_pivot_x, 4), round(sh_pivot_y, 4), round(sh_pivot_z, 4)],
        "position": arm_pos, "uv": arm_uv, "index": arm_idx
    },
}
with open(OUT_MODEL_JS, "w", encoding="utf-8") as jf:
    jf.write("window.NAILONG_3D_DATA = " + json.dumps(model_bundle, separators=(",", ":")) + ";\n")
print(f"Exported Three.js 1:1 model bundle ({os.path.getsize(OUT_MODEL_JS)//1024} KB) in {time.time()-t0:.2f}s")


# ============================================================================
# 4. Fast Vectorized Z-Buffer Software Rasterizer
# ============================================================================
def software_render_model(yaw_deg: float, step_phase: float, img_w: int, img_h: int,
                          bg_rgb=(238, 238, 240), scale_px=None, cx_scr=None, foot_scr_y=None):
    yaw = math.radians(yaw_deg)
    cy_a, sy_a = math.cos(yaw), math.sin(yaw)

    zbuf = np.full((img_h, img_w), -1e9, dtype=np.float32)
    out = np.full((img_h, img_w, 3), bg_rgb, dtype=np.uint8)
    mask_out = np.zeros((img_h, img_w), dtype=bool)

    if scale_px is None:
        scale_px = (img_h * 0.85) / WORLD_H
    if cx_scr is None:
        cx_scr = img_w * 0.5
    if foot_scr_y is None:
        foot_scr_y = img_h * 0.94
    bob_y = abs(step_phase) * 0.045

    def raster_part(pos_arr, idx_arr, uv_arr, mirror_x=False, piv=(0.0, 0.0, 0.0), swing_ang=0.0, shade_strength=0.06):
        pts = np.array(pos_arr, dtype=np.float32).reshape(-1, 3)
        if mirror_x:
            pts[:, 0] *= -1.0
        if abs(swing_ang) > 1e-4:
            ca, sa = math.cos(swing_ang), math.sin(swing_ang)
            y_old, z_old = pts[:, 1].copy(), pts[:, 2].copy()
            pts[:, 1] = y_old * ca - z_old * sa
            pts[:, 2] = y_old * sa + z_old * ca
        pts[:, 0] += piv[0] * (-1.0 if mirror_x else 1.0)
        pts[:, 1] += piv[1] + bob_y
        pts[:, 2] += piv[2]

        wx = pts[:, 0] * cy_a + pts[:, 2] * sy_a
        wy = pts[:, 1]
        wz = -pts[:, 0] * sy_a + pts[:, 2] * cy_a

        sx = cx_scr + wx * scale_px
        sy = foot_scr_y - wy * scale_px

        uv_pts = np.array(uv_arr, dtype=np.float32).reshape(-1, 2)
        tris = np.array(idx_arr, dtype=np.int32).reshape(-1, 3)
        if mirror_x:
            tris = tris[:, [0, 2, 1]]

        x0, y0, z0 = sx[tris[:, 0]], sy[tris[:, 0]], wz[tris[:, 0]]
        x1, y1, z1 = sx[tris[:, 1]], sy[tris[:, 1]], wz[tris[:, 1]]
        x2, y2, z2 = sx[tris[:, 2]], sy[tris[:, 2]], wz[tris[:, 2]]
        area2 = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
        front_facing = np.where(area2 < -1e-5)[0]

        v1 = np.stack([wx[tris[:, 1]] - wx[tris[:, 0]], wy[tris[:, 1]] - wy[tris[:, 0]], wz[tris[:, 1]] - wz[tris[:, 0]]], axis=1)
        v2 = np.stack([wx[tris[:, 2]] - wx[tris[:, 0]], wy[tris[:, 2]] - wy[tris[:, 0]], wz[tris[:, 2]] - wz[tris[:, 0]]], axis=1)
        fn = np.cross(v1, v2)
        fn = fn / (np.linalg.norm(fn, axis=1, keepdims=True) + 1e-6)
        # Subtle directional rim/depth relief so limbs in SIDE VIEW stand out crisply from torso just like clay!
        light_dot = fn[:, 0] * (-0.2) + fn[:, 1] * 0.55 + fn[:, 2] * 0.80
        tri_shade = np.clip((1.0 - shade_strength * 0.45) + shade_strength * light_dot, 0.80, 1.05)

        for ti in front_facing:
            i0, i1, i2 = tris[ti]
            ax0, ay0, az0 = x0[ti], y0[ti], z0[ti]
            ax1, ay1, az1 = x1[ti], y1[ti], z1[ti]
            ax2, ay2, az2 = x2[ti], y2[ti], z2[ti]

            min_x = max(0, int(math.floor(min(ax0, ax1, ax2))))
            max_x = min(img_w - 1, int(math.ceil(max(ax0, ax1, ax2))))
            min_y = max(0, int(math.floor(min(ay0, ay1, ay2))))
            max_y = min(img_h - 1, int(math.ceil(max(ay0, ay1, ay2))))
            if min_x > max_x or min_y > max_y:
                continue

            px_g, py_g = np.meshgrid(
                np.arange(min_x, max_x + 1, dtype=np.float32) + 0.5,
                np.arange(min_y, max_y + 1, dtype=np.float32) + 0.5
            )
            inv_a = 1.0 / area2[ti]
            w0_b = ((ax1 - px_g) * (ay2 - py_g) - (ax2 - px_g) * (ay1 - py_g)) * inv_a
            w1_b = ((ax2 - px_g) * (ay0 - py_g) - (ax0 - px_g) * (ay2 - py_g)) * inv_a
            w2_b = 1.0 - w0_b - w1_b

            inside = (w0_b >= -1e-4) & (w1_b >= -1e-4) & (w2_b >= -1e-4)
            if not np.any(inside):
                continue

            z_p = w0_b * az0 + w1_b * az1 + w2_b * az2
            sub_z = zbuf[min_y:max_y + 1, min_x:max_x + 1]
            win = inside & (z_p > sub_z)
            if not np.any(win):
                continue

            sub_z[win] = z_p[win]
            mask_out[min_y:max_y + 1, min_x:max_x + 1][win] = True

            u0, u1, u2 = uv_pts[i0, 0], uv_pts[i1, 0], uv_pts[i2, 0]
            if max(u0, u1, u2) - min(u0, u1, u2) > 0.6:
                if u0 < 0.5: u0 += 1.0
                if u1 < 0.5: u1 += 1.0
                if u2 < 0.5: u2 += 1.0

            u_c = (w0_b[win] * u0 + w1_b[win] * u1 + w2_b[win] * u2) % 1.0
            v_c = 1.0 - (w0_b[win] * uv_pts[i0, 1] + w1_b[win] * uv_pts[i1, 1] + w2_b[win] * uv_pts[i2, 1])

            tx = np.clip((u_c * (UV_W - 1)).astype(np.int32), 0, UV_W - 1)
            ty = np.clip((v_c * (UV_H - 1)).astype(np.int32), 0, UV_H - 1)

            sampled = uv_img[ty, tx].astype(np.float32) * tri_shade[ti]
            out[min_y:max_y + 1, min_x:max_x + 1][win] = np.clip(sampled, 0, 255).astype(np.uint8)

    leg_ang = step_phase * 0.48
    arm_ang = -step_phase * 0.36

    raster_part(positions, indices, uvs, shade_strength=0.04)
    raster_part(leg_pos, leg_idx, leg_uv, mirror_x=False, piv=(hip_pivot_x, hip_pivot_y, hip_pivot_z), swing_ang=leg_ang, shade_strength=0.10)
    raster_part(leg_pos, leg_idx, leg_uv, mirror_x=True,  piv=(hip_pivot_x, hip_pivot_y, hip_pivot_z), swing_ang=-leg_ang, shade_strength=0.10)
    raster_part(arm_pos, arm_idx, arm_uv, mirror_x=False, piv=(sh_pivot_x, sh_pivot_y, sh_pivot_z), swing_ang=arm_ang, shade_strength=0.14)
    raster_part(arm_pos, arm_idx, arm_uv, mirror_x=True,  piv=(sh_pivot_x, sh_pivot_y, sh_pivot_z), swing_ang=-arm_ang, shade_strength=0.14)

    return out, mask_out


exact_scale = 1.0 / PX_TO_WORLD
foot_y_ver  = 15.0 + bot_y

recon_canvas = np.full((420, 1024, 3), [239, 239, 241], dtype=np.uint8)
rf, mf = software_render_model(0.0,   0.0, 360, 420, scale_px=exact_scale, cx_scr=20 + front_cx,      foot_scr_y=foot_y_ver)
rs, ms = software_render_model(-90.0, 0.0, 300, 420, scale_px=exact_scale, cx_scr=side_ankle_cx + 12, foot_scr_y=foot_y_ver)
rb, mb = software_render_model(180.0, 0.0, 364, 420, scale_px=exact_scale, cx_scr=back_cx + 10,       foot_scr_y=foot_y_ver)

recon_canvas[:, 0:360][mf] = rf[mf]
sx_off = int(round(382 + side_ankle_cx - (side_ankle_cx + 12)))
recon_canvas[:, sx_off:sx_off + 300][ms] = rs[ms]
bx_off = int(round(660 + back_cx - (back_cx + 10)))
recon_canvas[:, bx_off:bx_off + 364][mb] = rb[mb]

r_q1, _ = software_render_model(-38.0, 0.85, 341, 260, bg_rgb=(30, 24, 52))
r_q2, _ = software_render_model(38.0, -0.85, 341, 260, bg_rgb=(30, 24, 52))
r_q3, _ = software_render_model(142.0, 0.85, 342, 260, bg_rgb=(30, 24, 52))
oblique_row = np.hstack([r_q1, r_q2, r_q3])

orig_row = im_rgb[165:585, :1024]
comp_sheet = np.vstack([orig_row, recon_canvas, oblique_row])
Image.fromarray(comp_sheet).save(VERIFY_IMG)
print(f"Saved clean 1:1 3-view + 3/4 walk verification sheet: {VERIFY_IMG} ({time.time()-t0:.2f}s)")

# ============================================================================
# 5. Generate Wio Terminal 4-Direction x 3-Frame 1:1 3D Walk Header (walk3d_sprites.h)
# ============================================================================
WIO_W, WIO_H = 96, 108


def rgb565(r, g, b):
    return ((int(r) & 0xF8) << 8) | ((int(g) & 0xFC) << 3) | (int(b) >> 3)


DIRS = [("FRONT", 0.0), ("BACK", 180.0), ("LEFT", -90.0), ("RIGHT", 90.0)]
PHASES = [0.0, -1.0, 1.0]

h_lines = [
    "#pragma once",
    "#include <Arduino.h>",
    f"#define WALK3D_W {WIO_W}",
    f"#define WALK3D_H {WIO_H}",
    "",
    "struct Walk3DFrame {",
    "  const uint16_t* palette;",
    "  const uint8_t* rle;",
    "  uint32_t rleLen;",
    "};",
    ""
]

tot_b = 0
f_id = 0
for d_name, yaw_d in DIRS:
    for p_i, ph in enumerate(PHASES):
        hi_rgb, hi_m = software_render_model(yaw_d, ph, WIO_W * 2, WIO_H * 2, bg_rgb=(0, 0, 0))
        sm_rgb = cv2.resize(hi_rgb, (WIO_W, WIO_H), interpolation=cv2.INTER_AREA)
        sm_m   = cv2.resize(hi_m.astype(np.uint8) * 255, (WIO_W, WIO_H), interpolation=cv2.INTER_AREA) > 96

        pil_im = Image.fromarray(sm_rgb, mode="RGB")
        q_im = pil_im.quantize(colors=126, method=Image.Quantize.FASTOCTREE)
        pal_raw = q_im.getpalette()[:126 * 3]
        idx_arr = np.array(q_im, dtype=np.uint8) + 1
        idx_arr[~sm_m] = 0

        pal565 = [0x0000]
        for ci in range(len(pal_raw) // 3):
            pal565.append(rgb565(pal_raw[ci*3], pal_raw[ci*3+1], pal_raw[ci*3+2]))
        while len(pal565) < 128:
            pal565.append(0)

        flat = idx_arr.ravel()
        rle = bytearray()
        cur_v = int(flat[0])
        rl = 1
        for v in flat[1:]:
            iv = int(v)
            if iv == cur_v and rl < 255:
                rl += 1
            else:
                rle.append(rl)
                rle.append(cur_v)
                cur_v = iv
                rl = 1
        rle.append(rl)
        rle.append(cur_v)

        fb = len(pal565) * 2 + len(rle)
        tot_b += fb
        pal_s = ",".join(f"0x{c:04X}" for c in pal565)
        rle_s = ",".join(str(b) for b in rle)
        h_lines.append(f"const uint16_t WPAL_{f_id}[128] PROGMEM = {{{pal_s}}};")
        h_lines.append(f"const uint8_t WRLE_{f_id}[{len(rle)}] PROGMEM = {{{rle_s}}};")
        f_id += 1

h_lines.append("const Walk3DFrame WALK_3D_FRAMES[12] = {")
for i in range(12):
    h_lines.append(f"  {{WPAL_{i}, WRLE_{i}, sizeof(WRLE_{i})}},")
h_lines.append("};")

with open(OUT_WIO_H, "w", encoding="utf-8") as wf:
    wf.write("\n".join(h_lines))

print(f"Saved Wio 1:1 3-View Walk Sprites ({OUT_WIO_H}): {tot_b} bytes ({tot_b/1024:.1f} KB) in {time.time()-t0:.2f}s total!")
