/* ============================================================
   ARAM EVENTS — Reusable 3D Concert Stage Backdrop (concert-3d-bg.js)
   Used across Booking Summary, UPI Payment, Payment Under Review,
   Success/Ticket, Failure/Retry, and Admin Verification Dashboard.
   ============================================================ */

'use strict';

(function () {
  const MODE_THEMES = {
    details:  { primary: 0x7c3aed, secondary: 0x06b6d4, accent: 0xe879f9, speed: 1.0 },
    payment:  { primary: 0x3b82f6, secondary: 0x7c3aed, accent: 0x06b6d4, speed: 1.1 },
    pending:  { primary: 0x8b5cf6, secondary: 0xf59e0b, accent: 0x06b6d4, speed: 1.35 },
    success:  { primary: 0x10b981, secondary: 0x06b6d4, accent: 0xe879f9, speed: 1.2 },
    rejected: { primary: 0xef4444, secondary: 0xf97316, accent: 0xe879f9, speed: 0.85 },
    admin:    { primary: 0x6366f1, secondary: 0x7c3aed, accent: 0x06b6d4, speed: 0.7 }
  };

  let activeTheme = MODE_THEMES.details;
  let spotA, spotB, knot, ring1, ring2, ring3, particles;

  window.setConcert3DMode = function (mode) {
    const t = MODE_THEMES[mode] || MODE_THEMES.details;
    activeTheme = t;
    if (spotA) spotA.color.setHex(t.primary);
    if (spotB) spotB.color.setHex(t.secondary);
    if (knot && knot.material) {
      knot.material.color.setHex(t.primary);
      knot.material.emissive.setHex(t.primary);
    }
    if (ring1 && ring1.material) ring1.material.color.setHex(t.secondary);
    if (ring2 && ring2.material) ring2.material.color.setHex(t.accent);
    if (ring3 && ring3.material) ring3.material.color.setHex(t.primary);
  };

  function initConcertBackdrop() {
    const canvas = document.getElementById('bh-stage-canvas');
    if (!canvas) return;
    const mode = canvas.dataset.mode || 'details';
    activeTheme = MODE_THEMES[mode] || MODE_THEMES.details;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (typeof THREE === 'undefined' || reduced) {
      canvas.style.background = 'radial-gradient(ellipse at 50% 35%, #1a063b 0%, #020008 75%)';
      return;
    }

    const W = window.innerWidth;
    const H = window.innerHeight;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setSize(W, H);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x020008, 1);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x050114, 0.026);
    const camera = new THREE.PerspectiveCamera(58, W / H, 0.1, 200);
    camera.position.set(0, 0, 18);

    scene.add(new THREE.AmbientLight(0x2e1065, 0.9));
    spotA = new THREE.PointLight(activeTheme.primary, 3.2, 45);
    spotA.position.set(-7, 7, 7);
    scene.add(spotA);

    spotB = new THREE.PointLight(activeTheme.secondary, 2.6, 45);
    spotB.position.set(8, -5, 8);
    scene.add(spotB);

    const spotC = new THREE.PointLight(0xe879f9, 1.8, 35);
    spotC.position.set(0, 9, -4);
    scene.add(spotC);

    // Volumetric spotlight cones
    const coneMat = new THREE.MeshBasicMaterial({
      color: 0x7c3aed, transparent: true, opacity: 0.08, side: THREE.DoubleSide, depthWrite: false
    });
    [[-6, 4, -5, 0.32], [6, 4, -5, -0.32]].forEach(([x, y, z, rz]) => {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(2.8, 14, 24, 1, true), coneMat);
      cone.position.set(x, y, z);
      cone.rotation.z = rz;
      scene.add(cone);
    });

    // Floating metallic torus knot
    knot = new THREE.Mesh(
      new THREE.TorusKnotGeometry(2.6, 0.42, 160, 18, 3, 5),
      new THREE.MeshStandardMaterial({
        color: activeTheme.primary, metalness: 0.9, roughness: 0.12,
        emissive: activeTheme.primary, emissiveIntensity: 0.35
      })
    );
    knot.position.set(0, 0, -4);
    scene.add(knot);

    // Concentric stage rings
    const makeRing = (r, c, tilt) => {
      const m = new THREE.Mesh(
        new THREE.TorusGeometry(r, 0.035, 16, 110),
        new THREE.MeshStandardMaterial({ color: c, metalness: 0.85, roughness: 0.15, emissive: c, emissiveIntensity: 0.4 })
      );
      m.position.set(0, 0, -4);
      m.rotation.x = tilt;
      scene.add(m);
      return m;
    };
    ring1 = makeRing(4.2, activeTheme.secondary, 0.5);
    ring2 = makeRing(5.6, activeTheme.accent, -0.6);
    ring3 = makeRing(7.0, activeTheme.primary, 0.85);

    // Orbiting musical octahedra
    const orbiters = [];
    for (let i = 0; i < 6; i++) {
      const m = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.32, 0),
        new THREE.MeshStandardMaterial({ color: i % 2 ? 0x06b6d4 : 0xe879f9, metalness: 0.9, roughness: 0.1 })
      );
      m.userData = { angle: (i / 6) * Math.PI * 2, radius: 6.2 + (i % 2) * 1.4, speed: 0.35 + i * 0.06 };
      scene.add(m);
      orbiters.push(m);
    }

    // Glowing particle field
    const count = 380;
    const pos = new Float32Array(count * 3);
    const cols = new Float32Array(count * 3);
    const pal = [new THREE.Color(0x7c3aed), new THREE.Color(0x06b6d4), new THREE.Color(0xe879f9), new THREE.Color(0xffffff)];
    for (let i = 0; i < count; i++) {
      const r = 7 + Math.random() * 14;
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      pos[i * 3] = r * Math.sin(ph) * Math.cos(th);
      pos[i * 3 + 1] = r * Math.sin(ph) * Math.sin(th);
      pos[i * 3 + 2] = r * Math.cos(ph) - 2;
      const c = pal[i % pal.length];
      cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    pGeo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    particles = new THREE.Points(pGeo, new THREE.PointsMaterial({ size: 0.08, vertexColors: true, transparent: true, opacity: 0.72 }));
    scene.add(particles);

    let mx = 0, my = 0, tx = 0, ty = 0;
    document.addEventListener('mousemove', e => {
      mx = (e.clientX / window.innerWidth - 0.5) * 2;
      my = -(e.clientY / window.innerHeight - 0.5) * 2;
    }, { passive: true });

    window.addEventListener('resize', () => {
      const w = window.innerWidth, h = window.innerHeight;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });

    let t = 0, running = true;
    const tick = () => {
      if (!running) return;
      requestAnimationFrame(tick);
      t += 0.008 * activeTheme.speed;
      tx += (mx - tx) * 0.03;
      ty += (my - ty) * 0.03;
      camera.position.x += (tx * 1.4 - camera.position.x) * 0.05;
      camera.position.y += (ty * 1.0 - camera.position.y) * 0.05;
      camera.lookAt(0, 0, -3);

      knot.rotation.x = t * 0.28;
      knot.rotation.y = t * 0.45;
      ring1.rotation.y = t * 0.35;
      ring2.rotation.z = -t * 0.25;
      ring3.rotation.x = 0.85 + Math.sin(t * 0.5) * 0.25;

      orbiters.forEach((m, i) => {
        m.userData.angle += 0.008 * m.userData.speed;
        m.position.set(
          Math.cos(m.userData.angle) * m.userData.radius,
          Math.sin(t + i) * 1.6,
          Math.sin(m.userData.angle) * (m.userData.radius * 0.45) - 3
        );
        m.rotation.x += 0.02;
        m.rotation.y += 0.02;
      });

      particles.rotation.y = t * 0.04;
      renderer.render(scene, camera);
    };
    tick();

    document.addEventListener('visibilitychange', () => {
      running = !document.hidden;
      if (running) tick();
    });
  }

  document.addEventListener('DOMContentLoaded', initConcertBackdrop);
})();
