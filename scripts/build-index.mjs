import fs from 'node:fs';
import path from 'node:path';
import { loadSchema, readRecords, root } from './lib/schema.mjs';

// Builds one aggregate file per record type (data/models.json,
// data/datasets.json). The site fetches these single static files directly
// (same-origin), instead of calling the GitHub Contents API to list each
// folder and then fetching every file — that API has a 60 requests/hour
// unauthenticated limit shared per IP address, which a workshop full of
// people on the same network can exhaust in minutes.
//
// Run manually with `npm run build-index`, or automatically by
// .github/workflows/approve-model.yml and rebuild-index.yml whenever
// data/models/ or data/datasets/ changes.

const schema = loadSchema();

for (const type of Object.values(schema.TYPES)) {
  const records = readRecords(type).map(({ raw }) => raw);

  records.sort((a, b) => {
    const aName = String(a[type.nameField] || a.id || '');
    const bName = String(b[type.nameField] || b.id || '');
    return aName.localeCompare(bName);
  });

  fs.writeFileSync(path.join(root, type.indexFile), JSON.stringify(records, null, 2) + '\n', 'utf8');
  console.log(`Wrote ${records.length} ${type.plural.toLowerCase()} to ${type.indexFile}`);
}

// Also publish each record type as a standard JSON Schema
// (schema/<type>.schema.json), generated from js/schema.js so it always
// matches what validation enforces. Useful for external tools; not used by
// the site itself.
for (const type of Object.values(schema.TYPES)) {
  const properties = {};
  for (const f of type.fields) {
    const prop = { description: f.label };
    if (f.array) {
      prop.type = 'array';
      prop.items = f.input === 'tags'
        ? { type: 'string', enum: schema.TAGS.map((t) => t.tag) }
        : { type: 'string' };
    } else {
      prop.type = 'string';
      if (f.strict) prop.enum = schema.VOCAB[f.vocab];
      else if (f.vocab) prop.examples = schema.VOCAB[f.vocab];
      if (f.key === 'id') prop.pattern = schema.ID_PATTERN.source;
      if (f.input === 'auto') prop.format = 'date-time';
    }
    properties[f.key] = prop;
  }

  const jsonSchema = {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $comment: 'Generated from js/schema.js by scripts/build-index.mjs — do not edit by hand.',
    title: `${type.label} record`,
    type: 'object',
    required: ['id', ...type.fields.filter((f) => f.required).map((f) => f.key)],
    properties,
    additionalProperties: false
  };

  const file = path.join(root, 'schema', `${type.key}.schema.json`);
  fs.writeFileSync(file, JSON.stringify(jsonSchema, null, 2) + '\n', 'utf8');
  console.log(`Wrote schema/${type.key}.schema.json`);
}
