// Icon Generator Script
// Run with: node scripts/generate-icons.js

const fs = require('fs');
const path = require('path');

// Simple PNG encoder (creates a valid minimal PNG)
function createSimplePNG(size, color) {
  // This creates a simple solid color PNG
  // For production, you'd want proper icons, but this works as a placeholder

  const { r, g, b } = color;

  // PNG signature
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  // IHDR chunk
  const ihdr = createIHDR(size, size);

  // IDAT chunk (uncompressed image data)
  const idat = createIDAT(size, size, r, g, b);

  // IEND chunk
  const iend = createIEND();

  return Buffer.concat([signature, ihdr, idat, iend]);
}

function createIHDR(width, height) {
  const type = Buffer.from('IHDR');
  const data = Buffer.alloc(13);
  data.writeUInt32BE(width, 0);
  data.writeUInt32BE(height, 4);
  data[8] = 8; // bit depth
  data[9] = 2; // color type (RGB)
  data[10] = 0; // compression
  data[11] = 0; // filter
  data[12] = 0; // interlace

  return createChunk(type, data);
}

function createIDAT(width, height, r, g, b) {
  const type = Buffer.from('IDAT');

  // Create raw image data (filter byte + RGB for each pixel)
  const rowSize = 1 + width * 3; // 1 filter byte + RGB
  const rawData = Buffer.alloc(rowSize * height);

  for (let y = 0; y < height; y++) {
    const rowOffset = y * rowSize;
    rawData[rowOffset] = 0; // No filter

    for (let x = 0; x < width; x++) {
      const pixelOffset = rowOffset + 1 + x * 3;
      // Create a simple gradient/eye pattern
      const cx = width / 2;
      const cy = height / 2;
      const dist = Math.sqrt((x - cx) ** 2 + (y - cy) ** 2);
      const maxDist = width / 2;

      if (dist < maxDist * 0.3) {
        // Pupil (dark)
        rawData[pixelOffset] = 30;
        rawData[pixelOffset + 1] = 30;
        rawData[pixelOffset + 2] = 50;
      } else if (dist < maxDist * 0.5) {
        // Iris (purple gradient)
        rawData[pixelOffset] = r;
        rawData[pixelOffset + 1] = g;
        rawData[pixelOffset + 2] = b;
      } else if (dist < maxDist * 0.85) {
        // Eye white
        rawData[pixelOffset] = 240;
        rawData[pixelOffset + 1] = 240;
        rawData[pixelOffset + 2] = 245;
      } else {
        // Background/outline
        rawData[pixelOffset] = 26;
        rawData[pixelOffset + 1] = 26;
        rawData[pixelOffset + 2] = 46;
      }
    }
  }

  // Compress with zlib (deflate)
  const zlib = require('zlib');
  const compressed = zlib.deflateSync(rawData);

  return createChunk(type, compressed);
}

function createIEND() {
  return createChunk(Buffer.from('IEND'), Buffer.alloc(0));
}

function createChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);

  const typeAndData = Buffer.concat([type, data]);
  const crc = crc32(typeAndData);

  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc, 0);

  return Buffer.concat([length, typeAndData, crcBuf]);
}

// CRC32 implementation for PNG
function crc32(data) {
  let crc = 0xffffffff;
  const table = makeCRCTable();

  for (let i = 0; i < data.length; i++) {
    crc = (crc >>> 8) ^ table[(crc ^ data[i]) & 0xff];
  }

  return (crc ^ 0xffffffff) >>> 0;
}

function makeCRCTable() {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c;
  }
  return table;
}

// Main
const iconsDir = path.join(__dirname, '..', 'assets', 'icons');
const sizes = [16, 48, 128];
const color = { r: 102, g: 126, b: 234 }; // #667eea

// Ensure directory exists
fs.mkdirSync(iconsDir, { recursive: true });

for (const size of sizes) {
  const png = createSimplePNG(size, color);
  const filename = path.join(iconsDir, `icon${size}.png`);
  fs.writeFileSync(filename, png);
  console.log(`Created ${filename}`);
}

console.log('Icons generated successfully!');
