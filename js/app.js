// Front page: one tab per record type (Models | Datasets), each with its own
// search, filters, sort and table, all built from js/schema.js.
(function () {
  const schema = window.REGISTRY_SCHEMA;
  const U = window.ModelRegistryUtils;
  const { loadRecords } = window.ModelRegistryData;

  const typeKeys = Object.keys(schema.TYPES);
  const tagOrder = schema.TAGS.map((t) => t.tag);

  const SEARCH_PLACEHOLDER = {
    model: 'e.g. Sentinel-2, EPSG:3857, transformer…',
    dataset: 'e.g. LiDAR, orthophoto, Catalonia…'
  };

  const els = {
    tabs: document.getElementById('tabs'),
    panels: document.getElementById('panels'),
    submit: document.getElementById('openSubmit')
  };

  // typeKey -> { data: [...], els: {...} }
  const state = {};

  function typeFromHash() {
    const hash = location.hash.replace('#', '');
    return typeKeys.find((k) => schema.TYPES[k].hash === hash) || typeKeys[0];
  }

  function countLabel(typeKey, n) {
    const type = schema.TYPES[typeKey];
    return `${n} ${(n === 1 ? type.label : type.plural).toLowerCase()}`;
  }

  // ---------------------------------------------------------------------------
  // Markup
  // ---------------------------------------------------------------------------
  function buildTabs() {
    els.tabs.innerHTML = typeKeys.map((k) => {
      const type = schema.TYPES[k];
      return `
        <a class="tab" role="tab" id="tab-${k}" href="#${type.hash}" aria-controls="panel-${k}" data-type="${k}">
          ${U.esc(type.plural)} <span class="tab-count" id="tab-count-${k}"></span>
        </a>`;
    }).join('');
  }

  function buildPanel(typeKey) {
    const type = schema.TYPES[typeKey];
    const p = `${typeKey}-`;
    const section = document.createElement('section');
    section.className = 'panel';
    section.id = `panel-${typeKey}`;
    section.setAttribute('role', 'tabpanel');
    section.setAttribute('aria-labelledby', `tab-${typeKey}`);
    section.hidden = true;

    section.innerHTML = `
      <div class="filters">
        <div class="field field-search">
          <label for="${p}q">Search</label>
          <input id="${p}q" type="search" placeholder="${U.esc(SEARCH_PLACEHOLDER[typeKey] || '')}" />
        </div>
        ${type.filters.map((f) => `
          <div class="field">
            <label for="${p}f-${f.key}">${U.esc(f.label)}</label>
            <select id="${p}f-${f.key}" data-filter="${f.key}"><option value="">All</option></select>
          </div>`).join('')}
        <div class="field">
          <label for="${p}sort">Sort</label>
          <select id="${p}sort">
            ${type.sorts.map((s) => `<option value="${s.value}">${U.esc(s.label)}</option>`).join('')}
          </select>
        </div>
        <button class="clear" type="button">Clear</button>
      </div>

      <div class="muted count" aria-live="polite">Loading ${type.plural.toLowerCase()}…</div>

      <table>
        <colgroup>
          ${type.columns.map((c) => `<col style="width:${c.width};" />`).join('')}
        </colgroup>
        <thead>
          <tr>${type.columns.map((c) => `<th>${U.esc(c.label)}</th>`).join('')}</tr>
        </thead>
        <tbody></tbody>
      </table>

      <div class="empty" hidden></div>
    `;

    els.panels.appendChild(section);

    state[typeKey] = {
      data: [],
      els: {
        panel: section,
        q: section.querySelector(`#${p}q`),
        sort: section.querySelector(`#${p}sort`),
        clear: section.querySelector('.clear'),
        count: section.querySelector('.count'),
        rows: section.querySelector('tbody'),
        empty: section.querySelector('.empty'),
        filters: Object.fromEntries(
          [...section.querySelectorAll('[data-filter]')].map((el) => [el.dataset.filter, el])
        )
      }
    };
  }

  // ---------------------------------------------------------------------------
  // Filters, sorting, rendering
  // ---------------------------------------------------------------------------
  function populateFilters(typeKey) {
    const { data, els: e } = state[typeKey];

    for (const [key, select] of Object.entries(e.filters)) {
      let options;
      if (key === 'tags') {
        const counts = {};
        data.forEach((r) => (r.tags || []).forEach((t) => { counts[t] = (counts[t] || 0) + 1; }));
        options = Object.keys(counts)
          .sort((a, b) => tagOrder.indexOf(a) - tagOrder.indexOf(b))
          .map((t) => ({ value: t, label: `${t} (${counts[t]})` }));
      } else {
        const vocab = schema.field(typeKey, key)?.vocab;
        const values = U.uniqueSorted(data.map((r) => r[key]));
        if (vocab) {
          const order = schema.VOCAB[vocab];
          values.sort((a, b) => (order.indexOf(a) + 1 || 999) - (order.indexOf(b) + 1 || 999));
        }
        options = values.map((v) => ({ value: v, label: v }));
      }

      const current = select.value;
      select.innerHTML = '<option value="">All</option>' +
        options.map((o) => `<option value="${U.esc(o.value)}">${U.esc(o.label)}</option>`).join('');
      select.value = options.some((o) => o.value === current) ? current : '';
    }
  }

  function sortItems(typeKey, items) {
    const type = schema.TYPES[typeKey];
    const sort = type.sorts.find((s) => s.value === state[typeKey].els.sort.value) || type.sorts[0];
    const dir = sort.desc ? -1 : 1;
    return items.slice().sort((a, b) => dir * String(a[sort.key] || '').localeCompare(String(b[sort.key] || '')));
  }

  function cell(typeKey, column, record) {
    const value = record[column.key];

    if (column.primary) {
      const tags = (record.tags || []).map((t) => {
        const active = state[typeKey].els.filters.tags?.value === t;
        return `<button type="button" class="tag${active ? ' active' : ''}" data-tag="${U.esc(t)}" aria-pressed="${active}">${U.esc(t)}</button>`;
      }).join('');
      return `
        <a href="${U.detailUrl(typeKey, record.id)}"><strong>${U.esc(U.recordName(typeKey, record))}</strong></a>
        <div class="muted">${U.esc(record.id || '')}</div>
        ${tags ? `<div class="tags">${tags}</div>` : ''}`;
    }
    if (column.date) return U.formatDate(value);
    if (!value) return '—';
    if (column.badge) return `<span class="badge">${U.esc(value)}</span>`;
    return U.esc(value);
  }

  function render(typeKey) {
    const type = schema.TYPES[typeKey];
    const { data, els: e } = state[typeKey];
    const q = U.normalize(e.q.value);

    let items = data.filter((record) => {
      for (const [key, select] of Object.entries(e.filters)) {
        const want = select.value;
        if (!want) continue;
        if (key === 'tags' ? !(record.tags || []).includes(want) : record[key] !== want) return false;
      }
      return !q || record.__searchText.includes(q);
    });

    items = sortItems(typeKey, items);

    e.count.textContent = items.length === data.length
      ? countLabel(typeKey, data.length)
      : `${items.length} of ${countLabel(typeKey, data.length)}`;

    e.rows.innerHTML = items.map((record) => `
      <tr>
        ${type.columns.map((c) => `<td data-label="${U.esc(c.label)}">${cell(typeKey, c, record)}</td>`).join('')}
      </tr>
    `).join('');

    e.empty.hidden = items.length !== 0;
    e.empty.textContent = data.length
      ? `No ${type.plural.toLowerCase()} matched your filters.`
      : `No ${type.plural.toLowerCase()} registered yet. Use “Submit ${type.label.toLowerCase()}” above to add the first one.`;
  }

  function wire(typeKey) {
    const e = state[typeKey].els;
    const rerender = () => render(typeKey);

    e.q.addEventListener('input', rerender);
    e.sort.addEventListener('change', rerender);
    Object.values(e.filters).forEach((select) => select.addEventListener('change', rerender));

    e.clear.addEventListener('click', () => {
      e.q.value = '';
      Object.values(e.filters).forEach((select) => { select.value = ''; });
      e.sort.selectedIndex = 0;
      rerender();
    });

    // Clicking a tag chip filters by that tag; clicking the active one clears it.
    e.rows.addEventListener('click', (event) => {
      const chip = event.target.closest('.tag[data-tag]');
      if (!chip || !e.filters.tags) return;
      e.filters.tags.value = e.filters.tags.value === chip.dataset.tag ? '' : chip.dataset.tag;
      rerender();
    });
  }

  // ---------------------------------------------------------------------------
  // Tabs
  // ---------------------------------------------------------------------------
  function showTab(typeKey) {
    for (const k of typeKeys) {
      const active = k === typeKey;
      state[k].els.panel.hidden = !active;
      const tab = document.getElementById(`tab-${k}`);
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', String(active));
    }

    const type = schema.TYPES[typeKey];
    els.submit.textContent = `Submit ${type.label.toLowerCase()}`;
    els.submit.dataset.type = typeKey;
  }

  // ---------------------------------------------------------------------------
  // Start-up
  // ---------------------------------------------------------------------------
  async function loadType(typeKey) {
    const e = state[typeKey].els;
    try {
      const records = await loadRecords(typeKey);
      state[typeKey].data = records.map((r) => ({ ...r, __searchText: U.buildSearchText(typeKey, r) }));
      document.getElementById(`tab-count-${typeKey}`).textContent = String(records.length);
      populateFilters(typeKey);
      render(typeKey);
    } catch (error) {
      console.error(error);
      e.count.textContent = `Failed to load ${schema.TYPES[typeKey].plural.toLowerCase()}.`;
      e.rows.innerHTML = `<tr><td colspan="${schema.TYPES[typeKey].columns.length}">Could not load data.</td></tr>`;
    }
  }

  async function init() {
    buildTabs();
    typeKeys.forEach(buildPanel);
    typeKeys.forEach(wire);

    const startType = typeFromHash();
    showTab(startType);
    window.addEventListener('hashchange', () => showTab(typeFromHash()));

    await Promise.all(typeKeys.map(loadType));

    const params = new URLSearchParams(location.search);

    // index.html?tag=LiDAR#datasets — preselect a tag (links from detail pages).
    const tag = params.get('tag');
    const tagFilter = state[startType].els.filters.tags;
    if (tag && tagFilter && [...tagFilter.options].some((o) => o.value === tag)) {
      tagFilter.value = tag;
      render(startType);
    }

    // index.html?edit=<id>&type=dataset — open the edit form (links from detail pages).
    const editId = params.get('edit');
    if (editId) {
      const typeKey = schema.TYPES[params.get('type')] ? params.get('type') : 'model';
      const record = state[typeKey].data.find((r) => String(r.id) === String(editId));
      if (record && window.ModelRegistrySubmit) {
        showTab(typeKey);
        window.ModelRegistrySubmit.open(typeKey, record);
      }
    }
  }

  init();
})();
