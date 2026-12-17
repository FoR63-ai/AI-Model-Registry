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
    ],
    // The drop-downs below are ISO 19115 code lists, shown with readable
    // labels. ISO_CODES maps each label to the ISO code used in the XML
    // export (scripts/lib/iso19139.mjs).
    topicCategory: [
      'Imagery, base maps, earth cover',
      'Elevation',
      'Structure',
      'Transportation',
      'Inland waters',
      'Oceans',
      'Biota',
      'Farming',
      'Environment',
      'Geoscientific information',
      'Climatology, meteorology, atmosphere',
      'Planning, cadastre',
      'Boundaries',
      'Location',
      'Utilities, communication',
      'Society',
      'Economy',
      'Health',
      'Intelligence, military'
    ],
    responsibleRole: [
      'Owner',
      'Custodian',
      'Originator',
      'Publisher',
      'Distributor',
      'Resource provider',
      'Point of contact',
      'Principal investigator',
      'Processor',
      'Author',
      'User'
    ],
    accessConstraints: [
      'No limitations',
      'Registration required',
      'On request',
      'Restricted'
    ],
    updateFrequency: [
      'Not planned',
      'As needed',
      'Irregular',
      'Continual',
      'Daily',
      'Weekly',
      'Fortnightly',
      'Monthly',
      'Quarterly',
      'Biannually',
      'Annually',
      'Unknown'
    ]
  };

  // ISO 19115 codes for the drop-down labels above.
  const ISO_CODES = {
    topicCategory: {
      'Farming': 'farming',
      'Biota': 'biota',
      'Boundaries': 'boundaries',
      'Climatology, meteorology, atmosphere': 'climatologyMeteorologyAtmosphere',
      'Economy': 'economy',
      'Elevation': 'elevation',
      'Environment': 'environment',
      'Geoscientific information': 'geoscientificInformation',
      'Health': 'health',
      'Imagery, base maps, earth cover': 'imageryBaseMapsEarthCover',
      'Intelligence, military': 'intelligenceMilitary',
      'Inland waters': 'inlandWaters',
      'Location': 'location',
      'Oceans': 'oceans',
      'Planning, cadastre': 'planningCadastre',
      'Society': 'society',
      'Structure': 'structure',
      'Transportation': 'transportation',
      'Utilities, communication': 'utilitiesCommunication'
    },
    responsibleRole: {
      'Resource provider': 'resourceProvider',
      'Custodian': 'custodian',
      'Owner': 'owner',
      'User': 'user',
      'Distributor': 'distributor',
      'Originator': 'originator',
      'Point of contact': 'pointOfContact',
      'Principal investigator': 'principalInvestigator',
      'Processor': 'processor',
      'Publisher': 'publisher',
      'Author': 'author'
    },
    updateFrequency: {
      'Continual': 'continual',
      'Daily': 'daily',
      'Weekly': 'weekly',
      'Fortnightly': 'fortnightly',
      'Monthly': 'monthly',
      'Quarterly': 'quarterly',
      'Biannually': 'biannually',
      'Annually': 'annually',
      'As needed': 'asNeeded',
      'Irregular': 'irregular',
      'Not planned': 'notPlanned',
      'Unknown': 'unknown'
    },
    // Data type -> ISO spatial representation type (none for point clouds:
    // ISO 19115 has no code for them).
    spatialRepresentationType: {
      'Raster imagery': 'grid',
      'Elevation model': 'grid',
      'Vector': 'vector',
      'Text/documents': 'textTable'
    }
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
          placeholder: 'e.g. Lantmäteriet' },
        { key: 'modelStatus', label: 'Model status', input: 'select', vocab: 'modelStatus', strict: true, guide: 'field-3' },
        { key: 'aiTask', label: 'AI task', input: 'select-other', vocab: 'aiTask', required: true, guide: 'field-4',
          placeholder: 'e.g. Instance segmentation' },
        { key: 'inputSpecification', label: 'Input specification', input: 'textarea', full: true, guide: 'field-5', tagSource: true,
          placeholder: 'e.g. RGB + NIR orthophotos, 25 cm, GeoTIFF' },
        { key: 'outputSpecification', label: 'Output specification', input: 'textarea', full: true, guide: 'field-6', tagSource: true,
          placeholder: 'e.g. Building mask as GeoTIFF' },
        { key: 'architecture', label: 'Architecture', input: 'text', guide: 'field-7',
          placeholder: 'e.g. U-Net convolutional neural network' },
        { key: 'trainingDataOrigin', label: 'Training data origin', input: 'text', guide: 'field-8', tagSource: true,
          placeholder: 'e.g. Orthophotos of Sweden, 2017–2022' },
        { key: 'trainingDatasets', label: 'Training datasets', input: 'datasets', array: true, full: true,
          help: 'Datasets in this registry that the model was trained on. They are linked from both detail pages. Register a dataset under the Datasets tab if it is missing.' },
        { key: 'primaryPerformanceMetric', label: 'Primary performance metric', input: 'text', guide: 'field-9',
          placeholder: 'e.g. F1-score 0.93 on test set' },
        { key: 'license', label: 'License', input: 'select-other', vocab: 'license', guide: 'field-10',
          placeholder: 'e.g. EUPL-1.2' },
        { key: 'accessLink', label: 'Access link', input: 'text', link: true, guide: 'field-11',
          placeholder: 'e.g. https://github.com/org/model or N/A' },
        { key: 'moreInformation', label: 'More information', input: 'textarea', full: true, guide: 'field-12',
          placeholder: 'e.g. Project page or contact e-mail' },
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
      // Grouped and named after ISO 19115 (geographic metadata); each field's
      // `iso` note says which ISO element it fills. See
      // docs/standards-review.md for the full mapping and
      // scripts/lib/iso19139.mjs for the XML export.
      fields: [
        { key: 'id', label: 'ID', input: 'id', full: true, group: 'Identification' },
        { key: 'datasetName', label: 'Dataset name', input: 'text', required: true, guide: 'dataset-1', group: 'Identification',
          iso: 'Citation title', placeholder: 'e.g. FLAIR-HUB' },
        { key: 'organisation', label: 'Organisation', input: 'select-other', options: 'organisation', required: true, guide: 'dataset-2', group: 'Identification',
          iso: 'Responsible party: organisation name', placeholder: 'e.g. IGN-F' },
        { key: 'responsibleRole', label: 'Role of the organisation', input: 'select', vocab: 'responsibleRole', strict: true, guide: 'dataset-3', group: 'Identification',
          iso: 'Responsible party: role' },
        { key: 'contactEmail', label: 'Contact e-mail', input: 'text', email: true, guide: 'dataset-4', group: 'Identification',
          iso: 'Responsible party: e-mail address', placeholder: 'e.g. data@agency.eu' },
        { key: 'dataType', label: 'Data type', input: 'select', vocab: 'dataType', strict: true, required: true, guide: 'dataset-5', group: 'Identification',
          iso: 'Spatial representation type' },
        { key: 'topicCategory', label: 'Topic category', input: 'select', vocab: 'topicCategory', strict: true, required: true, guide: 'dataset-6', group: 'Identification',
          iso: 'Topic category' },
        { key: 'description', label: 'Description', input: 'textarea', required: true, full: true, guide: 'dataset-7', tagSource: true, group: 'Identification',
          iso: 'Abstract', placeholder: 'e.g. Aerial images with land-cover labels' },
        { key: 'purpose', label: 'Purpose', input: 'textarea', full: true, guide: 'dataset-8', group: 'Identification',
          iso: 'Purpose', placeholder: 'e.g. Training land-cover segmentation models' },
        { key: 'identifier', label: 'Resource identifier', input: 'text', guide: 'dataset-9', group: 'Identification',
          iso: 'Citation identifier', placeholder: 'e.g. https://doi.org/10.1234/abcd' },
        { key: 'publicationDate', label: 'Publication date', input: 'text', date: true, guide: 'dataset-10', group: 'Identification',
          iso: 'Citation date (publication)', placeholder: 'e.g. 2024-06-15' },

        { key: 'spatialCoverage', label: 'Spatial coverage', input: 'text', guide: 'dataset-11', group: 'Extent',
          iso: 'Extent description', placeholder: 'e.g. Metropolitan France' },
        { key: 'boundingBox', label: 'Bounding box (WGS 84)', input: 'bbox', guide: 'dataset-12', group: 'Extent',
          iso: 'Geographic bounding box' },
        { key: 'temporalExtent', label: 'Time period', input: 'period', guide: 'dataset-13', group: 'Extent',
          iso: 'Temporal extent' },

        { key: 'resolution', label: 'Spatial resolution', input: 'text', guide: 'dataset-14', group: 'Spatial reference',
          iso: 'Spatial resolution (distance or scale)', placeholder: 'e.g. 20 cm' },
        { key: 'crs', label: 'Coordinate reference system', input: 'text', guide: 'dataset-15', group: 'Spatial reference',
          iso: 'Reference system', placeholder: 'e.g. EPSG:2154' },

        { key: 'source', label: 'Source / sensor', input: 'text', guide: 'dataset-16', tagSource: true, group: 'Content and quality',
          iso: 'Lineage: source', placeholder: 'e.g. Airborne RGB + NIR camera' },
        { key: 'lineage', label: 'Lineage', input: 'textarea', full: true, guide: 'dataset-17', group: 'Content and quality',
          iso: 'Lineage: statement', placeholder: 'e.g. Orthorectified, tiled, labelled by photo-interpreters' },
        { key: 'annotations', label: 'Annotations', input: 'textarea', full: true, guide: 'dataset-18', tagSource: true, group: 'Content and quality',
          iso: 'Supplemental information', placeholder: 'e.g. Pixel masks, 15 land-cover classes' },
        { key: 'dataQuality', label: 'Data quality', input: 'textarea', full: true, guide: 'dataset-19', group: 'Content and quality',
          iso: 'Data quality (ISO 19157)', placeholder: 'e.g. Labels checked on a 5 % sample: 96 % correct' },
        { key: 'size', label: 'Size', input: 'text', guide: 'dataset-20', group: 'Content and quality',
          iso: 'Supplemental information', placeholder: 'e.g. 77,000 tiles, 800 km²' },

        { key: 'format', label: 'Format', input: 'combo', options: 'format', guide: 'dataset-21', tagSource: true, group: 'Distribution and use',
          iso: 'Distribution format', placeholder: 'e.g. GeoTIFF' },
        { key: 'accessLink', label: 'Access link', input: 'text', link: true, guide: 'dataset-22', group: 'Distribution and use',
          iso: 'Online resource (resource locator)', placeholder: 'e.g. https://github.com/org/dataset or N/A' },
        { key: 'license', label: 'License', input: 'select-other', vocab: 'license', guide: 'dataset-23', group: 'Distribution and use',
          iso: 'Use constraints', placeholder: 'e.g. EUPL-1.2' },
        { key: 'accessConstraints', label: 'Access to the data', input: 'select', vocab: 'accessConstraints', strict: true, guide: 'dataset-24', group: 'Distribution and use',
          iso: 'Access constraints (limitations on public access)' },
        { key: 'updateFrequency', label: 'Update frequency', input: 'select', vocab: 'updateFrequency', strict: true, guide: 'dataset-25', group: 'Distribution and use',
          iso: 'Maintenance and update frequency' },

        { key: 'metadataRecord', label: 'Existing metadata record', input: 'text', link: true, guide: 'dataset-26', group: 'Further information',
          iso: 'Online resource (metadata)', placeholder: 'e.g. Link to the record in a geoportal' },
        { key: 'moreInformation', label: 'More information', input: 'textarea', full: true, guide: 'dataset-27', group: 'Further information',
          iso: 'Supplemental information', placeholder: 'e.g. Data paper or project page' },
        { key: 'tags', label: 'Tags', input: 'tags', array: true, full: true, group: 'Further information',
          iso: 'Descriptive keywords',
          help: 'Pick the terms that describe the dataset so it can be found by tag. Suggestions are based on what you wrote above.' },
        { key: 'lastUpdated', label: 'Last updated', input: 'auto', iso: 'Metadata date stamp' }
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

  // ---------------------------------------------------------------------------
  // Structured values: bounding box and time period
  // ---------------------------------------------------------------------------
  const BBOX_KEYS = ['west', 'south', 'east', 'north'];
  // YYYY, YYYY-MM or YYYY-MM-DD (what ISO 19115 dates and GML time positions accept).
  const DATE_PATTERN = /^\d{4}(?:-(0[1-9]|1[0-2])(?:-(0[1-9]|[12]\d|3[01]))?)?$/;

  function isValidDate(text) {
    const m = DATE_PATTERN.exec(text);
    if (!m) return false;
    if (!m[2]) return true;
    const [y, mo, d] = text.split('-').map(Number);
    const date = new Date(Date.UTC(y, mo - 1, d));
    return date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
  }

  // Accepts { west, south, east, north } or a "west, south, east, north"
  // string. Numbers stay numbers; anything unparseable is kept as text so
  // validation can report it.
  function normalizeBbox(value) {
    if (value == null || value === '') return null;
    let parts = value;
    if (typeof value === 'string') {
      const n = value.split(/[\s,;]+/).filter(Boolean);
      parts = { west: n[0], south: n[1], east: n[2], north: n[3] };
    }
    if (typeof parts !== 'object') return null;
    const out = {};
    for (const k of BBOX_KEYS) {
      const text = String(parts[k] == null ? '' : parts[k]).trim();
      if (!text) continue;
      const num = Number(text);
      out[k] = Number.isFinite(num) ? num : text;
    }
    return Object.keys(out).length ? out : null;
  }

  // Accepts { begin, end } or a "begin/end" (or "begin–end") string.
  function normalizePeriod(value) {
    if (value == null || value === '') return null;
    let parts = value;
    if (typeof value === 'string') {
      const m = value.trim().split(/\s*(?:\/|–|—|\s-\s|\s+to\s+)\s*/i);
      parts = { begin: m[0], end: m[1] };
    }
    if (typeof parts !== 'object') return null;
    const out = {};
    for (const k of ['begin', 'end']) {
      const text = String(parts[k] == null ? '' : parts[k]).trim();
      if (text) out[k] = text;
    }
    return Object.keys(out).length ? out : null;
  }

  function bboxErrors(label, b) {
    const errors = [];
    const missing = BBOX_KEYS.filter((k) => b[k] === undefined);
    if (missing.length) errors.push(`${label}: fill in all four coordinates (missing ${missing.join(', ')}).`);
    for (const k of BBOX_KEYS) {
      if (b[k] === undefined) continue;
      const limit = k === 'west' || k === 'east' ? 180 : 90;
      if (typeof b[k] !== 'number' || Math.abs(b[k]) > limit) {
        errors.push(`${label}: ${k} must be a number between -${limit} and ${limit} (decimal degrees).`);
      }
    }
    if (typeof b.south === 'number' && typeof b.north === 'number' && b.south > b.north) {
      errors.push(`${label}: south must not be greater than north.`);
    }
    return errors;
  }

  function periodErrors(label, p) {
    const errors = [];
    if (!p.begin) errors.push(`${label}: fill in “From”. Leave “To” empty for a single date.`);
    for (const k of ['begin', 'end']) {
      if (p[k] && !isValidDate(p[k])) errors.push(`${label}: “${p[k]}” is not a date. Use YYYY, YYYY-MM or YYYY-MM-DD.`);
    }
    if (p.begin && p.end && isValidDate(p.begin) && isValidDate(p.end) && p.begin.slice(0, p.end.length) > p.end) {
      errors.push(`${label}: “From” must not be after “To”.`);
    }
    return errors;
  }

  // Readable text for structured values (detail page, search).
  function formatBbox(b) {
    if (!b || typeof b !== 'object') return '';
    const deg = (v) => (typeof v === 'number' ? `${v}°` : String(v));
    return `W ${deg(b.west)}, S ${deg(b.south)}, E ${deg(b.east)}, N ${deg(b.north)}`;
  }

  function formatPeriod(p) {
    if (!p || typeof p !== 'object') return '';
    return p.end && p.end !== p.begin ? `${p.begin || '?'} – ${p.end}` : (p.begin || '');
  }

  function formatValue(f, value) {
    if (value == null) return '';
    if (f.input === 'bbox') return formatBbox(value);
    if (f.input === 'period') return formatPeriod(value);
    if (Array.isArray(value)) return value.join(', ');
    return String(value);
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
      if (f.input === 'bbox' || f.input === 'period') {
        const structured = f.input === 'bbox' ? normalizeBbox(value) : normalizePeriod(value);
        if (structured) out[f.key] = structured;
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
      if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
        errors.push(`${f.label} must be an e-mail address.`);
      }
      if (f.date && !isValidDate(value)) {
        errors.push(`${f.label} must be a date written as YYYY, YYYY-MM or YYYY-MM-DD.`);
      }
      if (f.input === 'bbox') errors.push(...bboxErrors(f.label, value));
      if (f.input === 'period') errors.push(...periodErrors(f.label, value));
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
    ISO_CODES,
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
    validateRecord,
    isValidDate,
    formatBbox,
    formatPeriod,
    formatValue
  };
})(typeof window !== 'undefined' ? window : globalThis);
