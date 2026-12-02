/* ============================================================
   ARAM EVENTS — Page 2: 3D Realistic Auditorium Seat Selection
   Three.js + OrbitControls + Raycasting + Tiered Balcony & Curtains
   ============================================================ */

'use strict';

(function () {
  const $ = (sel, ctx) => (ctx || document).querySelector(sel);
  const $$ = (sel, ctx) => [...(ctx || document).querySelectorAll(sel)];

  const COLOR_AVAILABLE = 0x10b981; // Green
  const COLOR_BOOKED    = 0xef4444; // Red
  const COLOR_SELECTED  = 0x3b82f6; // Blue

  const CAMERA_VIEWS = {
    overview: { pos: [0, 19, 28],   target: [0, 2.0, -2] },
    stage:    { pos: [0, 5.2, 12],  target: [0, 3.6, -15] },
    vip:      { pos: [0, 6.0, 5.5], target: [0, 2.0, -9] },
    balcony:  { pos: [0, 12.5, 25], target: [0, 2.8, -10] }
  };

  class Auditorium3D {
    constructor() {
      this.slug = new URLSearchParams(window.location.search).get('slug') || 'bharadwaj-autograph';
      this.config = null;
      this.selectedIds = new Set();
      this.seatMeshes = [];
      this.seatById = new Map();

      this.scene = null;
      this.camera = null;
      this.renderer = null;
      this.controls = null;
      this.raycaster = null;
      this.pointer = null;
      this.targetCamPos = null;
      this.targetLookAt = null;
    }

    async init() {
      try {
        const res = await fetch(`/api/seat-booking/config?slug=${encodeURIComponent(this.slug)}`);
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error(data.message || 'Unable to load 3D auditorium.');
        this.config = data;
        this.renderHeaderAndLegend();
        this.initThreeAuditorium();
        this.bindUI();
      } catch (err) {
        this.showError(err.message || 'Failed to load 3D seat booking.');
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
      document.title = `3D Seat Booking — ${ev.name} | Aram Events`;
      if ($('#sb-event-name')) $('#sb-event-name').textContent = ev.name;
      if ($('#sb-summary-event')) $('#sb-summary-event').textContent = ev.name;
      if ($('#sb-event-meta')) $('#sb-event-meta').textContent = `${ev.date} · ${ev.venue}${ev.city ? ', ' + ev.city : ''}`;
      if ($('#sb-back-link')) $('#sb-back-link').href = `/event?slug=${encodeURIComponent(ev.slug)}`;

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

    initThreeAuditorium() {
      const canvas = $('#sb-canvas');
      if (!canvas || typeof THREE === 'undefined') {
        this.showError('WebGL / Three.js is unavailable in this browser.');
        return;
      }

      const w = canvas.clientWidth || window.innerWidth;
      const h = canvas.clientHeight || window.innerHeight - 68;

      this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
      this.renderer.setSize(w, h);
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(0x04010d);
      this.scene.fog = new THREE.FogExp2(0x04010d, 0.012);

      this.camera = new THREE.PerspectiveCamera(48, w / h, 0.1, 220);
      this.camera.position.set(...CAMERA_VIEWS.overview.pos);

      if (typeof THREE.OrbitControls !== 'undefined') {
        this.controls = new THREE.OrbitControls(this.camera, canvas);
        this.controls.enableDamping = true;
        this.controls.dampingFactor = 0.07;
        this.controls.target.set(...CAMERA_VIEWS.overview.target);
        this.controls.minDistance = 7;
        this.controls.maxDistance = 46;
        this.controls.maxPolarAngle = Math.PI / 2 - 0.05;
      }

      this.raycaster = new THREE.Raycaster();
      this.pointer = new THREE.Vector2();

      this.buildLights();
      this.buildStageAndArchitecture();
      this.buildSeats();

      window.addEventListener('resize', () => {
        const nw = canvas.clientWidth || window.innerWidth;
        const nh = canvas.clientHeight || window.innerHeight - 68;
        this.camera.aspect = nw / nh;
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(nw, nh);
      });

      const animate = () => {
        requestAnimationFrame(animate);
        if (this.targetCamPos && this.targetLookAt && this.controls) {
          this.camera.position.lerp(this.targetCamPos, 0.08);
          this.controls.target.lerp(this.targetLookAt, 0.08);
          if (this.camera.position.distanceTo(this.targetCamPos) < 0.08) {
            this.targetCamPos = null;
            this.targetLookAt = null;
          }
        }
        if (this.controls) this.controls.update();
        this.renderer.render(this.scene, this.camera);
      };
      animate();
    }

    buildLights() {
      this.scene.add(new THREE.AmbientLight(0xd8b4fe, 0.55));

      const keyLight = new THREE.DirectionalLight(0xffffff, 0.9);
      keyLight.position.set(10, 24, 18);
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 2;
      keyLight.shadow.camera.far = 75;
      keyLight.shadow.camera.left = -26;
      keyLight.shadow.camera.right = 26;
      keyLight.shadow.camera.top = 26;
      keyLight.shadow.camera.bottom = -26;
      this.scene.add(keyLight);

      const spot1 = new THREE.SpotLight(0xa855f7, 2.4, 45, Math.PI / 4, 0.45);
      spot1.position.set(-8, 14, -7);
      spot1.target.position.set(0, 1.5, -14);
      this.scene.add(spot1, spot1.target);

      const spot2 = new THREE.SpotLight(0x06b6d4, 2.1, 45, Math.PI / 4, 0.45);
      spot2.position.set(8, 14, -7);
      spot2.target.position.set(0, 1.5, -14);
      this.scene.add(spot2, spot2.target);
    }

    buildStageAndArchitecture() {
      // Reflective dark auditorium floor
      const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(48, 58),
        new THREE.MeshStandardMaterial({ color: 0x090415, roughness: 0.35, metalness: 0.45 })
      );
      floor.rotation.x = -Math.PI / 2;
      floor.receiveShadow = true;
      this.scene.add(floor);

      // Raised Concert Stage
      const stageDeck = new THREE.Mesh(
        new THREE.BoxGeometry(22, 1.4, 9),
        new THREE.MeshStandardMaterial({ color: 0x160a2e, roughness: 0.28, metalness: 0.55 })
      );
      stageDeck.position.set(0, 0.7, -14.5);
      stageDeck.receiveShadow = true;
      stageDeck.castShadow = true;
      this.scene.add(stageDeck);

      // Stage neon lip
      const stageTrim = new THREE.Mesh(
        new THREE.BoxGeometry(22.1, 0.14, 0.18),
        new THREE.MeshStandardMaterial({ color: 0x06b6d4, emissive: 0x06b6d4, emissiveIntensity: 0.9 })
      );
      stageTrim.position.set(0, 1.35, -10.0);
      this.scene.add(stageTrim);

      // Proscenium Arch & Draped Stage Curtains (pleated cylinders)
      const curtainMat = new THREE.MeshStandardMaterial({ color: 0x4c0519, roughness: 0.65, metalness: 0.15 });
      const archMat = new THREE.MeshStandardMaterial({ color: 0x1e103d, roughness: 0.35, metalness: 0.6 });
      const archTop = new THREE.Mesh(new THREE.BoxGeometry(22.5, 1.1, 1.2), archMat);
      archTop.position.set(0, 10.0, -17.5);
      this.scene.add(archTop);

      // Pleated curtains on left & right wings
      [-10.2, -9.4, -8.6, 8.6, 9.4, 10.2].forEach(x => {
        const pleat = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 8.8, 16), curtainMat);
        pleat.position.set(x, 5.5, -17.3);
        pleat.castShadow = true;
        this.scene.add(pleat);
      });

      // Top valance curtain
      const valance = new THREE.Mesh(new THREE.BoxGeometry(17.5, 1.3, 0.5), curtainMat);
      valance.position.set(0, 9.2, -17.3);
      this.scene.add(valance);

      // LED Backdrop Screen
      const screenCanvas = document.createElement('canvas');
      screenCanvas.width = 1024;
      screenCanvas.height = 512;
      const ctx = screenCanvas.getContext('2d');
      const grad = ctx.createLinearGradient(0, 0, 1024, 512);
      grad.addColorStop(0, '#1e0547');
      grad.addColorStop(0.5, '#581c87');
      grad.addColorStop(1, '#083344');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1024, 512);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 52px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(this.config.event.name.toUpperCase(), 512, 225);
      ctx.fillStyle = '#67e8f9';
      ctx.font = '600 26px sans-serif';
      ctx.fillText(this.config.event.tagline || 'LIVE CONCERT EXPERIENCE', 512, 285);

      const screen = new THREE.Mesh(
        new THREE.PlaneGeometry(16, 7.4),
        new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(screenCanvas), emissive: 0x3b0764, emissiveIntensity: 0.35 })
      );
      screen.position.set(0, 5.2, -18.2);
      this.scene.add(screen);

      // Central & Side Illuminated Walkways
      const walkwayMat = new THREE.MeshStandardMaterial({ color: 0x7c3aed, emissive: 0x7c3aed, emissiveIntensity: 0.4 });
      const centerAisle = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.04, 22), walkwayMat);
      centerAisle.position.set(0, 0.03, 4.5);
      this.scene.add(centerAisle);

      [-10.5, 10.5].forEach(x => {
        const sideWalk = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.04, 22), walkwayMat);
        sideWalk.position.set(x, 0.03, 4.5);
        this.scene.add(sideWalk);
      });

      // Acoustic Side Walls with vertical light ribs
      const wallMat = new THREE.MeshStandardMaterial({ color: 0x0e0620, roughness: 0.7, metalness: 0.25 });
      [-16.5, 16.5].forEach(x => {
        const wall = new THREE.Mesh(new THREE.BoxGeometry(0.6, 14, 48), wallMat);
        wall.position.set(x, 7, -1);
        this.scene.add(wall);
      });

      // Elevated Balcony Deck (for rows K & L)
      const balconyDeck = new THREE.Mesh(
        new THREE.BoxGeometry(22, 0.6, 6.2),
        new THREE.MeshStandardMaterial({ color: 0x160b30, roughness: 0.5, metalness: 0.35 })
      );
      balconyDeck.position.set(0, 5.4, 18.2);
      balconyDeck.castShadow = true;
      balconyDeck.receiveShadow = true;
      this.scene.add(balconyDeck);

      // Glass-style balcony rail
      const rail = new THREE.Mesh(
        new THREE.BoxGeometry(22, 0.75, 0.12),
        new THREE.MeshStandardMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.35, roughness: 0.1, metalness: 0.8 })
      );
      rail.position.set(0, 6.1, 15.15);
      this.scene.add(rail);
    }

    buildSeats() {
      const catColorMap = new Map(this.config.categories.map(c => [c.name, c.color]));

      // Sculpted multi-part seat geometries (not plain boxes)
      const pedestalGeo = new THREE.CylinderGeometry(0.11, 0.18, 0.22, 12);
      const cushionGeo  = new THREE.CylinderGeometry(0.38, 0.36, 0.16, 16);
      const backGeo     = new THREE.CylinderGeometry(0.35, 0.37, 0.64, 14, 1, false, -Math.PI * 0.45, Math.PI * 0.9);
      const headGeo     = new THREE.SphereGeometry(0.22, 12, 10);
      const armGeo      = new THREE.CylinderGeometry(0.055, 0.055, 0.52, 10);

      // Floor risers for rows A..J
      this.config.rows.filter(r => r.tier === 'floor').forEach((r, idx) => {
        const z = -5.5 + idx * 2.05;
        const y = idx * 0.34;
        const riser = new THREE.Mesh(
          new THREE.BoxGeometry(21, Math.max(0.24, y + 0.24), 1.85),
          new THREE.MeshStandardMaterial({ color: 0x120926, roughness: 0.85 })
        );
        riser.position.set(0, y / 2, z);
        riser.receiveShadow = true;
        this.scene.add(riser);
      });

      this.config.seats.forEach(seat => {
        let rowZ, rowY, colIdx, aisleOffset;
        if (seat.tier === 'balcony') {
          const bIdx = seat.row === 'K' ? 0 : 1;
          rowZ = 16.6 + bIdx * 2.2;
          rowY = 5.75 + bIdx * 0.4;
          colIdx = seat.number <= 5 ? seat.number - 6 : seat.number - 5;
          aisleOffset = seat.number <= 5 ? -0.9 : 0.9;
        } else {
          rowZ = -5.5 + seat.rowIndex * 2.05;
          rowY = seat.rowIndex * 0.34 + 0.22;
          colIdx = seat.number <= 7 ? seat.number - 8 : seat.number - 7;
          aisleOffset = seat.number <= 7 ? -0.95 : 0.95;
        }
        const x = colIdx * 1.18 + aisleOffset;

        const seatGroup = new THREE.Group();
        seatGroup.position.set(x, rowY, rowZ);

        const initialColor = seat.status === 'available' ? COLOR_AVAILABLE : COLOR_BOOKED;
        const mainMat = new THREE.MeshStandardMaterial({
          color: initialColor,
          roughness: 0.35,
          metalness: 0.25,
          emissive: initialColor,
          emissiveIntensity: 0.12
        });

        const catMat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(catColorMap.get(seat.category) || '#10b981'),
          roughness: 0.35,
          metalness: 0.55
        });

        const pedestal = new THREE.Mesh(pedestalGeo, catMat);
        pedestal.position.y = 0.11;

        const cushion = new THREE.Mesh(cushionGeo, mainMat);
        cushion.position.y = 0.26;
        cushion.scale.set(1.05, 1, 0.95);
        cushion.castShadow = true;
        cushion.receiveShadow = true;

        const back = new THREE.Mesh(backGeo, mainMat);
        back.position.set(0, 0.62, 0.22);
        back.rotation.y = Math.PI;
        back.rotation.x = -0.1;
        back.castShadow = true;

        const headrest = new THREE.Mesh(headGeo, mainMat);
        headrest.position.set(0, 0.96, 0.27);
        headrest.scale.set(1.2, 0.75, 0.6);

        const armL = new THREE.Mesh(armGeo, catMat);
        armL.rotation.x = Math.PI / 2;
        armL.position.set(-0.39, 0.38, 0.02);

        const armR = new THREE.Mesh(armGeo, catMat);
        armR.rotation.x = Math.PI / 2;
        armR.position.set(0.39, 0.38, 0.02);

        seatGroup.add(pedestal, cushion, back, headrest, armL, armR);
        seatGroup.userData = { seat, mainMat, baseY: rowY };
        [pedestal, cushion, back, headrest, armL, armR].forEach(m => { m.userData.parentSeatGroup = seatGroup; });

        this.scene.add(seatGroup);
        this.seatMeshes.push(cushion, back, headrest);
        this.seatById.set(seat.seatId, seatGroup);
      });
    }

    updateSeatVisual(seatId) {
      const group = this.seatById.get(seatId);
      if (!group) return;
      const { seat, mainMat, baseY } = group.userData;

      let color = COLOR_AVAILABLE;
      let targetY = baseY;
      if (seat.status !== 'available') {
        color = COLOR_BOOKED;
      } else if (this.selectedIds.has(seatId)) {
        color = COLOR_SELECTED;
        targetY = baseY + 0.18;
      }

      mainMat.color.setHex(color);
      mainMat.emissive.setHex(color);
      mainMat.emissiveIntensity = this.selectedIds.has(seatId) ? 0.38 : 0.12;
      group.position.y = targetY;
    }

    toggleSeat(seatId) {
      const group = this.seatById.get(seatId);
      if (!group) return;
      const { seat } = group.userData;

      if (seat.status !== 'available') {
        this.showError(`Seat ${seat.seatId} is already ${seat.status}.`);
        return;
      }
      this.clearError();

      if (this.selectedIds.has(seatId)) {
        this.selectedIds.delete(seatId);
      } else {
        if (this.selectedIds.size >= this.config.maxSeatsPerBooking) {
          this.showError(`You can select up to ${this.config.maxSeatsPerBooking} seats per booking.`);
          return;
        }
        this.selectedIds.add(seatId);
      }

      this.updateSeatVisual(seatId);
      this.renderSummary();
    }

    renderSummary() {
      const selected = [...this.selectedIds].map(id => this.seatById.get(id).userData.seat);
      const chipsEl = $('#sb-selected-chips');
      const countPill = $('#sb-seat-count-pill');
      const catsEl = $('#sb-summary-cats');
      const qtyEl = $('#sb-summary-qty');
      const totalEl = $('#sb-summary-total');
      const contBtn = $('#sb-continue-btn');

      if (countPill) countPill.textContent = `${selected.length} / ${this.config.maxSeatsPerBooking}`;

      if (!selected.length) {
        if (chipsEl) chipsEl.innerHTML = '<p class="sb-empty-hint">Click any available (green) seat in the 3D auditorium to select it.</p>';
        if (catsEl) catsEl.textContent = '—';
        if (qtyEl) qtyEl.textContent = '0';
        if (totalEl) totalEl.textContent = '₹0';
        if (contBtn) contBtn.disabled = true;
        return;
      }

      if (chipsEl) {
        chipsEl.innerHTML = selected.map(s => `
          <button type="button" class="sb-chip" data-remove-seat="${s.seatId}" title="Remove ${s.seatId}">
            ${s.seatId} · ${s.category} (₹${s.price}) ✕
          </button>
        `).join('');
      }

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
        if (!this.raycaster) return;
        updatePointer(e);
        this.raycaster.setFromCamera(this.pointer, this.camera);
        const hits = this.raycaster.intersectObjects(this.seatMeshes, false);

        if (hits.length > 0) {
          const { seat } = hits[0].object.userData.parentSeatGroup.userData;
          canvas.style.cursor = seat.status === 'available' ? 'pointer' : 'not-allowed';
          if (tooltip) {
            const st = this.selectedIds.has(seat.seatId) ? 'Selected' : seat.status;
            tooltip.innerHTML = `<strong>Seat ${seat.seatId}</strong> · ${seat.category} (${seat.tier})<br/>₹${seat.price.toLocaleString('en-IN')} · ${st}`;
            tooltip.style.left = `${e.clientX + 14}px`;
            tooltip.style.top = `${e.clientY - 12}px`;
            tooltip.classList.add('visible');
          }
        } else {
          canvas.style.cursor = 'grab';
          if (tooltip) tooltip.classList.remove('visible');
        }
      });

      canvas.addEventListener('pointerup', e => {
        if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
        updatePointer(e);
        this.raycaster.setFromCamera(this.pointer, this.camera);
        const hits = this.raycaster.intersectObjects(this.seatMeshes, false);
        if (hits.length > 0) {
          this.toggleSeat(hits[0].object.userData.parentSeatGroup.userData.seat.seatId);
        }
      });

      document.addEventListener('click', e => {
        const chip = e.target.closest('[data-remove-seat]');
        if (chip) this.toggleSeat(chip.dataset.removeSeat);
      });

      $$('.sb-cam-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          $$('.sb-cam-btn').forEach(b => b.classList.remove('active'));
          btn.classList.add('active');
          const preset = CAMERA_VIEWS[btn.dataset.view];
          if (preset && typeof THREE !== 'undefined') {
            this.targetCamPos = new THREE.Vector3(...preset.pos);
            this.targetLookAt = new THREE.Vector3(...preset.target);
          }
        });
      });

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
        if (!res.ok || !data.success) {
          throw new Error(data.message || 'Unable to hold selected seats.');
        }
        window.location.href = `/seat-details?reservationId=${encodeURIComponent(data.reservation.reservationId)}`;
      } catch (err) {
        this.showError(err.message);
        btn.disabled = false;
        btn.textContent = 'Continue to Customer Details →';
      }
    }

    showError(msg) {
      const el = $('#sb-error');
      if (el) { el.textContent = msg; el.classList.add('show'); }
    }
    clearError() {
      const el = $('#sb-error');
      if (el) { el.textContent = ''; el.classList.remove('show'); }
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    new Auditorium3D().init();
  });
})();
