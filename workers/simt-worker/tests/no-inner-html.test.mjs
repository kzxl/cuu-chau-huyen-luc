import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const publicJsRoot = fileURLToPath(new URL('../public/js/', import.meta.url));
const forbiddenMarkupApis = /\b(?:innerHTML|outerHTML|insertAdjacentHTML|document\.write)\b/;

async function collectJavaScriptFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...await collectJavaScriptFiles(entryPath));
    } else if (entry.isFile() && entry.name.endsWith('.js')) {
      files.push(entryPath);
    }
  }

  return files;
}

test('public JavaScript avoids unsafe HTML insertion APIs', async () => {
  const files = await collectJavaScriptFiles(publicJsRoot);
  const violations = [];

  for (const filePath of files) {
    const source = await readFile(filePath, 'utf8');
    const lines = source.split(/\r?\n/);

    lines.forEach((line, index) => {
      if (forbiddenMarkupApis.test(line)) {
        violations.push(`${path.relative(publicJsRoot, filePath)}:${index + 1}`);
      }
    });
  }

  assert.deepEqual(violations, []);
});
