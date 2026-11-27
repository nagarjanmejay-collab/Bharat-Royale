import * as THREE from 'three';

export interface ProceduralTextures {
  grass: THREE.CanvasTexture;
  sandstone: THREE.CanvasTexture;
  asphalt: THREE.CanvasTexture;
  water: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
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
  for (let i = 0; i < 1600; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const r = 1 + Math.random() * 3;
    gCtx.fillStyle = Math.random() > 0.5 ? 'rgba(72,108,52,0.45)' : 'rgba(110,145,78,0.35)';
    gCtx.fillRect(x, y, r, r);
  }
  const grass = new THREE.CanvasTexture(gCan);
  grass.colorSpace = THREE.SRGBColorSpace;
  grass.wrapS = THREE.RepeatWrapping;
  grass.wrapT = THREE.RepeatWrapping;
  grass.repeat.set(28, 28);
  grass.anisotropy = maxAnisotropy;

  // 2. Sandstone Masonry Texture (Red Fort / India Gate / Temples)
  const [sCan, sCtx] = makeCanvas(256);
  sCtx.fillStyle = '#d4d4d8';
  sCtx.fillRect(0, 0, 256, 256);
  sCtx.strokeStyle = 'rgba(0,0,0,0.14)';
  sCtx.lineWidth = 2;
  const rowH = 32;
  for (let y = 0; y < 256; y += rowH) {
    sCtx.beginPath();
    sCtx.moveTo(0, y);
    sCtx.lineTo(256, y);
    sCtx.stroke();
    const offset = (y / rowH) % 2 === 0 ? 0 : 32;
    for (let x = offset; x < 256; x += 64) {
      sCtx.beginPath();
      sCtx.moveTo(x, y);
      sCtx.lineTo(x, y + rowH);
      sCtx.stroke();
    }
  }
  for (let i = 0; i < 900; i++) {
    sCtx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.06)';
    sCtx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const sandstone = new THREE.CanvasTexture(sCan);
  sandstone.colorSpace = THREE.SRGBColorSpace;
  sandstone.wrapS = THREE.RepeatWrapping;
  sandstone.wrapT = THREE.RepeatWrapping;
  sandstone.repeat.set(2, 2);
  sandstone.anisotropy = maxAnisotropy;

  // 3. Highway Asphalt Texture with Dashed Lane Centerline
  const [aCan, aCtx] = makeCanvas(256);
  aCtx.fillStyle = '#2d3440';
  aCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1200; i++) {
    aCtx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.12)';
    aCtx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  // Edge lines
  aCtx.fillStyle = 'rgba(248,250,252,0.55)';
  aCtx.fillRect(10, 0, 4, 256);
  aCtx.fillRect(242, 0, 4, 256);
  // Center dashed yellow line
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

  // 4. Water Ripple Texture
  const [wCan, wCtx] = makeCanvas(256);
  wCtx.fillStyle = '#1b789c';
  wCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 240; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    wCtx.fillStyle = 'rgba(200, 242, 255, 0.14)';
    wCtx.fillRect(x, y, 16 + Math.random() * 24, 2);
  }
  const water = new THREE.CanvasTexture(wCan);
  water.colorSpace = THREE.SRGBColorSpace;
  water.wrapS = THREE.RepeatWrapping;
  water.wrapT = THREE.RepeatWrapping;
  water.repeat.set(6, 6);
  water.anisotropy = maxAnisotropy;

  // 5. Radial Contact Shadow Texture
  const [cCan, cCtx] = makeCanvas(128);
  const grad = cCtx.createRadialGradient(64, 64, 8, 64, 64, 62);
  grad.addColorStop(0, 'rgba(0,0,0,0.55)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.22)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  cCtx.fillStyle = grad;
  cCtx.fillRect(0, 0, 128, 128);
  const contactShadow = new THREE.CanvasTexture(cCan);
  contactShadow.colorSpace = THREE.SRGBColorSpace;

  return { grass, sandstone, asphalt, water, contactShadow };
}
