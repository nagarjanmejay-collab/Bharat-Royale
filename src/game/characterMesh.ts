import * as THREE from 'three';

export interface CharacterUserData {
  legL: THREE.Group;
  legR: THREE.Group;
  armR: THREE.Group;
  gunGroup: THREE.Group;
  muzzleFlash: THREE.Mesh;
  para: THREE.Group;
  shadowDisc: THREE.Mesh;
  walkPhase: number;
  flashTimer: number;
}

export function createCharacterMesh(
  isPlayer: boolean,
  shirtColor: number,
  contactShadowTex: THREE.Texture
): THREE.Group {
  const group = new THREE.Group();

  const matSkin = new THREE.MeshStandardMaterial({ color: 0xd99b72, roughness: 0.72, metalness: 0.02 });
  const matShirt = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.78, metalness: 0.05 });
  const matVest = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.35 });
  const matPants = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.85, metalness: 0.04 });
  const matBoot = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.2 });
  const matAccent = new THREE.MeshStandardMaterial({
    color: isPlayer ? 0xf59e0b : 0xdc2626,
    roughness: 0.4,
    metalness: 0.35,
  });
  const matGunMetal = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.28, metalness: 0.85 });
  const matGunGrip = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.75, metalness: 0.05 });

  // Grounded contact shadow disc
  const shadowDisc = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 1.5),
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

  // Torso + Tactical Vest
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.84, 0.38), matShirt);
  torso.position.y = 1.24;
  torso.castShadow = true;
  group.add(torso);

  const vest = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.62, 0.44), matVest);
  vest.position.y = 1.28;
  vest.castShadow = true;
  group.add(vest);

  // Head + Helmet + Tactical Visor
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.46), matSkin);
  head.position.y = 1.96;
  head.castShadow = true;
  group.add(head);

  const helmet = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.22, 0.54), matAccent);
  helmet.position.y = 2.16;
  helmet.castShadow = true;
  group.add(helmet);

  const visor = new THREE.Mesh(
    new THREE.BoxGeometry(0.42, 0.1, 0.08),
    new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.15, metalness: 0.85 })
  );
  visor.position.set(0, 2.02, 0.23);
  group.add(visor);

  // Articulated Left & Right Legs (pivoted at hip y=0.82)
  const buildLeg = (xOffset: number): THREE.Group => {
    const legPivot = new THREE.Group();
    legPivot.position.set(xOffset, 0.82, 0);
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.62, 0.28), matPants);
    thigh.position.y = -0.31;
    thigh.castShadow = true;
    legPivot.add(thigh);

    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.2, 0.36), matBoot);
    boot.position.set(0, -0.72, 0.04);
    boot.castShadow = true;
    legPivot.add(boot);
    return legPivot;
  };

  const legL = buildLeg(-0.2);
  const legR = buildLeg(0.2);
  group.add(legL, legR);

  // Left Arm
  const armL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.68, 0.22), matShirt);
  armL.position.set(-0.48, 1.24, 0.08);
  armL.rotation.x = -0.25;
  armL.castShadow = true;
  group.add(armL);

  // Right Arm + Multi-part Weapon + Muzzle Flash
  const armR = new THREE.Group();
  armR.position.set(0.48, 1.54, 0.02);

  const sleeveR = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.62, 0.22), matShirt);
  sleeveR.position.set(0, -0.24, 0.14);
  sleeveR.rotation.x = -Math.PI / 2.4;
  sleeveR.castShadow = true;
  armR.add(sleeveR);

  const gunGroup = new THREE.Group();
  gunGroup.position.set(0, -0.18, 0.46);

  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.56), matGunMetal);
  receiver.castShadow = true;
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.45, 8), matGunMetal);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.03, 0.44);
  const mag = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.22, 0.12), matGunGrip);
  mag.position.set(0, -0.15, 0.06);
  mag.rotation.x = 0.25;
  gunGroup.add(receiver, barrel, mag);

  const muzzleFlash = new THREE.Mesh(
    new THREE.ConeGeometry(0.18, 0.45, 6),
    new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.92 })
  );
  muzzleFlash.rotation.x = Math.PI / 2;
  muzzleFlash.position.set(0, 0.03, 0.78);
  muzzleFlash.visible = false;
  gunGroup.add(muzzleFlash);

  armR.add(gunGroup);
  group.add(armR);

  // Parachute Assembly (Canopy + 4 Suspension Cords)
  const para = new THREE.Group();
  const canopy = new THREE.Mesh(
    new THREE.SphereGeometry(2.3, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({
      color: isPlayer ? 0xff9933 : 0x38bdf8,
      roughness: 0.65,
      side: THREE.DoubleSide,
    })
  );
  canopy.position.y = 3.4;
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
    legL,
    legR,
    armR,
    gunGroup,
    muzzleFlash,
    para,
    shadowDisc,
    walkPhase: 0,
    flashTimer: 0,
  };
  group.userData = userData;

  return group;
}
