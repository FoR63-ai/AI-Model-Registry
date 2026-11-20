import fs from 'node:fs';
import { loadSchema, readRecords } from './lib/schema.mjs';

// Validates every record in data/models/ and data/datasets/ against
// js/schema.js, and rewrites each file in normalized form (vocabulary
// variants mapped, empty fields dropped, keys in schema order). Exits
// non-zero if any record has an error; warnings are printed but don't fail.

const schema = loadSchema();
const errors = [];
const warnings = [];

const recordsByType = {};
for (const typeKey of Object.keys(schema.TYPES)) {
  recordsByType[typeKey] = readRecords(schema.TYPES[typeKey]);
}

if (!recordsByType.model.length) {
  errors.push('No model JSON files were found in data/models.');
}

const datasetIds = recordsByType.dataset.map(({ raw }) => String(raw.id || '').trim()).filter(Boolean);

for (const [typeKey, records] of Object.entries(recordsByType)) {
  const type = schema.TYPES[typeKey];
  const seenIds = new Set();

  for (const { filename, fullPath, raw } of records) {
    const where = `${type.dir}/${filename}`;
    const result = schema.validateRecord(typeKey, raw, { isUpdate: true, datasetIds });

    result.errors.forEach((e) => errors.push(`${where}: ${e}`));
    result.warnings.forEach((w) => warnings.push(`${where}: ${w}`));

    const id = result.data.id;
    if (id && seenIds.has(id)) errors.push(`${where}: duplicate ${typeKey} id "${id}".`);
    if (id) seenIds.add(id);
    if (id && filename !== `${id}.json`) warnings.push(`${where}: file name does not match id "${id}".`);

    if (result.valid) {
      fs.writeFileSync(fullPath, JSON.stringify(result.data, null, 2) + '\n', 'utf8');
    }
  }
}

warnings.forEach((w) => console.warn(`warning: ${w}`));

if (errors.length) {
  errors.forEach((e) => console.error(`error: ${e}`));
  process.exit(1);
}

const summary = Object.entries(recordsByType)
  .map(([typeKey, records]) => `${records.length} ${schema.TYPES[typeKey].plural.toLowerCase()}`)
  .join(', ');
console.log(`Validated ${summary}.`);
