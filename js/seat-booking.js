/* ============================================================
   ARAM EVENTS — Complete Ultra-Realistic 3D Virtual Theatre Engine
   6 Theatre Styles, 12 Camera Modes, Exterior, Backstage,
   Control Room, Facilities, InstancedMesh 240 Seats & Guided Tour
   ============================================================ */

'use strict';

(function () {
  const $ = (sel, ctx) => (ctx || document).querySelector(sel);

  const HAS_THREE = typeof THREE !== 'undefined';
  const COLOR_AVAILABLE = HAS_THREE ? new THREE.Color(0x10b981) : null;
  const COLOR_BOOKED    = HAS_THREE ? new THREE.Color(0xef4444) : null;
  const COLOR_SELECTED  = HAS_THREE ? new THREE.Color(0x3b82f6) : null;
  const COLOR_HOVER     = HAS_THREE ? new THREE.Color(0x38bdf8) : null;

  const CAMERA_VIEWS = {
    overview:    { pos: [0, 23, 33],      target: [0, 2.5, -2],   label: 'Main Auditorium Overview' },
    entrance:    { pos: [0, 5.5, 54],     target: [0, 4.5, 36],   label: 'Exterior Grand Entrance' },
    orbit360:    { pos: [22, 18, 22],     target: [0, 3.0, -4],   label: '360° Theatre Exploration' },
    walkthrough: { pos: [0, 2.1, 39],     target: [0, 2.1, 10],   label: 'First-Person Walkthrough' },
    drone:       { pos: [0, 44, 6],       target: [0, 1.0, -2],   label: 'Overhead Drone View' },
    stage:       { pos: [0, 5.2, 10],     target: [0, 4.2, -16],  label: 'Stage Close-Up' },
    ground:      { pos: [0, 3.6, 12],     target: [0, 3.0, -14],  label: 'Ground-Floor Seating' },
    balcony:     { pos: [0, 14.5, 29],    target: [0, 3.2, -12],  label: 'Grand Balcony View' },
    vip:         { pos: [-11.5, 6.2, 4.5],target: [0, 2.5, -13],  label: 'VIP Private Box & Lounge' },
    controlroom: { pos: [0, 12.8, 31.2],  target: [0, 12.0, 14.0], label: 'Technical Control Room' },
    backstage:   { pos: [0, 4.8, -32.0],  target: [0, 1.5, -26.5], label: 'Backstage & Green Rooms' },
    seat:        { pos: [0, 2.5, -2],     target: [0, 4.5, -18],  label: 'Seat-Level Perspective' },
    cutaway:     { pos: [34, 22, 14],     target: [0, 4.0, 2],    label: 'Architectural Cutaway' }
  };

  const STYLE_PALETTES = {
    royal:        { name: 'Royal Grand Theatre',   bg: 0x05010e, fog: 0x05010e, spot1: 0xa855f7, spot2: 0xf59e0b, trim: 0xfbbf24, screenA: '#2e064f', screenB: '#701a75', screenC: '#451a03', curtains: true,  curtainColor: 0x58061e, goldAccents: true },
    arena360:     { name: 'Futuristic 360 Arena',  bg: 0x010714, fog: 0x010714, spot1: 0x06b6d4, spot2: 0x3b82f6, trim: 0x22d3ee, screenA: '#020617', screenB: '#0369a1', screenC: '#1e1b4b', curtains: false, curtainColor: 0x0f172a, arenaRing: true },
    holographic:  { name: 'Holographic Theatre',   bg: 0x000a14, fog: 0x000a14, spot1: 0x22d3ee, spot2: 0x8b5cf6, trim: 0x38bdf8, screenA: '#001529', screenB: '#0284c7', screenC: '#312e81', curtains: false, curtainColor: 0x0f172a },
    amphitheatre: { name: 'Open-Air Amphitheatre', bg: 0x1a0b24, fog: 0x1a0b24, spot1: 0xf97316, spot2: 0xe879f9, trim: 0xfdba74, screenA: '#431407', screenB: '#9a3412', screenC: '#4c1d95', curtains: false, curtainColor: 0x431407, openSky: true },
    art:          { name: 'Immersive Art Theatre', bg: 0x0d0312, fog: 0x0d0312, spot1: 0xec4899, spot2: 0xf59e0b, trim: 0xf472b6, screenA: '#3b0764', screenB: '#9d174d', screenC: '#78350f', curtains: true,  curtainColor: 0x701a75, mirrored: true },
    convention:   { name: 'Convention Mega Hall',  bg: 0x030612, fog: 0x030612, spot1: 0x6366f1, spot2: 0x06b6d4, trim: 0x818cf8, screenA: '#0f172a', screenB: '#312e81', screenC: '#083344', curtains: false, curtainColor: 0x1e293b }
  };

  function makeSignTexture(text, bgHex = '#0f172a', fgHex = '#67e8f9', subText = '') {
    try {
      const c = document.createElement('canvas');
      c.width = 768; c.height = 160;
      const ctx = c.getContext('2d');
      if (!ctx) return null;
      ctx.fillStyle = bgHex; ctx.fillRect(0, 0, 768, 160);
      ctx.strokeStyle = fgHex; ctx.lineWidth = 5; ctx.strokeRect(6, 6, 756, 148);
      ctx.fillStyle = fgHex;
      const fontSize = text.length > 32 ? 26 : (text.length > 22 ? 32 : 38);
      ctx.font = `bold ${fontSize}px sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(text, 384, subText ? 58 : 80);
      if (subText) {
        ctx.fillStyle = '#e2e8f0';
        const subSize = subText.length > 30 ? 22 : 26;
        ctx.font = `600 ${subSize}px sans-serif`;
        ctx.fillText(subText, 384, 114);
      }
      return new THREE.CanvasTexture(c);
    } catch (e) {
      console.warn('[SeatBooking3D] Sign texture fallback used:', e);
      return null;
    }
  }

  function make3DArchSign(text, width, height, bgHex = '#090418', fgHex = '#67e8f9', subText = '') {
    const g = new THREE.Group();
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.85, roughness: 0.25 });
    const tex = makeSignTexture(text, bgHex, fgHex, subText);
    const faceMat = new THREE.MeshStandardMaterial({
      map: tex,
      emissive: new THREE.Color(fgHex),
      emissiveIntensity: 0.22,
      roughness: 0.3
    });
    const backing = new THREE.Mesh(new THREE.BoxGeometry(width, height, 0.14), frameMat);
    const front = new THREE.Mesh(new THREE.PlaneGeometry(width - 0.1, height - 0.08), faceMat);
    front.position.z = 0.075;
    const back = new THREE.Mesh(new THREE.PlaneGeometry(width - 0.1, height - 0.08), faceMat);
    back.position.z = -0.075;
    back.rotation.y = Math.PI;
    g.add(backing, front, back);
    return g;
  }

  class CompleteVirtualTheatre {
    constructor() {
      this.slug = new URLSearchParams(window.location.search).get('slug') || 'bharadwaj-autograph';
      this.config = null;
      this.tc = null;
      this.style = STYLE_PALETTES.royal;
      this.selectedIds = new Set();
      this.lastSelectedSeatId = null;
      this.hoveredIdx = -1;
      this.seatLayouts = [];
      this.seatIndexById = new Map();
      this.stageAnimators = [];
      this.highQuality = window.innerWidth > 768;
      this.lightingMode = 'performance';
      this.cameraMode = 'overview';
      this.tourActive = false;
      this.tourTimer = null;
      this.keys = new Set();

      this.scene = null;
      this.camera = null;
      this.renderer = null;
      this.controls = null;
      this.raycaster = null;
      this.pointer = null;
      this.targetCamPos = null;
      this.targetLookAt = null;
      this.outerShellGroup = HAS_THREE ? new THREE.Group() : null;
      this.ambientLight = null;
      this.keyLight = null;
      this.dummy = HAS_THREE ? new THREE.Object3D() : null;
    }

    async init() {
      try {
        const res = await fetch(`/api/seat-booking/config?slug=${encodeURIComponent(this.slug)}`);
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error(data.message || 'Unable to load 3D theatre.');
        this.config = data;
        this.tc = data.theatreConfig || { theatreStyle: 'royal', stageTheme: 'music', lightingMode: 'performance' };
        this.style = STYLE_PALETTES[this.tc.theatreStyle] || STYLE_PALETTES.royal;
        this.lightingMode = this.tc.lightingMode || 'performance';

        this.renderHeaderAndLegend();
        this.initThreeTheatre();
        this.bindUI();
      } catch (err) {
        this.showError(err.message || 'Failed to load 3D theatre.');
      } finally {
        const loader = $('#sb-loader');
        if (loader) {
          loader.classList.add('hidden');
          setTimeout(() => { loader.style.display = 'none'; }, 450);
        }
      }
    }

    renderHeaderAndLegend() {
      const ev = this.config.event;
      document.title = `3D Theatre — ${ev.name} | Aram Events`;
      if ($('#sb-event-name')) $('#sb-event-name').textContent = ev.name;
      if ($('#sb-summary-event')) $('#sb-summary-event').textContent = ev.name;
      if ($('#sb-event-meta')) $('#sb-event-meta').textContent = `${this.style.name} · ${ev.date} · ${ev.venue}`;
      if ($('#sb-style-badge')) $('#sb-style-badge').textContent = `Step 1 of 4 · ${this.style.name}`;
      if ($('#sb-back-link')) $('#sb-back-link').href = `/event?slug=${encodeURIComponent(ev.slug)}`;
      if ($('#sb-quality-btn')) $('#sb-quality-btn').textContent = this.highQuality ? 'HQ' : 'Eco';

      const catBar = $('#sb-cat-bar');
      if (catBar) {
        catBar.innerHTML = this.config.categories.map(c => `
          <span class="sb-cat-pill">
            <i class="sb-cat-swatch" style="background:${c.color}"></i>
            ${c.name} ₹${c.price.toLocaleString('en-IN')}
          </span>
        `).join('');
      }
    }

    initThreeTheatre() {
      const canvas = $('#sb-canvas');
      if (!canvas || typeof THREE === 'undefined') {
        this.showError('WebGL / Three.js is unavailable in this browser.');
        return;
      }

      const w = canvas.clientWidth || window.innerWidth;
      const h = canvas.clientHeight || window.innerHeight - 68;

      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: this.highQuality, powerPreference: 'high-performance' });
      this.renderer.setSize(w, h);
      this.renderer.setPixelRatio(this.highQuality ? Math.min(window.devicePixelRatio, 2) : 1);
      this.renderer.shadowMap.enabled = this.highQuality;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(this.style.bg);
      this.scene.fog = new THREE.FogExp2(this.style.fog, 0.0085);
      this.scene.add(this.outerShellGroup);

      this.camera = new THREE.PerspectiveCamera(48, w / h, 0.1, 280);
      this.camera.position.set(...CAMERA_VIEWS.overview.pos);

      if (typeof THREE.OrbitControls !== 'undefined') {
        this.controls = new THREE.OrbitControls(this.camera, canvas);
        this.controls.enableDamping = true;
        this.controls.dampingFactor = 0.07;
        this.controls.target.set(...CAMERA_VIEWS.overview.target);
        this.controls.minDistance = 3;
        this.controls.maxDistance = 75;
        this.controls.maxPolarAngle = Math.PI / 2 - 0.03;
      }

      this.raycaster = new THREE.Raycaster();
      this.pointer = new THREE.Vector2();

      this.buildLights();
      this.buildExteriorAndLobby();
      this.buildAuditoriumAndBalconies();
      this.buildBackstageAndControlRoom();
      this.buildStageAndLEDs();
      this.buildCategoryPropsAndStyleFeatures();
      this.buildInstancedSeats();
      this.buildAtmosphereParticles();
      this.applyLightingMode();

      window.addEventListener('resize', () => {
        const nw = canvas.clientWidth || window.innerWidth;
        const nh = canvas.clientHeight || window.innerHeight - 68;
        this.camera.aspect = nw / nh;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(nw, nh);
      });

      let t = 0;
      const animate = () => {
        requestAnimationFrame(animate);
        t += 0.016;

        if (this.cameraMode === 'orbit360' && this.controls) {
          const r = 30;
          this.camera.position.x = Math.cos(t * 0.22) * r;
          this.camera.position.z = Math.sin(t * 0.22) * r;
          this.camera.position.y = 18;
          this.controls.target.set(0, 3, -2);
        } else if (this.targetCamPos && this.targetLookAt && this.controls) {
          this.camera.position.lerp(this.targetCamPos, 0.08);
          this.controls.target.lerp(this.targetLookAt, 0.08);
          if (this.camera.position.distanceTo(this.targetCamPos) < 0.08) {
            this.targetCamPos = null;
            this.targetLookAt = null;
          }
        }

        if (this.cameraMode === 'walkthrough' && this.controls) {
          const speed = 0.22;
          const fwd = new THREE.Vector3();
          this.camera.getWorldDirection(fwd);
          fwd.y = 0; fwd.normalize();
          const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
          const mv = new THREE.Vector3();
          if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) mv.addScaledVector(fwd, speed);
          if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) mv.addScaledVector(fwd, -speed);
          if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) mv.addScaledVector(right, -speed);
          if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) mv.addScaledVector(right, speed);
          if (mv.lengthSq() > 0) { this.camera.position.add(mv); this.controls.target.add(mv); }
        }

        this.stageAnimators.forEach(fn => fn(t));
        if (this.controls) this.controls.update();
        this.renderer.render(this.scene, this.camera);
      };
      animate();
    }

    buildLights() {
      this.ambientLight = new THREE.AmbientLight(0xd8b4fe, 0.58);
      this.scene.add(this.ambientLight);

      this.keyLight = new THREE.DirectionalLight(0xffffff, 0.85);
      this.keyLight.position.set(14, 30, 24);
      if (this.highQuality) {
        this.keyLight.castShadow = true;
        this.keyLight.shadow.mapSize.set(1024, 1024);
      }
      this.scene.add(this.keyLight);

      const spot1 = new THREE.SpotLight(this.style.spot1, 2.7, 60, Math.PI / 4, 0.45);
      spot1.position.set(-10, 15, -7);
      spot1.target.position.set(0, 1.5, -15);
      this.scene.add(spot1, spot1.target);

      const spot2 = new THREE.SpotLight(this.style.spot2, 2.4, 60, Math.PI / 4, 0.45);
      spot2.position.set(10, 15, -7);
      spot2.target.position.set(0, 1.5, -15);
      this.scene.add(spot2, spot2.target);

      const extLight = new THREE.PointLight(0x67e8f9, 1.8, 36);
      extLight.position.set(0, 8, 44);
      this.scene.add(extLight);
    }

    applyLightingMode() {
      if (!this.ambientLight || !this.keyLight) return;
      if (this.lightingMode === 'night') {
        this.ambientLight.intensity = 0.28;
        this.keyLight.intensity = 0.45;
      } else if (this.lightingMode === 'daylight') {
        this.ambientLight.intensity = 1.05;
        this.keyLight.intensity = 1.25;
      } else {
        this.ambientLight.intensity = 0.58;
        this.keyLight.intensity = 0.85;
      }
      const btn = $('#sb-lighting-btn');
      if (btn) btn.textContent = this.lightingMode === 'night' ? '🌙 Night' : (this.lightingMode === 'daylight' ? '☀ Bright' : '⚡ Performance');
    }

    buildExteriorAndLobby() {
      // Exterior Plaza & Entrance Surroundings (z = 36 .. 56)
      const plaza = new THREE.Mesh(
        new THREE.PlaneGeometry(66, 26),
        new THREE.MeshStandardMaterial({ color: 0x0b0718, roughness: 0.4, metalness: 0.3 })
      );
      plaza.rotation.x = -Math.PI / 2;
      plaza.position.set(0, 0.01, 46);
      this.scene.add(plaza);

      // Exterior Grand Portico Columns & Illuminated Aram Events Marquee
      const colMat = new THREE.MeshStandardMaterial({ color: 0x1e1b4b, metalness: 0.6, roughness: 0.3 });
      [-9, -4.5, 4.5, 9].forEach(x => {
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, 9.5, 16), colMat);
        col.position.set(x, 4.75, 40.5);
        this.scene.add(col);
      });
      const canopy = new THREE.Mesh(new THREE.BoxGeometry(22, 1.1, 5.5), colMat);
      canopy.position.set(0, 9.6, 39.5);
      const marquee = make3DArchSign('ARAM EVENTS', 9.6, 1.05, '#13092b', '#f59e0b', this.style.name.toUpperCase());
      marquee.position.set(0, 9.6, 42.32);

      // Inner Grand Entrance plaque mounted above portico entrance
      const grandEntPlaque = make3DArchSign('GRAND ENTRANCE', 4.0, 0.58, '#090418', '#67e8f9');
      grandEntPlaque.position.set(0, 4.8, 39.2);
      grandEntPlaque.rotation.y = Math.PI;
      this.scene.add(canopy, marquee, grandEntPlaque);

      // Rear Grand Lobby Facilities (z = 26 .. 38) — small illuminated 3D nameboards above each counter/entrance
      const deskMat = new THREE.MeshStandardMaterial({ color: 0x1e1b4b, roughness: 0.35, metalness: 0.5 });
      const glowMat = new THREE.MeshStandardMaterial({ color: 0x06b6d4, emissive: 0x06b6d4, emissiveIntensity: 0.5 });

      const addFacilityAbove = (x, z, w, d, label, color) => {
        const desk = new THREE.Mesh(new THREE.BoxGeometry(w, 1.2, d), deskMat);
        desk.position.set(x, 0.6, z);
        const strip = new THREE.Mesh(new THREE.BoxGeometry(w + 0.05, 0.12, d + 0.05), glowMat);
        strip.position.set(x, 1.22, z);
        const plaque = make3DArchSign(label, Math.min(w - 0.1, 3.2), 0.56, '#090418', color);
        plaque.position.set(x, 2.75, z);
        this.scene.add(desk, strip, plaque);
      };

      addFacilityAbove(0, 31.5, 4.6, 1.4, 'RECEPTION & TICKETS', '#67e8f9');
      addFacilityAbove(-4.8, 31.5, 2.8, 1.2, 'INFORMATION DESK', '#a78bfa');
      addFacilityAbove(-9.5, 30.0, 4.2, 1.4, 'REFRESHMENTS & CAFE', '#fbbf24');
      addFacilityAbove(9.5, 30.0, 4.2, 1.4, 'VIP & WAITING LOUNGE', '#e879f9');
      addFacilityAbove(-14.5, 25.5, 2.8, 1.1, 'RESTROOMS', '#94a3b8');
      addFacilityAbove(14.5, 25.5, 2.8, 1.1, 'EMERGENCY EXIT', '#ef4444');
      addFacilityAbove(-14.5, 31.5, 2.8, 1.1, 'FIRST AID CENTRE', '#34d399');

      // VIP Entrance portal sign (right concourse)
      const vipEntPlaque = make3DArchSign('VIP ENTRANCE', 2.8, 0.52, '#1e0547', '#e879f9');
      vipEntPlaque.position.set(11.2, 3.1, 26.5);
      this.scene.add(vipEntPlaque);

      const staffDoor = new THREE.Mesh(new THREE.BoxGeometry(0.18, 2.6, 1.6), new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.5 }));
      staffDoor.position.set(18.02, 1.3, -14.0);
      const staffPlaque = make3DArchSign('STAFF ACCESS', 2.4, 0.52, '#0f172a', '#f59e0b');
      staffPlaque.position.set(17.92, 3.05, -14.0);
      staffPlaque.rotation.y = -Math.PI / 2;
      this.scene.add(staffDoor, staffPlaque);

      // Digital Ticket Checking Scanners + Main Entrance & Main Auditorium Portal Header
      [-2.2, 0, 2.2].forEach(x => {
        const gate = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.35, 1.1), glowMat);
        gate.position.set(x, 0.68, 26.5);
        this.scene.add(gate);
      });
      [-3.4, 3.4].forEach(px => {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.4, 0.22), colMat);
        post.position.set(px, 1.7, 26.5);
        this.scene.add(post);
      });
      const audLintel = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.35, 0.3), colMat);
      audLintel.position.set(0, 3.45, 26.5);
      const audPlaque = make3DArchSign('MAIN AUDITORIUM', 3.4, 0.52, '#090418', '#67e8f9');
      audPlaque.position.set(0, 3.45, 26.74);
      const mainEntPlaque = make3DArchSign('MAIN ENTRANCE', 3.0, 0.48, '#090418', '#e2e8f0');
      mainEntPlaque.position.set(0, 3.45, 26.26);
      mainEntPlaque.rotation.y = Math.PI;
      this.scene.add(audLintel, audPlaque, mainEntPlaque);
    }

    buildAuditoriumAndBalconies() {
      const th = this.style;
      const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(54, 72),
        new THREE.MeshStandardMaterial({ color: 0x090415, roughness: 0.28, metalness: 0.55 })
      );
      floor.rotation.x = -Math.PI / 2;
      floor.position.z = 5;
      floor.receiveShadow = true;
      this.scene.add(floor);

      this.config.rows.filter(r => r.tier === 'floor').forEach((r, idx) => {
        const z = -6.0 + idx * 2.05;
        const y = idx * 0.34;
        const riser = new THREE.Mesh(
          new THREE.BoxGeometry(25, Math.max(0.24, y + 0.24), 1.88),
          new THREE.MeshStandardMaterial({ color: 0x120926, roughness: 0.8 })
        );
        riser.position.set(0, y / 2, z);
        riser.receiveShadow = true;
        this.scene.add(riser);
      });

      const walkMat = new THREE.MeshStandardMaterial({ color: th.trim, emissive: th.trim, emissiveIntensity: 0.42 });
      const centerAisle = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.05, 25), walkMat);
      centerAisle.position.set(0, 0.04, 5.5);
      this.scene.add(centerAisle);

      // Outer shell (hidden in Architectural Cutaway mode)
      const wallMat = new THREE.MeshStandardMaterial({ color: th.mirrored ? 0x1e293b : 0x0e0620, roughness: th.mirrored ? 0.1 : 0.65, metalness: th.mirrored ? 0.9 : 0.25 });
      const ribMat = new THREE.MeshStandardMaterial({ color: th.spot1, emissive: th.spot1, emissiveIntensity: 0.35, metalness: 0.8 });
      [-18.5, 18.5].forEach(x => {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(0.8, 17, 68), wallMat);
        wall.position.set(x, 8.5, 6);
        this.outerShellGroup.add(wall);
        for (let z = -16; z <= 32; z += 6) {
          const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.9, 16.5, 0.7), ribMat);
          pillar.position.set(x > 0 ? x - 0.5 : x + 0.5, 8.2, z);
          this.outerShellGroup.add(pillar);
        }
      });

      if (!th.openSky) {
        const trussMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.85, roughness: 0.25 });
        [-12, -4, 4, 12, 20].forEach(z => {
          const beam = new THREE.Mesh(new THREE.BoxGeometry(36, 0.42, 0.45), trussMat);
          beam.position.set(0, 16.2, z);
          this.outerShellGroup.add(beam);
        });
      }

      // Two Balconies + Side Staircases + VIP Private Boxes
      const deckMat = new THREE.MeshStandardMaterial({ color: 0x160b30, roughness: 0.45, metalness: 0.4 });
      const railMat = new THREE.MeshStandardMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.35, roughness: 0.1, metalness: 0.85 });

      // Lower Balcony (Level 01) — small illuminated nameboards above each section
      const b1 = new THREE.Mesh(new THREE.BoxGeometry(27, 0.6, 6.0), deckMat); b1.position.set(0, 5.4, 17.5);
      const r1 = new THREE.Mesh(new THREE.BoxGeometry(27, 0.8, 0.12), railMat); r1.position.set(0, 6.1, 14.55);
      [
        [-10.8, 'LEFT BALCONY', '#f59e0b'],
        [-5.4,  'LOWER BALCONY ENTRANCE', '#fbbf24'],
        [0,     'CENTRAL BALCONY', '#fbbf24'],
        [5.4,   'MIDDLE BALCONY ENTRANCE', '#f59e0b'],
        [10.8,  'RIGHT BALCONY', '#f59e0b']
      ].forEach(([bx, label, col]) => {
        const p = make3DArchSign(label, 3.1, 0.45, '#13092b', col);
        p.position.set(bx, 6.85, 14.42); p.rotation.y = Math.PI;
        this.scene.add(p);
      });
      const royalBalc = make3DArchSign('ROYAL BALCONY ENTRANCE', 3.4, 0.48, '#13092b', '#fbbf24');
      royalBalc.position.set(0, 5.4, 14.38); royalBalc.rotation.y = Math.PI;

      // Upper Balcony (Level 02) — small illuminated nameboards above each gallery
      const b2 = new THREE.Mesh(new THREE.BoxGeometry(27, 0.6, 6.0), deckMat); b2.position.set(0, 8.6, 22.8);
      const r2 = new THREE.Mesh(new THREE.BoxGeometry(27, 0.8, 0.12), railMat); r2.position.set(0, 9.3, 19.85);
      [
        [-10.2, 'PREMIUM GALLERY', '#eab308'],
        [-3.5,  'UPPER BALCONY ENTRANCE', '#67e8f9'],
        [3.5,   'GOLD GALLERY', '#f59e0b'],
        [10.2,  'STANDARD GALLERY', '#10b981']
      ].forEach(([bx, label, col]) => {
        const p = make3DArchSign(label, 3.2, 0.45, '#090418', col);
        p.position.set(bx, 10.05, 19.72); p.rotation.y = Math.PI;
        this.scene.add(p);
      });
      this.scene.add(b1, r1, royalBalc, b2, r2);

      // Left & Right Elevated VIP Private Boxes — VIP BALCONY ENTRANCE above each
      [-14.6, 14.6].forEach(x => {
        const isRight = x > 0;
        const boxDeck = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.55, 11.5), deckMat);
        boxDeck.position.set(x, 4.4, -1.5);
        const boxRail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.75, 11.5), railMat);
        boxRail.position.set(isRight ? x - 2.1 : x + 2.1, 5.05, -1.5);
        const vipBoxSign = make3DArchSign('VIP BALCONY ENTRANCE', 3.2, 0.48, '#1e0547', '#a855f7');
        vipBoxSign.position.set(isRight ? x - 2.25 : x + 2.25, 5.85, -1.5);
        vipBoxSign.rotation.y = isRight ? -Math.PI / 2 : Math.PI / 2;
        this.scene.add(boxDeck, boxRail, vipBoxSign);
      });
    }

    buildBackstageAndControlRoom() {
      if (!window.AramTheatreRooms) return;
      const evName = this.config?.event?.name || 'Aram Events';
      const safeRun = (label, fn) => {
        try { fn(); } catch (e) { console.error(`[3D Theatre] ${label} failed:`, e); }
      };
      safeRun('TechnicalControlRoom', () => window.AramTheatreRooms.buildTechnicalControlRoom(this.scene, evName, this.style.name, this.stageAnimators));
      safeRun('BackstageAndGreenRoom', () => window.AramTheatreRooms.buildBackstageAndGreenRoom(this.scene));
      safeRun('AdditionalLobbyRooms', () => window.AramTheatreRooms.buildAdditionalLobbyRooms(this.scene));
    }

    buildStageAndLEDs() {
      const th = this.style;
      const stageMat = new THREE.MeshStandardMaterial({ color: 0x160a2e, roughness: 0.25, metalness: 0.6 });
      const mainStage = new THREE.Mesh(new THREE.BoxGeometry(24, 1.5, 10), stageMat);
      mainStage.position.set(0, 0.75, -15.5);
      const thrust = new THREE.Mesh(new THREE.BoxGeometry(5.5, 1.35, 4.5), stageMat);
      thrust.position.set(0, 0.68, -9.2);
      this.scene.add(mainStage, thrust);

      const trimMat = new THREE.MeshStandardMaterial({ color: th.trim, emissive: th.trim, emissiveIntensity: 0.95 });
      const frontTrim = new THREE.Mesh(new THREE.BoxGeometry(24.1, 0.14, 0.18), trimMat);
      frontTrim.position.set(0, 1.45, -10.5);
      this.scene.add(frontTrim);

      if (th.curtains) {
        const cMat = new THREE.MeshStandardMaterial({ color: th.curtainColor, roughness: 0.65 });
        [-11.2, -10.4, -9.6, 9.6, 10.4, 11.2].forEach(x => {
          const pleat = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 9.8, 12), cMat);
          pleat.position.set(x, 6.2, -18.8);
          this.scene.add(pleat);
        });
      }

      // Curved / Central LED Screen + Main Performance Stage Plaque + Side LED Screens
      const stagePlaque = make3DArchSign('MAIN PERFORMANCE STAGE', 4.6, 0.58, '#13092b', '#e879f9');
      stagePlaque.position.set(0, 11.2, -18.28);
      this.scene.add(stagePlaque);

      const sc = document.createElement('canvas');
      sc.width = 1024; sc.height = 512;
      const ctx = sc.getContext('2d');
      const grad = ctx.createLinearGradient(0, 0, 1024, 512);
      grad.addColorStop(0, th.screenA); grad.addColorStop(0.5, th.screenB); grad.addColorStop(1, th.screenC);
      ctx.fillStyle = grad; ctx.fillRect(0, 0, 1024, 512);
      ctx.fillStyle = '#67e8f9'; ctx.font = 'bold 26px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(String(this.config.event.category || 'LIVE EVENT').toUpperCase(), 512, 155);
      const headline = (this.tc.customHeadline || this.config.event.name || '').toUpperCase();
      const headFont = headline.length > 26 ? 38 : (headline.length > 18 ? 46 : 54);
      ctx.fillStyle = '#ffffff'; ctx.font = `bold ${headFont}px sans-serif`;
      ctx.fillText(headline, 512, 238);
      ctx.fillStyle = '#e2e8f0'; ctx.font = '500 24px sans-serif';
      const sub = (this.tc.customTagline || this.config.event.tagline || this.config.event.venue || '').slice(0, 50);
      ctx.fillText(sub, 512, 305);

      const mainScreen = new THREE.Mesh(
        new THREE.PlaneGeometry(16.5, 7.8),
        new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(sc), emissive: th.spot1, emissiveIntensity: 0.25 })
      );
      mainScreen.position.set(0, 5.8, -19.8);
      this.scene.add(mainScreen);

      [-12.2, 12.2].forEach(x => {
        const sideLed = new THREE.Mesh(
          new THREE.PlaneGeometry(4.4, 6.2),
          new THREE.MeshStandardMaterial({ map: makeSignTexture(this.style.name.toUpperCase(), th.screenA, '#67e8f9'), emissive: th.spot2, emissiveIntensity: 0.3 })
        );
        sideLed.position.set(x, 5.4, -17.2);
        sideLed.rotation.y = x < 0 ? 0.38 : -0.38;
        this.scene.add(sideLed);
      });

      // Stage Speaker Arrays & Subwoofers
      const spkMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.6, roughness: 0.4 });
      [-10.8, 10.8].forEach(x => {
        const sub = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.4, 1.4), spkMat);
        sub.position.set(x, 2.2, -11.5);
        const array = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.6, 0.9), spkMat);
        array.position.set(x, 6.2, -12.0);
        this.scene.add(sub, array);
      });

      // Moving Spotlights & Lasers
      const beamMat1 = new THREE.MeshBasicMaterial({ color: th.spot1, transparent: true, opacity: 0.08, side: THREE.DoubleSide, depthWrite: false });
      const beamMat2 = new THREE.MeshBasicMaterial({ color: th.spot2, transparent: true, opacity: 0.08, side: THREE.DoubleSide, depthWrite: false });
      const beams = [];
      [[-8, 13.5, -11, beamMat1], [8, 13.5, -11, beamMat2], [-4, 13.5, -13, beamMat2], [4, 13.5, -13, beamMat1]].forEach(([x, y, z, mat]) => {
        const cone = new THREE.Mesh(new THREE.ConeGeometry(2.4, 15, 18, 1, true), mat);
        cone.position.set(x, y - 5, z);
        this.scene.add(cone);
        beams.push(cone);
      });
      this.stageAnimators.push(t => { beams.forEach((b, i) => { b.rotation.z = Math.sin(t * 1.1 + i * 1.5) * 0.28; }); });
    }

    buildCategoryPropsAndStyleFeatures() {
      const th = this.style;
      const st = this.tc.stageTheme || 'music';
      const m1 = new THREE.MeshStandardMaterial({ color: th.spot1, metalness: 0.85, roughness: 0.15, emissive: th.spot1, emissiveIntensity: 0.32 });
      const m2 = new THREE.MeshStandardMaterial({ color: th.spot2, metalness: 0.85, roughness: 0.15, emissive: th.spot2, emissiveIntensity: 0.28 });

      // Style-specific architectural highlights (Chandeliers for Royal, LED Ring for Arena 360)
      if (th.goldAccents) {
        [-7, 7].forEach(x => {
          const chand = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.12, 12, 32), m2);
          chand.rotation.x = Math.PI / 2;
          chand.position.set(x, 13.5, 2);
          this.scene.add(chand);
        });
      }
      if (th.arenaRing) {
        const halo = new THREE.Mesh(new THREE.TorusGeometry(11, 0.22, 14, 72), m1);
        halo.rotation.x = Math.PI / 2;
        halo.position.set(0, 12.8, 0);
        this.scene.add(halo);
      }

      // Stage props by stageTheme
      if (st === 'music') {
        const bars = [];
        for (let i = -4; i <= 4; i++) {
          const b = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.6, 0.45), i % 2 ? m1 : m2);
          b.position.set(i * 0.9, 2.5, -14.2);
          this.scene.add(b); bars.push(b);
        }
        this.stageAnimators.push(t => { bars.forEach((b, idx) => { b.scale.y = 0.6 + Math.abs(Math.sin(t * 2.6 + idx * 0.6)) * 1.5; }); });
      } else if (st === 'tech') {
        const core = new THREE.Mesh(new THREE.IcosahedronGeometry(1.6, 1), new THREE.MeshStandardMaterial({ color: 0x22d3ee, wireframe: true }));
        core.position.set(0, 3.6, -13.5);
        this.scene.add(core);
        this.stageAnimators.push(t => { core.rotation.y = t * 0.8; });
      } else if (st === 'automotive') {
        const group = new THREE.Group();
        group.position.set(0, 1.55, -13.5);
        const disk = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.8, 0.22, 32), m2);
        const chassis = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.72, 1.95), m1); chassis.position.y = 0.56;
        group.add(disk, chassis);
        this.scene.add(group);
        this.stageAnimators.push(t => { group.rotation.y = t * 0.45; });
      } else {
        const sculp = new THREE.Mesh(new THREE.TorusKnotGeometry(1.1, 0.24, 96, 12), m1);
        sculp.position.set(0, 3.6, -13.5);
        this.scene.add(sculp);
        this.stageAnimators.push(t => { sculp.rotation.y = t * 0.6; });
      }
    }

    buildInstancedSeats() {
      const seats = this.config.seats;
      const count = seats.length;

      const cushionGeo  = new THREE.CylinderGeometry(0.36, 0.34, 0.16, 12);
      const backGeo     = new THREE.CylinderGeometry(0.33, 0.35, 0.62, 10, 1, false, -Math.PI * 0.45, Math.PI * 0.9);
      const headGeo     = new THREE.SphereGeometry(0.2, 10, 8);
      const pedestalGeo = new THREE.CylinderGeometry(0.1, 0.16, 0.22, 8);
      const armGeo      = new THREE.BoxGeometry(0.09, 0.12, 0.5);

      const mainMat = new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.25 });
      const trimMat = new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.55 });

      this.instCushion  = new THREE.InstancedMesh(cushionGeo, mainMat, count);
      this.instBack     = new THREE.InstancedMesh(backGeo, mainMat, count);
      this.instHead     = new THREE.InstancedMesh(headGeo, mainMat, count);
      this.instPedestal = new THREE.InstancedMesh(pedestalGeo, trimMat, count);
      this.instArm      = new THREE.InstancedMesh(armGeo, trimMat, count * 2);

      const catColorMap = new Map(this.config.categories.map(c => [c.name, new THREE.Color(c.color)]));

      seats.forEach((seat, idx) => {
        let x = 0, y = 0, z = 0, rotY = 0;

        if (seat.tier === 'vipbox') {
          const isLeft = seat.number <= 6;
          const localIdx = isLeft ? seat.number - 1 : seat.number - 7;
          const boxRow = Math.floor(localIdx / 3);
          const boxCol = localIdx % 3;
          x = (isLeft ? -13.6 - boxRow * 1.15 : 13.6 + boxRow * 1.15);
          y = 4.72;
          z = -4.2 + boxCol * 2.5;
          rotY = isLeft ? Math.PI / 2.6 : -Math.PI / 2.6;
        } else if (seat.tier === 'balcony1' || seat.tier === 'balcony2') {
          const isB2 = seat.tier === 'balcony2';
          const bIdx = isB2 ? (seat.row === 'M' ? 0 : 1) : (seat.row === 'K' ? 0 : 1);
          z = (isB2 ? 21.3 : 16.0) + bIdx * 2.1;
          y = (isB2 ? 8.95 : 5.75) + bIdx * 0.42;
          const half = 9;
          const colIdx = seat.number <= half ? seat.number - (half + 1) : seat.number - half;
          const aisle = seat.number <= half ? -0.9 : 0.9;
          x = colIdx * 1.18 + aisle;
        } else {
          const rowDef = this.config.rows.find(r => r.row === seat.row);
          const half = (rowDef ? rowDef.seats : 16) / 2;
          const colIdx = seat.number <= half ? seat.number - (half + 1) : seat.number - half;
          const aisle = seat.number <= half ? -0.95 : 0.95;
          x = colIdx * 1.18 + aisle;
          const arcZ = (colIdx * colIdx) * 0.014;
          z = -6.0 + seat.rowIndex * 2.05 + arcZ;
          y = seat.rowIndex * 0.34 + 0.22;
          rotY = -colIdx * 0.032;
        }

        const layout = { seat, x, y, z, rotY, idx };
        this.seatLayouts.push(layout);
        this.seatIndexById.set(seat.seatId, idx);

        this.applySeatTransform(idx, 0);
        const col = seat.status === 'available' ? COLOR_AVAILABLE : COLOR_BOOKED;
        this.instCushion.setColorAt(idx, col);
        this.instBack.setColorAt(idx, col);
        this.instHead.setColorAt(idx, col);

        const catCol = catColorMap.get(seat.category) || COLOR_AVAILABLE;
        this.instPedestal.setColorAt(idx, catCol);
        this.instArm.setColorAt(idx * 2, catCol);
        this.instArm.setColorAt(idx * 2 + 1, catCol);
      });

      [this.instCushion, this.instBack, this.instHead, this.instPedestal, this.instArm].forEach(m => {
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
        this.scene.add(m);
      });
    }

    applySeatTransform(idx, liftY) {
      const { x, y, z, rotY } = this.seatLayouts[idx];
      const d = this.dummy;
      const cos = Math.cos(rotY), sin = Math.sin(rotY);

      d.position.set(x, y + 0.11 + liftY, z); d.rotation.set(0, rotY, 0); d.scale.set(1, 1, 1); d.updateMatrix();
      this.instPedestal.setMatrixAt(idx, d.matrix);

      d.position.set(x, y + 0.26 + liftY, z); d.scale.set(1.05, 1, 0.95); d.updateMatrix();
      this.instCushion.setMatrixAt(idx, d.matrix);

      d.position.set(x + sin * 0.22, y + 0.62 + liftY, z + cos * 0.22); d.rotation.set(-0.1, rotY + Math.PI, 0); d.scale.set(1, 1, 1); d.updateMatrix();
      this.instBack.setMatrixAt(idx, d.matrix);

      d.position.set(x + sin * 0.27, y + 0.96 + liftY, z + cos * 0.27); d.rotation.set(0, rotY, 0); d.scale.set(1.2, 0.75, 0.6); d.updateMatrix();
      this.instHead.setMatrixAt(idx, d.matrix);

      [-0.38, 0.38].forEach((ax, aIdx) => {
        d.position.set(x + cos * ax, y + 0.38 + liftY, z - sin * ax); d.rotation.set(0, rotY, 0); d.scale.set(1, 1, 1); d.updateMatrix();
        this.instArm.setMatrixAt(idx * 2 + aIdx, d.matrix);
      });
    }

    updateSeatVisual(seatId) {
      const idx = this.seatIndexById.get(seatId);
      if (idx === undefined) return;
      const { seat } = this.seatLayouts[idx];
      let col = COLOR_AVAILABLE, lift = 0;
      if (seat.status !== 'available') col = COLOR_BOOKED;
      else if (this.selectedIds.has(seatId)) { col = COLOR_SELECTED; lift = 0.18; }
      else if (idx === this.hoveredIdx) { col = COLOR_HOVER; lift = 0.08; }

      this.applySeatTransform(idx, lift);
      this.instCushion.setColorAt(idx, col);
      this.instBack.setColorAt(idx, col);
      this.instHead.setColorAt(idx, col);
      [this.instCushion, this.instBack, this.instHead, this.instPedestal, this.instArm].forEach(m => {
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
      });
    }

    buildAtmosphereParticles() {
      const count = this.highQuality ? 320 : 120;
      const pos = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        pos[i * 3] = (Math.random() - 0.5) * 40;
        pos[i * 3 + 1] = 1 + Math.random() * 14;
        pos[i * 3 + 2] = (Math.random() - 0.5) * 55;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: this.style.trim, size: 0.09, transparent: true, opacity: 0.55 }));
      this.scene.add(pts);
      this.stageAnimators.push(t => { pts.rotation.y = t * 0.03; });
    }

    setCameraMode(mode) {
      this.cameraMode = mode;
      this.outerShellGroup.visible = mode !== 'cutaway';

      if (mode === 'seat' && this.lastSelectedSeatId && this.seatIndexById.has(this.lastSelectedSeatId)) {
        const lay = this.seatLayouts[this.seatIndexById.get(this.lastSelectedSeatId)];
        this.targetCamPos = new THREE.Vector3(lay.x, lay.y + 1.2, lay.z - 0.2);
        this.targetLookAt = new THREE.Vector3(0, 4.5, -18);
        if ($('#sb-loc-badge')) $('#sb-loc-badge').textContent = `Seat ${lay.seat.seatId} Perspective`;
        return;
      }

      const preset = CAMERA_VIEWS[mode] || CAMERA_VIEWS.overview;
      this.targetCamPos = new THREE.Vector3(...preset.pos);
      this.targetLookAt = new THREE.Vector3(...preset.target);
      if ($('#sb-loc-badge')) $('#sb-loc-badge').textContent = preset.label;
      if ($('#sb-cam-select')) $('#sb-cam-select').value = mode;
    }

    startGuidedTour() {
      if (this.tourActive) {
        this.tourActive = false;
        clearTimeout(this.tourTimer);
        if ($('#sb-tour-btn')) $('#sb-tour-btn').textContent = '▶ Guided Tour';
        return;
      }
      this.tourActive = true;
      if ($('#sb-tour-btn')) $('#sb-tour-btn').textContent = '■ Stop Tour';
      const steps = ['entrance', 'lobby', 'ground', 'stage', 'balcony', 'vip', 'controlroom', 'backstage', 'overview'];
      let i = 0;
      const runStep = () => {
        if (!this.tourActive) return;
        this.setCameraMode(steps[i]);
        i++;
        if (i < steps.length) {
          this.tourTimer = setTimeout(runStep, 3200);
        } else {
          this.tourActive = false;
          if ($('#sb-tour-btn')) $('#sb-tour-btn').textContent = '▶ Guided Tour';
        }
      };
      runStep();
    }

    toggleSeat(seatId) {
      const idx = this.seatIndexById.get(seatId);
      if (idx === undefined) return;
      const { seat } = this.seatLayouts[idx];
      if (seat.status !== 'available') return this.showError(`Seat ${seat.seatId} is already ${seat.status}.`);
      this.clearError();
      if (this.selectedIds.has(seatId)) this.selectedIds.delete(seatId);
      else {
        if (this.selectedIds.size >= this.config.maxSeatsPerBooking) return this.showError(`Maximum ${this.config.maxSeatsPerBooking} seats per booking.`);
        this.selectedIds.add(seatId);
        this.lastSelectedSeatId = seatId;
      }
      this.updateSeatVisual(seatId);
      this.renderSummary();
    }

    renderSummary() {
      const selected = [...this.selectedIds].map(id => this.seatLayouts[this.seatIndexById.get(id)].seat);
      const chipsEl = $('#sb-selected-chips');
      const countPill = $('#sb-seat-count-pill');
      const catsEl = $('#sb-summary-cats');
      const qtyEl = $('#sb-summary-qty');
      const totalEl = $('#sb-summary-total');
      const contBtn = $('#sb-continue-btn');

      if (countPill) countPill.textContent = `${selected.length} / ${this.config.maxSeatsPerBooking}`;
      if (!selected.length) {
        if (chipsEl) chipsEl.innerHTML = '<p class="sb-empty-hint">Click any available (green) seat in the 3D theatre to select it.</p>';
        if (catsEl) catsEl.textContent = '—';
        if (qtyEl) qtyEl.textContent = '0';
        if (totalEl) totalEl.textContent = '₹0';
        if (contBtn) contBtn.disabled = true;
        return;
      }

      if (chipsEl) chipsEl.innerHTML = selected.map(s => `<button type="button" class="sb-chip" data-remove-seat="${s.seatId}">${s.seatId} · ${s.category} (₹${s.price}) ✕</button>`).join('');
      const cats = [...new Set(selected.map(s => s.category))];
      const total = selected.reduce((sum, s) => sum + s.price, 0);
      if (catsEl) catsEl.textContent = cats.join(', ');
      if (qtyEl) qtyEl.textContent = String(selected.length);
      if (totalEl) totalEl.textContent = `₹${total.toLocaleString('en-IN')}`;
      if (contBtn) contBtn.disabled = false;
    }

    bindUI() {
      const canvas = $('#sb-canvas');
      const tooltip = $('#sb-tooltip');
      let downX = 0, downY = 0;

      const updatePointer = e => {
        const rect = canvas.getBoundingClientRect();
        this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      };

      canvas.addEventListener('pointerdown', e => { downX = e.clientX; downY = e.clientY; });
      canvas.addEventListener('pointermove', e => {
        if (!this.raycaster || !this.instCushion) return;
        updatePointer(e);
        this.raycaster.setFromCamera(this.pointer, this.camera);
        const hits = this.raycaster.intersectObjects([this.instCushion, this.instBack], false);
        const prevHover = this.hoveredIdx;

        if (hits.length > 0 && hits[0].instanceId !== undefined) {
          const idx = hits[0].instanceId;
          this.hoveredIdx = idx;
          const { seat } = this.seatLayouts[idx];
          canvas.style.cursor = seat.status === 'available' ? 'pointer' : 'not-allowed';
          if (tooltip) {
            const st = this.selectedIds.has(seat.seatId) ? 'Selected' : seat.status;
            tooltip.innerHTML = `<strong>Seat ${seat.seatId}</strong> · ${seat.category} (${seat.tier})<br/>₹${seat.price.toLocaleString('en-IN')} · ${st}`;
            tooltip.style.left = `${e.clientX + 14}px`;
            tooltip.style.top = `${e.clientY - 12}px`;
            tooltip.classList.add('visible');
          }
          if (prevHover !== idx) {
            if (prevHover >= 0) this.updateSeatVisual(this.seatLayouts[prevHover].seat.seatId);
            this.updateSeatVisual(seat.seatId);
          }
        } else {
          this.hoveredIdx = -1;
          canvas.style.cursor = 'grab';
          if (prevHover >= 0) this.updateSeatVisual(this.seatLayouts[prevHover].seat.seatId);
          const objHits = this.raycaster.intersectObjects(this.scene.children, true);
          const insp = objHits.find(h => h.object && h.object.userData && h.object.userData.inspectInfo);
          if (insp && tooltip) {
            const info = insp.object.userData.inspectInfo;
            tooltip.innerHTML = `<strong>${info.title}</strong><br/>${info.detail}`;
            tooltip.style.left = `${e.clientX + 14}px`;
            tooltip.style.top = `${e.clientY - 12}px`;
            tooltip.classList.add('visible');
          } else if (tooltip) {
            tooltip.classList.remove('visible');
          }
        }
      });

      canvas.addEventListener('pointerup', e => {
        if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
        updatePointer(e);
        this.raycaster.setFromCamera(this.pointer, this.camera);
        const hits = this.raycaster.intersectObjects([this.instCushion, this.instBack], false);
        if (hits.length > 0 && hits[0].instanceId !== undefined) {
          this.toggleSeat(this.seatLayouts[hits[0].instanceId].seat.seatId);
        }
      });

      document.addEventListener('click', e => {
        const chip = e.target.closest('[data-remove-seat]');
        if (chip) this.toggleSeat(chip.dataset.removeSeat);
      });

      $('#sb-cam-select')?.addEventListener('change', e => {
        this.tourActive = false;
        clearTimeout(this.tourTimer);
        if ($('#sb-tour-btn')) $('#sb-tour-btn').textContent = '▶ Guided Tour';
        this.setCameraMode(e.target.value);
      });

      $('#sb-reset-cam')?.addEventListener('click', () => this.setCameraMode('overview'));
      $('#sb-tour-btn')?.addEventListener('click', () => this.startGuidedTour());

      $('#sb-lighting-btn')?.addEventListener('click', () => {
        const order = ['performance', 'night', 'daylight'];
        this.lightingMode = order[(order.indexOf(this.lightingMode) + 1) % order.length];
        this.applyLightingMode();
      });

      $('#sb-quality-btn')?.addEventListener('click', () => {
        this.highQuality = !this.highQuality;
        $('#sb-quality-btn').textContent = this.highQuality ? 'HQ' : 'Eco';
        if (this.renderer) {
          this.renderer.setPixelRatio(this.highQuality ? Math.min(window.devicePixelRatio, 2) : 1);
          this.renderer.shadowMap.enabled = this.highQuality;
        }
      });

      window.addEventListener('keydown', e => this.keys.add(e.code));
      window.addEventListener('keyup', e => this.keys.delete(e.code));

      $('#sb-continue-btn')?.addEventListener('click', () => this.proceedToCustomerDetails());
    }

    async proceedToCustomerDetails() {
      this.clearError();
      const seatIds = [...this.selectedIds];
      if (!seatIds.length) return this.showError('Please select at least one seat.');
      const btn = $('#sb-continue-btn');
      btn.disabled = true;
      btn.textContent = 'Holding seats…';
      try {
        const res = await fetch('/api/seat-booking/reserve', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ eventSlug: this.slug, seatIds })
        });
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error(data.message || 'Unable to hold selected seats.');
        window.location.href = `/seat-details?reservationId=${encodeURIComponent(data.reservation.reservationId)}`;
      } catch (err) {
        this.showError(err.message);
        btn.disabled = false;
        btn.textContent = 'Continue to Customer Details →';
      }
    }

    showError(msg) { const el = $('#sb-error'); if (el) { el.textContent = msg; el.classList.add('show'); } }
    clearError() { const el = $('#sb-error'); if (el) { el.textContent = ''; el.classList.remove('show'); } }
  }

  document.addEventListener('DOMContentLoaded', () => {
    new CompleteVirtualTheatre().init();
  });
})();
