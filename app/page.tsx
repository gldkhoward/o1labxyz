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

  // Main triangle pointing up
  const size1 = base + Math.sin(t * 0.6) * base * 0.05;
  const angle1 = t * 0.15;
  drawTriangle(ctx, cx, cy, size1, angle1);

  // Second triangle, rotated offset
  ctx.setLineDash([4, 6]);
  const size2 = base * 0.65 + Math.sin(t * 0.8 + 1) * base * 0.04;
  drawTriangle(ctx, cx, cy, size2, angle1 + Math.PI / 6);
  ctx.setLineDash([]);

  // Small inner triangle
  const size3 = base * 0.3 + Math.sin(t * 1.0 + 2) * base * 0.03;
  drawTriangle(ctx, cx, cy, size3, -angle1);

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
          <span className="logo-o">o</span>1 <span>lab</span>
        </div>
        <p className="subline">{subline}</p>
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
