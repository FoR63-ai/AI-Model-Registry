// Converts a dataset record into ISO 19115 metadata, encoded as ISO 19139
// XML: the encoding INSPIRE and most European geoportals (GeoNetwork, CSW
// catalogues) import. scripts/build-index.mjs writes one file per dataset to
// data/iso19139/<id>.xml.
//
// The mapping from registry fields to ISO elements is documented in
// docs/standards-review.md. Element order follows the ISO 19139 XML schema
// (it is significant); scripts/check-iso19139.sh validates the output.

const NS = {
  gmd: 'http://www.isotc211.org/2005/gmd',
  gco: 'http://www.isotc211.org/2005/gco',
  gmx: 'http://www.isotc211.org/2005/gmx',
  gml: 'http://www.opengis.net/gml/3.2',
  xlink: 'http://www.w3.org/1999/xlink',
  xsi: 'http://www.w3.org/2001/XMLSchema-instance'
};
const SCHEMA_LOCATION = 'http://www.isotc211.org/2005/gmd http://schemas.opengis.net/csw/2.0.2/profiles/apiso/1.0.0/apiso.xsd';
const CODELISTS = 'http://standards.iso.org/iso/19139/resources/gmxCodelists.xml';
const INSPIRE_NO_LIMITATIONS = 'http://inspire.ec.europa.eu/metadata-codelist/LimitationsOnPublicAccess/noLimitations';

// SPDX licence ids get a link to their SPDX page.
const SPDX = {
  'MIT': 'MIT',
  'Apache-2.0': 'Apache-2.0',
  'AGPL-3.0': 'AGPL-3.0-only',
  'GPL-3.0': 'GPL-3.0-only',
  'CC-BY-4.0': 'CC-BY-4.0',
  'CC0-1.0': 'CC0-1.0',
  'Etalab-2.0': 'etalab-2.0'
};

function esc(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Tiny element builder: el('gmd:title', str('…')) etc. Children are strings
// of XML; falsy children are dropped so optional elements can be inlined.
function el(name, ...children) {
  let attrs = '';
  if (children.length && children[0] && typeof children[0] === 'object' && !Array.isArray(children[0])) {
    attrs = Object.entries(children.shift())
      .filter(([, v]) => v !== undefined && v !== null)
      .map(([k, v]) => ` ${k}="${esc(v)}"`)
      .join('');
  }
  const body = children.flat().filter(Boolean).join('');
  return body ? `<${name}${attrs}>${body}</${name}>` : `<${name}${attrs}/>`;
}

const text = (value) => el('gco:CharacterString', esc(value));
const anchor = (href, value) => el('gmx:Anchor', { 'xlink:href': href }, esc(value));
const code = (list, value) => el(`gmd:${list}`, { codeList: `${CODELISTS}#${list}`, codeListValue: value }, esc(value));
const nil = (name, reason = 'unknown') => el(name, { 'gco:nilReason': reason });
const has = (value) => value !== undefined && value !== null && String(value).trim() !== '' && String(value).trim().toLowerCase() !== 'n/a';

// "20 cm", "0.2 m (aerial)", "1:10 000" -> ISO spatial resolution.
export function parseResolution(value) {
  if (!has(value)) return null;
  const scale = /1\s*:\s*([\d\s\u00a0\u202f,.]+)/.exec(value);
  if (scale) {
    const denominator = parseInt(scale[1].replace(/[\s\u00a0\u202f,.]/g, ''), 10);
    if (denominator > 0) return { scale: denominator };
  }
  const distance = /(\d+(?:[.,]\d+)?)\s*(mm|cm|dm|km|m)\b/i.exec(value);
  if (distance) {
    const factor = { mm: 0.001, cm: 0.01, dm: 0.1, m: 1, km: 1000 }[distance[2].toLowerCase()];
    const metres = parseFloat(distance[1].replace(',', '.')) * factor;
    return { metres: Number(metres.toPrecision(10)) };
  }
  return null;
}

// "EPSG:2154", "EPSG 25831; EPSG:5782" -> ['2154'] / ['25831', '5782'].
export function parseEpsgCodes(value) {
  if (!has(value)) return [];
  const codes = [...String(value).matchAll(/EPSG\D{0,3}(\d{4,6})/gi)].map((m) => m[1]);
  return [...new Set(codes)];
}

function responsibleParty(record, role) {
  return el('gmd:CI_ResponsibleParty',
    el('gmd:organisationName', text(record.organisation)),
    has(record.contactEmail) && el('gmd:contactInfo',
      el('gmd:CI_Contact',
        el('gmd:address',
          el('gmd:CI_Address', el('gmd:electronicMailAddress', text(record.contactEmail)))))),
    el('gmd:role', code('CI_RoleCode', role)));
}

function onlineResource(url, name, description, fn) {
  return el('gmd:onLine',
    el('gmd:CI_OnlineResource',
      el('gmd:linkage', el('gmd:URL', esc(url))),
      el('gmd:name', text(name)),
      description && el('gmd:description', text(description)),
      fn && el('gmd:function', code('CI_OnLineFunctionCode', fn))));
}

function legalConstraints(kind, value, href) {
  return el('gmd:resourceConstraints',
    el('gmd:MD_LegalConstraints',
      el(`gmd:${kind}`, code('MD_RestrictionCode', 'otherRestrictions')),
      el('gmd:otherConstraints', href ? anchor(href, value) : text(value))));
}

// The ISO code behind a drop-down value.
function isoCode(schema, vocab, value) {
  return (schema.ISO_CODES[vocab] || {})[value];
}

// Indent the generated XML (one element per line, text kept inline) so the
// files are readable and diff well. Safe because text is escaped: '<' only
// ever starts a tag.
function indent(xml) {
  const tokens = xml.split(/(<[^>]+>)/).filter(Boolean);
  const lines = [];
  let depth = 0;
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    const pad = '  '.repeat(depth);
    if (t.startsWith('</')) {
      depth--;
      lines.push('  '.repeat(depth) + t);
    } else if (!t.startsWith('<') || t.endsWith('/>')) {
      lines.push(pad + t);
    } else if (tokens[i + 1] && !tokens[i + 1].startsWith('<') && tokens[i + 2] && tokens[i + 2].startsWith('</')) {
      lines.push(pad + t + tokens[i + 1] + tokens[i + 2]);
      i += 2;
    } else {
      lines.push(pad + t);
      depth++;
    }
  }
  return lines.join('\n');
}

export function datasetToIso19139(record, schema, options = {}) {
  const r = record;
  const id = r.id;
  const role = isoCode(schema, 'responsibleRole', r.responsibleRole) || 'pointOfContact';
  const topic = isoCode(schema, 'topicCategory', r.topicCategory);
  const representation = schema.ISO_CODES.spatialRepresentationType[r.dataType];
  const frequency = isoCode(schema, 'updateFrequency', r.updateFrequency);
  const resolution = parseResolution(r.resolution);
  const epsg = parseEpsgCodes(r.crs);
  const stamp = r.lastUpdated && !Number.isNaN(Date.parse(r.lastUpdated))
    ? new Date(r.lastUpdated).toISOString().replace(/\.\d{3}Z$/, 'Z')
    : (options.now || new Date()).toISOString().replace(/\.\d{3}Z$/, 'Z');
  const pageUrl = options.siteUrl ? `${options.siteUrl.replace(/\/?$/, '/')}detail.html?type=dataset&id=${encodeURIComponent(id)}` : null;

  // Free-text fields without a dedicated ISO 19115 element.
  const supplemental = [
    has(r.annotations) && `Annotations: ${r.annotations}`,
    has(r.size) && `Size: ${r.size}`,
    has(r.dataType) && `Data type: ${r.dataType}`,
    has(r.moreInformation) && r.moreInformation
  ].filter(Boolean).join('\n\n');

  const lineage = [
    has(r.lineage) && r.lineage,
    has(r.dataQuality) && `Data quality: ${r.dataQuality}`
  ].filter(Boolean).join('\n\n');

  const keywords = [...(r.tags || [])];

  const citation = el('gmd:CI_Citation',
    el('gmd:title', text(r.datasetName)),
    has(r.publicationDate)
      ? el('gmd:date', el('gmd:CI_Date',
        el('gmd:date', el('gco:Date', esc(r.publicationDate))),
        el('gmd:dateType', code('CI_DateTypeCode', 'publication'))))
      : nil('gmd:date'),
    el('gmd:identifier', el('gmd:MD_Identifier', el('gmd:code', has(r.identifier) ? text(r.identifier) : text(id)))));

  const extent = (has(r.spatialCoverage) || r.boundingBox || r.temporalExtent) && el('gmd:extent',
    el('gmd:EX_Extent',
      has(r.spatialCoverage) && el('gmd:description', text(r.spatialCoverage)),
      r.boundingBox && el('gmd:geographicElement',
        el('gmd:EX_GeographicBoundingBox',
          el('gmd:westBoundLongitude', el('gco:Decimal', String(r.boundingBox.west))),
          el('gmd:eastBoundLongitude', el('gco:Decimal', String(r.boundingBox.east))),
          el('gmd:southBoundLatitude', el('gco:Decimal', String(r.boundingBox.south))),
          el('gmd:northBoundLatitude', el('gco:Decimal', String(r.boundingBox.north))))),
      r.temporalExtent && el('gmd:temporalElement',
        el('gmd:EX_TemporalExtent',
          el('gmd:extent',
            el('gml:TimePeriod', { 'gml:id': `period-${id}` },
              el('gml:beginPosition', esc(r.temporalExtent.begin)),
              el('gml:endPosition', esc(r.temporalExtent.end || r.temporalExtent.begin))))))));

  const identification = el('gmd:MD_DataIdentification',
    el('gmd:citation', citation),
    el('gmd:abstract', text(r.description)),
    has(r.purpose) && el('gmd:purpose', text(r.purpose)),
    el('gmd:pointOfContact', responsibleParty(r, role)),
    frequency && el('gmd:resourceMaintenance',
      el('gmd:MD_MaintenanceInformation',
        el('gmd:maintenanceAndUpdateFrequency', code('MD_MaintenanceFrequencyCode', frequency)))),
    keywords.length && el('gmd:descriptiveKeywords',
      el('gmd:MD_Keywords',
        keywords.map((k) => el('gmd:keyword', text(k))),
        el('gmd:type', code('MD_KeywordTypeCode', 'theme')))),
    has(r.accessConstraints) && legalConstraints('accessConstraints', r.accessConstraints,
      r.accessConstraints === 'No limitations' ? INSPIRE_NO_LIMITATIONS : null),
    has(r.license) && legalConstraints('useConstraints', r.license,
      SPDX[r.license] ? `https://spdx.org/licenses/${SPDX[r.license]}.html` : null),
    representation && el('gmd:spatialRepresentationType', el('gmd:MD_SpatialRepresentationTypeCode',
      { codeList: `${CODELISTS}#MD_SpatialRepresentationTypeCode`, codeListValue: representation }, representation)),
    resolution && el('gmd:spatialResolution',
      el('gmd:MD_Resolution', resolution.scale
        ? el('gmd:equivalentScale', el('gmd:MD_RepresentativeFraction', el('gmd:denominator', el('gco:Integer', String(resolution.scale)))))
        : el('gmd:distance', el('gco:Distance', { uom: 'm' }, String(resolution.metres))))),
    // "zxx" = no linguistic content (imagery, point clouds …); "und" = undetermined.
    el('gmd:language', el('gmd:LanguageCode',
      { codeList: 'http://www.loc.gov/standards/iso639-2/', codeListValue: r.dataType === 'Text/documents' ? 'und' : 'zxx' },
      r.dataType === 'Text/documents' ? 'und' : 'zxx')),
    topic && el('gmd:topicCategory', el('gmd:MD_TopicCategoryCode', topic)),
    extent,
    supplemental && el('gmd:supplementalInformation', text(supplemental)));

  const links = [
    has(r.accessLink) && onlineResource(r.accessLink, 'Access link', 'Where to obtain the data or its documentation.', 'information'),
    has(r.metadataRecord) && onlineResource(r.metadataRecord, 'Authoritative metadata record', 'The original metadata record for this dataset.', 'information'),
    pageUrl && onlineResource(pageUrl, 'EuroSDR AI Model Registry', 'This dataset’s page in the registry, with the models trained on it.', 'information')
  ].filter(Boolean);

  const distribution = (has(r.format) || links.length) && el('gmd:distributionInfo',
    el('gmd:MD_Distribution',
      has(r.format) && String(r.format).split(/\s*[,;]\s*/).filter(Boolean).map((name) =>
        el('gmd:distributionFormat', el('gmd:MD_Format', el('gmd:name', text(name)), nil('gmd:version')))),
      links.length && el('gmd:transferOptions', el('gmd:MD_DigitalTransferOptions', links))));

  const quality = (lineage || has(r.source)) && el('gmd:dataQualityInfo',
    el('gmd:DQ_DataQuality',
      el('gmd:scope', el('gmd:DQ_Scope', el('gmd:level', code('MD_ScopeCode', 'dataset')))),
      el('gmd:lineage', el('gmd:LI_Lineage',
        lineage && el('gmd:statement', text(lineage)),
        has(r.source) && el('gmd:source', el('gmd:LI_Source', el('gmd:description', text(r.source))))))));

  const metadata = el('gmd:MD_Metadata', {
    'xmlns:gmd': NS.gmd,
    'xmlns:gco': NS.gco,
    'xmlns:gmx': NS.gmx,
    'xmlns:gml': NS.gml,
    'xmlns:xlink': NS.xlink,
    'xmlns:xsi': NS.xsi,
    'xsi:schemaLocation': SCHEMA_LOCATION
  },
  el('gmd:fileIdentifier', text(`eurosdr-ai-registry-dataset-${id}`)),
  el('gmd:language', el('gmd:LanguageCode', { codeList: 'http://www.loc.gov/standards/iso639-2/', codeListValue: 'eng' }, 'eng')),
  el('gmd:characterSet', code('MD_CharacterSetCode', 'utf8')),
  el('gmd:hierarchyLevel', code('MD_ScopeCode', 'dataset')),
  el('gmd:contact', responsibleParty(r, 'pointOfContact')),
  el('gmd:dateStamp', el('gco:DateTime', stamp)),
  el('gmd:metadataStandardName', text('ISO 19115:2003/19139')),
  el('gmd:metadataStandardVersion', text('1.0')),
  epsg.map((c) => el('gmd:referenceSystemInfo',
    el('gmd:MD_ReferenceSystem',
      el('gmd:referenceSystemIdentifier',
        el('gmd:RS_Identifier', el('gmd:code', anchor(`http://www.opengis.net/def/crs/EPSG/0/${c}`, `EPSG:${c}`))))))),
  el('gmd:identificationInfo', identification),
  distribution,
  quality);

  return `<?xml version="1.0" encoding="UTF-8"?>\n<!-- Generated from data/datasets/${id}.json by scripts/build-index.mjs — do not edit by hand. -->\n${indent(metadata)}\n`;
}
