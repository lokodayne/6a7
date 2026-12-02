import React, { useEffect, useRef } from "react";
import * as THREE from "three";

export default function Background3D({ animated = true }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        powerPreference: "low-power"
      });
    } catch {
      return undefined;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(window.innerWidth, window.innerHeight, false);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 100);
    camera.position.set(0, 0, 12);

    const ambientLight = new THREE.AmbientLight(0xdbeafe, 1.15);
    scene.add(ambientLight);
    const keyLight = new THREE.DirectionalLight(0xffffff, 0.95);
    keyLight.position.set(6, 9, 10);
    scene.add(keyLight);

    const lightPalette = [0x2f9bf0, 0x8b7cf6, 0x38bdf8, 0x60a5fa, 0xa78bfa];
    const darkPalette = [0x38bdf8, 0xa78bfa, 0x60a5fa, 0x818cf8, 0x7dd3fc];

    /* Subtle Sky-Blue & Pastel-Lavender floating polyhedra (< 200 triangles total, zero lag) */
    const specs = [
      { geo: new THREE.IcosahedronGeometry(1.12, 0), opacityLight: 0.14, opacityDark: 0.2, pos: [-5.6, 2.5, -2.5], speed: 0.45 },
      { geo: new THREE.TorusGeometry(0.92, 0.2, 10, 26), opacityLight: 0.15, opacityDark: 0.22, pos: [5.6, 2.2, -3.2], speed: 0.35 },
      { geo: new THREE.OctahedronGeometry(0.86, 0), opacityLight: 0.12, opacityDark: 0.18, pos: [-4.9, -2.9, -1.8], speed: 0.5 },
      { geo: new THREE.IcosahedronGeometry(0.68, 0), opacityLight: 0.14, opacityDark: 0.22, pos: [4.8, -2.6, -1.5], speed: 0.42 },
      { geo: new THREE.TorusGeometry(0.56, 0.14, 8, 22), opacityLight: 0.12, opacityDark: 0.18, pos: [0.5, 3.8, -4.6], speed: 0.32 }
    ];

    const meshes = specs.map((item, idx) => {
      const mat = new THREE.MeshPhongMaterial({
        color: lightPalette[idx],
        shininess: 95,
        specular: 0xffffff,
        transparent: true,
        opacity: item.opacityLight,
        flatShading: true
      });
      const mesh = new THREE.Mesh(item.geo, mat);
      mesh.position.set(item.pos[0], item.pos[1], item.pos[2]);
      mesh.userData = {
        baseX: item.pos[0],
        baseY: item.pos[1],
        phase: idx * 1.25,
        speed: item.speed,
        opacityLight: item.opacityLight,
        opacityDark: item.opacityDark
      };
      scene.add(mesh);
      return mesh;
    });

    const applyTheme = () => {
      const dark = document.documentElement.dataset.theme === "dark";
      ambientLight.color.setHex(dark ? 0x60a5fa : 0xdbeafe);
      ambientLight.intensity = dark ? 0.95 : 1.15;
      meshes.forEach((m, idx) => {
        m.material.color.setHex(dark ? darkPalette[idx] : lightPalette[idx]);
        m.material.opacity = dark ? m.userData.opacityDark : m.userData.opacityLight;
      });
      renderer.render(scene, camera);
    };
    applyTheme();

    const themeObs = new MutationObserver(applyTheme);
    themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-accent"] });

    let resizeTimer = null;
    const onResize = () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        camera.aspect = window.innerWidth / window.innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(window.innerWidth, window.innerHeight, false);
        renderer.render(scene, camera);
      }, 140);
    };
    window.addEventListener("resize", onResize);

    let rafId = 0;
    let lastDraw = 0;
    if (animated && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const tick = (now) => {
        rafId = requestAnimationFrame(tick);
        if (document.hidden || now - lastDraw < 32) return;
        lastDraw = now;
        const t = now * 0.00075;
        for (let i = 0; i < meshes.length; i++) {
          const m = meshes[i];
          const d = m.userData;
          m.rotation.x = t * d.speed + d.phase;
          m.rotation.y = t * d.speed * 1.25 + d.phase;
          m.position.y = d.baseY + Math.sin(t * 1.1 + d.phase) * 0.42;
        }
        renderer.render(scene, camera);
      };
      rafId = requestAnimationFrame(tick);
    }

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      themeObs.disconnect();
      window.clearTimeout(resizeTimer);
      window.removeEventListener("resize", onResize);
      meshes.forEach((m) => {
        m.geometry.dispose();
        m.material.dispose();
      });
      renderer.dispose();
    };
  }, [animated]);

  return (
    <div className="bg-stage" aria-hidden="true">
      <div className="bg-orb bg-orb-1" />
      <div className="bg-orb bg-orb-2" />
      <div className="bg-grid" />
      <canvas id="bg-canvas" ref={canvasRef} />
    </div>
  );
}
