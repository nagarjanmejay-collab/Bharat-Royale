import * as THREE from 'three';
import { CS_MAP_HALF, LW_MAP_HALF, MAP_HALF, type GameMode } from '../../shared/gameTypes.ts';
import type { ProceduralTextures } from './textures.ts';

export interface BoxCollider {
  x: number;
  z: number;
  w: number;
  d: number;
  yMin: number;
  yMax: number;
}

export interface WalkableSurface {
  x: number;
  z: number;
  w: number;
  d: number;
  topY: number;
  /** Optional linear ramp along Z or X axis */
  rampAxis?: 'x' | 'z';
  rampMinY?: number;
  rampMaxY?: number;
  rampDir?: 1 | -1;
}

export interface CityRegion {
  name: string;
  x: number;
  z: number;
  r: number;
}

export const CITY_REGIONS: CityRegion[] = [
  { name: 'Delhi — Red Fort & India Gate', x: -95, z: -95, r: 72 },
  { name: 'Banaras — Ganga Ghats', x: 95, z: -95, r: 72 },
  { name: 'Jaipur — Hawa Mahal', x: -105, z: 0, r: 58 },
  { name: 'Mumbai — Marine Drive & Port', x: -90, z: 100, r: 75 },
  { name: 'Goa — Palm Coastline', x: 100, z: 95, r: 68 },
  { name: 'Nagpur — Zero Mile Center', x: 0, z: 0, r: 46 },
];

export function getCityNameAt(x: number, z: number, mode: GameMode): string {
  if (mode === 'CS_RANKED') return 'CS Ranked · Delhi Courtyard';
  if (mode === 'LONE_WOLF') return 'Lone Wolf · Nagpur Cage';
  for (const c of CITY_REGIONS) {
    if (Math.hypot(x - c.x, z - c.z) <= c.r) return c.name;
  }
  return 'Bharat Plains';
}

export function groundHeightAt(
  x: number,
  z: number,
  curY: number,
  walkables: WalkableSurface[]
): number {
  let highest = 0;
  const stepTolerance = 0.9;
  for (const s of walkables) {
    if (Math.abs(x - s.x) <= s.w / 2 + 0.35 && Math.abs(z - s.z) <= s.d / 2 + 0.35) {
      let surfaceY = s.topY;
      if (s.rampAxis && s.rampMinY !== undefined && s.rampMaxY !== undefined) {
        const halfSpan = (s.rampAxis === 'x' ? s.w : s.d) / 2;
        const delta = s.rampAxis === 'x' ? x - s.x : z - s.z;
        const norm = (delta * (s.rampDir ?? 1) + halfSpan) / (halfSpan * 2);
        const t = Math.max(0, Math.min(1, norm));
        surfaceY = s.rampMinY + (s.rampMaxY - s.rampMinY) * t;
      }
      if (surfaceY <= curY + stepTolerance && surfaceY > highest) {
        highest = surfaceY;
      }
    }
  }
  return highest;
}

export interface BuiltMap {
  group: THREE.Group;
  colliders: BoxCollider[];
  walkables: WalkableSurface[];
  mapHalf: number;
  dispose: () => void;
}

export function buildArenaMap(mode: GameMode, tex: ProceduralTextures): BuiltMap {
  const group = new THREE.Group();
  const colliders: BoxCollider[] = [];
  const walkables: WalkableSurface[] = [];

  const addBox = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
    collide = true,
    opts?: {
      roughness?: number;
      metalness?: number;
      map?: THREE.Texture;
      bumpMap?: THREE.Texture;
      walkable?: boolean;
    }
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshStandardMaterial({
        color,
        roughness: opts?.roughness ?? 0.78,
        metalness: opts?.metalness ?? 0.08,
        map: opts?.map ?? null,
        bumpMap: opts?.bumpMap ?? null,
        bumpScale: opts?.bumpMap ? 0.14 : 0,
      })
    );
    mesh.position.set(x, y + h / 2, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    if (collide) {
      colliders.push({ x, z, w, d, yMin: y, yMax: y + h });
    }
    if (opts?.walkable) {
      walkables.push({ x, z, w, d, topY: y + h });
    }
    return mesh;
  };

  const addRamp = (
    x: number,
    z: number,
    w: number,
    d: number,
    minY: number,
    maxY: number,
    axis: 'x' | 'z',
    dir: 1 | -1,
    color: number
  ) => {
    const span = axis === 'x' ? w : d;
    const height = maxY - minY;
    const len = Math.hypot(span, height);
    const angle = Math.atan2(height, span);
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(axis === 'x' ? len : w, 0.4, axis === 'z' ? len : d),
      new THREE.MeshStandardMaterial({ color, roughness: 0.84, map: tex.concrete })
    );
    mesh.position.set(x, (minY + maxY) / 2 - 0.18, z);
    if (axis === 'z') mesh.rotation.x = -dir * angle;
    else mesh.rotation.z = dir * angle;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    walkables.push({
      x,
      z,
      w,
      d,
      topY: maxY,
      rampAxis: axis,
      rampMinY: minY,
      rampMaxY: maxY,
      rampDir: dir,
    });
  };

  // Composite Auto-Rickshaw (Tuk-Tuk) Cover Prop
  const addAutoRickshaw = (rx: number, rz: number, rotY: number) => {
    const auto = new THREE.Group();
    auto.position.set(rx, 0, rz);
    auto.rotation.y = rotY;

    const greenMat = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.4, metalness: 0.35 });
    const yellowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45, metalness: 0.1 });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.88 });
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.15, metalness: 0.75 });

    const body = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.85, 2.7), greenMat);
    body.position.y = 0.68;
    body.castShadow = true;
    auto.add(body);

    const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.95, 2.45), yellowMat);
    canopy.position.set(0, 1.56, -0.05);
    canopy.castShadow = true;
    auto.add(canopy);

    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.55, 0.12), glassMat);
    windshield.position.set(0, 1.48, 1.24);
    windshield.rotation.x = -0.18;
    auto.add(windshield);

    const wheelGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.18, 10);
    [
      [0, 1.05],
      [-0.72, -0.92],
      [0.72, -0.92],
    ].forEach(([wx, wz]) => {
      const wheel = new THREE.Mesh(wheelGeo, tireMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(wx, 0.28, wz);
      auto.add(wheel);
    });

    group.add(auto);
    const isRot90 = Math.abs(Math.sin(rotY)) > 0.7;
    colliders.push({
      x: rx,
      z: rz,
      w: isRot90 ? 2.7 : 1.65,
      d: isRot90 ? 1.65 : 2.7,
      yMin: 0,
      yMax: 2.1,
    });
  };

  // Composite Cargo Truck Cover Prop
  const addCargoTruck = (tx: number, tz: number, rotY: number, cabColor: number) => {
    const truck = new THREE.Group();
    truck.position.set(tx, 0, tz);
    truck.rotation.y = rotY;

    const cabMat = new THREE.MeshStandardMaterial({ color: cabColor, roughness: 0.4, metalness: 0.35 });
    const bedMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.78, map: tex.wood });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.9 });

    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.4, 2.2, 2.1), cabMat);
    cab.position.set(0, 1.45, 2.2);
    cab.castShadow = true;
    truck.add(cab);

    const bed = new THREE.Mesh(new THREE.BoxGeometry(2.55, 2.4, 4.6), bedMat);
    bed.position.set(0, 1.65, -1.2);
    bed.castShadow = true;
    truck.add(bed);

    const wheelGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.34, 10);
    [
      [-1.18, 2.1],
      [1.18, 2.1],
      [-1.18, -1.8],
      [1.18, -1.8],
    ].forEach(([wx, wz]) => {
      const w = new THREE.Mesh(wheelGeo, tireMat);
      w.rotation.z = Math.PI / 2;
      w.position.set(wx, 0.46, wz);
      truck.add(w);
    });

    group.add(truck);
    const isRot90 = Math.abs(Math.sin(rotY)) > 0.7;
    colliders.push({
      x: tx,
      z: tz,
      w: isRot90 ? 6.8 : 2.6,
      d: isRot90 ? 2.6 : 6.8,
      yMin: 0,
      yMax: 2.9,
    });
  };

  // Bazaar Market Stall
  const addBazaarStall = (bx: number, bz: number, awningColor: number) => {
    addBox(bx, 0, bz, 4.2, 1.1, 2.6, 0x92400e, true, { map: tex.wood, walkable: true });
    addBox(bx - 1.9, 1.1, bz - 1.1, 0.16, 1.9, 0.16, 0x78350f, false);
    addBox(bx + 1.9, 1.1, bz - 1.1, 0.16, 1.9, 0.16, 0x78350f, false);
    addBox(bx - 1.9, 1.1, bz + 1.1, 0.16, 1.9, 0.16, 0x78350f, false);
    addBox(bx + 1.9, 1.1, bz + 1.1, 0.16, 1.9, 0.16, 0x78350f, false);
    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(4.8, 0.18, 3.2),
      new THREE.MeshStandardMaterial({ color: awningColor, roughness: 0.75 })
    );
    awning.position.set(bx, 3.05, bz);
    awning.rotation.x = 0.12;
    awning.castShadow = true;
    group.add(awning);
  };

  // Sky Dome & Soft Clouds (all modes)
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(520, 24, 16),
    new THREE.MeshBasicMaterial({ map: tex.skyDome, side: THREE.BackSide, fog: false })
  );
  group.add(sky);

  const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.78 });
  for (let i = 0; i < 18; i++) {
    const cloud = new THREE.Group();
    const angle = (i / 18) * Math.PI * 2;
    const dist = 160 + (i % 3) * 65;
    cloud.position.set(Math.cos(angle) * dist, 95 + (i % 4) * 14, Math.sin(angle) * dist);
    for (let p = 0; p < 3; p++) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(10 + p * 3, 8, 6), cloudMat);
      puff.position.set((p - 1) * 10, (p % 2) * 3, 0);
      puff.scale.set(1.6, 0.65, 1.1);
      cloud.add(puff);
    }
    group.add(cloud);
  }

  // ==================== MODE 1: BATTLE ROYALE INDIA MAP ====================
  if (mode === 'BR') {
    const outerGround = new THREE.Mesh(
      new THREE.PlaneGeometry(MAP_HALF * 6, MAP_HALF * 6),
      new THREE.MeshStandardMaterial({ color: 0x4f733f, roughness: 0.96, map: tex.grass })
    );
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.position.y = -0.02;
    outerGround.receiveShadow = true;
    group.add(outerGround);

    // Natural Perimeter Mountains
    const ridgeMat = new THREE.MeshStandardMaterial({ color: 0x5d6e55, roughness: 0.92, flatShading: true });
    for (let i = 0; i < 38; i++) {
      const angle = (i / 38) * Math.PI * 2;
      const dist = MAP_HALF + 45 + (i % 3) * 18;
      const rx = Math.cos(angle) * dist;
      const rz = Math.sin(angle) * dist;
      if (rx < -20 && rz > 120) continue;
      const hill = new THREE.Mesh(new THREE.ConeGeometry(28 + (i % 4) * 9, 28 + (i % 5) * 8, 6), ridgeMat);
      hill.position.set(rx, 10, rz);
      hill.rotation.y = i * 0.7;
      group.add(hill);
    }

    const addBiome = (x: number, z: number, w: number, d: number, color: number) => {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, d),
        new THREE.MeshStandardMaterial({ color, roughness: 0.94, map: tex.sandstone })
      );
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, 0.03, z);
      m.receiveShadow = true;
      group.add(m);
    };
    addBiome(-95, -95, 130, 130, 0xc9ab84); // Delhi
    addBiome(95, -95, 130, 130, 0xdec496); // Banaras
    addBiome(-105, 0, 100, 95, 0xdfa99e); // Jaipur
    addBiome(-90, 100, 140, 120, 0x7a8799); // Mumbai
    addBiome(100, 95, 120, 120, 0xe8d5a3); // Goa

    const roadMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, map: tex.asphalt });
    const addRoad = (x: number, z: number, w: number, d: number, rotY = 0) => {
      const r = new THREE.Mesh(new THREE.PlaneGeometry(w, d), roadMat);
      r.rotation.x = -Math.PI / 2;
      r.rotation.z = rotY;
      r.position.set(x, 0.06, z);
      r.receiveShadow = true;
      group.add(r);
    };
    addRoad(0, 0, 12, 330);
    addRoad(0, 0, 12, 330, Math.PI / 2);

    // Street Lamps along Highway
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.35 });
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    for (let pos = -130; pos <= 130; pos += 45) {
      if (Math.abs(pos) < 15) continue;
      [7.2, -7.2].forEach((offset) => {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 6.2, 6), poleMat);
        pole.position.set(offset, 3.1, pos);
        group.add(pole);
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 8), bulbMat);
        bulb.position.set(offset * 0.85, 6.1, pos);
        group.add(bulb);
      });
    }

    // 1. DELHI: Red Fort + Walkable Rampart + India Gate + Auto-Rickshaws
    addBox(-125, 0, -135, 50, 7, 4, 0x9e3329, true, { map: tex.sandstone, bumpMap: tex.stoneBump, walkable: true });
    addBox(-65, 0, -135, 50, 7, 4, 0x9e3329, true, { map: tex.sandstone, bumpMap: tex.stoneBump, walkable: true });
    addBox(-148, 0, -95, 4, 7, 76, 0x9e3329, true, { map: tex.sandstone, bumpMap: tex.stoneBump, walkable: true });
    addBox(-42, 0, -95, 4, 7, 76, 0x9e3329, true, { map: tex.sandstone, bumpMap: tex.stoneBump, walkable: true });
    // Ramp up to Red Fort North Wall
    addRamp(-125, -124, 6, 18, 0, 7, 'z', -1, 0xb84a3c);

    [
      [-148, -135],
      [-42, -135],
      [-148, -55],
      [-42, -55],
    ].forEach(([tx, tz]) => {
      addBox(tx, 0, tz, 7, 10, 7, 0x8f2920, true, { map: tex.sandstone, bumpMap: tex.stoneBump });
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(3.2, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.35, metalness: 0.15 })
      );
      dome.position.set(tx, 10, tz);
      dome.castShadow = true;
      group.add(dome);
    });
    addBox(-95, 0, -95, 18, 5.5, 14, 0xb84a3c, true, { map: tex.sandstone, bumpMap: tex.stoneBump, walkable: true });
    addBox(-95, 5.5, -95, 20, 1.2, 16, 0x9e3329, false);

    // India Gate
    addBox(-103, 0, -52, 5.5, 13.5, 6.5, 0xd8b482, true, { map: tex.sandstone, bumpMap: tex.stoneBump });
    addBox(-87, 0, -52, 5.5, 13.5, 6.5, 0xd8b482, true, { map: tex.sandstone, bumpMap: tex.stoneBump });
    addBox(-95, 11.5, -52, 23, 3.8, 7.2, 0xc79e69, false, { map: tex.sandstone });
    addBox(-95, 15.3, -52, 16, 1.8, 5.2, 0xb88b56, false);
    addBox(-95, 0, -45, 3.2, 1.2, 3.2, 0x334155, true, { roughness: 0.35, metalness: 0.4, walkable: true });
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.45, 1.2, 8),
      new THREE.MeshStandardMaterial({ color: 0xff8c00, emissive: 0xff6600, emissiveIntensity: 1.5 })
    );
    flame.position.set(-95, 1.8, -45);
    group.add(flame);

    addAutoRickshaw(-72, -62, 0.5);
    addAutoRickshaw(-112, -74, -0.8);

    // 2. BANARAS: Ganga + Walkable Ghats + River Boats + Kashi Temples
    const ganga = new THREE.Mesh(
      new THREE.PlaneGeometry(75, 240),
      new THREE.MeshStandardMaterial({ color: 0x1e88a8, roughness: 0.16, metalness: 0.38, map: tex.water })
    );
    ganga.rotation.x = -Math.PI / 2;
    ganga.position.set(162, 0.08, -75);
    ganga.receiveShadow = true;
    group.add(ganga);

    // Stepped Walkable Ghats
    for (let s = 0; s < 4; s++) {
      addBox(122 + s * 3.2, 0, -85, 4, 2.4 - s * 0.52, 115, 0xd6b685, false, {
        map: tex.sandstone,
        walkable: true,
      });
    }
    // River Boats on Ganga
    [-110, -68].forEach((bz) => {
      addBox(145, 0.1, bz, 3.2, 0.9, 8.5, 0x78350f, false, { map: tex.wood });
      const canopy = new THREE.Mesh(
        new THREE.CylinderGeometry(1.5, 1.5, 4.2, 8, 1, false, 0, Math.PI),
        new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.8, side: THREE.DoubleSide })
      );
      canopy.rotation.z = Math.PI / 2;
      canopy.rotation.y = Math.PI / 2;
      canopy.position.set(145, 1.3, bz);
      group.add(canopy);
    });

    const addTemple = (tx: number, tz: number) => {
      addBox(tx, 0, tz, 16, 1.4, 16, 0xb8763e, true, { map: tex.sandstone, walkable: true });
      addBox(tx, 1.4, tz, 13, 6.2, 13, 0xc97b36, true, { map: tex.sandstone, bumpMap: tex.stoneBump });
      const spire = new THREE.Mesh(
        new THREE.ConeGeometry(7.2, 11, 4),
        new THREE.MeshStandardMaterial({ color: 0xe69c3e, roughness: 0.6, map: tex.sandstone })
      );
      spire.position.set(tx, 13.1, tz);
      spire.rotation.y = Math.PI / 4;
      spire.castShadow = true;
      group.add(spire);

      const kalash = new THREE.Mesh(
        new THREE.SphereGeometry(0.95, 10, 10),
        new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.2, metalness: 0.9 })
      );
      kalash.position.set(tx, 19.1, tz);
      group.add(kalash);
    };
    addTemple(80, -110);
    addTemple(98, -72);
    addBazaarStall(66, -86, 0xef4444);

    // 3. JAIPUR: Hawa Mahal + Bazaar Stalls + Auto-Rickshaw
    addBox(-115, 0, -15, 22, 10, 12, 0xe07a8d, true, { map: tex.sandstone, bumpMap: tex.stoneBump });
    addBox(-115, 10, -15, 16, 5, 8.5, 0xd96b80, false, { map: tex.sandstone });
    addBox(-115, 15, -15, 9, 3.5, 5.5, 0xcf5970, false);
    for (let w = -8; w <= 8; w += 4) {
      addBox(-115 + w, 3, -8.8, 1.8, 3.2, 0.5, 0xfff1f2, false);
    }
    addBox(-85, 0, 18, 18, 7, 14, 0xd96b80, true, { map: tex.sandstone, bumpMap: tex.stoneBump });
    addBazaarStall(-96, -2, 0xf97316);
    addBazaarStall(-108, 14, 0x06b6d4);
    addAutoRickshaw(-75, 4, 1.2);

    // 4. NAGPUR: Zero Mile + Concrete Sandbag Bunkers + Cargo Truck
    addBox(-16, 0, -18, 14, 6, 10, 0x64748b, true, { map: tex.concrete, roughness: 0.6, metalness: 0.25 });
    addBox(18, 0, 16, 14, 6, 10, 0x475569, true, { map: tex.concrete, roughness: 0.6, metalness: 0.25 });
    addBox(0, 0, 0, 5.4, 1.2, 5.4, 0x475569, true, { map: tex.concrete, walkable: true });
    addBox(0, 1.2, 0, 3.2, 7.5, 3.2, 0xf59e0b, true, { map: tex.sandstone });
    const obeliskTip = new THREE.Mesh(
      new THREE.ConeGeometry(2.2, 3.0, 4),
      new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.25, metalness: 0.7 })
    );
    obeliskTip.position.set(0, 10.2, 0);
    obeliskTip.rotation.y = Math.PI / 4;
    obeliskTip.castShadow = true;
    group.add(obeliskTip);
    addCargoTruck(24, -10, 0.2, 0xea580c);
    addCargoTruck(-22, 22, Math.PI / 2, 0x2563eb);

    // 5. MUMBAI: Arabian Sea + Skyscrapers + Shipping Containers + Ramps + Gateway of India
    const sea = new THREE.Mesh(
      new THREE.PlaneGeometry(340, 190),
      new THREE.MeshStandardMaterial({ color: 0x1669a3, roughness: 0.16, metalness: 0.35, map: tex.water })
    );
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(-100, 0.08, 225);
    group.add(sea);

    addBox(-90, 0, 134, 140, 1.4, 2.2, 0x94a3b8, true, { map: tex.concrete, walkable: true });
    addBox(-120, 0, 75, 16, 26, 16, 0x334155, true, { roughness: 0.38, metalness: 0.45 });
    addBox(-120, 26, 75, 10, 2.2, 10, 0x38bdf8, false, { roughness: 0.15, metalness: 0.85 });
    addBox(-82, 0, 70, 18, 20, 14, 0x475569, true, { roughness: 0.42, metalness: 0.4 });

    addBox(-115, 0, 110, 14, 3.6, 5, 0xdc2626, true, { map: tex.metalRib, roughness: 0.45, metalness: 0.55, walkable: true });
    addRamp(-104, 110, 8, 4.6, 0, 3.6, 'x', -1, 0x64748b);
    addBox(-94, 0, 112, 14, 3.6, 5, 0x2563eb, true, { map: tex.metalRib, roughness: 0.45, metalness: 0.55, walkable: true });
    addBox(-105, 0, 122, 14, 3.6, 5, 0x16a34a, true, { map: tex.metalRib, roughness: 0.45, metalness: 0.55, walkable: true });

    addBox(-62, 0, 126, 4.2, 11.5, 5.2, 0xc2a270, true, { map: tex.sandstone, bumpMap: tex.stoneBump });
    addBox(-48, 0, 126, 4.2, 11.5, 5.2, 0xc2a270, true, { map: tex.sandstone, bumpMap: tex.stoneBump });
    addBox(-55, 9.2, 126, 19, 3.8, 5.8, 0xb08f5c, false, { map: tex.sandstone });
    const gwDome = new THREE.Mesh(
      new THREE.SphereGeometry(2.6, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0xc2a270, roughness: 0.6 })
    );
    gwDome.position.set(-55, 13, 126);
    group.add(gwDome);
    addAutoRickshaw(-65, 92, -0.4);

    // 6. GOA: Villas + Coconut Palms + Beach Crates
    const addGoaVilla = (vx: number, vz: number, wallCol: number) => {
      addBox(vx, 0, vz, 15, 4.8, 11, wallCol, true);
      const roof = new THREE.Mesh(
        new THREE.ConeGeometry(10.5, 3.4, 4),
        new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.72 })
      );
      roof.position.set(vx, 6.5, vz);
      roof.rotation.y = Math.PI / 4;
      roof.castShadow = true;
      group.add(roof);
    };
    addGoaVilla(82, 82, 0xfef3c7);
    addGoaVilla(115, 105, 0xe0f2fe);
    addBox(96, 0, 96, 2.2, 1.5, 2.2, 0xa16207, true, { map: tex.wood, walkable: true });

    // Instanced Trees + Rocks
    const treePositions: { x: number; z: number; s: number }[] = [];
    for (let i = 0; i < 90; i++) {
      const tx = (Math.random() * 2 - 1) * (MAP_HALF - 14);
      const tz = (Math.random() * 2 - 1) * (MAP_HALF - 14);
      if (Math.abs(tx) < 11 || Math.abs(tz) < 11) continue;
      if (tx > 120 && tz < 25) continue;
      if (tz > 130 && tx < -10) continue;
      if (colliders.some((c) => Math.abs(tx - c.x) < c.w / 2 + 5 && Math.abs(tz - c.z) < c.d / 2 + 5)) {
        continue;
      }
      const s = 0.85 + Math.random() * 0.35;
      treePositions.push({ x: tx, z: tz, s });
      colliders.push({ x: tx, z: tz, w: 1.4, d: 1.4, yMin: 0, yMax: 5 * s });
    }

    if (treePositions.length > 0) {
      const count = treePositions.length;
      const trunkGeo = new THREE.CylinderGeometry(0.42, 0.68, 4.6, 7);
      const trunkInst = new THREE.InstancedMesh(
        trunkGeo,
        new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.9 }),
        count
      );
      trunkInst.castShadow = true;
      trunkInst.receiveShadow = true;

      const crownLowerInst = new THREE.InstancedMesh(
        new THREE.ConeGeometry(3.3, 4.8, 7),
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 }),
        count
      );
      const crownUpperInst = new THREE.InstancedMesh(
        new THREE.ConeGeometry(2.3, 4.0, 7),
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 }),
        count
      );
      crownLowerInst.castShadow = true;
      crownUpperInst.castShadow = true;

      const dummy = new THREE.Object3D();
      const tint = new THREE.Color();
      treePositions.forEach((tp, idx) => {
        dummy.position.set(tp.x, 2.3 * tp.s, tp.z);
        dummy.scale.set(tp.s, tp.s, tp.s);
        dummy.rotation.y = idx * 0.8;
        dummy.updateMatrix();
        trunkInst.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(tp.x, 5.4 * tp.s, tp.z);
        dummy.updateMatrix();
        crownLowerInst.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(tp.x, 7.6 * tp.s, tp.z);
        dummy.updateMatrix();
        crownUpperInst.setMatrixAt(idx, dummy.matrix);

        tint.setHSL(0.32 + (idx % 5) * 0.012, 0.54, 0.28 + (idx % 3) * 0.04);
        crownLowerInst.setColorAt(idx, tint);
        tint.offsetHSL(0, 0, 0.05);
        crownUpperInst.setColorAt(idx, tint);
      });

      trunkInst.instanceMatrix.needsUpdate = true;
      crownLowerInst.instanceMatrix.needsUpdate = true;
      crownUpperInst.instanceMatrix.needsUpdate = true;
      if (crownLowerInst.instanceColor) crownLowerInst.instanceColor.needsUpdate = true;
      if (crownUpperInst.instanceColor) crownUpperInst.instanceColor.needsUpdate = true;
      trunkInst.computeBoundingSphere();
      crownLowerInst.computeBoundingSphere();
      crownUpperInst.computeBoundingSphere();
      group.add(trunkInst, crownLowerInst, crownUpperInst);
    }

    // Instanced Natural Rock Outcrops
    const rocks: { x: number; z: number; s: number }[] = [];
    for (let i = 0; i < 36; i++) {
      const rx = (Math.random() * 2 - 1) * (MAP_HALF - 18);
      const rz = (Math.random() * 2 - 1) * (MAP_HALF - 18);
      if (Math.abs(rx) < 10 || Math.abs(rz) < 10) continue;
      if (colliders.some((c) => Math.abs(rx - c.x) < c.w / 2 + 3 && Math.abs(rz - c.z) < c.d / 2 + 3)) continue;
      const s = 0.8 + Math.random() * 0.9;
      rocks.push({ x: rx, z: rz, s });
      colliders.push({ x: rx, z: rz, w: 2.4 * s, d: 2.4 * s, yMin: 0, yMax: 1.8 * s });
    }
    if (rocks.length > 0) {
      const rockInst = new THREE.InstancedMesh(
        new THREE.DodecahedronGeometry(1.5, 0),
        new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.9, flatShading: true }),
        rocks.length
      );
      rockInst.castShadow = true;
      rockInst.receiveShadow = true;
      const dummy = new THREE.Object3D();
      rocks.forEach((rk, i) => {
        dummy.position.set(rk.x, 0.65 * rk.s, rk.z);
        dummy.scale.set(rk.s * 1.2, rk.s * 0.8, rk.s);
        dummy.rotation.set(i * 0.4, i * 1.1, 0);
        dummy.updateMatrix();
        rockInst.setMatrixAt(i, dummy.matrix);
      });
      rockInst.instanceMatrix.needsUpdate = true;
      rockInst.computeBoundingSphere();
      group.add(rockInst);
    }

    return {
      group,
      colliders,
      walkables,
      mapHalf: MAP_HALF,
      dispose: () => disposeGroup(group),
    };
  }

  // ==================== MODE 2: CS RANKED (DELHI COURTYARD 4v4) ====================
  if (mode === 'CS_RANKED') {
    const outerGrass = new THREE.Mesh(
      new THREE.PlaneGeometry(420, 420),
      new THREE.MeshStandardMaterial({ color: 0x4b6e3c, roughness: 0.95, map: tex.grass })
    );
    outerGrass.rotation.x = -Math.PI / 2;
    outerGrass.position.y = -0.02;
    outerGrass.receiveShadow = true;
    group.add(outerGrass);

    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(CS_MAP_HALF * 2, CS_MAP_HALF * 2),
      new THREE.MeshStandardMaterial({ color: 0xd6bfa2, roughness: 0.9, map: tex.sandstone })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0.02;
    floor.receiveShadow = true;
    group.add(floor);

    // Perimeter Fort Colonnade
    addBox(0, 0, -CS_MAP_HALF, CS_MAP_HALF * 2, 7, 3, 0x9e3329, true, { map: tex.sandstone, bumpMap: tex.stoneBump });
    addBox(0, 0, CS_MAP_HALF, CS_MAP_HALF * 2, 7, 3, 0x9e3329, true, { map: tex.sandstone, bumpMap: tex.stoneBump });
    addBox(-CS_MAP_HALF, 0, 0, 3, 7, CS_MAP_HALF * 2, 0x9e3329, true, { map: tex.sandstone, bumpMap: tex.stoneBump });
    addBox(CS_MAP_HALF, 0, 0, 3, 7, CS_MAP_HALF * 2, 0x9e3329, true, { map: tex.sandstone, bumpMap: tex.stoneBump });

    // Central Elevated Courtyard Deck + Twin Ramps (Team 0 side & Team 1 side)
    addBox(0, 0, 0, 16, 2.8, 14, 0xc79e69, true, { map: tex.sandstone, walkable: true });
    addRamp(0, -13, 6, 12, 0, 2.8, 'z', 1, 0xb88b56);
    addRamp(0, 13, 6, 12, 0, 2.8, 'z', -1, 0xb88b56);
    // Mid cover parapet on elevated deck
    addBox(-5.5, 2.8, 0, 2.2, 1.3, 8, 0x9e3329, true, { map: tex.sandstone });
    addBox(5.5, 2.8, 0, 2.2, 1.3, 8, 0x9e3329, true, { map: tex.sandstone });

    // Symmetrical Flank Lanes (Shipping Containers, Auto-Rickshaws, Bazaar Stalls)
    [-28, 28].forEach((lx) => {
      addBox(lx, 0, 0, 6, 3.6, 13, lx < 0 ? 0x2563eb : 0xdc2626, true, {
        map: tex.metalRib,
        roughness: 0.42,
        metalness: 0.55,
        walkable: true,
      });
      addBox(lx * 0.62, 0, -18, 8, 2.6, 3, 0x64748b, true, { map: tex.concrete });
      addBox(lx * 0.62, 0, 18, 8, 2.6, 3, 0x64748b, true, { map: tex.concrete });
      addBazaarStall(lx * 1.35, -16, 0xf59e0b);
      addBazaarStall(lx * 1.35, 16, 0x10b981);
    });

    addAutoRickshaw(-14, -6, 0.3);
    addAutoRickshaw(14, 6, -2.8);
    addCargoTruck(-38, -28, Math.PI / 2, 0x2563eb);
    addCargoTruck(38, 28, -Math.PI / 2, 0xdc2626);

    return {
      group,
      colliders,
      walkables,
      mapHalf: CS_MAP_HALF,
      dispose: () => disposeGroup(group),
    };
  }

  // ==================== MODE 3: LONE WOLF (NAGPUR IRON CAGE 1v1) ====================
  const outerConcrete = new THREE.Mesh(
    new THREE.PlaneGeometry(320, 320),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.94, map: tex.concrete })
  );
  outerConcrete.rotation.x = -Math.PI / 2;
  outerConcrete.position.y = -0.02;
  outerConcrete.receiveShadow = true;
  group.add(outerConcrete);

  const cageFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(LW_MAP_HALF * 2, LW_MAP_HALF * 2),
    new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.85, map: tex.concrete })
  );
  cageFloor.rotation.x = -Math.PI / 2;
  cageFloor.position.y = 0.02;
  cageFloor.receiveShadow = true;
  group.add(cageFloor);

  // Industrial Cage Perimeter Walls
  addBox(0, 0, -LW_MAP_HALF, LW_MAP_HALF * 2, 6, 2.5, 0x334155, true, { map: tex.metalRib });
  addBox(0, 0, LW_MAP_HALF, LW_MAP_HALF * 2, 6, 2.5, 0x334155, true, { map: tex.metalRib });
  addBox(-LW_MAP_HALF, 0, 0, 2.5, 6, LW_MAP_HALF * 2, 0x334155, true, { map: tex.metalRib });
  addBox(LW_MAP_HALF, 0, 0, 2.5, 6, LW_MAP_HALF * 2, 0x334155, true, { map: tex.metalRib });

  // Symmetrical 1v1 Cover Layout
  addBox(0, 0, 0, 5.5, 3.2, 5.5, 0xd97706, true, { map: tex.metalRib, walkable: true });
  [-12, 12].forEach((cx) => {
    addBox(cx, 0, -10, 4.5, 2.2, 2.2, 0x92400e, true, { map: tex.wood, walkable: true });
    addBox(cx, 0, 10, 4.5, 2.2, 2.2, 0x92400e, true, { map: tex.wood, walkable: true });
  });
  // Left & Right Walkable Catwalk Containers
  [-21, 21].forEach((sx) => {
    addBox(sx, 0, 0, 4.5, 2.8, 12, sx < 0 ? 0x2563eb : 0xdc2626, true, { map: tex.metalRib, walkable: true });
    addRamp(sx, -10, 4.2, 8, 0, 2.8, 'z', 1, 0x475569);
    addRamp(sx, 10, 4.2, 8, 0, 2.8, 'z', -1, 0x475569);
  });

  return {
    group,
    colliders,
    walkables,
    mapHalf: LW_MAP_HALF,
    dispose: () => disposeGroup(group),
  };
}

function disposeGroup(group: THREE.Group): void {
  group.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const m = obj as THREE.Mesh;
      m.geometry?.dispose();
      if (Array.isArray(m.material)) {
        m.material.forEach((mat) => mat.dispose());
      } else {
        m.material?.dispose();
      }
    }
  });
}
