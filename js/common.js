// Browser helpers shared by the front page, the submit form and the detail
// page. Record shape and validation rules live in js/schema.js.
window.ModelRegistryUtils = (function () {
  const schema = window.REGISTRY_SCHEMA;

  function esc(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function normalize(value) {
    return String(value ?? '').toLowerCase().trim();
  }

  function uniqueSorted(values) {
    return [...new Set(values.map((value) => String(value ?? '').trim()).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b));
  }

  function textOrDash(value) {
    const text = String(value ?? '').trim();
    return !text || text.toLowerCase() === 'n/a' ? '—' : esc(text);
  }

  function linkOrDash(value) {
    const text = String(value ?? '').trim();
    if (!text || text.toLowerCase() === 'n/a') return '—';
    return `<a href="${esc(text)}" target="_blank" rel="noopener">${esc(text)}</a>`;
  }

  function formatDate(value) {
    const text = String(value ?? '').trim();
    if (!text) return '—';
    const date = new Date(text);
    if (Number.isNaN(date.getTime())) return esc(text);
    // Force English regardless of the viewer's browser/OS locale — using
    // `undefined` here previously meant a Swedish-locale browser rendered
    // Swedish month names ("19 maj 2026") on an otherwise English site.
    return date.toLocaleDateString('en-GB', { year: 'numeric', month: 'short', day: 'numeric' });
  }

  function recordName(typeKey, record) {
    return record?.[schema.TYPES[typeKey].nameField] || record?.id || `Untitled ${schema.TYPES[typeKey].label.toLowerCase()}`;
  }

  function detailUrl(typeKey, id) {
    return `detail.html?type=${encodeURIComponent(typeKey)}&id=${encodeURIComponent(id)}`;
  }

  function indexUrl(typeKey, params) {
    const query = new URLSearchParams(params || {}).toString();
    return `index.html${query ? `?${query}` : ''}#${schema.TYPES[typeKey].hash}`;
  }

  // Everything a visitor might search for: all text fields plus tags.
  function buildSearchText(typeKey, record) {
    return normalize(schema.TYPES[typeKey].fields
      .filter((f) => f.key !== 'id' && f.input !== 'auto')
      .map((f) => (Array.isArray(record[f.key]) ? record[f.key].join(' ') : record[f.key] || ''))
      .join(' '));
  }

  // The issue body always starts with a "Record type:" line so the approval
  // workflow knows whether to write to data/models/ or data/datasets/.
  //
  // mode: 'add' (default) or 'update'. A maintainer applies the "approved" or
  // "update-approved" label to publish, per .github/workflows/approve-model.yml.
  function githubIssueUrl(typeKey, record, config, mode) {
    const type = schema.TYPES[typeKey];
    const noun = type.label.toLowerCase();
    const isUpdate = mode === 'update';
    const labels = encodeURIComponent(
      ((isUpdate ? config.updateIssueLabels : config.issueLabels) || []).join(',')
    );
    const title = encodeURIComponent(
      `${isUpdate ? `Update ${noun} submission` : `${type.label} submission`}: ${recordName(typeKey, record)}`
    );
    const body = encodeURIComponent([
      isUpdate ? `## Proposed ${noun} update` : `## Proposed ${noun} submission`,
      '',
      `Record type: ${typeKey}`,
      '',
      isUpdate
        ? `This updates the existing ${noun} \`${record.id}\`. A maintainer should apply the **update-approved** label to publish it.`
        : `Please add the following file to ${type.dir}/. A maintainer should apply the **approved** label to publish it.`,
      '',
      '```json',
      JSON.stringify(record, null, 2),
      '```'
    ].join('\n'));
    return `https://github.com/${config.owner}/${config.repo}/issues/new?labels=${labels}&title=${title}&body=${body}`;
  }

  // Deletion doesn't need the full JSON — just the record type and id the
  // workflow should remove. A maintainer applies "delete-approved" to publish.
  function deleteIssueUrl(typeKey, record, config) {
    const type = schema.TYPES[typeKey];
    const labels = encodeURIComponent((config.deleteIssueLabels || []).join(','));
    const title = encodeURIComponent(`Delete request: ${recordName(typeKey, record)}`);
    const body = encodeURIComponent([
      `## Proposed ${type.label.toLowerCase()} deletion`,
      '',
      `Record type: ${typeKey}`,
      `${type.label} ID: ${record.id}`,
      `${type.label} name: ${record[type.nameField] || ''}`,
      '',
      `Please remove \`${type.dir}/${record.id}.json\` from the registry. A maintainer should apply the **delete-approved** label to publish it.`,
      '',
      'Reason: _(edit this issue to add context)_'
    ].join('\n'));
    return `https://github.com/${config.owner}/${config.repo}/issues/new?labels=${labels}&title=${title}&body=${body}`;
  }

  return {
    esc,
    normalize,
    uniqueSorted,
    textOrDash,
    linkOrDash,
    formatDate,
    recordName,
    detailUrl,
    indexUrl,
    buildSearchText,
    githubIssueUrl,
    deleteIssueUrl
  };
})();
