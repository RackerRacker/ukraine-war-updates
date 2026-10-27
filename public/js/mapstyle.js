// Map colours and base map, chosen under the Front Line map and remembered in this browser/app window.
const MapStyle = (() => {
  const KEY = 'uwu-map-style';
  const PRESETS = {
    default: { label: 'Default', colors: { occupied: '#c0392b', occupiedPre: '#7b1f3a', contested: '#9e9e9e', liberated: '#2e9d63', compare: '#7dd3fc', changes: '#ffd700', units: '#ff6b6b', alerts: '#ff9f1c' } },
    deepstate: { label: 'DeepState style', colors: { occupied: '#a52714', occupiedPre: '#880e4f', contested: '#bcaaa4', liberated: '#0f9d58', compare: '#4fc3f7', changes: '#ffeb3b', units: '#e53935', alerts: '#ff9800' } },
    colorblind: { label: 'Colour-blind safe', colors: { occupied: '#e66100', occupiedPre: '#5d3a9b', contested: '#b8b8b8', liberated: '#1a85ff', compare: '#ffc20a', changes: '#ffffff', units: '#ff8f3f', alerts: '#ffc20a' } },
    contrast: { label: 'High contrast', colors: { occupied: '#ff1a1a', occupiedPre: '#d6007a', contested: '#ffffff', liberated: '#00e676', compare: '#00e5ff', changes: '#ffff00', units: '#ff4081', alerts: '#ffab00' } },
    muted: { label: 'Muted', colors: { occupied: '#a8635c', occupiedPre: '#6e4a5c', contested: '#8a8f96', liberated: '#5e9e7e', compare: '#9ac6dd', changes: '#e0c060', units: '#c98a8a', alerts: '#d9a05b' } },
  };
  const COLOR_LABELS = {
    occupied: 'Occupied since 2022', occupiedPre: 'Occupied before 2022', contested: 'Contested', liberated: 'Liberated',
    compare: 'Comparison outline', changes: 'Recent changes', units: 'Russian units', alerts: 'Air alerts',
  };
  // Esri tiles need no key. Each base map has an optional labels layer drawn above the territory.
  const BASEMAPS = {
    dark: { label: 'Dark', base: 'Canvas/World_Dark_Gray_Base', labels: 'Canvas/World_Dark_Gray_Reference' },
    light: { label: 'Light', base: 'Canvas/World_Light_Gray_Base', labels: 'Canvas/World_Light_Gray_Reference' },
    satellite: { label: 'Satellite', base: 'World_Imagery', labels: 'Reference/World_Boundaries_and_Places' },
    terrain: { label: 'Terrain', base: 'World_Topo_Map', labels: null },
  };
  const tileUrl = path => `https://server.arcgisonline.com/ArcGIS/rest/services/${path}/MapServer/tile/{z}/{y}/{x}`;
  const DEFAULTS = { preset: 'default', colors: { ...PRESETS.default.colors }, opacity: 1, basemap: 'dark' };

  let current = load();
  const listeners = [];

  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      if (s) return { ...DEFAULTS, ...s, colors: { ...DEFAULTS.colors, ...s.colors } };
    } catch { /* storage blocked or corrupt: use defaults */ }
    return structuredClone(DEFAULTS);
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(current)); } catch { /* not remembered, still applied */ }
    listeners.forEach(fn => fn(current));
  }

  function set(patch) {
    if (patch.preset && PRESETS[patch.preset]) current = { ...current, preset: patch.preset, colors: { ...PRESETS[patch.preset].colors } };
    if (patch.colors) current = { ...current, preset: 'custom', colors: { ...current.colors, ...patch.colors } };
    if ('opacity' in patch) current = { ...current, opacity: +patch.opacity };
    if (patch.basemap && BASEMAPS[patch.basemap]) current = { ...current, basemap: patch.basemap };
    save();
  }

  // Settings panel: a <details> element filled in here.
  function panel(el) {
    const render = () => {
      el.innerHTML = `<summary>Map colours &amp; style</summary>
        <div class="ms-row">
          <label>Colours <select data-ms="preset">
            ${Object.entries(PRESETS).map(([k, p]) => `<option value="${k}" ${current.preset === k ? 'selected' : ''}>${p.label}</option>`).join('')}
            ${current.preset === 'custom' ? '<option value="custom" selected>Custom</option>' : ''}
          </select></label>
          <label>Base map <select data-ms="basemap">
            ${Object.entries(BASEMAPS).map(([k, b]) => `<option value="${k}" ${current.basemap === k ? 'selected' : ''}>${b.label}</option>`).join('')}
          </select></label>
          <label>Shading <input type="range" data-ms="opacity" min="0.3" max="2" step="0.1" value="${current.opacity}"></label>
          <button type="button" data-ms="reset">Reset</button>
        </div>
        <div class="ms-colors">
          ${Object.entries(COLOR_LABELS).map(([k, label]) => `<label><input type="color" data-color="${k}" value="${current.colors[k]}">${label}</label>`).join('')}
        </div>`;
    };
    render();
    el.addEventListener('input', e => {
      const t = e.target;
      if (t.dataset.color) set({ colors: { [t.dataset.color]: t.value } });
      else if (t.dataset.ms === 'opacity') set({ opacity: t.value });
    });
    el.addEventListener('change', e => {
      const t = e.target;
      if (t.dataset.ms === 'preset' && t.value !== 'custom') { set({ preset: t.value }); render(); }
      else if (t.dataset.ms === 'basemap') set({ basemap: t.value });
      else if (t.dataset.color) render(); // shows "Custom" in the preset list
    });
    el.addEventListener('click', e => {
      if (e.target.dataset.ms !== 'reset') return;
      current = structuredClone(DEFAULTS);
      save();
      render();
    });
  }

  return {
    get: () => current,
    color: k => current.colors[k],
    onChange: fn => listeners.push(fn),
    basemap: () => { const b = BASEMAPS[current.basemap]; return { base: tileUrl(b.base), labels: b.labels && tileUrl(b.labels), dark: current.basemap !== 'light' }; },
    panel,
  };
})();
