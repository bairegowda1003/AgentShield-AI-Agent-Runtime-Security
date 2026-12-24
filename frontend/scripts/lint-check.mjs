import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SRC_ROOT = path.resolve(__dirname, '..', 'src');

function collectFiles(dir, exts) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFiles(full, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

const errors = [];

// 1. Disallow dangerous HTML injection or dynamic execution sinks
const codeFiles = collectFiles(SRC_ROOT, ['.ts', '.tsx']).filter(
  (f) => !f.includes('__tests__')
);
const forbiddenPatterns = [
  { regex: /dangerouslySetInnerHTML/, reason: 'dangerouslySetInnerHTML is forbidden' },
  { regex: /\.innerHTML\s*=/, reason: 'Direct innerHTML assignment is forbidden' },
  { regex: /\beval\s*\(/, reason: 'eval() is forbidden' },
  { regex: /\bnew\s+Function\s*\(/, reason: 'new Function() is forbidden' },
  { regex: /\bsk-[A-Za-z0-9]{20,}/, reason: 'Potential live API key literal detected' },
  { regex: /\bAKIA[0-9A-Z]{16}\b/, reason: 'Potential AWS access key detected' },
];

for (const file of codeFiles) {
  const content = fs.readFileSync(file, 'utf8');
  for (const rule of forbiddenPatterns) {
    if (rule.regex.test(content)) {
      errors.push(`${path.relative(SRC_ROOT, file)}: ${rule.reason}`);
    }
  }
}

// 2. Verify mobile-data-card CSS utility classes remain defined
const cssText = collectFiles(path.join(SRC_ROOT, 'styles'), ['.css'])
  .map((f) => fs.readFileSync(f, 'utf8'))
  .join('\n');

for (const requiredClass of [
  '.mobile-data-card',
  '.mobile-data-card-header',
  '.mobile-data-card-grid',
  '.mobile-data-field-label',
]) {
  if (!cssText.includes(requiredClass)) {
    errors.push(`Missing required responsive CSS class definition: ${requiredClass}`);
  }
}

if (errors.length > 0) {
  console.error('Static hygiene lint failed:\n' + errors.map((e) => `  - ${e}`).join('\n'));
  process.exit(1);
}

console.log(`Static hygiene lint passed across ${codeFiles.length} TypeScript files and CSS stylesheets.`);
