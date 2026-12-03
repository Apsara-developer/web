/* ============================================================
   ARAM EVENTS — Detailed 3D Architectural Rooms Builder
   1. Enclosed Glass-Front Technical Control Room (Sound + Lighting)
   2. Backstage & Artist Green Room
   3. Grand Lobby, Cafe, VIP Lounge, Exhibition, Security & Exits
   ============================================================ */

'use strict';

window.AramTheatreRooms = (function () {
  function makeCanvasSign(text, subText, bgHex = '#090418', fgHex = '#67e8f9') {
    try {
      const c = document.createElement('canvas');
      c.width = 640; c.height = 144;
      const ctx = c.getContext('2d');
      if (!ctx) return null;
      ctx.fillStyle = bgHex;
      ctx.fillRect(0, 0, 640, 144);
      ctx.strokeStyle = fgHex;
      ctx.lineWidth = 4;
      ctx.strokeRect(6, 6, 628, 132);
      ctx.fillStyle = fgHex;
      const fontSize = text.length > 26 ? 24 : (text.length > 18 ? 28 : 34);
      ctx.font = `bold ${fontSize}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(text, 320, subText ? 58 : 80);
      if (subText) {
        ctx.fillStyle = '#e2e8f0';
        ctx.font = '500 20px sans-serif';
        ctx.fillText(subText, 320, 106);
      }
      return new THREE.CanvasTexture(c);
    } catch (e) {
      console.warn('[TheatreRooms] Sign texture fallback used:', e);
      return null;
    }
  }

  function make3DPlaque(text, subText, width, height, bgHex = '#090418', fgHex = '#67e8f9') {
    const g = new THREE.Group();
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.85, roughness: 0.25 });
    const faceTex = makeCanvasSign(text, subText, bgHex, fgHex);
    const faceMat = new THREE.MeshStandardMaterial({
      map: faceTex,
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

  function tagInspectable(obj, title, detail) {
    obj.traverse(child => {
      if (child.isMesh) {
        child.userData.inspectInfo = { title, detail };
      }
    });
  }

  function buildOperatorChair(x, y, z, rotY = 0) {
    const g = new THREE.Group();
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.5 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.2, metalness: 0.85 });

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 0.06, 12), chromeMat);
    base.position.y = 0.03;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.42, 8), chromeMat);
    stem.position.y = 0.25;
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.09, 0.48), darkMat);
    seat.position.y = 0.48;
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.62, 0.08), darkMat);
    back.position.set(0, 0.82, 0.22);
    back.rotation.x = -0.08;
    g.add(base, stem, seat, back);
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    return g;
  }

  /**
   * 1. TECHNICAL CONTROL ROOM (y = 11.0, z = 26.8 .. 32.8)
   * Positioned behind & above Upper Balcony — ZERO obstruction!
   * Features transparent glass front partition, Sound Mixing Console,
   * Lighting Workstation, 3 Wall Monitors, Server Cabinets with animated LEDs.
   */
  function buildTechnicalControlRoom(scene, eventName, theatreStyleName, animators) {
    const group = new THREE.Group();
    const y0 = 11.0;
    const zCenter = 29.8;
    const styleLabel = String(theatreStyleName || 'ROYAL GRAND THEATRE').toUpperCase();

    const floorMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.5, metalness: 0.3 });
    const wallMat  = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.6, metalness: 0.2 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.18, roughness: 0.08, metalness: 0.85 });
    const deskMat  = new THREE.MeshStandardMaterial({ color: 0x1e1b4b, roughness: 0.35, metalness: 0.45 });
    const trimMat  = new THREE.MeshStandardMaterial({ color: 0x06b6d4, emissive: 0x06b6d4, emissiveIntensity: 0.6 });

    // Floor, Ceiling Panels, Rear & Side Walls, Transparent Front Glass Partition
    const floor = new THREE.Mesh(new THREE.BoxGeometry(14, 0.28, 6.2), floorMat);
    floor.position.set(0, y0, zCenter);

    const ceiling = new THREE.Mesh(new THREE.BoxGeometry(14, 0.22, 6.2), wallMat);
    ceiling.position.set(0, y0 + 3.4, zCenter);

    // Recessed ceiling LED strips
    [-3.5, 3.5].forEach(x => {
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 5.2), trimMat);
      led.position.set(x, y0 + 3.27, zCenter);
      group.add(led);
    });

    const rearWall = new THREE.Mesh(new THREE.BoxGeometry(14, 3.4, 0.22), wallMat);
    rearWall.position.set(0, y0 + 1.7, zCenter + 3.0);

    // Outer (+Z) illuminated 3D nameboard on the upper rectangular structure facing Entrance & Overview
    const outerUpperBoard = make3DPlaque(styleLabel, 'MAIN LED DISPLAY', 10.6, 2.2, '#020b1c', '#22d3ee');
    outerUpperBoard.position.set(0, y0 + 1.7, zCenter + 3.16);
    group.add(outerUpperBoard);

    [-6.9, 6.9].forEach(x => {
      const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.4, 6.2), wallMat);
      sideWall.position.set(x, y0 + 1.7, zCenter);
      group.add(sideWall);
    });

    // Transparent front observation glass overlooking auditorium
    const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(13.6, 2.5, 0.08), glassMat);
    frontGlass.position.set(0, y0 + 2.05, zCenter - 3.0);
    const kneeWall = new THREE.Mesh(new THREE.BoxGeometry(13.6, 0.9, 0.2), wallMat);
    kneeWall.position.set(0, y0 + 0.45, zCenter - 3.0);

    // Subtle interior control-room light
    const ctrlLight = new THREE.PointLight(0x38bdf8, 1.3, 14);
    ctrlLight.position.set(0, y0 + 2.8, zCenter);

    group.add(floor, ceiling, rearWall, frontGlass, kneeWall, ctrlLight);

    // --- SOUND ENGINEERING WORKSTATION (Left Desk: x = -2.6) ---
    const soundDesk = new THREE.Group();
    const deskTopL = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.12, 1.35), deskMat);
    deskTopL.position.set(-2.6, y0 + 0.92, zCenter - 1.5);
    const consoleBody = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.22, 0.95), new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.6, roughness: 0.3 }));
    consoleBody.position.set(-2.6, y0 + 1.06, zCenter - 1.5);
    consoleBody.rotation.x = 0.12;
    soundDesk.add(deskTopL, consoleBody);

    // 10 physical mixing fader sliders & illuminated mute buttons
    for (let i = 0; i < 10; i++) {
      const fx = -3.7 + i * 0.24;
      const slider = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 0.14), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.8 }));
      slider.position.set(fx, y0 + 1.18, zCenter - 1.4 - (i % 3) * 0.12);
      const btn = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.03, 0.08), new THREE.MeshStandardMaterial({ color: i % 2 ? 0x10b981 : 0x06b6d4, emissive: i % 2 ? 0x10b981 : 0x06b6d4, emissiveIntensity: 0.8 }));
      btn.position.set(fx, y0 + 1.17, zCenter - 1.75);
      soundDesk.add(slider, btn);
    }
    // Dual Studio Reference Monitors
    [-4.1, -1.1].forEach(mx => {
      const spk = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.48, 0.32), new THREE.MeshStandardMaterial({ color: 0x020617 }));
      spk.position.set(mx, y0 + 1.24, zCenter - 1.9);
      soundDesk.add(spk);
    });
    tagInspectable(soundDesk, 'Sound Engineering Console', '32-channel digital audio mixing workstation & studio monitors');
    group.add(soundDesk, buildOperatorChair(-2.6, y0 + 0.14, zCenter - 0.5, 0));

    // --- LIGHTING CONTROL WORKSTATION (Right Desk: x = +2.6) ---
    const lightDesk = new THREE.Group();
    const deskTopR = new THREE.Mesh(new THREE.BoxGeometry(4.0, 0.12, 1.35), deskMat);
    deskTopR.position.set(2.6, y0 + 0.92, zCenter - 1.5);
    lightDesk.add(deskTopR);

    // Triple curved DMX telemetry monitors
    const monTex = makeCanvasSign('DMX STAGE TELEMETRY', eventName.toUpperCase().slice(0, 22), '#020617', '#22d3ee');
    [1.6, 2.6, 3.6].forEach((mx, idx) => {
      const mon = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.52, 0.06), new THREE.MeshStandardMaterial({ map: monTex, emissive: 0x0891b2, emissiveIntensity: 0.35 }));
      mon.position.set(mx, y0 + 1.32, zCenter - 1.85);
      mon.rotation.y = (1 - idx) * 0.25;
      lightDesk.add(mon);
    });
    tagInspectable(lightDesk, 'Lighting Control Workstation', 'DMX spotlight & laser cue programming console');
    group.add(lightDesk, buildOperatorChair(2.6, y0 + 0.14, zCenter - 0.5, 0));

    // Control Room Entrance Sign mounted on front fascia above glass partition
    const ctrlSign = make3DPlaque('TECHNICAL CONTROL ROOM', null, 4.4, 0.65, '#020617', '#22d3ee');
    ctrlSign.position.set(0, y0 + 3.05, zCenter - 3.05);
    ctrlSign.rotation.y = Math.PI;
    group.add(ctrlSign);

    // Sound, Lighting, LED, Production & Server Equipment Room Plaques (mounted on rear wall)
    const soundSign = make3DPlaque('SOUND ENGINEERING ROOM', null, 3.0, 0.48, '#020617', '#10b981');
    soundSign.position.set(-4.6, y0 + 2.85, zCenter + 2.84); soundSign.rotation.y = Math.PI;

    const ledSign = make3DPlaque('LED CONTROL ROOM', null, 2.8, 0.48, '#020617', '#e879f9');
    ledSign.position.set(-1.5, y0 + 2.85, zCenter + 2.84); ledSign.rotation.y = Math.PI;

    const prodSign = make3DPlaque('PRODUCTION CONTROL', null, 2.8, 0.48, '#020617', '#fbbf24');
    prodSign.position.set(1.5, y0 + 2.85, zCenter + 2.84); prodSign.rotation.y = Math.PI;

    const lightSign = make3DPlaque('LIGHTING CONTROL ROOM', null, 3.0, 0.48, '#020617', '#38bdf8');
    lightSign.position.set(4.6, y0 + 2.85, zCenter + 2.84); lightSign.rotation.y = Math.PI;

    const srvSign = make3DPlaque('SERVER & EQUIPMENT ROOM', null, 3.0, 0.48, '#020617', '#34d399');
    srvSign.position.set(5.1, y0 + 2.75, zCenter + 1.85); srvSign.rotation.y = Math.PI;
    group.add(soundSign, ledSign, prodSign, lightSign, srvSign);

    // --- REAR WALL MONITORING SCREENS & SERVER CABINETS ---
    const wallScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(3.8, 1.3),
      new THREE.MeshStandardMaterial({ map: makeCanvasSign('LIVE SHOW TELEMETRY', eventName.toUpperCase().slice(0, 26), '#020617', '#a855f7'), emissive: 0x7c3aed, emissiveIntensity: 0.28 })
    );
    wallScreen.position.set(0, y0 + 1.85, zCenter + 2.86);
    wallScreen.rotation.y = Math.PI;
    group.add(wallScreen);

    const serverLEDs = [];
    [-5.6, -4.6, 4.6, 5.6].forEach((sx, idx) => {
      const rack = new THREE.Mesh(new THREE.BoxGeometry(0.8, 2.4, 0.8), new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.7, roughness: 0.3 }));
      rack.position.set(sx, y0 + 1.3, zCenter + 2.3);
      group.add(rack);
      for (let l = 0; l < 4; l++) {
        const ledMat = new THREE.MeshStandardMaterial({ color: 0x10b981, emissive: 0x10b981, emissiveIntensity: 0.9 });
        const led = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.04, 0.04), ledMat);
        led.position.set(sx, y0 + 0.7 + l * 0.45, zCenter + 1.88);
        group.add(led);
        serverLEDs.push({ mat: ledMat, phase: idx + l * 0.7 });
      }
      tagInspectable(rack, 'Media & Audio Server Rack', 'Redundant Dante audio & LED video processing servers');
    });

    animators.push(t => {
      serverLEDs.forEach(item => {
        item.mat.emissiveIntensity = 0.35 + Math.abs(Math.sin(t * 3.5 + item.phase)) * 0.85;
      });
    });

    scene.add(group);
    return group;
  }

  /**
   * 2. BACKSTAGE & ARTIST GREEN ROOM (z = -24 .. -33)
   */
  function buildBackstageAndGreenRoom(scene) {
    const g = new THREE.Group();
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x110c24, roughness: 0.6 });
    const sofaMat  = new THREE.MeshStandardMaterial({ color: 0x4c1d95, roughness: 0.5 });
    const mirrorMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.95, roughness: 0.05 });

    const bsFloor = new THREE.Mesh(new THREE.BoxGeometry(24, 0.35, 10), floorMat);
    bsFloor.position.set(0, 0.18, -27.5);
    g.add(bsFloor);

    // Artist Green Room Sofa + Coffee Table + Illuminated Vanity Mirror (left backstage)
    const sofa = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.75, 1.3), sofaMat);
    sofa.position.set(-6.5, 0.72, -29.5);
    const table = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.45, 1.0), new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.6 }));
    table.position.set(-6.5, 0.55, -27.5);
    const vanity = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.4, 0.15), mirrorMat);
    vanity.position.set(-6.5, 1.8, -31.8);
    tagInspectable(sofa, 'Artist Green Room', 'Private performer lounge with seating & illuminated dressing vanity');
    g.add(sofa, table, vanity);

    // Backstage Equipment Flight Cases (right backstage)
    [4.5, 6.2, 8.0].forEach((fx, i) => {
      const fcase = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.0 + (i % 2) * 0.3, 0.9), new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.35 }));
      fcase.position.set(fx, 0.85, -28.0);
      tagInspectable(fcase, 'Backstage Gear & Flight Cases', 'Instrument cases, wireless mic racks & stage monitors');
      g.add(fcase);
    });

    // Structural Backstage Portal Header (supported by side columns, never floating)
    const colMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.7, roughness: 0.3 });
    [-3.2, 3.2].forEach(px => {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.35, 3.8, 0.35), colMat);
      post.position.set(px, 1.9, -23.5);
      g.add(post);
    });
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.4, 0.4), colMat);
    lintel.position.set(0, 3.7, -23.5);
    g.add(lintel);

    const sign = make3DPlaque('ARTIST BACKSTAGE', null, 4.2, 0.65, '#0f172a', '#e879f9');
    sign.position.set(0, 3.7, -23.22);
    const greenSign = make3DPlaque('GREEN ROOM', null, 2.8, 0.52, '#0f172a', '#c084fc');
    greenSign.position.set(-6.5, 2.95, -31.82);
    const dressSign = make3DPlaque('DRESSING ROOM', null, 2.8, 0.52, '#0f172a', '#f472b6');
    dressSign.position.set(6.5, 2.95, -31.82);
    g.add(sign, greenSign, dressSign);

    scene.add(g);
  }

  /**
   * 3. LOBBY FACILITIES: Cafe, VIP Lounge, Exhibition, Security Room, Exits
   */
  function buildAdditionalLobbyRooms(scene) {
    const g = new THREE.Group();
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1e1b4b, roughness: 0.35, metalness: 0.55 });
    const loungeMat = new THREE.MeshStandardMaterial({ color: 0x581c87, roughness: 0.5 });
    const glassMat  = new THREE.MeshStandardMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.25, metalness: 0.85, roughness: 0.1 });

    // VIP Lounge Seating Cluster (x = +9.5, z = 31.5)
    const vipSofa1 = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.75, 1.1), loungeMat);
    vipSofa1.position.set(9.5, 0.55, 32.5);
    const vipTable = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.65, 0.48, 16), darkMetal);
    vipTable.position.set(9.5, 0.42, 31.0);
    tagInspectable(vipSofa1, 'VIP & Premium Waiting Lounge', 'Exclusive lounge seating for VIP & Premium pass holders');
    g.add(vipSofa1, vipTable);

    // Refreshment Bar & Barstools (x = -9.5, z = 31.0)
    [-10.8, -9.5, -8.2].forEach(bx => {
      const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.72, 12), darkMetal);
      stool.position.set(bx, 0.36, 28.8);
      g.add(stool);
    });

    // Exhibition Area Display Pedestals (x = -10.5, z = 36.5)
    [-12.0, -9.0].forEach(ex => {
      const ped = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.1, 1.1), darkMetal);
      ped.position.set(ex, 0.55, 36.8);
      const vitrine = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.95, 0.95), glassMat);
      vitrine.position.set(ex, 1.58, 36.8);
      const art = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.9, roughness: 0.1 }));
      art.position.set(ex, 1.58, 36.8);
      tagInspectable(ped, 'Exhibition Showcase', 'Interactive event merchandise & partner showcase vitrines');
      g.add(ped, vitrine, art);
    });

    // Security Room desk + illuminated plaque above (x = +12.5, z = 36.8)
    const secDesk = new THREE.Mesh(new THREE.BoxGeometry(3.0, 1.1, 1.2), darkMetal);
    secDesk.position.set(12.5, 0.55, 36.8);
    const secSign = make3DPlaque('SECURITY ROOM', null, 2.6, 0.52, '#020617', '#38bdf8');
    secSign.position.set(12.5, 2.85, 36.8);
    secSign.rotation.y = Math.PI;
    tagInspectable(secDesk, 'Security & Access Control', 'Venue CCTV monitoring and emergency coordination desk');
    g.add(secDesk, secSign);

    scene.add(g);
  }

  return {
    buildTechnicalControlRoom,
    buildBackstageAndGreenRoom,
    buildAdditionalLobbyRooms
  };
})();
