import * as THREE from 'three';
import type { WeaponKey } from '../../shared/gameTypes.ts';

export interface CharacterUserData {
  bodyPivot: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  armR: THREE.Group;
  gunGroup: THREE.Group;
  scopeAttachment: THREE.Mesh;
  muzzleFlash: THREE.Mesh;
  para: THREE.Group;
  shadowDisc: THREE.Mesh;
  walkPhase: number;
  flashTimer: number;
}

export function createCharacterMesh(
  isPlayer: boolean,
  shirtColor: number,
  contactShadowTex: THREE.Texture,
  teamColorOverride?: number
): THREE.Group {
  const group = new THREE.Group();

  const accentHex = teamColorOverride ?? (isPlayer ? 0xf59e0b : 0xdc2626);
  const matSkin = new THREE.MeshStandardMaterial({ color: 0xd99b72, roughness: 0.72, metalness: 0.02 });
  const matShirt = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.76, metalness: 0.05 });
  const matVest = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42, metalness: 0.35 });
  const matPack = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.65, metalness: 0.2 });
  const matPants = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.85, metalness: 0.04 });
  const matBoot = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.32, metalness: 0.22 });
  const matAccent = new THREE.MeshStandardMaterial({ color: accentHex, roughness: 0.38, metalness: 0.38 });
  const matGunMetal = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.26, metalness: 0.86 });
  const matGunGrip = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.74, metalness: 0.06 });

  // Grounded contact shadow disc
  const shadowDisc = new THREE.Mesh(
    new THREE.PlaneGeometry(1.6, 1.6),
    new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.65,
    })
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.y = 0.04;
  group.add(shadowDisc);

  // Body Pivot (allows crouch drop & sprint lean)
  const bodyPivot = new THREE.Group();
  group.add(bodyPivot);

  // Torso + Tactical Vest + Backpack
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.84, 0.38), matShirt);
  torso.position.y = 1.24;
  torso.castShadow = true;
  bodyPivot.add(torso);

  const vest = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.62, 0.44), matVest);
  vest.position.y = 1.28;
  vest.castShadow = true;
  bodyPivot.add(vest);

  const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.62, 0.24), matPack);
  backpack.position.set(0, 1.32, -0.32);
  backpack.castShadow = true;
  bodyPivot.add(backpack);

  const packTrim = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.1, 0.26), matAccent);
  packTrim.position.set(0, 1.48, -0.32);
  bodyPivot.add(packTrim);

  // Shoulder Armor Pads
  [-0.44, 0.44].forEach((sx) => {
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.34), matAccent);
    pad.position.set(sx, 1.62, 0);
    pad.castShadow = true;
    bodyPivot.add(pad);
  });

  // Head + Helmet + Tactical Visor
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.46), matSkin);
  head.position.y = 1.96;
  head.castShadow = true;
  bodyPivot.add(head);

  const helmet = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.22, 0.54), matAccent);
  helmet.position.y = 2.16;
  helmet.castShadow = true;
  bodyPivot.add(helmet);

  const visor = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.11, 0.09),
    new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.14, metalness: 0.88 })
  );
  visor.position.set(0, 2.02, 0.23);
  bodyPivot.add(visor);

  // Articulated Legs with Knee Pads & Boots
  const buildLeg = (xOffset: number): THREE.Group => {
    const legPivot = new THREE.Group();
    legPivot.position.set(xOffset, 0.82, 0);
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.62, 0.28), matPants);
    thigh.position.y = -0.31;
    thigh.castShadow = true;
    legPivot.add(thigh);

    const kneePad = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.14, 0.32), matVest);
    kneePad.position.set(0, -0.4, 0.02);
    legPivot.add(kneePad);

    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.2, 0.36), matBoot);
    boot.position.set(0, -0.72, 0.04);
    boot.castShadow = true;
    legPivot.add(boot);
    return legPivot;
  };

  const legL = buildLeg(-0.2);
  const legR = buildLeg(0.2);
  bodyPivot.add(legL, legR);

  // Left Arm
  const armL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.66, 0.22), matShirt);
  armL.position.set(-0.48, 1.24, 0.1);
  armL.rotation.x = -0.3;
  armL.castShadow = true;
  bodyPivot.add(armL);

  // Right Arm + Weapon Assembly
  const armR = new THREE.Group();
  armR.position.set(0.48, 1.54, 0.02);

  const sleeveR = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.62, 0.22), matShirt);
  sleeveR.position.set(0, -0.24, 0.14);
  sleeveR.rotation.x = -Math.PI / 2.4;
  sleeveR.castShadow = true;
  armR.add(sleeveR);

  const gunGroup = new THREE.Group();
  gunGroup.position.set(0, -0.18, 0.46);

  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.58), matGunMetal);
  receiver.castShadow = true;
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.042, 0.52, 8), matGunMetal);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.03, 0.48);
  const mag = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.24, 0.12), matGunGrip);
  mag.position.set(0, -0.16, 0.06);
  mag.rotation.x = 0.26;
  const scopeAttachment = new THREE.Mesh(
    new THREE.CylinderGeometry(0.042, 0.042, 0.28, 8),
    matGunMetal
  );
  scopeAttachment.rotation.x = Math.PI / 2;
  scopeAttachment.position.set(0, 0.13, 0.08);
  scopeAttachment.visible = false;

  gunGroup.add(receiver, barrel, mag, scopeAttachment);

  const muzzleFlash = new THREE.Mesh(
    new THREE.ConeGeometry(0.22, 0.5, 6),
    new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.94 })
  );
  muzzleFlash.rotation.x = Math.PI / 2;
  muzzleFlash.position.set(0, 0.03, 0.85);
  muzzleFlash.visible = false;
  gunGroup.add(muzzleFlash);

  armR.add(gunGroup);
  bodyPivot.add(armR);

  // Parachute Assembly
  const para = new THREE.Group();
  const canopy = new THREE.Mesh(
    new THREE.SphereGeometry(2.35, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({
      color: accentHex,
      roughness: 0.62,
      side: THREE.DoubleSide,
    })
  );
  canopy.position.y = 3.45;
  canopy.castShadow = true;
  para.add(canopy);

  const cordMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0 });
  [
    [-1.4, -1.0],
    [1.4, -1.0],
    [-1.4, 1.0],
    [1.4, 1.0],
  ].forEach(([cx, cz]) => {
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 2.3, 4), cordMat);
    cord.position.set(cx * 0.45, 2.55, cz * 0.45);
    cord.rotation.z = cx > 0 ? -0.35 : 0.35;
    cord.rotation.x = cz > 0 ? 0.26 : -0.26;
    para.add(cord);
  });
  para.visible = false;
  group.add(para);

  const userData: CharacterUserData = {
    bodyPivot,
    legL,
    legR,
    armR,
    gunGroup,
    scopeAttachment,
    muzzleFlash,
    para,
    shadowDisc,
    walkPhase: 0,
    flashTimer: 0,
  };
  group.userData = userData;

  return group;
}

export function applyWeaponVisual(mesh: THREE.Group, weapon: WeaponKey): void {
  const ud = mesh.userData as CharacterUserData;
  if (!ud || !ud.gunGroup) return;
  ud.scopeAttachment.visible = weapon === 'AWM' || weapon === 'AK47';
  const zScale = weapon === 'USP' ? 0.65 : weapon === 'AWM' ? 1.45 : weapon === 'M1887' ? 1.18 : 1.0;
  ud.gunGroup.scale.set(1, 1, zScale);
}
