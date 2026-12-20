import React, { useEffect, useRef } from 'react';
import { hash32 } from './chain.js';

// A paper lantern drawn as a lattice of points (a nod to the lattice
// cryptography under Asentum's Dilithium signatures). Every keeper who lit
// today lights one point; the flame brightens with the count. `flare` bumps
// when the visitor lights their own lantern and plays one ripple.
const COLS = 15, ROWS = 19;

function lanternShape(r) {
  // half-width of the lantern body at normalised row r (0..1)
  const t = (r - 0.5) * 2;
  return 0.18 + 0.82 * Math.sqrt(Math.max(0, 1 - t * t * 0.92));
}

export default function LanternCanvas({ litKeys = [], mine = null, flare = 0 }) {
  const ref = useRef(null);
  const state = useRef({ flareAt: -1e9 });
  const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => { if (flare) state.current.flareAt = performance.now(); }, [flare]);

  useEffect(() => {
    const cv = ref.current; if (!cv) return;
    const ctx = cv.getContext('2d');
    let raf, w = 0, h = 0;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const fit = () => {
      const b = cv.getBoundingClientRect(); w = b.width; h = b.height;
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    fit();
    const ro = new ResizeObserver(fit); ro.observe(cv);

    // grid points inside the lantern silhouette
    const pts = [];
    for (let r = 0; r < ROWS; r++) {
      const rn = r / (ROWS - 1); const half = lanternShape(rn);
      for (let c = 0; c < COLS; c++) {
        const cn = (c / (COLS - 1)) * 2 - 1;
        if (Math.abs(cn) <= half + 0.001) pts.push({ rn, cn: cn, half });
      }
    }
    // assign lit points by address hash, collision-free
    const taken = new Map();
    const order = [...litKeys];
    for (const k of order) {
      let i = hash32(k) % pts.length, guard = 0;
      while (taken.has(i) && guard++ < pts.length) i = (i + 7) % pts.length;
      taken.set(i, k);
    }
    const litCount = litKeys.length;

    const draw = (now) => {
      ctx.clearRect(0, 0, w, h);
      const cx = w / 2, top = h * 0.14, bottom = h * 0.86, bodyH = bottom - top, bodyW = Math.min(w * 0.42, bodyH * 0.62);
      const flick = reduce ? 1 : 0.92 + 0.08 * Math.sin(now / 180) * Math.sin(now / 431);
      const glow = Math.min(1, 0.18 + litCount * 0.06) * flick;
      const since = now - state.current.flareAt; const fl = since < 2400 ? 1 - since / 2400 : 0;

      // halo
      const g = ctx.createRadialGradient(cx, top + bodyH * 0.55, 4, cx, top + bodyH * 0.55, bodyW * (1.6 + fl));
      g.addColorStop(0, `rgba(242,165,65,${0.30 * glow + 0.35 * fl})`);
      g.addColorStop(1, 'rgba(242,165,65,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);

      // hanger and caps
      ctx.strokeStyle = 'rgba(237,230,214,0.35)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(cx, 0); ctx.lineTo(cx, top - 14); ctx.stroke();
      ctx.fillStyle = '#2A303A';
      ctx.fillRect(cx - bodyW * 0.22, top - 14, bodyW * 0.44, 12);
      ctx.fillRect(cx - bodyW * 0.22, bottom + 2, bodyW * 0.44, 12);

      // ribs
      ctx.strokeStyle = 'rgba(237,230,214,0.10)'; ctx.lineWidth = 1;
      for (let k = -3; k <= 3; k++) {
        ctx.beginPath();
        for (let s = 0; s <= 40; s++) {
          const rn = s / 40; const x = cx + (k / 3) * lanternShape(rn) * bodyW; const y = top + rn * bodyH;
          s ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        }
        ctx.stroke();
      }

      // flame
      const fy = top + bodyH * 0.58, fh = bodyH * (0.12 + 0.10 * glow + 0.06 * fl);
      const fg = ctx.createRadialGradient(cx, fy, 1, cx, fy - fh * 0.3, fh);
      fg.addColorStop(0, `rgba(255,236,190,${0.85 * flick})`);
      fg.addColorStop(0.45, `rgba(242,165,65,${0.55 * glow + 0.2})`);
      fg.addColorStop(1, 'rgba(196,71,43,0)');
      ctx.fillStyle = fg; ctx.beginPath(); ctx.ellipse(cx, fy - fh * 0.25, fh * 0.42, fh, 0, 0, Math.PI * 2); ctx.fill();

      // lattice points
      pts.forEach((p, i) => {
        const x = cx + p.cn * bodyW, y = top + p.rn * bodyH;
        const who = taken.get(i);
        const isMine = who && mine && who === mine;
        const dist = Math.hypot(x - cx, y - fy) / bodyH;
        const ripple = fl > 0 ? Math.max(0, 1 - Math.abs(dist - (1 - fl) * 1.1) * 6) : 0;
        if (who) {
          const tw = reduce ? 1 : 0.75 + 0.25 * Math.sin(now / 300 + i);
          ctx.fillStyle = isMine ? `rgba(255,236,190,${tw})` : `rgba(242,165,65,${0.55 + 0.4 * tw})`;
          const hr = ctx.createRadialGradient(x, y, 0, x, y, isMine ? 16 : 12);
          hr.addColorStop(0, 'rgba(242,165,65,0.45)'); hr.addColorStop(1, 'rgba(242,165,65,0)');
          ctx.fillStyle = hr; ctx.beginPath(); ctx.arc(x, y, isMine ? 16 : 12, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = isMine ? `rgba(255,236,190,${tw})` : `rgba(242,165,65,${0.65 + 0.35 * tw})`;
          ctx.beginPath(); ctx.arc(x, y, isMine ? 5 : 4, 0, Math.PI * 2); ctx.fill();
          if (isMine) { ctx.strokeStyle = 'rgba(255,236,190,0.5)'; ctx.beginPath(); ctx.arc(x, y, 8, 0, Math.PI * 2); ctx.stroke(); }
        } else {
          ctx.fillStyle = `rgba(95,168,160,${0.18 + 0.5 * ripple})`;
          ctx.beginPath(); ctx.arc(x, y, 1.4 + ripple * 2, 0, Math.PI * 2); ctx.fill();
        }
      });
      if (!reduce || fl > 0) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [litKeys.join(','), mine, flare, reduce]);

  return <canvas ref={ref} className="lantern-canvas" role="img"
    aria-label={`Lantern with ${litKeys.length} point${litKeys.length === 1 ? '' : 's'} lit today`} />;
}
