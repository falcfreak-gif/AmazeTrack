import sharp from 'sharp';
import fs from 'fs';
import path from 'path';

const logoSourcePath = path.join(process.cwd(), 'public', 'assets', 'aistudio', 'logo_tandem_go__eb4a1e40.jpeg');
const fallbackSourcePath = path.join(process.cwd(), 'public', 'icon.png');

async function generateIcons() {
  const publicDir = path.join(process.cwd(), 'public');
  const distDir = path.join(process.cwd(), 'dist');

  const hasOfficialLogo = fs.existsSync(logoSourcePath);
  const rawBuffer = fs.readFileSync(hasOfficialLogo ? logoSourcePath : fallbackSourcePath);

  const anyCropBuffer = hasOfficialLogo
    ? await sharp(rawBuffer).extract({ left: 71, top: 367, width: 766, height: 766 }).ensureAlpha().toBuffer()
    : await sharp(rawBuffer).ensureAlpha().toBuffer();

  // Maskable icons require 10-15% safe-zone padding around the core mark on a solid background
  const maskableInner = await sharp(anyCropBuffer)
    .resize(740, 740, { fit: 'contain', background: { r: 10, g: 10, b: 10, alpha: 1 } })
    .ensureAlpha()
    .toBuffer();

  const maskableCropBuffer = await sharp({
    create: {
      width: 900,
      height: 900,
      channels: 4,
      background: { r: 10, g: 10, b: 10, alpha: 1 },
    },
  })
    .composite([{ input: maskableInner, gravity: 'center' }])
    .png()
    .toBuffer();

  const targets = [
    { file: 'icon.png', size: 1024, maskable: false },
    { file: 'apple-touch-icon.png', size: 180, maskable: true },
    { file: 'apple-touch-icon-180x180.png', size: 180, maskable: true },
    { file: 'apple-touch-icon-precomposed.png', size: 180, maskable: true },
    { file: 'pwa-192x192.png', size: 192, maskable: false },
    { file: 'pwa-maskable-192x192.png', size: 192, maskable: true },
    { file: 'pwa-512x512.png', size: 512, maskable: false },
    { file: 'pwa-maskable-512x512.png', size: 512, maskable: true },
    { file: 'favicon-32x32.png', size: 32, maskable: false },
    { file: 'favicon-16x16.png', size: 16, maskable: false },
    { file: 'favicon.ico', size: 64, maskable: false },
  ];

  for (const t of targets) {
    const srcBuf = t.maskable ? maskableCropBuffer : anyCropBuffer;
    const pubDest = path.join(publicDir, t.file);
    await sharp(srcBuf)
      .resize(t.size, t.size)
      .ensureAlpha()
      .toColourspace('srgb')
      .png({ palette: false, compressionLevel: 9, force: true })
      .toFile(pubDest);
    console.log(`Generated ${pubDest} (${t.size}x${t.size} truecolor RGBA)`);

    if (fs.existsSync(distDir)) {
      const distDest = path.join(distDir, t.file);
      await sharp(srcBuf)
        .resize(t.size, t.size)
        .ensureAlpha()
        .toColourspace('srgb')
        .png({ palette: false, compressionLevel: 9, force: true })
        .toFile(distDest);
      console.log(`Generated ${distDest} (${t.size}x${t.size} truecolor RGBA)`);
    }
  }

  // Generate public/icon.svg with AmazeTrack logo embedded
  const b64 = (await sharp(anyCropBuffer).resize(512, 512).ensureAlpha().toColourspace('srgb').png().toBuffer()).toString('base64');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <rect width="512" height="512" fill="#0A0A0A" />
  <image href="data:image/png;base64,${b64}" x="0" y="0" width="512" height="512" />
</svg>`;
  fs.writeFileSync(path.join(publicDir, 'icon.svg'), svg);

  if (fs.existsSync(distDir)) {
    fs.writeFileSync(path.join(distDir, 'icon.svg'), svg);
  }

  console.log('All AmazeTrack icons successfully generated!');
}

generateIcons().catch(err => {
  console.error('Error generating icons:', err);
  process.exit(1);
});
