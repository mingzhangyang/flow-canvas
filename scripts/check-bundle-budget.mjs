import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const budgetKb = Number(process.env.BUNDLE_BUDGET_KB || '220');
const budgetBytes = Math.floor(budgetKb * 1024);
const assetsDir = path.resolve(process.cwd(), 'dist/assets');

if (!Number.isFinite(budgetBytes) || budgetBytes <= 0) {
  console.error('Invalid BUNDLE_BUDGET_KB value.');
  process.exit(1);
}

if (!fs.existsSync(assetsDir)) {
  console.error('Missing dist/assets. Run a production build first.');
  process.exit(1);
}

const entryCandidates = fs
  .readdirSync(assetsDir)
  .filter((name) => /^index-.*\.js$/.test(name));

if (entryCandidates.length === 0) {
  console.error('Could not find the main entry bundle (index-*.js) in dist/assets.');
  process.exit(1);
}

const entryBundle = entryCandidates
  .map((name) => {
    const filePath = path.join(assetsDir, name);
    return { name, filePath, rawBytes: fs.statSync(filePath).size };
  })
  .sort((a, b) => b.rawBytes - a.rawBytes)[0];

const entrySource = fs.readFileSync(entryBundle.filePath);
const gzipBytes = zlib.gzipSync(entrySource).length;

if (gzipBytes > budgetBytes) {
  console.error(
    [
      `Bundle budget check failed.`,
      `Entry bundle: ${entryBundle.name}`,
      `Gzip size: ${(gzipBytes / 1024).toFixed(2)} KB`,
      `Budget: ${(budgetBytes / 1024).toFixed(2)} KB`,
      'Reduce the entry bundle size or raise BUNDLE_BUDGET_KB intentionally.',
    ].join('\n'),
  );
  process.exit(1);
}

console.log(
  [
    `Bundle budget check passed.`,
    `Entry bundle: ${entryBundle.name}`,
    `Gzip size: ${(gzipBytes / 1024).toFixed(2)} KB`,
    `Budget: ${(budgetBytes / 1024).toFixed(2)} KB`,
  ].join('\n'),
);
