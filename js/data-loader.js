(function () {
  const config = window.REGISTRY_CONFIG || {};
  const schema = window.REGISTRY_SCHEMA;
  const cache = {};

  async function fetchJson(url) {
    const response = await fetch(url, {
      cache: 'no-store',
      headers: { Accept: 'application/json' }
    });

    if (!response.ok) {
      throw new Error(`Failed to load ${url}: ${response.status}`);
    }

    return response.json();
  }

  // Primary path: fetch the type's single aggregate index file (built by
  // scripts/build-index.mjs, kept up to date by the approve-model.yml and
  // rebuild-index.yml workflows) as a plain same-origin static file. One
  // request, served by GitHub Pages — no calls to api.github.com, so it isn't
  // subject to that API's 60 requests/hour unauthenticated rate limit (shared
  // per IP address, easy to exhaust with many people on one workshop network).
  async function loadFromIndex(type) {
    const records = await fetchJson(type.indexFile);
    if (!Array.isArray(records)) {
      throw new Error(`${type.indexFile} did not contain an array.`);
    }
    return records;
  }

  // Fallback: list the type's folder via the GitHub Contents API and fetch
  // each file. Used only if the index file is missing or fails to load, so the
  // site still works — with the old rate-limit exposure — instead of breaking.
  async function loadFromGitHubApi(type) {
    const { owner, repo } = config;
    const branch = config.branch || 'main';

    if (!owner || !repo) {
      throw new Error('Missing repository configuration in js/config.js');
    }

    const listingUrl = `https://api.github.com/repos/${owner}/${repo}/contents/${type.dir}?ref=${branch}`;
    const files = await fetchJson(listingUrl);

    const jsonFiles = (Array.isArray(files) ? files : [])
      .filter((item) => item && item.type === 'file' && item.name.endsWith('.json'))
      .sort((a, b) => a.name.localeCompare(b.name));

    return Promise.all(jsonFiles.map((file) => fetchJson(file.download_url)));
  }

  function sortByName(type, records) {
    return records.slice().sort((a, b) => {
      const aName = String(a[type.nameField] || a.id || '');
      const bName = String(b[type.nameField] || b.id || '');
      return aName.localeCompare(bName);
    });
  }

  // Resolves to the records of one type ('model' or 'dataset'). Each type is
  // fetched once per page load.
  function loadRecords(typeKey) {
    if (!cache[typeKey]) {
      const type = schema.TYPES[typeKey];
      cache[typeKey] = loadFromIndex(type)
        .catch((error) => {
          console.warn(`Falling back to the GitHub API for ${type.plural.toLowerCase()}:`, error);
          return loadFromGitHubApi(type);
        })
        .then((records) => sortByName(type, records));
    }
    return cache[typeKey];
  }

  window.ModelRegistryData = {
    loadRecords,
    loadModels: () => loadRecords('model')
  };
})();
