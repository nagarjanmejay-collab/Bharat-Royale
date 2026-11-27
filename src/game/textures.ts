import * as THREE from 'three';

export interface ProceduralTextures {
  grass: THREE.CanvasTexture;
  sandstone: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  asphalt: THREE.CanvasTexture;
  concrete: THREE.CanvasTexture;
  wood: THREE.CanvasTexture;
  metalRib: THREE.CanvasTexture;
  water: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  skyDome: THREE.CanvasTexture;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextures {
  // 1. Grass / Earth Terrain Texture
  const [gCan, gCtx] = makeCanvas(256);
  gCtx.fillStyle = '#5a7f47';
  gCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2000; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const r = 1 + Math.random() * 3;
    gCtx.fillStyle = Math.random() > 0.5 ? 'rgba(65,100,48,0.48)' : 'rgba(116,154,82,0.38)';
    gCtx.fillRect(x, y, r, r);
  }
  const grass = new THREE.CanvasTexture(gCan);
  grass.colorSpace = THREE.SRGBColorSpace;
  grass.wrapS = THREE.RepeatWrapping;
  grass.wrapT = THREE.RepeatWrapping;
  grass.repeat.set(32, 32);
  grass.anisotropy = maxAnisotropy;

  // 2. Sandstone Masonry + Linear Bump Map
  const [sCan, sCtx] = makeCanvas(256);
  const [bCan, bCtx] = makeCanvas(256);
  sCtx.fillStyle = '#d4d4d8';
  sCtx.fillRect(0, 0, 256, 256);
  bCtx.fillStyle = '#c8c8c8';
  bCtx.fillRect(0, 0, 256, 256);

  sCtx.strokeStyle = 'rgba(0,0,0,0.16)';
  sCtx.lineWidth = 2;
  bCtx.strokeStyle = '#383838';
  bCtx.lineWidth = 3;

  const rowH = 32;
  for (let y = 0; y < 256; y += rowH) {
    sCtx.beginPath();
    sCtx.moveTo(0, y);
    sCtx.lineTo(256, y);
    sCtx.stroke();
    bCtx.beginPath();
    bCtx.moveTo(0, y);
    bCtx.lineTo(256, y);
    bCtx.stroke();

    const offset = (y / rowH) % 2 === 0 ? 0 : 32;
    for (let x = offset; x < 256; x += 64) {
      sCtx.beginPath();
      sCtx.moveTo(x, y);
      sCtx.lineTo(x, y + rowH);
      sCtx.stroke();
      bCtx.beginPath();
      bCtx.moveTo(x, y);
      bCtx.lineTo(x, y + rowH);
      bCtx.stroke();
    }
  }
  for (let i = 0; i < 1000; i++) {
    const px = Math.random() * 256;
    const py = Math.random() * 256;
    sCtx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)';
    sCtx.fillRect(px, py, 2, 2);
    bCtx.fillStyle = Math.random() > 0.5 ? '#e0e0e0' : '#9a9a9a';
    bCtx.fillRect(px, py, 2, 2);
  }
  const sandstone = new THREE.CanvasTexture(sCan);
  sandstone.colorSpace = THREE.SRGBColorSpace;
  sandstone.wrapS = THREE.RepeatWrapping;
  sandstone.wrapT = THREE.RepeatWrapping;
  sandstone.repeat.set(2, 2);
  sandstone.anisotropy = maxAnisotropy;

  const stoneBump = new THREE.CanvasTexture(bCan);
  stoneBump.colorSpace = THREE.NoColorSpace;
  stoneBump.wrapS = THREE.RepeatWrapping;
  stoneBump.wrapT = THREE.RepeatWrapping;
  stoneBump.repeat.set(2, 2);
  stoneBump.anisotropy = maxAnisotropy;

  // 3. Highway Asphalt Texture
  const [aCan, aCtx] = makeCanvas(256);
  aCtx.fillStyle = '#2a313d';
  aCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1400; i++) {
    aCtx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.14)';
    aCtx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  aCtx.fillStyle = 'rgba(248,250,252,0.58)';
  aCtx.fillRect(10, 0, 4, 256);
  aCtx.fillRect(242, 0, 4, 256);
  aCtx.fillStyle = '#f59e0b';
  for (let y = 8; y < 256; y += 44) {
    aCtx.fillRect(125, y, 6, 24);
  }
  const asphalt = new THREE.CanvasTexture(aCan);
  asphalt.colorSpace = THREE.SRGBColorSpace;
  asphalt.wrapS = THREE.RepeatWrapping;
  asphalt.wrapT = THREE.RepeatWrapping;
  asphalt.repeat.set(1, 22);
  asphalt.anisotropy = maxAnisotropy;

  // 4. Concrete Tactical Floor / Bunker Texture
  const [coCan, coCtx] = makeCanvas(256);
  coCtx.fillStyle = '#94a3b8';
  coCtx.fillRect(0, 0, 256, 256);
  coCtx.strokeStyle = 'rgba(15,23,42,0.15)';
  coCtx.lineWidth = 2;
  coCtx.strokeRect(2, 2, 124, 124);
  coCtx.strokeRect(130, 2, 124, 124);
  coCtx.strokeRect(2, 130, 124, 124);
  coCtx.strokeRect(130, 130, 124, 124);
  for (let i = 0; i < 800; i++) {
    coCtx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.07)';
    coCtx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const concrete = new THREE.CanvasTexture(coCan);
  concrete.colorSpace = THREE.SRGBColorSpace;
  concrete.wrapS = THREE.RepeatWrapping;
  concrete.wrapT = THREE.RepeatWrapping;
  concrete.repeat.set(4, 4);
  concrete.anisotropy = maxAnisotropy;

  // 5. Wood Crates / Market Stalls
  const [wdCan, wdCtx] = makeCanvas(128);
  wdCtx.fillStyle = '#a16207';
  wdCtx.fillRect(0, 0, 128, 128);
  wdCtx.strokeStyle = '#713f12';
  wdCtx.lineWidth = 5;
  wdCtx.strokeRect(4, 4, 120, 120);
  wdCtx.beginPath();
  wdCtx.moveTo(4, 4);
  wdCtx.lineTo(124, 124);
  wdCtx.stroke();
  for (let y = 16; y < 128; y += 16) {
    wdCtx.fillStyle = 'rgba(0,0,0,0.12)';
    wdCtx.fillRect(0, y, 128, 2);
  }
  const wood = new THREE.CanvasTexture(wdCan);
  wood.colorSpace = THREE.SRGBColorSpace;
  wood.anisotropy = maxAnisotropy;

  // 6. Ribbed Metal Container Texture
  const [mtCan, mtCtx] = makeCanvas(128);
  mtCtx.fillStyle = '#cbd5e1';
  mtCtx.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 12) {
    mtCtx.fillStyle = 'rgba(0,0,0,0.18)';
    mtCtx.fillRect(x, 0, 4, 128);
    mtCtx.fillStyle = 'rgba(255,255,255,0.14)';
    mtCtx.fillRect(x + 4, 0, 2, 128);
  }
  const metalRib = new THREE.CanvasTexture(mtCan);
  metalRib.colorSpace = THREE.SRGBColorSpace;
  metalRib.wrapS = THREE.RepeatWrapping;
  metalRib.wrapT = THREE.RepeatWrapping;
  metalRib.anisotropy = maxAnisotropy;

  // 7. Water Ripple Texture
  const [wCan, wCtx] = makeCanvas(256);
  wCtx.fillStyle = '#1b789c';
  wCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 280; i++) {
    wCtx.fillStyle = 'rgba(210, 245, 255, 0.16)';
    wCtx.fillRect(Math.random() * 256, Math.random() * 256, 16 + Math.random() * 24, 2);
  }
  const water = new THREE.CanvasTexture(wCan);
  water.colorSpace = THREE.SRGBColorSpace;
  water.wrapS = THREE.RepeatWrapping;
  water.wrapT = THREE.RepeatWrapping;
  water.repeat.set(6, 6);
  water.anisotropy = maxAnisotropy;

  // 8. Radial Contact Shadow
  const [cCan, cCtx] = makeCanvas(128);
  const grad = cCtx.createRadialGradient(64, 64, 8, 64, 64, 62);
  grad.addColorStop(0, 'rgba(0,0,0,0.58)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.22)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  cCtx.fillStyle = grad;
  cCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(cCan);
  contactShadow.colorSpace = THREE.SRGBColorSpace;

  // 9. Atmospheric Golden Hour Sky Dome
  const [skCan, skCtx] = makeCanvas(256);
  const skyGrad = skCtx.createLinearGradient(0, 0, 0, 256);
  skyGrad.addColorStop(0, '#1d4ed8');
  skyGrad.addColorStop(0.45, '#60a5fa');
  skyGrad.addColorStop(0.75, '#bae6fd');
  skyGrad.addColorStop(0.92, '#fde68a');
  skyGrad.addColorStop(1, '#fed7aa');
  skCtx.fillStyle = skyGrad;
  skCtx.fillRect(0, 0, 256, 256);
  const skyDome = new THREE.CanvasTexture(skCan);
  skyDome.colorSpace = THREE.SRGBColorSpace;

  return {
    grass,
    sandstone,
    stoneBump,
    asphalt,
    concrete,
    wood,
    metalRib,
    water,
    contactShadow,
    skyDome,
  };
}
