import { register } from 'node:module';
import { run } from 'node:test';
import { spec } from 'node:test/reporters';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

register('./ts-loader-hooks.mjs', import.meta.url);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const testFiles = [
  path.resolve(__dirname, '..', 'src', 'utils', '__tests__', 'coreLogic.test.ts'),
];

const stream = run({ files: testFiles, isolation: 'none' });
stream.compose(spec).pipe(process.stdout);

stream.on('test:fail', () => {
  process.exitCode = 1;
});
