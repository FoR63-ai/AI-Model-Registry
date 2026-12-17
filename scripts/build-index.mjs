import fs from 'node:fs';
import path from 'node:path';
import { loadConfig, loadSchema, readRecords, root } from './lib/schema.mjs';
import { datasetToIso19139 } from './lib/iso19139.mjs';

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

// ISO 19115 metadata for every dataset, as ISO 19139 XML
// (data/iso19139/<id>.xml) — the format geoportals and metadata catalogues
// such as GeoNetwork import. Files for deleted datasets are removed.
{
  const config = loadConfig();
  const dir = path.join(root, 'data', 'iso19139');
  fs.mkdirSync(dir, { recursive: true });
  const written = new Set();
  for (const { raw } of readRecords(schema.TYPES.dataset)) {
    const record = schema.normalizeRecord('dataset', raw);
    if (!record.id || !schema.ID_PATTERN.test(record.id)) continue;
    fs.writeFileSync(path.join(dir, `${record.id}.xml`), datasetToIso19139(record, schema, { siteUrl: config.siteUrl }), 'utf8');
    written.add(`${record.id}.xml`);
  }
  for (const name of fs.readdirSync(dir)) {
    if (name.endsWith('.xml') && !written.has(name)) fs.unlinkSync(path.join(dir, name));
  }
  console.log(`Wrote ISO 19139 metadata for ${written.size} datasets to data/iso19139/`);
}

// Also publish each record type as a standard JSON Schema
// (schema/<type>.schema.json), generated from js/schema.js so it always
// matches what validation enforces. Useful for external tools; not used by
// the site itself.
for (const type of Object.values(schema.TYPES)) {
  const properties = {};
  for (const f of type.fields) {
    const prop = { description: f.iso ? `${f.label} (ISO 19115: ${f.iso})` : f.label };
    if (f.input === 'bbox') {
      prop.type = 'object';
      prop.description += '. Decimal degrees, WGS 84.';
      prop.required = ['west', 'south', 'east', 'north'];
      prop.properties = {
        west: { type: 'number', minimum: -180, maximum: 180 },
        south: { type: 'number', minimum: -90, maximum: 90 },
        east: { type: 'number', minimum: -180, maximum: 180 },
        north: { type: 'number', minimum: -90, maximum: 90 }
      };
      prop.additionalProperties = false;
    } else if (f.input === 'period') {
      const date = { type: 'string', pattern: '^\\d{4}(-\\d{2}(-\\d{2})?)?$' };
      prop.type = 'object';
      prop.description += '. Dates as YYYY, YYYY-MM or YYYY-MM-DD; no end means a single date.';
      prop.required = ['begin'];
      prop.properties = { begin: date, end: date };
      prop.additionalProperties = false;
    } else if (f.array) {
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
      if (f.email) prop.format = 'email';
      if (f.link) prop.anyOf = [{ format: 'uri' }, { const: 'N/A' }];
      if (f.date) prop.pattern = '^\\d{4}(-\\d{2}(-\\d{2})?)?$';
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
