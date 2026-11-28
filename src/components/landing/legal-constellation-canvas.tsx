"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";

export type LowFiRenderMode = "ascii" | "dither" | "wireframe";

const ASCII_RAMP = " .:-=+*#%@§¶";
const BAYER_4X4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
];

function buildScalesOfJustice(disposables: Array<{ dispose(): void }>) {
  const sculpture = new THREE.Group();

  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xf4cf89,
    roughness: 0.28,
    metalness: 0.72,
    emissive: 0x3b2404,
  });
  const ivoryMat = new THREE.MeshStandardMaterial({
    color: 0xf5f3ec,
    roughness: 0.35,
    metalness: 0.2,
    emissive: 0x162922,
  });
  const emeraldMat = new THREE.MeshStandardMaterial({
    color: 0x5bd3af,
    roughness: 0.3,
    metalness: 0.45,
    emissive: 0x0b2c23,
  });
  disposables.push(brassMat, ivoryMat, emeraldMat);

  // Stepped pedestal base
  const baseLowerGeo = new THREE.CylinderGeometry(1.15, 1.32, 0.28, 24);
  const baseUpperGeo = new THREE.CylinderGeometry(0.75, 0.96, 0.24, 24);
  const pillarGeo = new THREE.CylinderGeometry(0.14, 0.22, 3.65, 20);
  const finialGeo = new THREE.OctahedronGeometry(0.26, 0);
  disposables.push(baseLowerGeo, baseUpperGeo, pillarGeo, finialGeo);

  const baseLower = new THREE.Mesh(baseLowerGeo, ivoryMat);
  baseLower.position.y = -1.95;
  const baseUpper = new THREE.Mesh(baseUpperGeo, brassMat);
  baseUpper.position.y = -1.7;
  const pillar = new THREE.Mesh(pillarGeo, ivoryMat);
  pillar.position.y = 0.05;
  const finial = new THREE.Mesh(finialGeo, brassMat);
  finial.position.y = 2.02;

  sculpture.add(baseLower, baseUpper, pillar, finial);

  // Tilting balance beam assembly
  const beamGroup = new THREE.Group();
  beamGroup.position.y = 1.52;
  sculpture.add(beamGroup);

  const beamGeo = new THREE.CylinderGeometry(0.065, 0.065, 3.35, 16);
  beamGeo.rotateZ(Math.PI / 2);
  const pivotGeo = new THREE.TorusGeometry(0.24, 0.045, 10, 28);
  disposables.push(beamGeo, pivotGeo);

  const beam = new THREE.Mesh(beamGeo, brassMat);
  const pivot = new THREE.Mesh(pivotGeo, brassMat);
  beamGroup.add(beam, pivot);

  // Twin suspended weighing pans + chain struts
  const panGeo = new THREE.CylinderGeometry(0.78, 0.42, 0.24, 20);
  const rimGeo = new THREE.TorusGeometry(0.78, 0.04, 10, 28);
  rimGeo.rotateX(Math.PI / 2);
  const cordGeo = new THREE.CylinderGeometry(0.018, 0.018, 1.65, 8);
  disposables.push(panGeo, rimGeo, cordGeo);

  const makePanAssembly = (xSign: number) => {
    const panGroup = new THREE.Group();
    panGroup.position.set(xSign * 1.55, 0, 0);

    const pan = new THREE.Mesh(panGeo, xSign > 0 ? brassMat : emeraldMat);
    pan.position.y = -1.52;
    const rim = new THREE.Mesh(rimGeo, ivoryMat);
    rim.position.y = -1.41;
    panGroup.add(pan, rim);

    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2;
      const cord = new THREE.Mesh(cordGeo, ivoryMat);
      cord.position.set(Math.cos(a) * 0.34, -0.74, Math.sin(a) * 0.34);
      cord.lookAt(0, 0, 0);
      cord.rotateX(Math.PI / 2);
      panGroup.add(cord);
    }
    return panGroup;
  };

  const leftPan = makePanAssembly(-1);
  const rightPan = makePanAssembly(1);
  beamGroup.add(leftPan, rightPan);

  // Architectural blueprint ring + orbiting statute plaques
  const ringGeo = new THREE.TorusGeometry(2.65, 0.025, 10, 72);
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x7ae2c2,
    transparent: true,
    opacity: 0.72,
  });
  disposables.push(ringGeo, ringMat);
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.set(Math.PI * 0.36, 0.25, 0);
  sculpture.add(ring);

  const plaqueGeo = new THREE.BoxGeometry(0.56, 0.74, 0.05);
  disposables.push(plaqueGeo);
  const plaques: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i++) {
    const plaque = new THREE.Mesh(plaqueGeo, i % 2 === 0 ? brassMat : emeraldMat);
    const angle = (i / 4) * Math.PI * 2 + 0.4;
    plaque.position.set(Math.cos(angle) * 2.65, Math.sin(i * 1.3) * 0.95, Math.sin(angle) * 2.65);
    plaque.lookAt(0, 0, 0);
    sculpture.add(plaque);
    plaques.push(plaque);
  }

  return { sculpture, beamGroup, leftPan, rightPan, ring, plaques };
}

export function LegalConstellationCanvas({
  variant = "hero",
  mode = "ascii",
}: {
  variant?: "hero" | "ambient";
  mode?: LowFiRenderMode;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const modeRef = useRef<LowFiRenderMode>(mode);
  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const displayCanvas = document.createElement("canvas");
    displayCanvas.className = "lowfi-display-canvas";
    host.appendChild(displayCanvas);
    const ctx = displayCanvas.getContext("2d");
    if (!ctx) return;

    const sampleCanvas = document.createElement("canvas");
    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas: sampleCanvas,
        antialias: true,
        alpha: true,
        preserveDrawingBuffer: true,
      });
    } catch {
      renderer = null;
    }

    const reducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
    camera.position.set(0, 0.1, variant === "hero" ? 8.2 : 9.4);

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.7);
    keyLight.position.set(4, 5, 6);
    const rimLight = new THREE.DirectionalLight(0xf3c26b, 2.1);
    rimLight.position.set(-5, 2, 3);
    const fillLight = new THREE.AmbientLight(0x52b89a, 0.8);
    scene.add(keyLight, rimLight, fillLight);

    const disposables: Array<{ dispose(): void }> = [];
    const { sculpture, beamGroup, leftPan, rightPan, ring, plaques } =
      buildScalesOfJustice(disposables);
    scene.add(sculpture);

    // Wireframe overlay copy for wireframe mode
    const wireframeGroup = new THREE.Group();
    sculpture.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        const edges = new THREE.EdgesGeometry(obj.geometry, 22);
        const lineMat = new THREE.LineBasicMaterial({
          color: 0xe6a642,
          transparent: true,
          opacity: 0.7,
        });
        disposables.push(edges, lineMat);
        const line = new THREE.LineSegments(edges, lineMat);
        line.position.copy(obj.position);
        line.rotation.copy(obj.rotation);
        line.scale.copy(obj.scale);
        wireframeGroup.add(line);
      }
    });
    wireframeGroup.visible = false;
    sculpture.add(wireframeGroup);

    const interaction = {
      pointerX: 0,
      pointerY: 0,
      targetX: 0,
      targetY: 0,
      dragging: false,
      lastX: 0,
      lastY: 0,
      dragYaw: 0,
      dragPitch: 0,
      velYaw: 0,
      velPitch: 0,
    };

    const onPointerMove = (event: PointerEvent) => {
      const rect = host.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      interaction.targetX = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      interaction.targetY = -(((event.clientY - rect.top) / rect.height) * 2 - 1);

      if (interaction.dragging) {
        const dx = event.clientX - interaction.lastX;
        const dy = event.clientY - interaction.lastY;
        interaction.lastX = event.clientX;
        interaction.lastY = event.clientY;
        interaction.velYaw = dx * 0.007;
        interaction.velPitch = dy * 0.005;
        interaction.dragYaw += interaction.velYaw;
        interaction.dragPitch = Math.max(-0.5, Math.min(0.5, interaction.dragPitch + interaction.velPitch));
      }
    };

    const onPointerDown = (event: PointerEvent) => {
      if (variant !== "hero") return;
      interaction.dragging = true;
      interaction.lastX = event.clientX;
      interaction.lastY = event.clientY;
    };

    const onPointerUp = () => {
      interaction.dragging = false;
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    if (variant === "hero") {
      host.addEventListener("pointerdown", onPointerDown);
      window.addEventListener("pointerup", onPointerUp);
    }

    let cellSize = variant === "hero" ? 10 : 12;
    let cols = 80;
    let rows = 50;
    let width = 800;
    let height = 500;
    let dpr = 1;
    let pixelBuffer = new Uint8Array(cols * rows * 4);

    const resize = () => {
      width = host.clientWidth || 800;
      height = host.clientHeight || 500;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      displayCanvas.width = Math.floor(width * dpr);
      displayCanvas.height = Math.floor(height * dpr);
      displayCanvas.style.width = `${width}px`;
      displayCanvas.style.height = `${height}px`;

      cellSize = width < 640 ? 9 : variant === "hero" ? 10 : 11;
      cols = Math.max(24, Math.floor(width / cellSize));
      rows = Math.max(18, Math.floor(height / cellSize));
      sampleCanvas.width = cols;
      sampleCanvas.height = rows;
      pixelBuffer = new Uint8Array(cols * rows * 4);

      if (renderer) {
        renderer.setSize(cols, rows, false);
      }
      camera.aspect = width / height;
      if (variant === "hero") {
        sculpture.position.x = width < 980 ? 0 : 1.75;
        sculpture.position.y = width < 980 ? -0.15 : 0.05;
        sculpture.scale.setScalar(width < 640 ? 0.74 : width < 980 ? 0.85 : 0.96);
      } else {
        sculpture.position.set(0, -0.05, 0);
        sculpture.scale.setScalar(0.84);
      }
      camera.updateProjectionMatrix();
    };
    resize();

    const observer =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(resize);
    observer?.observe(host);

    const drawStaticFallback = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.06)";
      ctx.lineWidth = 1;
      for (let x = 0; x < width; x += 28) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
      }
      for (let y = 0; y < height; y += 28) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }
    };

    const renderFrame = (elapsed: number) => {
      if (!renderer) {
        drawStaticFallback();
        return;
      }

      interaction.pointerX += (interaction.targetX - interaction.pointerX) * 0.07;
      interaction.pointerY += (interaction.targetY - interaction.pointerY) * 0.07;
      if (!interaction.dragging) {
        interaction.dragYaw += interaction.velYaw;
        interaction.dragPitch = Math.max(-0.5, Math.min(0.5, interaction.dragPitch + interaction.velPitch));
        interaction.velYaw *= 0.94;
        interaction.velPitch *= 0.94;
      }

      keyLight.position.x = 3.5 + interaction.pointerX * 3.5;
      keyLight.position.y = 4.5 + interaction.pointerY * 2.5;

      const tilt = Math.sin(elapsed * 0.75) * 0.085;
      beamGroup.rotation.z = tilt;
      leftPan.rotation.z = -tilt;
      rightPan.rotation.z = -tilt;

      ring.rotation.z = elapsed * 0.22;
      for (let i = 0; i < plaques.length; i++) {
        const plaque = plaques[i]!;
        const angle = (i / plaques.length) * Math.PI * 2 + elapsed * 0.28;
        plaque.position.set(
          Math.cos(angle) * 2.65,
          Math.sin(elapsed * 0.8 + i) * 0.65,
          Math.sin(angle) * 2.65,
        );
        plaque.lookAt(0, 0, 0);
      }

      const scrollTilt = Math.min(0.35, (window.scrollY || 0) / 1400);
      sculpture.rotation.y =
        elapsed * 0.26 + interaction.dragYaw + interaction.pointerX * 0.35;
      sculpture.rotation.x =
        0.1 + interaction.dragPitch + interaction.pointerY * 0.18 - scrollTilt;

      const activeMode = modeRef.current;

      if (activeMode === "wireframe") {
        wireframeGroup.visible = true;
        renderer.setSize(Math.floor(width * dpr), Math.floor(height * dpr), false);
        renderer.render(scene, camera);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, displayCanvas.width, displayCanvas.height);
        // Subtle blueprint grid under crisp 3D wireframe
        ctx.strokeStyle = "rgba(122, 226, 194, 0.05)";
        ctx.lineWidth = 1;
        const step = 36 * dpr;
        for (let x = 0; x < displayCanvas.width; x += step) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, displayCanvas.height);
          ctx.stroke();
        }
        for (let y = 0; y < displayCanvas.height; y += step) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(displayCanvas.width, y);
          ctx.stroke();
        }
        ctx.drawImage(sampleCanvas, 0, 0);
        return;
      }

      wireframeGroup.visible = false;
      if (sampleCanvas.width !== cols || sampleCanvas.height !== rows) {
        renderer.setSize(cols, rows, false);
      }
      renderer.render(scene, camera);

      const gl = renderer.getContext();
      gl.readPixels(0, 0, cols, rows, gl.RGBA, gl.UNSIGNED_BYTE, pixelBuffer);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      // Subtle blueprint matrix backdrop lines
      ctx.strokeStyle = "rgba(255, 255, 255, 0.032)";
      ctx.lineWidth = 1;
      for (let gx = 0; gx < cols; gx += 4) {
        ctx.beginPath();
        ctx.moveTo(gx * cellSize, 0);
        ctx.lineTo(gx * cellSize, height);
        ctx.stroke();
      }
      for (let gy = 0; gy < rows; gy += 4) {
        ctx.beginPath();
        ctx.moveTo(0, gy * cellSize);
        ctx.lineTo(width, gy * cellSize);
        ctx.stroke();
      }

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `600 ${Math.max(8, cellSize)}px "JetBrains Mono", ui-monospace, monospace`;

      for (let row = 0; row < rows; row++) {
        // WebGL readPixels is bottom-up
        const srcRow = rows - 1 - row;
        for (let col = 0; col < cols; col++) {
          const idx = (srcRow * cols + col) * 4;
          const r = pixelBuffer[idx]!;
          const g = pixelBuffer[idx + 1]!;
          const b = pixelBuffer[idx + 2]!;
          const a = pixelBuffer[idx + 3]!;
          if (a < 18) continue;

          const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
          const x = col * cellSize;
          const y = row * cellSize;
          const cx = x + cellSize * 0.5;
          const cy = y + cellSize * 0.5;
          const isWarm = r > g * 1.06 && r > b * 1.18;

          if (activeMode === "dither") {
            const threshold = (BAYER_4X4[row % 4]![col % 4]! + 0.5) / 16;
            if (lum > threshold) {
              const boxSize = Math.max(2, cellSize - 2);
              ctx.fillStyle = isWarm
                ? `rgba(235, 178, 84, ${0.42 + lum * 0.55})`
                : `rgba(242, 241, 234, ${0.32 + lum * 0.62})`;
              ctx.fillRect(x + 1, y + 1, boxSize, boxSize);
              if (lum < 0.72) {
                ctx.fillStyle = "rgba(8, 28, 22, 0.82)";
                ctx.fillRect(cx - 1.2, cy - 1.2, 2.4, 2.4);
              }
            } else if (lum > 0.12) {
              ctx.strokeStyle = "rgba(92, 206, 173, 0.35)";
              ctx.strokeRect(x + 1.5, y + 1.5, cellSize - 3, cellSize - 3);
            }
          } else {
            // Hybrid ASCII + Dithered Square Matrix (inspired by user's low-fi references)
            const threshold = (BAYER_4X4[row % 4]![col % 4]! + 0.5) / 16;
            if (lum > 0.58) {
              const charIdx = Math.min(
                ASCII_RAMP.length - 1,
                Math.floor(lum * (ASCII_RAMP.length - 1)),
              );
              const ch = ASCII_RAMP[charIdx]!;
              ctx.fillStyle = isWarm
                ? `rgba(242, 187, 94, ${0.65 + lum * 0.35})`
                : `rgba(246, 244, 236, ${0.58 + lum * 0.4})`;
              ctx.fillText(ch, cx, cy);
            } else if (lum > threshold * 0.82) {
              const size = Math.max(2, cellSize - 2.5);
              ctx.strokeStyle = isWarm
                ? "rgba(229, 164, 62, 0.7)"
                : "rgba(96, 211, 178, 0.55)";
              ctx.lineWidth = 1;
              ctx.strokeRect(x + 1.25, y + 1.25, size, size);
              ctx.fillStyle = isWarm
                ? "rgba(242, 187, 94, 0.75)"
                : "rgba(235, 244, 240, 0.65)";
              ctx.fillRect(cx - 1, cy - 1, 2, 2);
            }
          }
        }
      }
    };

    if (reducedMotion) {
      renderFrame(0.8);
    }

    let rafId = 0;
    const start = performance.now();
    const tick = (now: number) => {
      renderFrame((now - start) / 1000);
      rafId = window.requestAnimationFrame(tick);
    };

    if (!reducedMotion) {
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      observer?.disconnect();
      window.removeEventListener("pointermove", onPointerMove);
      if (variant === "hero") {
        host.removeEventListener("pointerdown", onPointerDown);
        window.removeEventListener("pointerup", onPointerUp);
      }
      for (const item of disposables) item.dispose();
      renderer?.dispose();
      if (displayCanvas.parentNode === host) {
        host.removeChild(displayCanvas);
      }
    };
  }, [variant]);

  return (
    <div
      ref={hostRef}
      className={variant === "hero" ? "hero-canvas-layer is-interactive" : "hero-canvas-layer"}
      aria-hidden="true"
    />
  );
}
