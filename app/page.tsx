"use client";

import { useEffect, useLayoutEffect, useRef, useCallback, useState } from "react";

/* ── Rotating taglines ── */
const SUBLINES = [
  "What will you build?",
  "Time to create.",
  "From zero to one.",
  "Ideas start here.",
  "Make something real.",
  "The garage is open.",
  "Your move, maker.",
  "Go from nothing to something.",
  "Pick a door. Start building.",
  "Hardware wants to be free.",
];

const FOOTLINES = [
  "Enter. Access. Build. Buy.",
  "Three doors. One garage.",
  "Space to make. Gear to use. Stuff to buy.",
  "Walk in. Borrow it. Build it. Buy it.",
  "The lab, the shelf, the shop.",
  "Access everything.",
  "Where ideas become objects.",
  "Open access starts here.",
  "From thought to thing.",
  "All the tools. No barriers.",
];

/* ── Geometry color helper ── */
// Dark mode: yellow geometry. Light mode: dark strokes at rest, bold on hover.
function geoColor(hover: number, light: boolean, base = 0.08, hoverAdd = 0.35) {
  if (light) {
    const a = 0.15 + base * 2 + hover * hoverAdd * 1.4;
    return `rgba(27, 27, 27, ${Math.min(a, 0.7)})`;
  }
  return `rgba(217, 184, 52, ${base + hover * hoverAdd})`;
}

/* ── Vector / ray‑tracing helpers for beam ── */
interface V2 { x: number; y: number }
function v2(x: number, y: number): V2 { return { x, y }; }
function vadd(a: V2, b: V2): V2 { return { x: a.x + b.x, y: a.y + b.y }; }
function vsub(a: V2, b: V2): V2 { return { x: a.x - b.x, y: a.y - b.y }; }
function vscale(v: V2, s: number): V2 { return { x: v.x * s, y: v.y * s }; }
function vdot(a: V2, b: V2): number { return a.x * b.x + a.y * b.y; }
function vlen(v: V2): number { return Math.sqrt(v.x * v.x + v.y * v.y); }
function vnorm(v: V2): V2 {
  const l = vlen(v);
  return l > 1e-10 ? { x: v.x / l, y: v.y / l } : { x: 0, y: -1 };
}

function getTriVerts(cx: number, cy: number, size: number, rotation: number): V2[] {
  const verts: V2[] = [];
  for (let i = 0; i < 3; i++) {
    const a = rotation + (i * Math.PI * 2) / 3 - Math.PI / 2;
    verts.push({ x: cx + Math.cos(a) * size, y: cy + Math.sin(a) * size });
  }
  return verts;
}

function triEdges(v: V2[]): [V2, V2][] {
  return [[v[0], v[1]], [v[1], v[2]], [v[2], v[0]]];
}

/** Ray–segment intersection. Returns null or { t, pt, n } where n faces the ray. */
function rayEdgeHit(
  o: V2, d: V2, a: V2, b: V2
): { t: number; pt: V2; n: V2 } | null {
  const e = vsub(b, a);
  const denom = d.x * e.y - d.y * e.x;
  if (Math.abs(denom) < 1e-8) return null;
  const diff = vsub(a, o);
  const t = (diff.x * e.y - diff.y * e.x) / denom;
  const s = (diff.x * d.y - diff.y * d.x) / denom;
  if (t < 0.5 || s < 0 || s > 1) return null;
  const pt = vadd(o, vscale(d, t));
  let n = vnorm(v2(-e.y, e.x));
  if (vdot(n, d) > 0) n = v2(-n.x, -n.y);
  return { t, pt, n };
}

function reflectDir(d: V2, n: V2): V2 {
  return vnorm(vsub(d, vscale(n, 2 * vdot(d, n))));
}

function refractDir(d: V2, n: V2, bend: number): V2 {
  const r = reflectDir(d, n);
  return vnorm(vadd(vscale(d, 1 - bend), vscale(r, bend)));
}

interface TriInfo { edges: [V2, V2][]; dashed: boolean }

function traceBeam(
  origin: V2, dir: V2, tris: TriInfo[], maxBounces: number, maxDist: number
): { pts: V2[]; energies: number[]; hitIndices: number[] } {
  // Coarse path: hit points + escape
  const coarsePts: V2[] = [origin];
  const coarseE: number[] = [1.0];
  const hitIndices: number[] = [];
  let o = origin;
  let d = dir;
  let energy = 1.0;
  let totalDist = 0;

  for (let b = 0; b < maxBounces && energy > 0.03; b++) {
    let best: { t: number; pt: V2; n: V2; dashed: boolean } | null = null;

    for (const tri of tris) {
      for (const [a, bv] of tri.edges) {
        const hit = rayEdgeHit(o, d, a, bv);
        if (hit && (!best || hit.t < best.t)) {
          best = { ...hit, dashed: tri.dashed };
        }
      }
    }

    if (!best) {
      // Escape — add a far endpoint for the tail
      const tailLen = maxDist * 0.45;
      coarsePts.push(vadd(o, vscale(d, tailLen)));
      coarseE.push(0);
      break;
    }

    totalDist += best.t;
    energy *= Math.max(0, 1 - best.t / (maxDist * 1.2));
    if (energy < 0.03) break;

    coarsePts.push(best.pt);
    coarseE.push(energy);
    hitIndices.push(coarsePts.length - 1);

    const cosA = Math.abs(vdot(d, best.n));
    const angle = Math.acos(Math.min(1, cosA));

    if (best.dashed) {
      d = refractDir(d, best.n, 0.12);
      energy *= 0.9;
    } else if (angle > Math.PI / 4) {
      d = reflectDir(d, best.n);
      energy *= 0.88;
    } else {
      d = refractDir(d, best.n, 0.25);
      energy *= 0.82;
    }

    o = vadd(best.pt, vscale(d, 1));
  }

  // Subdivide coarse segments into dense smooth path
  const SUB = 20;
  const pts: V2[] = [];
  const energies: number[] = [];
  const denseHits: number[] = [];

  for (let i = 0; i < coarsePts.length - 1; i++) {
    const a = coarsePts[i], bPt = coarsePts[i + 1];
    const eA = coarseE[i], eB = coarseE[i + 1];
    // Include endpoint (s=SUB) so hit dots land exactly on the surface
    for (let s = 0; s <= SUB; s++) {
      const f = s / SUB;
      pts.push(v2(a.x + (bPt.x - a.x) * f, a.y + (bPt.y - a.y) * f));
      energies.push(eA + (eB - eA) * f);
    }
    // The endpoint of this segment is the surface contact
    if (hitIndices.includes(i + 1)) {
      denseHits.push(pts.length - 1);
    }
  }

  return { pts, energies, hitIndices: denseHits };
}

/* ── Geometry renderers for each panel ── */

function drawCircles(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  hover: number,
  _mx: number,
  _my: number,
  light: boolean
) {
  const cx = w / 2;
  const cy = h / 2;
  const base = Math.min(w, h) * 0.3;

  ctx.strokeStyle = geoColor(hover, light);
  ctx.lineWidth = 1.5;

  // Outer breathing ring
  const r1 = base + Math.sin(t * 0.5) * base * 0.08;
  ctx.beginPath();
  ctx.arc(cx, cy, r1, 0, Math.PI * 2);
  ctx.stroke();

  // Middle dashed ring
  ctx.setLineDash([6, 8]);
  const r2 = base * 0.7 + Math.sin(t * 0.7 + 1) * base * 0.06;
  ctx.beginPath();
  ctx.arc(cx, cy, r2, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Inner solid
  const r3 = base * 0.35 + Math.sin(t * 0.9 + 2) * base * 0.04;
  ctx.beginPath();
  ctx.arc(cx, cy, r3, 0, Math.PI * 2);
  ctx.stroke();

  // Center dot pulse
  const dotR = 3 + Math.sin(t * 1.2) * 2;
  ctx.fillStyle = geoColor(hover, light, 0.15, 0.6);
  ctx.beginPath();
  ctx.arc(cx, cy, dotR, 0, Math.PI * 2);
  ctx.fill();
}

function drawGrid(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  hover: number,
  mx: number,
  my: number,
  light: boolean
) {
  const cellSize = 40;

  // Anchor grid to center so it stays fixed when the panel resizes —
  // the panel slides over the grid like a window, not the other way around.
  const offsetX = (w / 2) % cellSize;
  const offsetY = (h / 2) % cellSize;

  const cols = Math.ceil(w / cellSize) + 1;
  const rows = Math.ceil(h / cellSize) + 1;

  if (light) {
    // === LIGHT MODE: completely separate rendering path ===
    // 1. Opaque cream base — blocks CSS yellow background from showing
    ctx.fillStyle = "#FAF7EE";
    ctx.fillRect(0, 0, w, h);

    // 2. Yellow cell highlights near cursor
    for (let r = -1; r < rows; r++) {
      for (let c = -1; c < cols; c++) {
        const x = c * cellSize + offsetX;
        const y = r * cellSize + offsetY;
        const cellCx = x + cellSize / 2;
        const cellCy = y + cellSize / 2;
        const dist = Math.hypot(cellCx - mx, cellCy - my);
        const proximity = Math.max(0, 1 - dist / 200);
        if (proximity > 0.01) {
          ctx.fillStyle = `rgba(217, 184, 52, ${Math.min(proximity * 0.85, 0.9)})`;
          ctx.fillRect(x + 2, y + 2, cellSize - 4, cellSize - 4);
        }
      }
    }

    // 3. Grid lines — pure black, single path, nothing else touches stroke
    ctx.beginPath();
    for (let r = -1; r <= rows; r++) {
      const ly = r * cellSize + offsetY;
      ctx.moveTo(0, ly);
      ctx.lineTo(w, ly);
    }
    for (let c = -1; c <= cols; c++) {
      const lx = c * cellSize + offsetX;
      ctx.moveTo(lx, 0);
      ctx.lineTo(lx, h);
    }
    ctx.strokeStyle = "#1B1B1B";
    ctx.globalAlpha = 0.15 + hover * 0.2;
    ctx.lineWidth = 0.5;
    ctx.stroke();
    ctx.globalAlpha = 1;

  } else {
    // === DARK MODE ===
    for (let r = -1; r < rows; r++) {
      for (let c = -1; c < cols; c++) {
        const x = c * cellSize + offsetX;
        const y = r * cellSize + offsetY;
        const cellCx = x + cellSize / 2;
        const cellCy = y + cellSize / 2;
        const dist = Math.hypot(cellCx - mx, cellCy - my);
        const proximity = Math.max(0, 1 - dist / 200);
        const proxSq = proximity * proximity;
        const absCol = c + Math.round(w / 2 / cellSize);
        const absRow = r + Math.round(h / 2 / cellSize);
        const wave = Math.sin(t * 0.8 + absCol * 0.3 + absRow * 0.3) * 0.5 + 0.5;
        const alpha = (0.02 + hover * 0.04) * wave + proxSq * hover * 0.5;
        if (alpha > 0.005) {
          ctx.fillStyle = `rgba(217, 184, 52, ${alpha})`;
          ctx.fillRect(x + 1, y + 1, cellSize - 2, cellSize - 2);
        }
      }
    }
    ctx.beginPath();
    for (let r = -1; r <= rows; r++) {
      const ly = r * cellSize + offsetY;
      ctx.moveTo(0, ly);
      ctx.lineTo(w, ly);
    }
    for (let c = -1; c <= cols; c++) {
      const lx = c * cellSize + offsetX;
      ctx.moveTo(lx, 0);
      ctx.lineTo(lx, h);
    }
    ctx.strokeStyle = geoColor(hover, false, 0.04, 0.06);
    ctx.lineWidth = 0.5;
    ctx.stroke();
  }
}

function drawTriangles(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  hover: number,
  _mx: number,
  _my: number,
  light: boolean
) {
  const cx = w / 2;
  const cy = h / 2;
  const base = Math.min(w, h) * 0.25;

  ctx.strokeStyle = geoColor(hover, light);
  ctx.lineWidth = 1.5;

  // Triangle parameters
  const size1 = base + Math.sin(t * 0.6) * base * 0.05;
  const angle1 = t * 0.15;
  const size2 = base * 0.65 + Math.sin(t * 0.8 + 1) * base * 0.04;
  const angle2 = angle1 + Math.PI / 6;
  const size3 = base * 0.3 + Math.sin(t * 1.0 + 2) * base * 0.03;
  const angle3 = -angle1;

  // Draw the three triangles (same visual as before)
  drawTriangle(ctx, cx, cy, size1, angle1);
  ctx.setLineDash([4, 6]);
  drawTriangle(ctx, cx, cy, size2, angle2);
  ctx.setLineDash([]);
  drawTriangle(ctx, cx, cy, size3, angle3);

  // === Light beam ===
  const verts1 = getTriVerts(cx, cy, size1, angle1);
  const verts2 = getTriVerts(cx, cy, size2, angle2);
  const verts3 = getTriVerts(cx, cy, size3, angle3);

  const tris: TriInfo[] = [
    { edges: triEdges(verts1), dashed: false },
    { edges: triEdges(verts2), dashed: true },
    { edges: triEdges(verts3), dashed: false },
  ];

  // Beam origin: bottom of panel, gentle horizontal sweep
  const beamX = cx + Math.sin(t * 0.25) * base * 0.3;
  const beamOrigin = v2(beamX, h - 5);
  const beamDir = vnorm(vsub(v2(cx, cy), beamOrigin));
  const maxDist = Math.hypot(w, h) * 0.8;

  const { pts, energies, hitIndices } = traceBeam(beamOrigin, beamDir, tris, 10, maxDist);

  // Draw emitter glow at origin
  const pulse = 0.7 + Math.sin(t * 3) * 0.3;
  const emitA = (0.2 + hover * 0.5) * pulse;

  if (!light) {
    const grad = ctx.createRadialGradient(
      beamOrigin.x, beamOrigin.y, 0,
      beamOrigin.x, beamOrigin.y, 20
    );
    grad.addColorStop(0, `rgba(255, 220, 50, ${emitA * 0.6})`);
    grad.addColorStop(1, `rgba(255, 220, 50, 0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(beamOrigin.x, beamOrigin.y, 20, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = light
    ? `rgba(33, 63, 186, ${emitA})`
    : `rgba(255, 240, 100, ${emitA})`;
  ctx.beginPath();
  ctx.arc(beamOrigin.x, beamOrigin.y, 3 + pulse * 2, 0, Math.PI * 2);
  ctx.fill();

  // Draw beam segments
  const beamAlpha = 0.15 + hover * 0.6;

  for (let i = 0; i < pts.length - 1; i++) {
    const e = (energies[i] + energies[i + 1]) / 2;
    const a = e * beamAlpha;

    // Wide glow (dark mode only)
    if (!light) {
      ctx.strokeStyle = `rgba(255, 220, 50, ${a * 0.25})`;
      ctx.lineWidth = 8 * e;
      ctx.beginPath();
      ctx.moveTo(pts[i].x, pts[i].y);
      ctx.lineTo(pts[i + 1].x, pts[i + 1].y);
      ctx.stroke();
    }

    // Core beam
    ctx.strokeStyle = light
      ? `rgba(33, 63, 186, ${a})`
      : `rgba(255, 230, 80, ${a})`;
    ctx.lineWidth = 2.5 * e;
    ctx.beginPath();
    ctx.moveTo(pts[i].x, pts[i].y);
    ctx.lineTo(pts[i + 1].x, pts[i + 1].y);
    ctx.stroke();
  }

  // Flare dots only at surface contact points
  for (const hi of hitIndices) {
    const e = energies[hi];
    const a = e * beamAlpha;
    ctx.fillStyle = light
      ? `rgba(33, 63, 186, ${a * 0.8})`
      : `rgba(255, 240, 100, ${a * 0.8})`;
    ctx.beginPath();
    ctx.arc(pts[hi].x, pts[hi].y, 3 * e, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawTriangle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  rotation: number
) {
  ctx.beginPath();
  for (let i = 0; i < 3; i++) {
    const angle = rotation + (i * Math.PI * 2) / 3 - Math.PI / 2;
    const x = cx + Math.cos(angle) * size;
    const y = cy + Math.sin(angle) * size;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.stroke();
}

/* ── Panel component ── */

type DrawFn = (
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  hover: number,
  mx: number,
  my: number,
  light: boolean
) => void;

interface PanelConfig {
  id: string;
  label: string;
  desc: string;
  href: string;
  drawGeometry: DrawFn;
}

const panels: PanelConfig[] = [
  {
    id: "space",
    label: "SPACE",
    desc: "Access the lab, learn the tools, get building.",
    href: "https://o1lab.space",
    drawGeometry: drawCircles,
  },
  {
    id: "store",
    label: "STORE",
    desc: "Browse consumables and borrowable gear.",
    href: "https://o1lab.store",
    drawGeometry: drawGrid,
  },
  {
    id: "shop",
    label: "SHOP",
    desc: "Buy components, kits, equipment, and merch.",
    href: "https://o1lab.shop",
    drawGeometry: drawTriangles,
  },
];

// Wrapper that forces full remount when restored from bfcache / tab switch
export default function Page() {
  const [mountKey, setMountKey] = useState(0);
  useEffect(() => {
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) setMountKey((n) => n + 1);
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") setMountKey((n) => n + 1);
    };
    window.addEventListener("pageshow", onPageShow);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pageshow", onPageShow);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);
  return <Home key={mountKey} />;
}

function Home() {
  const [light, setLight] = useState(false);
  const lightRef = useRef(false);
  useLayoutEffect(() => { lightRef.current = light; }, [light]);

  const [subline, setSubline] = useState(SUBLINES[0]);
  const [footline, setFootline] = useState(FOOTLINES[0]);
  useEffect(() => {
    setSubline(SUBLINES[Math.floor(Math.random() * SUBLINES.length)]);
    setFootline(FOOTLINES[Math.floor(Math.random() * FOOTLINES.length)]);
  }, []);

  const [activePanel, setActivePanel] = useState(-1); // -1 = none, 0 = space, 1 = store, 2 = shop
  const cursorDotRef = useRef<HTMLDivElement>(null);
  const activePanelRef = useRef<number>(-1);
  const canvasRefs = useRef<(HTMLCanvasElement | null)[]>([null, null, null]);
  const panelRefs = useRef<(HTMLElement | null)[]>([null, null, null]);
  const hoverState = useRef([0, 0, 0]);
  const mousePos = useRef<{ x: number; y: number }[]>([
    { x: -999, y: -999 },
    { x: -999, y: -999 },
    { x: -999, y: -999 },
  ]);

  const setCanvasRef = useCallback(
    (idx: number) => (el: HTMLCanvasElement | null) => {
      canvasRefs.current[idx] = el;
    },
    []
  );

  const setPanelRef = useCallback(
    (idx: number) => (el: HTMLElement | null) => {
      panelRefs.current[idx] = el;
    },
    []
  );

  const handlePanelMouse = useCallback(
    (idx: number) => (e: React.MouseEvent<HTMLElement>) => {
      const rect = panelRefs.current[idx]?.getBoundingClientRect();
      if (!rect) return;
      mousePos.current[idx] = {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      };
    },
    []
  );

  const handlePanelEnter = useCallback(
    (idx: number) => () => {
      hoverState.current[idx] = 1;
      activePanelRef.current = idx;
      setActivePanel(idx);
    },
    []
  );

  const handlePanelLeave = useCallback(
    (idx: number) => () => {
      hoverState.current[idx] = 0;
      mousePos.current[idx] = { x: -999, y: -999 };
      if (activePanelRef.current === idx) {
        activePanelRef.current = -1;
        setActivePanel(-1);
      }
    },
    []
  );

  // Touch support for mobile
  const handlePanelTouch = useCallback(
    (idx: number) => (e: React.TouchEvent<HTMLElement>) => {
      const touch = e.touches[0];
      const rect = panelRefs.current[idx]?.getBoundingClientRect();
      if (!rect || !touch) return;
      mousePos.current[idx] = {
        x: touch.clientX - rect.left,
        y: touch.clientY - rect.top,
      };
      hoverState.current[idx] = 1;
    },
    []
  );

  const handlePanelTouchEnd = useCallback(
    (idx: number) => () => {
      hoverState.current[idx] = 0;
      mousePos.current[idx] = { x: -999, y: -999 };
    },
    []
  );

  /* ── Cursor dot ── */
  useEffect(() => {
    const dot = cursorDotRef.current;
    if (!dot) return;
    // Hide on touch devices
    if (typeof window !== "undefined" && "ontouchstart" in window) {
      dot.style.display = "none";
      return;
    }

    let mouseX = 0;
    let mouseY = 0;
    let dotX = 0;
    let dotY = 0;
    let animId: number;

    const onMove = (e: MouseEvent) => {
      mouseX = e.clientX;
      mouseY = e.clientY;
    };

    // Cursor shapes: circle (space), square (store), triangle (shop)
    const SHAPES = [
      "50%",                                              // circle — space
      "2px",                                              // square — store
      "polygon(50% 0%, 0% 100%, 100% 100%)",             // triangle — shop
    ];
    let currentShape = "";

    function animate() {
      dotX += (mouseX - dotX) * 0.12;
      dotY += (mouseY - dotY) * 0.12;
      dot!.style.left = dotX - 8 + "px";
      dot!.style.top = dotY - 8 + "px";

      // Morph cursor shape based on active panel
      const p = activePanelRef.current;
      let shape: string;
      if (p === 2) {
        // triangle via clip-path
        shape = "triangle";
        if (currentShape !== shape) {
          dot!.style.borderRadius = "0";
          dot!.style.clipPath = SHAPES[2];
        }
      } else if (p === 1) {
        shape = "square";
        if (currentShape !== shape) {
          dot!.style.clipPath = "none";
          dot!.style.borderRadius = SHAPES[1];
        }
      } else {
        shape = "circle";
        if (currentShape !== shape) {
          dot!.style.clipPath = "none";
          dot!.style.borderRadius = SHAPES[0];
        }
      }
      currentShape = shape;

      animId = requestAnimationFrame(animate);
    }

    document.addEventListener("mousemove", onMove);
    animate();
    return () => {
      document.removeEventListener("mousemove", onMove);
      cancelAnimationFrame(animId);
    };
  }, []);

  /* ── Canvas animation loop ── */
  useEffect(() => {
    let animId: number;
    const smoothHover = [0, 0, 0];

    function tick() {
      const t = performance.now() / 1000;

      canvasRefs.current.forEach((canvas, i) => {
        if (!canvas) return;
        const panel = panelRefs.current[i];
        if (!panel) return;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;

        // Sync canvas resolution to actual panel size every frame
        const rect = panel.getBoundingClientRect();
        const w = Math.round(rect.width);
        const h = Math.round(rect.height);
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }

        // Smooth hover transition
        const target = hoverState.current[i];
        smoothHover[i] += (target - smoothHover[i]) * 0.06;

        ctx.clearRect(0, 0, w, h);
        panels[i].drawGeometry(
          ctx,
          w,
          h,
          t,
          smoothHover[i],
          mousePos.current[i].x,
          mousePos.current[i].y,
          lightRef.current
        );
      });

      animId = requestAnimationFrame(tick);
    }

    tick();
    return () => {
      cancelAnimationFrame(animId);
    };
  }, []);

  return (
    <div data-theme={light ? "light" : "dark"}>
      <div className="cursor-dot" ref={cursorDotRef} />

      {/* Theme toggle */}
      <button
        className="theme-toggle"
        onClick={() => setLight((v) => !v)}
        aria-label={light ? "Switch to dark mode" : "Switch to light mode"}
      >
        <span className="theme-toggle-track">
          <span className="theme-toggle-thumb" />
        </span>
      </button>

      {/* Wordmark */}
      <header className="wordmark">
        <div className={`logo${activePanel !== 0 ? " logo--idle" : ""}`}>
          <span
            className="logo-o"
            style={light && activePanel === 0 ? { color: "#213FBA" } : undefined}
          >o</span>1 <span>lab</span>
        </div>
        <p
          className="subline"
          style={light && activePanel === 2 ? { color: "#213FBA" } : undefined}
        >{subline}</p>
      </header>

      {/* Three panels */}
      <main className="panels">
        {panels.map((panel, i) => (
          <a
            key={panel.id}
            href={panel.href}
            className={`panel panel--${panel.id}`}
            ref={setPanelRef(i)}
            onMouseMove={handlePanelMouse(i)}
            onMouseEnter={handlePanelEnter(i)}
            onMouseLeave={handlePanelLeave(i)}
            onTouchMove={handlePanelTouch(i)}
            onTouchEnd={handlePanelTouchEnd(i)}
          >
            <canvas
              ref={setCanvasRef(i)}
              className="panel-canvas"
            />
            <div className="panel-content">
              <span className={`panel-label${activePanel === -1 ? " panel-label--idle" : ""}`}>{panel.label}</span>
              <p className="panel-desc">{panel.desc}</p>
            </div>
            <span className="panel-domain">o1lab.{panel.id}</span>
          </a>
        ))}
      </main>

      {/* Footer */}
      <footer className="footer">
        <p>{footline}</p>
      </footer>
    </div>
  );
}
