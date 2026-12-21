import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const root = process.cwd();
const staticDir = path.join(root, 'static');
const imagesDir = path.join(staticDir, 'images');
const avatarsDir = path.join(staticDir, 'uploads', 'barbers');

async function generateFaviconsAndLogoWebp() {
  const logoPath = path.join(imagesDir, 'logo.jpeg');
  const logoBuffer = await fs.readFile(logoPath);

  const pngTargets = [
    { file: path.join(staticDir, 'favicon-32x32.png'), size: 32 },
    { file: path.join(staticDir, 'favicon-48x48.png'), size: 48 },
    { file: path.join(staticDir, 'apple-touch-icon.png'), size: 180 },
    { file: path.join(staticDir, 'icon-192.png'), size: 192 },
    { file: path.join(staticDir, 'icon-512.png'), size: 512 }
  ];

  for (const target of pngTargets) {
    await sharp(logoBuffer)
      .resize(target.size, target.size, { fit: 'cover' })
      .png({ compressionLevel: 9, palette: true })
      .toFile(target.file);
    console.log(`Generated ${path.relative(root, target.file)}`);
  }

  const logoWebp = path.join(imagesDir, 'logo-192.webp');
  await sharp(logoBuffer)
    .resize(192, 192, { fit: 'cover' })
    .webp({ quality: 85 })
    .toFile(logoWebp);
  console.log(`Generated ${path.relative(root, logoWebp)}`);
}

async function generateResponsiveShopWebp() {
  const shopImages = [
    'storefrombehind',
    'storefromdesk',
    'barberchair1',
    'barberchair2'
  ];

  for (const name of shopImages) {
    const srcPath = path.join(imagesDir, `${name}.jpeg`);
    const srcBuffer = await fs.readFile(srcPath);

    for (const width of [800, 1600]) {
      const outPath = path.join(imagesDir, `${name}-${width}.webp`);
      await sharp(srcBuffer)
        .resize({ width, withoutEnlargement: true })
        .webp({ quality: 80 })
        .toFile(outPath);
      console.log(`Generated ${path.relative(root, outPath)}`);
    }
  }
}

async function generateOgImage() {
  const bgPath = path.join(imagesDir, 'storefrombehind.jpeg');
  const logoPath = path.join(imagesDir, 'logo.jpeg');
  const outPath = path.join(imagesDir, 'og-image.jpg');

  const logoSize = 140;
  const circleMask = Buffer.from(
    `<svg width="${logoSize}" height="${logoSize}" xmlns="http://www.w3.org/2000/svg">
      <circle cx="${logoSize / 2}" cy="${logoSize / 2}" r="${logoSize / 2}" fill="#ffffff"/>
    </svg>`
  );

  const circularLogo = await sharp(logoPath)
    .resize(logoSize, logoSize, { fit: 'cover' })
    .composite([{ input: circleMask, blend: 'dest-in' }])
    .png()
    .toBuffer();

  const overlaySvg = Buffer.from(
    `<svg width="1200" height="630" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="bgShade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#121414" stop-opacity="0.72"/>
          <stop offset="50%" stop-color="#121414" stop-opacity="0.82"/>
          <stop offset="100%" stop-color="#121414" stop-opacity="0.94"/>
        </linearGradient>
      </defs>
      <rect width="1200" height="630" fill="url(#bgShade)"/>
      <rect x="32" y="32" width="1136" height="566" fill="none" stroke="#D4AF37" stroke-opacity="0.45" stroke-width="1.5"/>
      <rect x="40" y="40" width="1120" height="550" fill="none" stroke="#D4AF37" stroke-opacity="0.18" stroke-width="1"/>
      <circle cx="600" cy="170" r="76" fill="none" stroke="#D4AF37" stroke-opacity="0.55" stroke-width="2"/>
      <text x="600" y="325" text-anchor="middle" fill="#F2CA50" font-family="Georgia, 'Times New Roman', serif" font-size="60" font-weight="700" letter-spacing="8">CYRUS BARBERSHOP</text>
      <line x1="510" y1="358" x2="690" y2="358" stroke="#D4AF37" stroke-opacity="0.7" stroke-width="1.5"/>
      <text x="600" y="410" text-anchor="middle" fill="#E2E2E2" font-family="Arial, Helvetica, sans-serif" font-size="28" font-weight="600" letter-spacing="4">LEIDEN · KENNEDYLAAN 9E</text>
      <text x="600" y="468" text-anchor="middle" fill="#D0C5AF" font-family="Arial, Helvetica, sans-serif" font-size="23" font-weight="400" letter-spacing="2">Herenknippen · Skin Fades · Baardverzorging</text>
    </svg>`
  );

  await sharp(bgPath)
    .resize(1200, 630, { fit: 'cover', position: 'center' })
    .composite([
      { input: overlaySvg, top: 0, left: 0 },
      { input: circularLogo, top: 100, left: Math.round((1200 - logoSize) / 2) }
    ])
    .jpeg({ quality: 85, mozjpeg: true })
    .toFile(outPath);

  console.log(`Generated ${path.relative(root, outPath)}`);
}

async function optimizeBarberAvatars() {
  let entries = [];
  try {
    entries = await fs.readdir(avatarsDir);
  } catch {
    return;
  }

  for (const entry of entries) {
    if (!entry.toLowerCase().endsWith('.png')) continue;
    const filePath = path.join(avatarsDir, entry);
    const inputBuffer = await fs.readFile(filePath);
    const outputBuffer = await sharp(inputBuffer)
      .resize(256, 256, { fit: 'cover', withoutEnlargement: true })
      .png({ compressionLevel: 9, palette: true, quality: 85 })
      .toBuffer();

    await fs.writeFile(filePath, outputBuffer);
    console.log(
      `Optimized ${path.relative(root, filePath)}: ${Math.round(inputBuffer.length / 1024)}KB -> ${Math.round(outputBuffer.length / 1024)}KB`
    );
  }
}

await generateFaviconsAndLogoWebp();
await generateResponsiveShopWebp();
await generateOgImage();
await optimizeBarberAvatars();
console.log('Image optimization complete.');
