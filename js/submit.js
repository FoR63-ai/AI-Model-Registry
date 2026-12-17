// Submit / edit form for models and datasets, built from js/schema.js.
// Produces a prefilled GitHub issue; a maintainer's label publishes it.
(function () {
  const config = window.REGISTRY_CONFIG || {};
  const schema = window.REGISTRY_SCHEMA;
  const U = window.ModelRegistryUtils;
  const { loadRecords } = window.ModelRegistryData;

  const OTHER = '__other__';

  // The parts of the two structured inputs, with their labels and examples.
  const PARTS = {
    bbox: [
      ['west', 'West', 'e.g. -5.2'],
      ['south', 'South', 'e.g. 41.3'],
      ['east', 'East', 'e.g. 9.6'],
      ['north', 'North', 'e.g. 51.1']
    ],
    period: [
      ['begin', 'From', 'e.g. 2017'],
      ['end', 'To', 'e.g. 2022']
    ]
  };
  const GUIDANCE_URL = config.guidanceUrl || 'metadata-guidance.html';

  // Suggestions for the dataset "Format" field, merged with values in use.
  const COMMON_FORMATS = [
    'GeoTIFF', 'Cloud Optimized GeoTIFF', 'JPEG 2000', 'PNG', 'LAS', 'LAZ', 'COPC',
    'GeoPackage', 'Shapefile', 'GeoJSON', 'NetCDF', 'Zarr', 'PDF', 'CSV'
  ];

  const els = {
    open: document.getElementById('openSubmit'),
    close: document.getElementById('closeSubmit'),
    modal: document.getElementById('submitModal'),
    form: document.getElementById('submitForm'),
    fields: document.getElementById('submitFields'),
    errors: document.getElementById('submitErrors'),
    openIssue: document.getElementById('openIssue'),
    title: document.getElementById('submitTitle'),
    requiredNote: document.getElementById('requiredNote'),
    draftNote: document.getElementById('draftNote'),
    clear: document.getElementById('clearSubmit')
  };

  // What the form is currently editing.
  let current = { typeKey: 'model', mode: 'add', record: null, baseline: '', existingIds: [], datasetIds: [] };

  // ---------------------------------------------------------------------------
  // Drafts: what's typed survives closing the form (clicking outside it,
  // Close, Escape) and reloading the page. One draft per record type for new
  // submissions, and one per record being edited, kept in this browser only.
  // A draft is removed when the submission is opened on GitHub or the form is
  // cleared.
  // ---------------------------------------------------------------------------
  const DRAFT_PREFIX = 'registry-draft:';
  const memoryDrafts = {}; // used if the browser blocks localStorage

  function draftKey() {
    return `${DRAFT_PREFIX}${current.typeKey}:${current.mode === 'update' ? current.record.id : 'new'}`;
  }

  function readDraft() {
    const key = draftKey();
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return memoryDrafts[key] || null;
    }
  }

  function removeDraft() {
    const key = draftKey();
    try { localStorage.removeItem(key); } catch { /* storage unavailable */ }
    delete memoryDrafts[key];
  }

  // Save the form as a draft, or drop the draft if there's nothing to keep
  // (an empty new form, or an edit with no changes).
  function rememberDraft() {
    const payload = getPayload();
    const idInput = els.fields.querySelector('[name="id"]');
    const idManual = idInput?.dataset.manual === 'true';
    const unchanged = current.mode === 'update'
      ? JSON.stringify(payload) === current.baseline
      : Object.keys(payload).every((k) => k === 'id' && !idManual);

    if (unchanged) {
      removeDraft();
      return;
    }

    const draft = { values: payload, idManual };
    try {
      localStorage.setItem(draftKey(), JSON.stringify(draft));
    } catch {
      memoryDrafts[draftKey()] = draft;
    }
  }

  function showDraftNote(show) {
    els.draftNote.hidden = !show;
    els.draftNote.textContent = !show ? ''
      : current.mode === 'update'
        ? 'Your unsaved changes were restored. Use “Reset changes” to discard them.'
        : 'Your unsaved draft was restored. Use “Clear all” to start over.';
  }

  // ---------------------------------------------------------------------------
  // Guidance text for the (i) buttons, read from metadata-guidance.html so it
  // only exists in one place.
  // ---------------------------------------------------------------------------
  let guidanceDoc = null;

  function loadGuidance() {
    if (!guidanceDoc) {
      guidanceDoc = fetch(GUIDANCE_URL)
        .then((r) => (r.ok ? r.text() : Promise.reject(new Error(r.status))))
        .then((html) => new DOMParser().parseFromString(html, 'text/html'))
        .catch((error) => {
          console.warn('Could not load guidance page:', error);
          return null;
        });
    }
    return guidanceDoc;
  }

  async function guideHtml(f) {
    if (f.guide) {
      const doc = await loadGuidance();
      const section = doc && doc.getElementById(f.guide);
      if (section) {
        const clone = section.cloneNode(true);
        clone.querySelectorAll('h2, hr').forEach((node) => node.remove());
        return clone.innerHTML +
          `<div class="guide-link"><a href="${GUIDANCE_URL}#${f.guide}" target="_blank" rel="noopener">Open in the full guidance ↗</a></div>`;
      }
    }
    if (f.help) return `<p>${U.esc(f.help)}</p>`;
    return '<p>No guidance available for this field.</p>';
  }

  // ---------------------------------------------------------------------------
  // Building the form
  // ---------------------------------------------------------------------------
  async function optionsFor(f) {
    if (f.vocab) return schema.VOCAB[f.vocab];
    const [models, datasets] = await Promise.all([loadRecords('model'), loadRecords('dataset')]);
    if (f.options === 'organisation') return U.uniqueSorted([...models, ...datasets].map((r) => r.organisation));
    if (f.options === 'format') return U.uniqueSorted([...COMMON_FORMATS, ...datasets.map((r) => r.format)]);
    return [];
  }

  function optionTags(values) {
    return values.map((v) => `<option value="${U.esc(v)}">${U.esc(v)}</option>`).join('');
  }

  async function controlHtml(f, id) {
    const placeholder = f.placeholder ? ` placeholder="${U.esc(f.placeholder)}"` : '';

    switch (f.input) {
      case 'id':
        return `
          <input id="${id}" name="id" autocomplete="off" placeholder="Leave blank to generate automatically" />
          <div class="field-hint" data-id-hint></div>`;
      case 'textarea':
        return `<textarea id="${id}" name="${f.key}"${placeholder}></textarea>`;
      case 'select':
        return `
          <select id="${id}" name="${f.key}">
            <option value="">Select…</option>
            ${optionTags(await optionsFor(f))}
          </select>`;
      case 'select-other':
        return `
          <select id="${id}" data-choice-for="${f.key}">
            <option value="">Select…</option>
            ${optionTags(await optionsFor(f))}
            <option value="${OTHER}">Other…</option>
          </select>
          <input class="other-input" name="${f.key}" aria-label="${U.esc(f.label)} (other)"${placeholder} hidden />`;
      case 'combo':
        return `
          <input id="${id}" name="${f.key}" list="${id}-list" autocomplete="off"${placeholder} />
          <datalist id="${id}-list">${optionTags(await optionsFor(f))}</datalist>`;
      case 'datasets': {
        const datasets = await loadRecords('dataset');
        if (!datasets.length) {
          return `<div class="field-hint">No datasets are registered yet. Register one under the Datasets tab, then edit this model to link it.</div>`;
        }
        return `
          <div class="dataset-picker" role="group" aria-labelledby="${id}-label">
            ${datasets.map((d) => `
              <label>
                <input type="checkbox" name="${f.key}" value="${U.esc(d.id)}" />
                <span>${U.esc(d.datasetName || d.id)} <span class="muted">— ${U.esc(d.organisation || '')}</span></span>
              </label>`).join('')}
          </div>`;
      }
      case 'bbox':
      case 'period':
        return `
          <div class="parts parts-${f.input}" role="group" aria-labelledby="${id}-label">
            ${PARTS[f.input].map(([part, label, example]) => `
              <label>
                <span>${label}</span>
                <input data-part="${part}" autocomplete="off" placeholder="${U.esc(example)}"${f.input === 'bbox' ? ' inputmode="decimal"' : ''} />
              </label>`).join('')}
          </div>
          <div class="field-hint">${f.input === 'bbox'
            ? 'Decimal degrees (WGS 84). West and East are longitudes, South and North latitudes.'
            : 'YYYY, YYYY-MM or YYYY-MM-DD. Leave “To” empty for a single date.'}</div>`;
      case 'tags':
        return `
          <div class="tag-picker" role="group" aria-labelledby="${id}-label">
            ${schema.TAGS.map((t) => `<button type="button" class="tag" data-tag="${U.esc(t.tag)}" aria-pressed="false">${U.esc(t.tag)}</button>`).join('')}
          </div>
          <div class="field-hint" data-tag-hint></div>`;
      default:
        return `<input id="${id}" name="${f.key}" autocomplete="off"${placeholder} />`;
    }
  }

  async function fieldHtml(f) {
    const id = `sf-${f.key}`;
    const grouped = ['datasets', 'tags', 'bbox', 'period'].includes(f.input);
    const label = `${U.esc(f.label)}${f.required ? ' *' : ''}`;
    const hasInfo = Boolean(f.guide || f.help);

    return `
      <div class="field${f.full ? ' full' : ''}" data-field="${f.key}">
        <div class="field-head">
          ${grouped ? `<span id="${id}-label">${label}</span>` : `<label for="${id}">${label}</label>`}
          ${hasInfo ? `<button type="button" class="info" data-info="${f.key}" aria-expanded="false" aria-controls="${id}-guide" aria-label="What to write in ${U.esc(f.label)}">i</button>` : ''}
        </div>
        <div class="guide" id="${id}-guide" hidden></div>
        ${await controlHtml(f, id)}
      </div>`;
  }

  async function buildForm(typeKey) {
    const fields = schema.TYPES[typeKey].fields.filter((f) => f.input !== 'auto');
    const parts = await Promise.all(fields.map(fieldHtml));
    // Dataset fields are grouped by ISO 19115 section; start each group
    // with a heading.
    let group = null;
    els.fields.innerHTML = fields.map((f, i) => {
      const heading = f.group && f.group !== group ? `<h3 class="form-group">${U.esc(f.group)}</h3>` : '';
      group = f.group || group;
      return heading + parts[i];
    }).join('');
  }

  // ---------------------------------------------------------------------------
  // Reading and writing values
  // ---------------------------------------------------------------------------
  function fieldsOf(typeKey) {
    return schema.TYPES[typeKey].fields.filter((f) => f.input !== 'auto');
  }

  function wrap(key) {
    return els.fields.querySelector(`[data-field="${key}"]`);
  }

  function readValue(f) {
    const w = wrap(f.key);
    if (!w) return '';
    switch (f.input) {
      case 'select-other': {
        const choice = w.querySelector('select').value;
        return choice === OTHER ? w.querySelector('.other-input').value : choice;
      }
      case 'datasets':
        return [...w.querySelectorAll('input[type="checkbox"]:checked')].map((c) => c.value);
      case 'tags':
        return [...w.querySelectorAll('.tag[aria-pressed="true"]')].map((b) => b.dataset.tag);
      case 'bbox':
      case 'period': {
        const value = {};
        w.querySelectorAll('[data-part]').forEach((input) => {
          if (input.value.trim()) value[input.dataset.part] = input.value.trim();
        });
        return Object.keys(value).length ? value : '';
      }
      default: {
        const control = w.querySelector('input, textarea, select');
        return control ? control.value : '';
      }
    }
  }

  function setValue(f, value) {
    const w = wrap(f.key);
    if (!w) return;
    switch (f.input) {
      case 'select-other': {
        const select = w.querySelector('select');
        const other = w.querySelector('.other-input');
        const known = [...select.options].some((o) => o.value === value && value !== OTHER);
        select.value = !value ? '' : known ? value : OTHER;
        other.value = known ? '' : (value || '');
        other.hidden = select.value !== OTHER;
        break;
      }
      case 'datasets':
        w.querySelectorAll('input[type="checkbox"]').forEach((c) => { c.checked = (value || []).includes(c.value); });
        break;
      case 'tags':
        w.querySelectorAll('.tag').forEach((b) => b.setAttribute('aria-pressed', String((value || []).includes(b.dataset.tag))));
        break;
      case 'bbox':
      case 'period': {
        const parts = value && typeof value === 'object' ? value : {};
        w.querySelectorAll('[data-part]').forEach((input) => {
          input.value = parts[input.dataset.part] == null ? '' : String(parts[input.dataset.part]);
        });
        break;
      }
      default: {
        const control = w.querySelector('input, textarea, select');
        if (control) control.value = value || '';
      }
    }
  }

  function getPayload() {
    const payload = {};
    for (const f of fieldsOf(current.typeKey)) {
      const value = readValue(f);
      const filled = Array.isArray(value) ? value.length
        : typeof value === 'object' ? Object.keys(value).length
          : String(value).trim();
      if (filled) payload[f.key] = value;
    }
    return payload;
  }

  // Keep a generated ID in step with the name and organisation until the
  // submitter types their own.
  function syncAutoId() {
    if (current.mode === 'update') return;
    const input = els.fields.querySelector('[name="id"]');
    if (!input || input.dataset.manual === 'true') return;
    const type = schema.TYPES[current.typeKey];
    const name = readValue(schema.field(current.typeKey, type.nameField));
    const org = readValue(schema.field(current.typeKey, 'organisation'));
    input.value = name && org ? schema.makeId(name, org) : '';
  }

  // ---------------------------------------------------------------------------
  // Validation, tag suggestions and the submit link
  // ---------------------------------------------------------------------------
  function renderErrors(errors) {
    els.errors.classList.toggle('open', errors.length > 0);
    els.errors.innerHTML = errors.length
      ? `<strong>Please fix the following:</strong><ul>${errors.map((e) => `<li>${U.esc(e)}</li>`).join('')}</ul>`
      : '';
  }

  function updateTagSuggestions(payload) {
    const w = wrap('tags');
    if (!w) return;
    const suggested = schema.suggestTags(current.typeKey, payload);
    const pending = [];
    w.querySelectorAll('.tag').forEach((b) => {
      const isSuggested = suggested.includes(b.dataset.tag);
      b.classList.toggle('suggested', isSuggested);
      if (isSuggested && b.getAttribute('aria-pressed') !== 'true') pending.push(b.dataset.tag);
    });
    const hint = w.querySelector('[data-tag-hint]');
    hint.textContent = pending.length
      ? `Suggested from what you wrote: ${pending.join(', ')} — click a tag to add it.`
      : '';
  }

  function updateSubmitLink() {
    syncAutoId();
    const payload = getPayload();
    updateTagSuggestions(payload);

    const result = schema.validateRecord(current.typeKey, payload, {
      existingIds: current.existingIds,
      isUpdate: current.mode === 'update',
      datasetIds: current.datasetIds
    });
    renderErrors(result.errors);

    if (result.valid) {
      els.openIssue.href = U.githubIssueUrl(current.typeKey, result.data, config, current.mode);
      els.openIssue.removeAttribute('aria-disabled');
      els.openIssue.style.pointerEvents = 'auto';
      els.openIssue.style.opacity = '1';
    } else {
      els.openIssue.href = '#';
      els.openIssue.setAttribute('aria-disabled', 'true');
      els.openIssue.style.pointerEvents = 'none';
      els.openIssue.style.opacity = '0.6';
    }

    return result;
  }

  // ---------------------------------------------------------------------------
  // Opening and closing
  // ---------------------------------------------------------------------------
  async function open(typeKey, record) {
    const type = schema.TYPES[typeKey] ? schema.TYPES[typeKey] : schema.TYPES.model;
    const isEdit = Boolean(record);
    const noun = type.label.toLowerCase();

    const [own, datasets] = await Promise.all([loadRecords(type.key), loadRecords('dataset')]);
    current = {
      typeKey: type.key,
      mode: isEdit ? 'update' : 'add',
      record: record || null,
      baseline: '',
      existingIds: own.map((r) => r.id),
      datasetIds: datasets.map((r) => r.id)
    };

    els.title.textContent = isEdit ? `Edit ${noun} JSON` : `Create a new ${noun} JSON`;
    els.openIssue.textContent = isEdit ? 'Save changes' : `Submit ${noun}`;
    els.clear.textContent = isEdit ? 'Reset changes' : 'Clear all';
    const required = type.fields.filter((f) => f.required).map((f) => `<strong>${U.esc(f.label)}</strong>`);
    els.requiredNote.innerHTML = `Required fields: ${required.slice(0, -1).join(', ')}${required.length > 1 ? ' and ' : ''}${required.slice(-1)}.`;

    await buildForm(type.key);

    const idInput = els.fields.querySelector('[name="id"]');
    const idHint = els.fields.querySelector('[data-id-hint]');
    if (isEdit) {
      for (const f of fieldsOf(type.key)) setValue(f, record[f.key]);
      idInput.readOnly = true;
      idHint.textContent = 'The ID identifies the record and can’t be changed when editing.';
    } else {
      idHint.textContent = 'Generated from the organisation and name — you can type your own instead.';
    }
    current.baseline = JSON.stringify(getPayload());

    const draft = readDraft();
    if (draft) {
      for (const f of fieldsOf(type.key)) {
        if (!(isEdit && f.key === 'id')) setValue(f, draft.values[f.key]);
      }
      if (!isEdit) idInput.dataset.manual = draft.idManual ? 'true' : 'false';
    }
    showDraftNote(Boolean(draft));

    if (!els.modal.open) els.modal.showModal();
    els.modal.querySelector('.modal-card').scrollTop = 0;
    updateSubmitLink();
  }

  function closeModal() {
    els.modal.close();
  }

  // Drop ?edit=…&type=… from the URL however the dialog closed (button,
  // Escape, backdrop) so a refresh doesn't reopen it.
  els.modal?.addEventListener('close', () => {
    const url = new URL(location.href);
    if (url.searchParams.has('edit') || url.searchParams.has('type')) {
      url.searchParams.delete('edit');
      url.searchParams.delete('type');
      history.replaceState(null, '', url);
    }
  });

  els.open?.addEventListener('click', () => open(els.open.dataset.type || 'model'));
  els.close?.addEventListener('click', closeModal);

  els.modal?.addEventListener('click', (e) => {
    if (e.target === els.modal) closeModal();
  });

  els.form?.addEventListener('input', (e) => {
    if (e.target.name === 'id') e.target.dataset.manual = e.target.value ? 'true' : 'false';
    updateSubmitLink();
    rememberDraft();
  });

  els.form?.addEventListener('change', (e) => {
    const choice = e.target.closest('select[data-choice-for]');
    if (choice) {
      const other = choice.parentElement.querySelector('.other-input');
      other.hidden = choice.value !== OTHER;
      if (!other.hidden) other.focus();
    }
    updateSubmitLink();
    rememberDraft();
  });

  els.form?.addEventListener('click', async (e) => {
    const tag = e.target.closest('.tag-picker .tag');
    if (tag) {
      tag.setAttribute('aria-pressed', String(tag.getAttribute('aria-pressed') !== 'true'));
      updateSubmitLink();
      rememberDraft();
      return;
    }

    const info = e.target.closest('button.info');
    if (info) {
      const guide = document.getElementById(info.getAttribute('aria-controls'));
      const expand = info.getAttribute('aria-expanded') !== 'true';
      info.setAttribute('aria-expanded', String(expand));
      if (expand && !guide.dataset.loaded) {
        guide.innerHTML = await guideHtml(schema.field(current.typeKey, info.dataset.info));
        guide.dataset.loaded = 'true';
      }
      guide.hidden = !expand;
    }
  });

  els.openIssue?.addEventListener('click', (e) => {
    const result = updateSubmitLink();
    if (!result.valid) {
      e.preventDefault();
      return;
    }
    // The link opens the GitHub issue in a new tab (target="_blank"), so
    // closing the modal here doesn't interrupt that — no more needing to
    // scroll up and click Close after submitting or saving. The draft has
    // done its job once the issue is open.
    removeDraft();
    closeModal();
  });

  // "Clear all" empties a new submission; in edit mode the same button reads
  // "Reset changes" and restores the record's saved values.
  els.clear?.addEventListener('click', () => {
    const isEdit = current.mode === 'update';
    const question = isEdit
      ? 'Discard your changes and go back to the saved version of this record?'
      : 'Clear all fields and start over?';
    if (!confirm(question)) return;

    for (const f of fieldsOf(current.typeKey)) {
      if (isEdit && f.key === 'id') continue;
      setValue(f, isEdit ? current.record[f.key] : undefined);
    }
    const idInput = els.fields.querySelector('[name="id"]');
    if (idInput && !isEdit) idInput.dataset.manual = 'false';

    removeDraft();
    showDraftNote(false);
    updateSubmitLink();
    els.modal.querySelector('.modal-card').scrollTop = 0;
  });

  // Public API: app.js opens the edit form for index.html?edit=<id>&type=…
  window.ModelRegistrySubmit = {
    open,
    openForEdit: (record) => open('model', record)
  };
})();
