import sharp from 'sharp';
import { stat } from 'node:fs/promises';
import { resolve } from 'node:path';

const resourceDirectory = resolve(process.cwd(), 'public/resources');
const imageCount = 10;

for (let index = 1; index <= imageCount; index += 1) {
  const source = resolve(resourceDirectory, `semi-${index}.jpg`);
  const destination = resolve(resourceDirectory, `semi-${index}.webp`);
  const sourceStats = await stat(source);

  const result = await sharp(source)
    .rotate()
    .resize({ width: 1920, withoutEnlargement: true })
    .webp({ quality: 80, effort: 5 })
    .toFile(destination);

  const savedBytes = Math.max(0, sourceStats.size - result.size);
  const savedPercent = sourceStats.size ? Math.round((savedBytes / sourceStats.size) * 100) : 0;
  console.log(
    `Optimized semi-${index}: ${sourceStats.size} -> ${result.size} bytes (${savedPercent}% smaller; ${result.width}x${result.height})`
  );
}
