// Single source of truth for what a registry record looks like.
//
// Loaded by the browser as a plain <script> (sets window.REGISTRY_SCHEMA) and
// by the Node scripts in scripts/ via `vm` (sets globalThis.REGISTRY_SCHEMA),
// so the submit form, the detail pages, validation and the approval workflow
// all share the same fields, drop-down lists and rules.
(function (root) {
  // ---------------------------------------------------------------------------
  // Controlled vocabularies (drop-down lists)
  // ---------------------------------------------------------------------------
  const VOCAB = {
    // From metadata-guidance.html, section 3.
    modelStatus: [
      'Concept',
      'Experimental',
      'Validated',
      'Production-ready',
      'In production',
      'Deprecated'
    ],
    // From metadata-guidance.html, section 4, plus point-cloud tasks, which
    // several registered models perform. "Other" (free text) is always allowed.
    aiTask: [
      'Image classification',
      'Semantic segmentation',
      'Object detection',
      'Change detection',
      'Super-resolution',
      'Point cloud classification',
      'Point cloud segmentation',
      'Document understanding'
    ],
    // SPDX identifiers where one exists. "Other" (free text) is always allowed.
    license: [
      'MIT',
      'Apache-2.0',
      'AGPL-3.0',
      'GPL-3.0',
      'CC-BY-4.0',
      'CC0-1.0',
      'Etalab-2.0',
      'Not available for external use'
    ],
    dataType: [
      'Raster imagery',
      'Point cloud',
      'Elevation model',
      'Vector',
      'Text/documents',
      'Other'
    ]
  };

  // Variants found in existing records, mapped to the vocabulary value they
  // mean. Matching is case-insensitive and ignores a trailing full stop, so
  // "Semantic Segmentation" and "Semantic segmentation." need no entry here.
  const ALIASES = {
    modelStatus: {
      'produktion': 'In production',
      'experimental (in development)': 'Experimental'
    },
    aiTask: {
      'point classification': 'Point cloud classification',
      'point cloud semantic segmentation': 'Point cloud segmentation',
      'point cloud semantic segmetnation': 'Point cloud segmentation'
    },
    license: {
      'agpl 3.0': 'AGPL-3.0',
      'gpl 3.0': 'GPL-3.0',
      'apache 2.0': 'Apache-2.0',
      'etalab 2.0': 'Etalab-2.0',
      'cc by 4.0': 'CC-BY-4.0',
      'model only for internal use': 'Not available for external use',
      'model not available for external use': 'Not available for external use',
      'not public available': 'Not available for external use',
      'not for public use': 'Not available for external use',
      'not publicly reusable. internal code only': 'Not available for external use'
    }
  };

  // ---------------------------------------------------------------------------
  // Tags: a fixed list, so it's "LiDAR" everywhere, never "Lidar" or "LIDAR".
  // Each tag has a pattern used to *suggest* it from what a record's text says.
  // ---------------------------------------------------------------------------
  const TAGS = [
    { tag: 'RGB', match: '\\brgb\\b|r-g-b' },
    { tag: 'NIR', match: '\\bnir\\b|near[- ]infra' },
    { tag: 'Multispectral', match: 'multi-?spectral' },
    { tag: 'LiDAR', match: 'lidar|\\bals\\b|laser scan|\\.la[sz]\\b' },
    { tag: 'Point cloud', match: 'point[- ]?clouds?|\\.la[sz]\\b|\\bla[sz]\\b' },
    { tag: 'DSM', match: '\\bdsm\\b|digital surface model' },
    { tag: 'nDSM', match: '\\bndsm\\b|normali[sz]ed (?:digital )?(?:elevation|surface|height) model' },
    { tag: 'DEM', match: '\\bdem\\b|\\bdtm\\b|terrain model|(?<!normali[sz]ed )elevation model|swissalti3d' },
    { tag: 'Orthophoto', match: 'ortho ?(?:photo|image|mosaic)|true orthos?\\b|\\borthos\\b|swissimage' },
    { tag: 'Aerial', match: 'aerial|airborne' },
    { tag: 'Satellite', match: 'satellite|sentinel|landsat' },
    { tag: 'Sentinel-2', match: 'sentinel[- ]?2|\\bs2\\b' },
    { tag: 'Historical maps', match: '(?:historical|historic|old) maps?' },
    { tag: 'Documents', match: '\\bpdfs?\\b|\\bdocuments?\\b|plain text' },
    { tag: 'Buildings', match: 'buildings?' },
    { tag: 'Roads', match: '\\broads?\\b|transport network' },
    { tag: 'Land cover', match: 'land[- ]?cover|land[- ]?use' },
    { tag: 'Solar panels', match: 'solar' },
    { tag: 'Power lines', match: 'power ?lines?|transmission lines?|conductor' }
  ];

  // ---------------------------------------------------------------------------
  // Record types. `guide` names the section of metadata-guidance.html whose
  // text the (i) button shows. Field order here is the key order in the JSON.
  // ---------------------------------------------------------------------------
  const TYPES = {
    model: {
      key: 'model',
      label: 'Model',
      plural: 'Models',
      hash: 'models',
      dir: 'data/models',
      indexFile: 'data/models.json',
      nameField: 'modelName',
      fields: [
        { key: 'id', label: 'ID', input: 'id', full: true },
        { key: 'modelName', label: 'Model name', input: 'text', required: true, guide: 'field-1',
          placeholder: 'e.g. Buildings detection' },
        { key: 'organisation', label: 'Organisation', input: 'select-other', options: 'organisation', required: true, guide: 'field-2',
          placeholder: 'e.g. Lantmäteriet', selectExample: 'Lantmäteriet' },
        { key: 'modelStatus', label: 'Model status', input: 'select', vocab: 'modelStatus', strict: true, guide: 'field-3',
          selectExample: 'In production' },
        { key: 'aiTask', label: 'AI task', input: 'select-other', vocab: 'aiTask', required: true, guide: 'field-4',
          placeholder: 'e.g. Instance segmentation of building footprints', selectExample: 'Semantic segmentation' },
        { key: 'inputSpecification', label: 'Input specification', input: 'textarea', full: true, guide: 'field-5', tagSource: true,
          placeholder: 'e.g. 4-channel true orthophotos (RGB + NIR) at 25 cm resolution as GeoTIFF, tiled 512 × 512 px, in EPSG:3006.' },
        { key: 'outputSpecification', label: 'Output specification', input: 'textarea', full: true, guide: 'field-6', tagSource: true,
          placeholder: 'e.g. Single-band GeoTIFF with the same resolution and CRS as the input; 1 = building, 0 = background.' },
        { key: 'architecture', label: 'Architecture', input: 'combo', options: 'architecture', guide: 'field-7',
          placeholder: 'e.g. U-Net convolutional neural network' },
        { key: 'trainingDataOrigin', label: 'Training data origin', input: 'text', guide: 'field-8', tagSource: true,
          placeholder: 'e.g. True orthophotos 2017–2022 covering Sweden, labelled from the national building database' },
        { key: 'trainingDatasets', label: 'Training datasets', input: 'datasets', array: true, full: true,
          help: 'Datasets in this registry that the model was trained on. They are linked from both detail pages. Register a dataset under the Datasets tab if it is missing.' },
        { key: 'primaryPerformanceMetric', label: 'Primary performance metric', input: 'text', guide: 'field-9',
          placeholder: 'e.g. F1-score 0.93 on a held-out test set of 500 tiles' },
        { key: 'license', label: 'License', input: 'select-other', vocab: 'license', guide: 'field-10',
          placeholder: 'e.g. EUPL-1.2', selectExample: 'CC-BY-4.0' },
        { key: 'accessLink', label: 'Access link', input: 'text', link: true, guide: 'field-11',
          placeholder: 'e.g. https://huggingface.co/organisation/model — or N/A' },
        { key: 'moreInformation', label: 'More information', input: 'textarea', full: true, guide: 'field-12',
          placeholder: 'e.g. Project page, publication, issue tracker or a contact e-mail address' },
        { key: 'tags', label: 'Tags', input: 'tags', array: true, full: true,
          help: 'Pick the terms that describe the model so it can be found by tag. Suggestions are based on what you wrote above.' },
        { key: 'lastUpdated', label: 'Last updated', input: 'auto' }
      ],
      columns: [
        { key: 'modelName', label: 'Model name', width: '21%', primary: true },
        { key: 'organisation', label: 'Organisation', width: '12%' },
        { key: 'modelStatus', label: 'Model Status', width: '10%', badge: true },
        { key: 'aiTask', label: 'AI task', width: '16%' },
        { key: 'primaryPerformanceMetric', label: 'Primary performance metric', width: '17%' },
        { key: 'license', label: 'License', width: '14%' },
        { key: 'lastUpdated', label: 'Last updated', width: '10%', date: true }
      ],
      filters: [
        { key: 'organisation', label: 'Organisation' },
        { key: 'modelStatus', label: 'Model Status' },
        { key: 'tags', label: 'Tag' }
      ],
      sorts: [
        { value: 'name_asc', label: 'Model name (A–Z)', key: 'modelName' },
        { value: 'name_desc', label: 'Model name (Z–A)', key: 'modelName', desc: true },
        { value: 'org_asc', label: 'Organisation (A–Z)', key: 'organisation' },
        { value: 'org_desc', label: 'Organisation (Z–A)', key: 'organisation', desc: true },
        { value: 'status_asc', label: 'Model Status (A–Z)', key: 'modelStatus' },
        { value: 'status_desc', label: 'Model Status (Z–A)', key: 'modelStatus', desc: true },
        { value: 'updated_desc', label: 'Last updated (newest)', key: 'lastUpdated', desc: true },
        { value: 'updated_asc', label: 'Last updated (oldest)', key: 'lastUpdated' }
      ]
    },

    dataset: {
      key: 'dataset',
      label: 'Dataset',
      plural: 'Datasets',
      hash: 'datasets',
      dir: 'data/datasets',
      indexFile: 'data/datasets.json',
      nameField: 'datasetName',
      fields: [
        { key: 'id', label: 'ID', input: 'id', full: true },
        { key: 'datasetName', label: 'Dataset name', input: 'text', required: true, guide: 'dataset-1',
          placeholder: 'e.g. FLAIR-HUB aerial land-cover dataset' },
        { key: 'organisation', label: 'Organisation', input: 'select-other', options: 'organisation', required: true, guide: 'dataset-2',
          placeholder: 'e.g. IGN-F', selectExample: 'IGN-F' },
        { key: 'dataType', label: 'Data type', input: 'select', vocab: 'dataType', strict: true, required: true, guide: 'dataset-3',
          selectExample: 'Raster imagery' },
        { key: 'description', label: 'Description', input: 'textarea', full: true, guide: 'dataset-4', tagSource: true,
          placeholder: 'e.g. Aerial orthophotos with pixel-wise land-cover labels in 15 classes, prepared for training segmentation models.' },
        { key: 'source', label: 'Source / sensor', input: 'text', guide: 'dataset-5', tagSource: true,
          placeholder: 'e.g. Airborne RGB + NIR camera; ALS LiDAR (1 pt/m²)' },
        { key: 'spatialCoverage', label: 'Spatial coverage', input: 'text', guide: 'dataset-6',
          placeholder: 'e.g. Metropolitan France, 50 départements' },
        { key: 'temporalCoverage', label: 'Time period', input: 'text', guide: 'dataset-7',
          placeholder: 'e.g. 2017–2022' },
        { key: 'resolution', label: 'Resolution', input: 'text', guide: 'dataset-8',
          placeholder: 'e.g. 20 cm ground sampling distance' },
        { key: 'crs', label: 'Coordinate reference system', input: 'text', guide: 'dataset-9',
          placeholder: 'e.g. EPSG:2154' },
        { key: 'format', label: 'Format', input: 'combo', options: 'format', guide: 'dataset-10', tagSource: true,
          placeholder: 'e.g. GeoTIFF' },
        { key: 'size', label: 'Size', input: 'text', guide: 'dataset-11',
          placeholder: 'e.g. 77,000 patches of 512 × 512 px (≈ 800 km²)' },
        { key: 'annotations', label: 'Annotations', input: 'textarea', full: true, guide: 'dataset-12', tagSource: true,
          placeholder: 'e.g. Pixel-wise semantic masks, 15 classes (building, road, water, …), produced by photo-interpretation' },
        { key: 'license', label: 'License', input: 'select-other', vocab: 'license', guide: 'dataset-13',
          placeholder: 'e.g. EUPL-1.2', selectExample: 'CC-BY-4.0' },
        { key: 'accessLink', label: 'Access link', input: 'text', link: true, guide: 'dataset-14',
          placeholder: 'e.g. https://huggingface.co/datasets/organisation/dataset — or N/A' },
        { key: 'moreInformation', label: 'More information', input: 'textarea', full: true, guide: 'dataset-15',
          placeholder: 'e.g. Project page, publication, data paper or a contact e-mail address' },
        { key: 'tags', label: 'Tags', input: 'tags', array: true, full: true,
          help: 'Pick the terms that describe the dataset so it can be found by tag. Suggestions are based on what you wrote above.' },
        { key: 'lastUpdated', label: 'Last updated', input: 'auto' }
      ],
      columns: [
        { key: 'datasetName', label: 'Dataset name', width: '22%', primary: true },
        { key: 'organisation', label: 'Organisation', width: '12%' },
        { key: 'dataType', label: 'Data type', width: '11%', badge: true },
        { key: 'spatialCoverage', label: 'Spatial coverage', width: '16%' },
        { key: 'resolution', label: 'Resolution', width: '13%' },
        { key: 'license', label: 'License', width: '15%' },
        { key: 'lastUpdated', label: 'Last updated', width: '11%', date: true }
      ],
      filters: [
        { key: 'organisation', label: 'Organisation' },
        { key: 'dataType', label: 'Data type' },
        { key: 'tags', label: 'Tag' }
      ],
      sorts: [
        { value: 'name_asc', label: 'Dataset name (A–Z)', key: 'datasetName' },
        { value: 'name_desc', label: 'Dataset name (Z–A)', key: 'datasetName', desc: true },
        { value: 'org_asc', label: 'Organisation (A–Z)', key: 'organisation' },
        { value: 'org_desc', label: 'Organisation (Z–A)', key: 'organisation', desc: true },
        { value: 'updated_desc', label: 'Last updated (newest)', key: 'lastUpdated', desc: true },
        { value: 'updated_asc', label: 'Last updated (oldest)', key: 'lastUpdated' }
      ]
    }
  };

  // ---------------------------------------------------------------------------
  // Helpers shared by the browser and the Node scripts
  // ---------------------------------------------------------------------------
  const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/i;

  function field(typeKey, key) {
    return TYPES[typeKey].fields.find((f) => f.key === key);
  }

  function requiredFields(typeKey) {
    return TYPES[typeKey].fields.filter((f) => f.required).map((f) => f.key);
  }

  function slugify(value) {
    return String(value == null ? '' : value)
      .normalize('NFKD')
      .replace(/[^\w\s-]/g, '')
      .trim()
      .toLowerCase()
      .replace(/[\s_-]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  function makeId(name, organisation) {
    const org = slugify(organisation).slice(0, 24);
    const base = slugify(name).slice(0, 48);
    return [org, base].filter(Boolean).join('-');
  }

  // Map a value onto its vocabulary entry: exact vocabulary match ignoring
  // case and a trailing full stop, then a known alias. Anything else is
  // returned unchanged (it's an "Other" value).
  function normalizeValue(vocabKey, value) {
    const text = String(value == null ? '' : value).trim();
    if (!text) return '';
    const key = text.replace(/\.$/, '').trim().toLowerCase();
    const hit = (VOCAB[vocabKey] || []).find((v) => v.toLowerCase() === key);
    if (hit) return hit;
    const alias = (ALIASES[vocabKey] || {})[key];
    return alias || text;
  }

  function normalizeTag(value) {
    const key = String(value == null ? '' : value).trim().toLowerCase();
    const hit = TAGS.find((t) => t.tag.toLowerCase() === key);
    return hit ? hit.tag : String(value == null ? '' : value).trim();
  }

  function toArray(value) {
    if (Array.isArray(value)) return value;
    if (value == null || value === '') return [];
    return String(value).split(',');
  }

  // Suggest tags from a record's descriptive text fields.
  function suggestTags(typeKey, record) {
    const text = TYPES[typeKey].fields
      .filter((f) => f.tagSource || f.key === TYPES[typeKey].nameField || f.key === 'aiTask' || f.key === 'dataType')
      .map((f) => record[f.key] || '')
      .join(' \n ');
    return TAGS.filter((t) => new RegExp(t.match, 'i').test(text)).map((t) => t.tag);
  }

  // Clean a raw record: trim strings, map vocabulary variants, tidy arrays,
  // drop empty values, and order keys as in the schema. Unknown keys are kept
  // (at the end) so validation can report them.
  function normalizeRecord(typeKey, raw) {
    const type = TYPES[typeKey];
    const src = raw || {};
    const out = {};

    for (const f of type.fields) {
      const value = src[f.key];
      if (f.array) {
        let list = toArray(value).map((v) => String(v).trim()).filter(Boolean);
        if (f.input === 'tags') list = list.map(normalizeTag);
        list = list.filter((v, i) => list.indexOf(v) === i);
        if (list.length) out[f.key] = list;
        continue;
      }
      let text = String(value == null ? '' : value).trim();
      if (f.vocab) text = normalizeValue(f.vocab, text);
      if (text) out[f.key] = text;
    }

    for (const key of Object.keys(src)) {
      if (!(key in out) && !type.fields.some((f) => f.key === key)) out[key] = src[key];
    }

    return out;
  }

  // Validate a raw record. Returns the normalized record plus errors (which
  // block publishing) and warnings (which don't).
  //   opts.existingIds — ids already in the registry for this type
  //   opts.isUpdate    — true when editing an existing record
  //   opts.datasetIds  — registered dataset ids, to check model links
  function validateRecord(typeKey, raw, opts) {
    const o = opts || {};
    const type = TYPES[typeKey];
    const data = normalizeRecord(typeKey, raw);
    const errors = [];
    const warnings = [];

    for (const f of type.fields) {
      if (f.required && !data[f.key]) errors.push(`${f.label} is required.`);
    }

    if (!data.id && data[type.nameField] && data.organisation) {
      data.id = makeId(data[type.nameField], data.organisation);
    }
    if (!data.id) {
      errors.push(`ID could not be generated. Please provide ${field(typeKey, type.nameField).label} and Organisation, or enter an ID manually.`);
    } else if (!ID_PATTERN.test(data.id)) {
      errors.push('ID may only contain letters, numbers, and hyphens.');
    } else if (!o.isUpdate && (o.existingIds || []).includes(data.id)) {
      errors.push(`A ${type.label.toLowerCase()} with id "${data.id}" already exists. Use Edit on its page to change it.`);
    }

    for (const f of type.fields) {
      const value = data[f.key];
      if (!value) continue;
      if (f.strict && !VOCAB[f.vocab].includes(value)) {
        errors.push(`${f.label} must be one of: ${VOCAB[f.vocab].join(', ')} (got "${value}").`);
      }
      if (f.link && !/^https?:\/\//i.test(value) && value.toLowerCase() !== 'n/a') {
        errors.push(`${f.label} must start with http:// or https://, or be N/A.`);
      }
      if (f.input === 'tags') {
        const unknown = value.filter((t) => !TAGS.some((x) => x.tag === t));
        if (unknown.length) errors.push(`Unknown tag(s): ${unknown.join(', ')}. Tags must come from the fixed tag list.`);
      }
      if (f.input === 'datasets' && o.datasetIds) {
        const missing = value.filter((id) => !o.datasetIds.includes(id));
        if (missing.length) warnings.push(`${f.label} refers to unregistered dataset id(s): ${missing.join(', ')}.`);
      }
    }

    for (const key of Object.keys(data)) {
      if (!type.fields.some((f) => f.key === key)) errors.push(`Unexpected field "${key}".`);
    }

    return { valid: errors.length === 0, errors, warnings, data };
  }

  root.REGISTRY_SCHEMA = {
    VOCAB,
    ALIASES,
    TAGS,
    TYPES,
    ID_PATTERN,
    field,
    requiredFields,
    slugify,
    makeId,
    normalizeValue,
    normalizeTag,
    suggestTags,
    normalizeRecord,
    validateRecord
  };
})(typeof window !== 'undefined' ? window : globalThis);
