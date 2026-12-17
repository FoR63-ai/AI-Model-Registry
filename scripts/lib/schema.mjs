import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

// The record schema lives in js/schema.js so the browser can load it as a
// plain <script>; run it in a sandbox here to get the same object in Node.
export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

export function loadSchema() {
  const file = path.join(root, 'js', 'schema.js');
  const context = vm.createContext({});
  vm.runInContext(fs.readFileSync(file, 'utf8'), context, { filename: file });
  return context.REGISTRY_SCHEMA;
}

// Read every *.json record of one type. A missing folder means no records.
export function readRecords(type) {
  const dir = path.join(root, type.dir);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .sort()
    .map((filename) => {
      const fullPath = path.join(dir, filename);
      let raw;
      try {
        raw = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
      } catch (e) {
        throw new Error(`${type.dir}/${filename}: invalid JSON (${e.message})`);
      }
      return { filename, fullPath, raw };
    });
}
