#!/usr/bin/env python3
"""Extract wizard-chess statue sprites from dark studio backdrops -> transparent PNG.

  1) IRLS smooth 2D backdrop model (normalized Gaussian convolution, bright statue
     pixels progressively down-weighted).
  2) Border flood-fill the backdrop through pixels close to the model & smooth
     (tolerant of the darker floor shadow).
  3) Inpaint-refine: the rough silhouette is inpainted over to rebuild the local
     floor glow, then the flood-fill is re-run against the refined backdrop.
  4) Soft alpha feathering + edge colour decontamination, trim to bounding box.
"""
import os, sys
from collections import deque
import cv2
import numpy as np
from PIL import Image, ImageFilter

SRC = sys.argv[1] if len(sys.argv) > 1 else '../../downloads/wizard-chess-pieces-v2'
OUT = sys.argv[2] if len(sys.argv) > 2 else 'assets/pieces'
DBG = sys.argv[3] if len(sys.argv) > 3 else None
os.makedirs(OUT, exist_ok=True)
if DBG: os.makedirs(DBG, exist_ok=True)
NAMES = [f'{c}_{p}' for c in ('white', 'black') for p in ('king','queen','rook','bishop','knight','pawn')]

def fit_bg(rgb, lum, std, sigma=70):
    w = np.ones(lum.shape, np.float32)
    for it in range(8):
        num = cv2.GaussianBlur(rgb * w[..., None], (0, 0), sigma)
        den = cv2.GaussianBlur(w, (0, 0), sigma)[..., None]
        bg = num / np.maximum(den, 1e-3)
        d = lum - bg.mean(axis=2)
        w = (1.0 / (1.0 + (np.clip(d, 0, None) / 10.0) ** 3)).astype(np.float32)
        w *= (1.0 / (1.0 + (np.clip(std - 4.0, 0, None) / 2.5) ** 2)).astype(np.float32)
    return bg

def inpaint_bg(rgb, fgmask, scale=4):
    H, W = fgmask.shape
    small = cv2.resize(rgb, (W // scale, H // scale), interpolation=cv2.INTER_AREA)
    m = cv2.resize((fgmask * 255).astype(np.uint8), (W // scale, H // scale), interpolation=cv2.INTER_NEAREST)
    m = cv2.dilate(m, np.ones((7, 7), np.uint8))
    small8 = np.clip(small, 0, 255).astype(np.uint8)
    inp = cv2.inpaint(cv2.cvtColor(small8, cv2.COLOR_RGB2BGR), m, 7, cv2.INPAINT_TELEA)
    inp = cv2.cvtColor(inp, cv2.COLOR_BGR2RGB).astype(np.float32)
    return cv2.resize(inp, (W, H), interpolation=cv2.INTER_LINEAR)

def flood(bl):
    H, W = bl.shape
    reach = np.zeros((H, W), bool)
    dq = deque()
    for x in range(W):
        for y in (0, H - 1):
            if bl[y, x] and not reach[y, x]: reach[y, x] = True; dq.append((y, x))
    for y in range(H):
        for x in (0, W - 1):
            if bl[y, x] and not reach[y, x]: reach[y, x] = True; dq.append((y, x))
    while dq:
        y, x = dq.popleft()
        if y > 0 and not reach[y-1, x] and bl[y-1, x]: reach[y-1, x] = True; dq.append((y-1, x))
        if y < H-1 and not reach[y+1, x] and bl[y+1, x]: reach[y+1, x] = True; dq.append((y+1, x))
        if x > 0 and not reach[y, x-1] and bl[y, x-1]: reach[y, x-1] = True; dq.append((y, x-1))
        if x < W-1 and not reach[y, x+1] and bl[y, x+1]: reach[y, x+1] = True; dq.append((y, x+1))
    return reach

def extract(path, dbg=None):
    bgr = cv2.imread(path).astype(np.float32)
    rgb = bgr[..., ::-1].copy()
    H, W = rgb.shape[:2]
    lum = rgb.mean(axis=2)
    g = cv2.GaussianBlur(lum, (0, 0), 2.2)
    g2 = cv2.GaussianBlur(lum * lum, (0, 0), 2.2)
    std = np.sqrt(np.maximum(g2 - g * g, 0))

    bg = fit_bg(rgb, lum, std)
    for rnd in range(2):
        bgl = bg.mean(axis=2)
        dist = np.abs(rgb - bg).max(axis=2)
        thr = np.maximum(8.0, bgl * 0.30)
        tex = np.maximum(8.5, bgl * 0.13)
        below = np.clip(-(lum - bgl), 0, None)
        bl = ((dist < thr) & (std < tex)) | ((lum < bgl) & (below < np.maximum(42.0, bgl * 0.9)) & (std < 7.5))
        # bottom floor band: the lit floor / shadow spill around the base is brighter
        # and noisier than the wall backdrop, so relax the tolerance there.
        yb = int(H * 0.84)
        thr2 = np.maximum(18.0, bgl * 0.55)
        tex2 = np.maximum(5.5, bgl * 0.12)
        bl[yb:] = (((dist < thr2) & (std < tex2)) | ((lum < bgl) & (below < np.maximum(48.0, bgl * 1.0)) & (std < 8.0)))[yb:]
        reach = flood(bl)
        fg = ~reach
        num, lab, stats, _ = cv2.connectedComponentsWithStats(fg.astype(np.uint8), 8)
        big = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA])) if num > 1 else 0
        keep = (lab == big)
        if rnd == 0:
            if 0.05 < keep.mean() < 0.55:
                bg = inpaint_bg(rgb, keep.astype(np.uint8))
            else:
                break

    bgl = bg.mean(axis=2)
    dist = np.abs(rgb - bg).max(axis=2)
    fg = keep.astype(np.uint8)
    # fill enclosed holes (e.g. gaps between arm & body)
    bgm = (fg == 0).astype(np.uint8)
    num2, lab2 = cv2.connectedComponents(bgm, connectivity=4)
    border_labels = np.unique(np.concatenate([lab2[0], lab2[-1], lab2[:,0], lab2[:,-1]]))
    border_labels = border_labels[border_labels > 0]   # 0 = foreground pixels
    exterior = np.isin(lab2, border_labels)
    fg = (~exterior).astype(np.uint8)
    # cut thin horizontal spill lines (horizon/floor edge) without harming vertical detail
    yb2 = int(H * 0.78)
    low = cv2.morphologyEx(fg[yb2:], cv2.MORPH_OPEN, np.ones((23, 1), np.uint8))
    fg[yb2:] = low
    fg = cv2.morphologyEx(fg, cv2.MORPH_OPEN, np.ones((7, 1), np.uint8))
    fg = cv2.morphologyEx(fg, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
    num3, lab3, stats3, _ = cv2.connectedComponentsWithStats(fg, 8)
    if num3 > 1:
        fg = (lab3 == (1 + int(np.argmax(stats3[1:, cv2.CC_STAT_AREA])))).astype(np.uint8)

    fg_bool = fg > 0
    inner = cv2.erode(fg, np.ones((5, 5), np.uint8)) > 0
    band = fg_bool & ~inner
    c_dist = np.clip((dist - 3.0) / np.maximum(np.maximum(8.0, bgl * 0.30) * 0.7, 7.0), 0, 1)
    c_dn = np.clip((np.clip(-(lum - bgl), 0, None) - 4.0) / 16.0, 0, 1)
    c_tx = np.clip((std - 1.2) / 2.8, 0, 1)
    soft = np.maximum.reduce([c_dist, c_dn, c_tx])
    alpha = np.zeros((H, W), np.float32)
    alpha[fg_bool] = 1.0
    alpha[band] = np.clip(soft, 0.0, 1.0)[band]
    alpha_b = cv2.GaussianBlur(alpha, (0, 0), 0.8)
    alpha_out = np.where(inner, 1.0, np.minimum(alpha, alpha_b * 1.25))
    edge_er = cv2.erode(fg, np.ones((3, 3), np.uint8)) > 0
    alpha_out = np.where(edge_er, alpha_out, alpha_out * 0.55)
    alpha_out = np.clip(alpha_out, 0, 1)
    alpha_out[alpha_out < 0.05] = 0

    out = rgb.copy()
    m = (alpha_out > 0.02) & (alpha_out < 0.99)
    a = alpha_out[m][:, None]
    unmix = (rgb[m] - (1.0 - a) * bg[m]) / np.maximum(a, 0.25)
    out[m] = np.clip(0.55 * unmix + 0.45 * rgb[m], 0, 255)

    rgba = np.dstack([out, alpha_out * 255.0]).clip(0, 255).astype(np.uint8)
    img = Image.fromarray(rgba, 'RGBA')
    bbox = img.getchannel('A').point(lambda v: 255 if v > 8 else 0).getbbox()
    if bbox:
        l, t, r, b = bbox
        pad = 4
        img = img.crop((max(0, l - pad), max(0, t - pad), min(W, r + pad), min(H, b + pad)))
    if dbg:
        vis = np.hstack([lum, bgl, np.clip(dist * 3 + 40, 0, 255), np.clip(std * 12, 0, 255), alpha_out * 255]).astype(np.uint8)
        Image.fromarray(vis).resize((W * 5 // 2, H // 2)).save(dbg)
    return img

if __name__ == '__main__':
    for n in NAMES:
        img = extract(os.path.join(SRC, n + '.png'), os.path.join(DBG, n + '.png') if DBG else None)
        dst = os.path.join(OUT, n + '.png')
        img.save(dst, optimize=True)
        print(n, img.size, os.path.getsize(dst) // 1024, 'KB')
