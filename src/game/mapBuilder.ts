import * as THREE from 'three';
import { MAP_HALF } from '../../shared/gameTypes.ts';
import type { ProceduralTextures } from './textures.ts';

export interface BoxCollider {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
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

export function getCityNameAt(x: number, z: number): string {
  for (const c of CITY_REGIONS) {
    if (Math.hypot(x - c.x, z - c.z) <= c.r) {
      return c.name;
    }
  }
  return 'Bharat Plains';
}

export function build3DIndiaMap(scene: THREE.Scene, tex: ProceduralTextures): BoxCollider[] {
  const colliders: BoxCollider[] = [];

  const addBox = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
    collide = true,
    opts?: { roughness?: number; metalness?: number; map?: THREE.Texture }
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshStandardMaterial({
        color,
        roughness: opts?.roughness ?? 0.8,
        metalness: opts?.metalness ?? 0.06,
        map: opts?.map ?? null,
      })
    );
    mesh.position.set(x, y + h / 2, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    if (collide) {
      colliders.push({ x, z, w, d, h: y + h });
    }
    return mesh;
  };

  // Extended Outer Terrain (reaches far into horizon fog so no void edges appear)
  const outerGround = new THREE.Mesh(
    new THREE.PlaneGeometry(MAP_HALF * 6, MAP_HALF * 6),
    new THREE.MeshStandardMaterial({ color: 0x4f733f, roughness: 0.96, map: tex.grass })
  );
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = -0.02;
  outerGround.receiveShadow = true;
  scene.add(outerGround);

  // Natural Perimeter Ridges & Coastal Horizon (never rectangular boxed indoor walls)
  const ridgeMat = new THREE.MeshStandardMaterial({ color: 0x5d6e55, roughness: 0.92, flatShading: true });
  for (let i = 0; i < 36; i++) {
    const angle = (i / 36) * Math.PI * 2;
    const dist = MAP_HALF + 45 + (i % 3) * 18;
    const rx = Math.cos(angle) * dist;
    const rz = Math.sin(angle) * dist;
    // Leave south-west open to Arabian Sea
    if (rx < -20 && rz > 120) continue;
    const hill = new THREE.Mesh(
      new THREE.ConeGeometry(28 + (i % 4) * 9, 26 + (i % 5) * 8, 6),
      ridgeMat
    );
    hill.position.set(rx, 10, rz);
    hill.rotation.y = i * 0.7;
    scene.add(hill);
  }

  // City Biomes (Y offset >= 0.03 to avoid Z-fighting)
  const addBiome = (x: number, z: number, w: number, d: number, color: number) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, d),
      new THREE.MeshStandardMaterial({ color, roughness: 0.94, map: tex.sandstone })
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.03, z);
    m.receiveShadow = true;
    scene.add(m);
  };
  addBiome(-95, -95, 130, 130, 0xc9ab84); // Delhi
  addBiome(95, -95, 130, 130, 0xdec496); // Banaras
  addBiome(-105, 0, 100, 95, 0xdfa99e); // Jaipur
  addBiome(-90, 100, 140, 120, 0x7a8799); // Mumbai
  addBiome(100, 95, 120, 120, 0xe8d5a3); // Goa

  // National Highways with Asphalt Texture (offset +0.06)
  const roadMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, map: tex.asphalt });
  const addRoad = (x: number, z: number, w: number, d: number, rotY = 0) => {
    const r = new THREE.Mesh(new THREE.PlaneGeometry(w, d), roadMat);
    r.rotation.x = -Math.PI / 2;
    r.rotation.z = rotY;
    r.position.set(x, 0.06, z);
    r.receiveShadow = true;
    scene.add(r);
  };
  addRoad(0, 0, 12, 330);
  addRoad(0, 0, 12, 330, Math.PI / 2);

  // --- 1. DELHI (North-West: x=-95, z=-95) ---
  // Red Fort Walls, Bastions & Lahori Gate
  addBox(-125, 0, -135, 50, 7, 4, 0x9e3329, true, { map: tex.sandstone });
  addBox(-65, 0, -135, 50, 7, 4, 0x9e3329, true, { map: tex.sandstone });
  addBox(-148, 0, -95, 4, 7, 76, 0x9e3329, true, { map: tex.sandstone });
  addBox(-42, 0, -95, 4, 7, 76, 0x9e3329, true, { map: tex.sandstone });
  // Corner Chhatri Turrets on Red Fort
  [
    [-148, -135],
    [-42, -135],
    [-148, -55],
    [-42, -55],
  ].forEach(([tx, tz]) => {
    addBox(tx, 0, tz, 7, 10, 7, 0x8f2920, true, { map: tex.sandstone });
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(3.2, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.35, metalness: 0.15 })
    );
    dome.position.set(tx, 10, tz);
    dome.castShadow = true;
    scene.add(dome);
  });
  // Diwan-i-Aam Pavilion
  addBox(-95, 0, -95, 18, 5.5, 14, 0xb84a3c, true, { map: tex.sandstone });
  addBox(-95, 5.5, -95, 20, 1.2, 16, 0x9e3329, false);

  // India Gate (Multi-part Sandstone Triumphal Arch)
  addBox(-103, 0, -52, 5.5, 13.5, 6.5, 0xd8b482, true, { map: tex.sandstone });
  addBox(-87, 0, -52, 5.5, 13.5, 6.5, 0xd8b482, true, { map: tex.sandstone });
  addBox(-95, 11.5, -52, 23, 3.8, 7.2, 0xc79e69, false, { map: tex.sandstone });
  addBox(-95, 15.3, -52, 16, 1.8, 5.2, 0xb88b56, false);
  // Amar Jawan Jyoti Plinth
  addBox(-95, 0, -45, 3.2, 1.2, 3.2, 0x334155, true, { roughness: 0.35, metalness: 0.4 });
  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.45, 1.2, 8),
    new THREE.MeshStandardMaterial({ color: 0xff8c00, emissive: 0xff6600, emissiveIntensity: 1.5 })
  );
  flame.position.set(-95, 1.8, -45);
  scene.add(flame);

  // --- 2. BANARAS (North-East: x=95, z=-95) ---
  const ganga = new THREE.Mesh(
    new THREE.PlaneGeometry(75, 240),
    new THREE.MeshStandardMaterial({
      color: 0x1e88a8,
      roughness: 0.18,
      metalness: 0.35,
      map: tex.water,
    })
  );
  ganga.rotation.x = -Math.PI / 2;
  ganga.position.set(162, 0.08, -75);
  ganga.receiveShadow = true;
  scene.add(ganga);

  // Stepped Ghats descending toward Ganga
  for (let s = 0; s < 4; s++) {
    addBox(122 + s * 3.2, 0, -85, 4, 2.4 - s * 0.52, 115, 0xd6b685, false, { map: tex.sandstone });
  }

  // Composite Kashi Temples (Plinth + Sanctum + Shikhara + Golden Kalash)
  const addTemple = (tx: number, tz: number) => {
    addBox(tx, 0, tz, 16, 1.4, 16, 0xb8763e, true, { map: tex.sandstone });
    addBox(tx, 1.4, tz, 13, 6.2, 13, 0xc97b36, true, { map: tex.sandstone });
    const spire = new THREE.Mesh(
      new THREE.ConeGeometry(7.2, 11, 4),
      new THREE.MeshStandardMaterial({ color: 0xe69c3e, roughness: 0.6, map: tex.sandstone })
    );
    spire.position.set(tx, 13.1, tz);
    spire.rotation.y = Math.PI / 4;
    spire.castShadow = true;
    scene.add(spire);

    const kalash = new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.2, metalness: 0.9 })
    );
    kalash.position.set(tx, 19.1, tz);
    scene.add(kalash);
  };
  addTemple(80, -110);
  addTemple(98, -72);

  // --- 3. JAIPUR (West: x=-105, z=0) ---
  // Pink City Hawa Mahal multi-tier facade
  addBox(-115, 0, -15, 22, 10, 12, 0xe07a8d, true, { map: tex.sandstone });
  addBox(-115, 10, -15, 16, 5, 8.5, 0xd96b80, false, { map: tex.sandstone });
  addBox(-115, 15, -15, 9, 3.5, 5.5, 0xcf5970, false);
  // Jharokha window details
  for (let w = -8; w <= 8; w += 4) {
    addBox(-115 + w, 3, -8.8, 1.8, 3.2, 0.5, 0xfff1f2, false);
  }
  addBox(-85, 0, 18, 18, 7, 14, 0xd96b80, true, { map: tex.sandstone });

  // --- 4. NAGPUR (Center: x=0, z=0) ---
  addBox(-16, 0, -18, 14, 6, 10, 0x64748b, true, { roughness: 0.6, metalness: 0.25 });
  addBox(18, 0, 16, 14, 6, 10, 0x475569, true, { roughness: 0.6, metalness: 0.25 });
  // Zero Mile Monument (Stepped Pedestal + Obelisk + Golden Cap)
  addBox(0, 0, 0, 5.4, 1.2, 5.4, 0x475569, true);
  addBox(0, 1.2, 0, 3.2, 7.5, 3.2, 0xf59e0b, true, { map: tex.sandstone });
  const obeliskTip = new THREE.Mesh(
    new THREE.ConeGeometry(2.2, 3.0, 4),
    new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.25, metalness: 0.7 })
  );
  obeliskTip.position.set(0, 10.2, 0);
  obeliskTip.rotation.y = Math.PI / 4;
  obeliskTip.castShadow = true;
  scene.add(obeliskTip);

  // --- 5. MUMBAI (South-West: x=-90, z=100) ---
  const sea = new THREE.Mesh(
    new THREE.PlaneGeometry(340, 190),
    new THREE.MeshStandardMaterial({ color: 0x1669a3, roughness: 0.16, metalness: 0.35, map: tex.water })
  );
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(-100, 0.08, 225);
  scene.add(sea);

  // Marine Drive Sea Wall
  addBox(-90, 0, 134, 140, 1.4, 2.2, 0x94a3b8, true);

  // Skyscrapers with Glass Top Accents
  addBox(-120, 0, 75, 16, 26, 16, 0x334155, true, { roughness: 0.38, metalness: 0.45 });
  addBox(-120, 26, 75, 10, 2.2, 10, 0x38bdf8, false, { roughness: 0.15, metalness: 0.85 });
  addBox(-82, 0, 70, 18, 20, 14, 0x475569, true, { roughness: 0.42, metalness: 0.4 });
  // Port Cargo Containers
  addBox(-115, 0, 110, 14, 3.6, 5, 0xdc2626, true, { roughness: 0.45, metalness: 0.55 });
  addBox(-94, 0, 112, 14, 3.6, 5, 0x2563eb, true, { roughness: 0.45, metalness: 0.55 });
  addBox(-105, 0, 122, 14, 3.6, 5, 0x16a34a, true, { roughness: 0.45, metalness: 0.55 });

  // Gateway of India
  addBox(-62, 0, 126, 4.2, 11.5, 5.2, 0xc2a270, true, { map: tex.sandstone });
  addBox(-48, 0, 126, 4.2, 11.5, 5.2, 0xc2a270, true, { map: tex.sandstone });
  addBox(-55, 9.2, 126, 19, 3.8, 5.8, 0xb08f5c, false, { map: tex.sandstone });
  const gwDome = new THREE.Mesh(
    new THREE.SphereGeometry(2.6, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0xc2a270, roughness: 0.6 })
  );
  gwDome.position.set(-55, 13, 126);
  scene.add(gwDome);

  // --- 6. GOA (South-East: x=100, z=95) ---
  const addGoaVilla = (vx: number, vz: number, wallCol: number) => {
    addBox(vx, 0, vz, 15, 4.8, 11, wallCol, true);
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(10.5, 3.4, 4),
      new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.72 })
    );
    roof.position.set(vx, 6.5, vz);
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    scene.add(roof);
  };
  addGoaVilla(82, 82, 0xfef3c7);
  addGoaVilla(115, 105, 0xe0f2fe);

  // --- INSTANCED 3D TREES (Trunks + Lower Crown + Upper Crown) ---
  const treePositions: { x: number; z: number; s: number }[] = [];
  for (let i = 0; i < 85; i++) {
    const tx = (Math.random() * 2 - 1) * (MAP_HALF - 14);
    const tz = (Math.random() * 2 - 1) * (MAP_HALF - 14);
    // Keep roads clear
    if (Math.abs(tx) < 10 || Math.abs(tz) < 10) continue;
    // Keep water/buildings clear
    if (tx > 120 && tz < 25) continue;
    if (tz > 130 && tx < -10) continue;
    if (colliders.some((c) => Math.abs(tx - c.x) < c.w / 2 + 4.5 && Math.abs(tz - c.z) < c.d / 2 + 4.5)) {
      continue;
    }
    const s = 0.85 + Math.random() * 0.35;
    treePositions.push({ x: tx, z: tz, s });
    colliders.push({ x: tx, z: tz, w: 1.4, d: 1.4, h: 5 * s });
  }

  const count = treePositions.length;
  if (count > 0) {
    const trunkGeo = new THREE.CylinderGeometry(0.42, 0.68, 4.6, 7);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3a21, roughness: 0.9 });
    const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, count);
    trunkInst.castShadow = true;
    trunkInst.receiveShadow = true;

    const crownLowerGeo = new THREE.ConeGeometry(3.3, 4.8, 7);
    const crownUpperGeo = new THREE.ConeGeometry(2.3, 4.0, 7);
    const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 });
    const crownLowerInst = new THREE.InstancedMesh(crownLowerGeo, leafMat, count);
    const crownUpperInst = new THREE.InstancedMesh(crownUpperGeo, leafMat, count);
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

    scene.add(trunkInst, crownLowerInst, crownUpperInst);
  }

  return colliders;
}
