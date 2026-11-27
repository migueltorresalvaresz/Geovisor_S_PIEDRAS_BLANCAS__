/**
 * VISOR.JS · Lógica del Geovisor Santa Elena (vereda Piedras Blancas)
 *
 * Secciones, en orden:
 *   1. Clases de cobertura y categorías del POT 2014
 *   2. Geometrías de demostración (coberturas históricas)
 *   3. Mapa Leaflet y mapas base
 *   4. Capas (POT, catastro) y leyendas
 *   5. Coberturas y cortinilla multitemporal
 *   6. Ficha normativa POT (clic en el mapa)
 *   7. Estadísticas (Chart.js)
 *   8. Análisis espacial (medición, polígonos, buffer)
 *   9. Búsqueda, vistas, geolocalización y exportación
 *  10. Panel lateral y pestañas
 *
 * Librerías (CDN): Leaflet, Leaflet.draw, MiniMap, Turf.js, Chart.js, html2canvas.
 * El POT y los límites se cargan desde GeoJSON locales; las coberturas históricas son demostrativas.
 */

/* Diagnóstico: avisa si faltan librerías (sin internet, CDN bloqueado) o si ocurre un error */
(function () {
  const aviso = (m) => {
    const d = document.createElement("div");
    d.style.cssText =
      "position:fixed;z-index:9999;top:60px;left:50%;transform:translateX(-50%);max-width:90%;background:#fde8e8;border:1px solid #ce1126;border-radius:4px;padding:10px 16px;font:14px system-ui";
    d.textContent = m;
    document.body.appendChild(d);
  };
  window.addEventListener("error", (e) => aviso("Error en el geovisor: " + e.message));
  const falta = [
    ["L", "Leaflet"],
    ["turf", "Turf.js"],
    ["Chart", "Chart.js"],
    ["html2canvas", "html2canvas"],
  ]
    .filter(([v]) => typeof window[v] === "undefined")
    .map((x) => x[1]);
  if (falta.length) {
    aviso(
      "No se cargaron estas librerías: " +
        falta.join(", ") +
        ". Revisa tu conexión a internet o si algo bloquea cdnjs.cloudflare.com.",
    );
  }
})();
const $= (s) => document.querySelector(s),$$ = (s) => [...document.querySelectorAll(s)];
const fmt = (n, d = 1) => n.toLocaleString("es-CO", { maximumFractionDigits: d });
const toast = (m) => {
  const t = $("#toast");
  t.textContent = m;
  t.style.display = "block";
  setTimeout(() => (t.style.display = "none"), 2800);
};

/* ---------- Clases y normativa ---------- */
const CL = {
  denso: ["Bosque denso", "#1e6b3a"],
  frag: ["Bosque fragmentado", "#8fbf6a"],
  pasto: ["Pastos / agrícola", "#e2c15d"],
  cons: ["Construido / residencial rural", "#c8553d"],
  agua: ["Cuerpos de agua (embalse)", "#3f8fd2"],
};
// Las categorías se leen de la capa oficial POT 2014 al cargar el GeoJSON recortado.
const POT = {};
const ZN = {};
let potFeatures = [];
const potCategoryLayerKeys = [];
const potParcelLayerKeys = [];
const potParcelLayerInfo = new Map();
const POT_COLORS = ["#2563eb", "#0f766e", "#9333ea", "#d97706", "#db2777", "#475569"];
const safeText = (value) => String(value ?? "Sin dato").replace(/[&<>\"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '\"': "&quot;" })[c]);

/* ---------- Geometrías de demostración (lon, lat). Reemplazar por GeoJSON reales ---------- */
const Vp = turf.polygon([
  [
    [-75.512, 6.272],
    [-75.498, 6.266],
    [-75.482, 6.27],
    [-75.474, 6.284],
    [-75.478, 6.3],
    [-75.492, 6.306],
    [-75.508, 6.299],
    [-75.516, 6.285],
    [-75.512, 6.272],
  ],
]);
const rect = (a, b, c, d) => turf.bboxPolygon([a, b, c, d]);
const sq = (x, y, r) => rect(x - r / 111, y - r / 111, x + r / 111, y + r / 111);
const cl = (g) => g && turf.intersect(g, Vp);
const df = (a, ...bs) => {
  for (const b of bs) if (a && b) a = turf.difference(a, b);
  return a;
};
const un = (a, b) => (a ? turf.union(a, b) : b);
const BLT = [
  [-75.503, 6.277, 2015],
  [-75.498, 6.274, 2015],
  [-75.491, 6.296, 2015],
  [-75.506, 6.281, 2020],
  [-75.486, 6.293, 2020],
  [-75.481, 6.281, 2020],
  [-75.501, 6.272, 2020],
  [-75.495, 6.289, 2024],
  [-75.505, 6.287, 2024],
  [-75.488, 6.3, 2024],
  [-75.48, 6.288, 2024],
];
const PAS = [
  [-75.51, 6.292, 0.5],
  [-75.482, 6.275, 0.45],
];
const DATA = {};
function cover(y) {
  const t = (y - 2015) / 9;
  let b = null,
    p = null;
  BLT.forEach(([x, yy, f]) => {
    if (f <= y) b = un(b, sq(x, yy, 0.12 + 0.01 * (y - f)));
  });
  PAS.forEach(
    ([x, yy, r]) =>
      (p = un(
        p,
        turf.buffer(turf.point([x, yy]), r * (1 + 0.2 * t), { units: "kilometers", steps: 8 }),
      )),
  );
  if (y >= 2020) p = un(p, turf.buffer(turf.point([-75.5, 6.298]), 0.35, { units: "kilometers" }));
  if (y >= 2024) p = un(p, turf.buffer(turf.point([-75.486, 6.27]), 0.3, { units: "kilometers" }));
  const w = cl(turf.buffer(turf.point([-75.489, 6.2845]), 0.35, { units: "kilometers", steps: 8 }));
  b = df(cl(b), w);
  p = df(cl(p), w, b);
  const fr = df(cl(turf.buffer(b, 0.25, { units: "kilometers" })), b, w, p);
  return { denso: df(Vp, b, w, p, fr), frag: fr, pasto: p, cons: b, agua: w };
}
[2015, 2020, 2024].forEach((y) => {
  DATA[y] = cover(y);
});
const COR = turf.polygon([
  [
    [-75.55, 6.22],
    [-75.43, 6.225],
    [-75.425, 6.33],
    [-75.55, 6.325],
    [-75.55, 6.22],
  ],
]);
// Coordenada de referencia del Parque Arví; el valor anterior apuntaba fuera del parque.
const PL = { "Parque Arví": [6.26556, -75.49694], "Embalse Piedras Blancas": [6.2845, -75.489] };
$("#dl").innerHTML = Object.keys(PL)
  .map((n) => `<option value="${n}">`)
  .join("");

/* ---------- Mapa ---------- */
const map = L.map("map", { zoomControl: false, zoomSnap: 0.01, zoomDelta: 0.5 }).fitBounds(L.geoJSON(Vp).getBounds());
L.control.zoom({ position: "topleft", zoomInTitle: "Acercar", zoomOutTitle: "Alejar" }).addTo(map);
// La comparación histórica se dibuja sobre el mapa base y debajo de las capas temáticas.
["izq", "der"].forEach((n) => (map.createPane(n).style.zIndex = 225));
map.createPane("potp").style.zIndex = 390;
const cc = "&copy; OpenStreetMap &copy; CARTO",
  es = "Esri";
const BM = {
  "Carto Positron (claro)": L.tileLayer(
    "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png",
    { attribution: cc, maxZoom: 19 },
  ),
  "Satélite Esri + nombres": L.tileLayer(
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    { attribution: es, maxZoom: 19 },
  ),
  "Relieve sombreado Esri": L.tileLayer(
    "https://server.arcgisonline.com/ArcGIS/rest/services/Elevation/World_Hillshade/MapServer/tile/{z}/{y}/{x}",
    { attribution: es, maxZoom: 23 },
  ),
  "Topográfico Esri": L.tileLayer(
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}",
    { attribution: es, maxZoom: 19 },
  ),
  "OpenTopoMap (relieve)": L.tileLayer("https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png", {
    attribution: "&copy; OpenTopoMap",
    maxZoom: 17,
  }),
  "Carto Dark Matter (oscuro)": L.tileLayer(
    "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
    { attribution: cc, maxZoom: 19 },
  ),
};
map.createPane("baseLabels").style.zIndex = 650;
const satelliteLabels = L.tileLayer(
  "https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}",
  { attribution: es, maxZoom: 19, pane: "baseLabels" },
);
const defaultBaseName = Object.keys(BM).find((name) => name.includes("Satélite Esri"));
let base = BM[defaultBaseName].addTo(map);
satelliteLabels.addTo(map);
/* Si el servidor de teselas falla, cambia a un proveedor independiente. */
let tileErrs = 0;
Object.values(BM).forEach((l) =>
  l.on("tileerror", () => {
    if (base !== l || ++tileErrs < 4) return;
    if (l === BM["Carto Positron (claro)"]) {
      toast("No se pudieron cargar las teselas del mapa. Revisa tu conexión a internet.");
      return;
    }
    toast("El mapa satelital no respondió; se cambió al mapa de calles.");
    map.removeLayer(base);
    map.removeLayer(satelliteLabels);
    base = BM["Carto Positron (claro)"].addTo(map);
    tileErrs = 0;
    $('[name=bm][value="Carto Positron (claro)"]').checked = true;
  }),
);
L.control.scale({ imperial: false, position: "bottomleft" }).addTo(map);
const importedLayers = new Map();
let importedLayerCounter = 0;
let miniReferenceLayers = {};
const miniBaseLayer = L.tileLayer(
  "https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}",
  { minZoom: 0, maxZoom: 13, attribution: es },
);
const miniLayers = L.layerGroup([miniBaseLayer]);
$("#geojsonFile").addEventListener("change", async (event) => {
  const files = [...event.target.files];
  if (!files.length) return;
  const status = $("#userLayerStatus");
  try {
    const queue = [];
    const sidecars = new Set([".dbf", ".shx", ".prj", ".cpg"]);
    for (const file of files) {
      const ext = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
      if (ext === ".json" || ext === ".geojson") {
        queue.push({ name: file.name, data: JSON.parse(await file.text()) });
      } else if (ext === ".zip") {
        if (typeof window.shp !== "function") throw new Error("No se cargó el lector SHP. Revisa la conexión e inténtalo de nuevo.");
        const parsed = await window.shp(await file.arrayBuffer());
        (Array.isArray(parsed) ? parsed : [parsed]).forEach((data) => queue.push({ name: data.fileName || file.name.replace(/\.zip$/i, ""), data }));
      } else if (ext === ".shp") {
        if (typeof window.shp !== "function") throw new Error("No se cargó el lector SHP. Revisa la conexión e inténtalo de nuevo.");
        const stem = file.name.replace(/\.shp$/i, "");
        const parts = Object.fromEntries(files
          .filter((part) => part.name.replace(/\.[^.]+$/, "").toLowerCase() === stem.toLowerCase())
          .map((part) => [part.name.slice(part.name.lastIndexOf(".")).toLowerCase(), part]));
        if (!parts[".prj"]) throw new Error(`${file.name}: falta el archivo .prj; se necesita para transformar las coordenadas a WGS84.`);
        const source = { shp: await file.arrayBuffer(), prj: await parts[".prj"].arrayBuffer() };
        for (const extPart of [".dbf", ".cpg"]) if (parts[extPart]) source[extPart.slice(1)] = await parts[extPart].arrayBuffer();
        queue.push({ name: stem, data: await window.shp(source) });
      } else if (!sidecars.has(ext)) {
        throw new Error(`Formato no compatible: ${file.name}. Usa GeoJSON (.geojson/.json), un ZIP o archivos SHP.`);
      }
    }
    let added = 0;
    let featureCount = 0;
    for (const item of queue) {
      const data = item.data;
      if (!["FeatureCollection", "Feature", "GeometryCollection", "Polygon", "MultiPolygon", "LineString", "MultiLineString", "Point", "MultiPoint"].includes(data?.type)) {
        throw new Error(`${item.name}: el archivo no contiene una capa geográfica válida.`);
      }
      const id = String(++importedLayerCounter);
      const layer = L.geoJSON(data, {
        style: { color: "#e34a33", weight: 2, fillColor: "#fdbb84", fillOpacity: 0.35 },
        pointToLayer: (feature, latlng) => L.circleMarker(latlng, { radius: 6, color: "#9e2f20", fillColor: "#fdbb84", fillOpacity: 0.85 }),
        onEachFeature: (feature, featureLayer) => featureLayer.on("click", (clickEvent) => {
          L.DomEvent.stopPropagation(clickEvent.originalEvent);
          showFeatureAttributes(feature, item.name, clickEvent.latlng);
        }),
      });
      if (!layer.getLayers().length) throw new Error(`${item.name}: no contiene elementos geográficos.`);
      const miniLayer = L.geoJSON(data, {
        style: { color: "#e34a33", weight: 2, fillColor: "#fdbb84", fillOpacity: 0.55 },
        pointToLayer: (feature, latlng) => L.circleMarker(latlng, { radius: 5, color: "#9e2f20", fillColor: "#fdbb84", fillOpacity: 0.9 }),
      });
      layer.addTo(map);
      miniLayers.addLayer(miniLayer);
      importedLayers.set(id, { name: item.name, layer, miniLayer, data, color: "#e34a33", mode: "fill", opacity: 0.35 });
      featureCount += layer.getLayers().length;
      added++;
    }
    renderImportedLayers();
    const lastLayer = [...importedLayers.values()].at(-1)?.layer;
    const bounds = lastLayer?.getBounds();
    if (bounds?.isValid()) map.fitBounds(bounds, { padding: [24, 24], maxZoom: 16 });
    status.textContent = added ? `Se añadieron ${added} capa(s), con ${featureCount.toLocaleString("es-CO")} elementos. Haz clic en una entidad del mapa para ver sus atributos o abre «Atributos» para consultar la tabla. Las coordenadas SHP se muestran en WGS84.` : "No se encontraron archivos de capa en la selección.";
    renderProjectLegend();
  } catch (error) {
    status.textContent = error instanceof SyntaxError ? "No se pudo leer el GeoJSON. Verifica que esté en formato UTF-8." : error.message;
  } finally {
    event.target.value = "";
  }
});
new L.Control.MiniMap(
  miniLayers,
  {
    toggleDisplay: true,
    zoomLevelOffset: -4,
    zoomAnimation: true,
    aimingRectOptions: { color: "#1d4e89", weight: 1.5, opacity: 0.95, fill: false },
    shadowRectOptions: {
      color: "#1d4e89",
      weight: 1,
      opacity: 0.2,
      fillColor: "#1d4e89",
      fillOpacity: 0.14,
    },
    position: "bottomright",
    width: 180,
    height: 135,
  },
).addTo(map);
map.on(
  "mousemove",
  (e) =>
    ($("#coords").textContent = `Lat ${e.latlng.lat.toFixed(5)} · Lon ${e.latlng.lng.toFixed(5)}`),
);

/* ---------- Capas ---------- */
const at = (ll) => {
  const p = turf.point([ll.lng, ll.lat]);
  const feature = potFeatures.find((f) => turf.booleanPointInPolygon(p, f));
  const z = feature?.properties?._potKey ?? null;
  const cv = (y) => {
    const k = Object.keys(DATA[y]).find(
      (k) => DATA[y][k] && turf.booleanPointInPolygon(p, DATA[y][k]),
    );
    return k ? CL[k][0] : "—";
  };
  return { z, feature, c15: cv(2015), c24: cv(2024) };
};
let selectedPotBounds = null;
let potZoomButton = null;
const G = {
  ver: L.geoJSON(Vp, { style: { color: "#ffd400", weight: 4.2, opacity: 1, fill: false }, interactive: false }),
  cor: L.geoJSON(COR, {
    style: { color: "#c084fc", weight: 3.6, opacity: 1, dashArray: "8 5", fill: false },
    interactive: false,
  }),
  cons: L.geoJSON(null, {
    renderer: L.canvas({ padding: 0.5 }),
    style: { color: "#7f1d1d", weight: 0.35, fillColor: "#ef573f", fillOpacity: 0.58 },
    onEachFeature: (f, layer) => {
      const p = f.properties || {};
      const safe = (value) =>
        String(value ?? "Sin dato").replace(/[&<>"]/g, (c) =>
          c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : "&quot;",
        );
      const area = Number(p.area_const);
      layer.bindPopup(
        `<b>Construcción</b><br>CBML: ${safe(p.cbml)}<br>Tipo: ${safe(p.tipo_const)}<br>Área: ${Number.isFinite(area) ? fmt(area, 1) + " m²" : "Sin dato"}<br>Pisos: ${safe(p.numero_pis)}`,
      );
    },
  }),
  pot: L.geoJSON(
    null,
    {
      pane: "potp",
      onEachFeature: (f, layer) => {
        const p = f.properties || {};
        const detail = `<b>${safeText(p.areagralus)}</b><br>${safeText(p.subcategor)}<br>Código de uso: ${safeText(p.cod_cat_us)} · subcategoría: ${safeText(p.cod_subcat)}<br>Fuente: POT Medellín 2014`;
        const content = document.createElement("div");
        const description = document.createElement("div");
        description.innerHTML = detail;
        const zoomButton = document.createElement("button");
        zoomButton.type = "button";
        zoomButton.className = "btn pri pot-zoom-button";
        zoomButton.textContent = "Acercar a este polígono";
        zoomButton.addEventListener("click", () => {
          const bounds = layer.getBounds();
          if (bounds.isValid()) map.fitBounds(bounds.pad(0.12), { maxZoom: 17, padding: [24, 24] });
          map.closePopup();
        });
        content.append(description, zoomButton);
        layer.bindPopup(content, { maxWidth: 320 });
        layer.on("click", () => {
          selectedPotBounds = layer.getBounds();
          if (potZoomButton) {
            potZoomButton.disabled = false;
            potZoomButton.title = "Acercar al polígono POT seleccionado";
            potZoomButton.setAttribute("aria-label", "Acercar al polígono POT seleccionado");
          }
        });
      },
      style: (f) => ({
        color: POT[f.properties?._potKey]?.c || "#475569",
        fillColor: POT[f.properties?._potKey]?.c || "#475569",
        fillOpacity: 0.2,
        weight: 1.1,
      }),
    },
  ),
};
const potZoomControl = L.control({ position: "topleft" });
potZoomControl.onAdd = () => {
  const button = L.DomUtil.create("button", "leaflet-bar pot-zoom-control");
  button.type = "button";
  button.textContent = "⌖";
  button.title = "Primero selecciona un polígono POT";
  button.setAttribute("aria-label", "Primero selecciona un polígono POT");
  button.disabled = true;
  potZoomButton = button;
  L.DomEvent.disableClickPropagation(button);
  L.DomEvent.on(button, "click", (event) => {
    L.DomEvent.preventDefault(event);
    if (selectedPotBounds?.isValid()) {
      map.fitBounds(selectedPotBounds.pad(0.12), { maxZoom: 17, padding: [24, 24] });
      map.closePopup();
    }
  });
  return button;
};
potZoomControl.addTo(map);
const projectLegend = L.control({ position: "topleft" });
projectLegend.onAdd = () => {
  const container = L.DomUtil.create("section", "project-legend leaflet-control");
  container.setAttribute("aria-label", "Leyenda del mapa");
  container.innerHTML = '<b class="project-legend-title">Leyenda del mapa</b><div class="project-legend-items"></div>';
  L.DomEvent.disableClickPropagation(container);
  L.DomEvent.disableScrollPropagation(container);
  return container;
};
projectLegend.addTo(map);
const layerOpacity = (key, fallback = 1) => {
  const value = document.querySelector(`[data-opacity-k="${key}"]`)?.value;
  return value == null ? fallback : Number(value) / 100;
};
const renderProjectLegend = () => {
  const items = [];
  const addItem = (label, swatch, color, opacity) => {
    const vars = [color ? `--legend-color:${color}` : "", opacity != null ? `--legend-opacity:${opacity}` : ""].filter(Boolean).join(";");
    items.push(`<div class="project-legend-item"><i class="project-legend-swatch ${swatch}"${vars ? ` style="${vars}"` : ""}></i><span>${safeText(label)}</span></div>`);
  };
  const visible = (key) => key === "pot" && potCategoryLayerKeys.length
    ? potCategoryLayerKeys.some((layerKey) => map.hasLayer(G[layerKey]) && G[layerKey].getLayers().length > 0)
    : map.hasLayer(G[key]) && G[key].getLayers().length > 0;
  const layerColor = (key, fallback) => document.querySelector(`[data-color-k="${key}"]`)?.value || fallback;
  const layerMode = (key, fallback = "line") => document.querySelector(`[data-mode-k="${key}"]`)?.value || fallback;
  if (visible("pot")) {
    const activePotKeys = potCategoryLayerKeys.length ? potCategoryLayerKeys.filter((key) => map.hasLayer(G[key])) : [];
    if (activePotKeys.length) activePotKeys.forEach((key) => {
      const zone = POT[key.slice(4)];
      if (zone) addItem(zone.s, "is-pot", document.querySelector(`[data-color-k="${key}"]`)?.value || zone.c, layerOpacity(key, 0.2));
    });
    else if (!potCategoryLayerKeys.length) Object.values(POT).forEach((zone) => addItem(zone.s, "is-pot", zone.c));
  }
  potParcelLayerKeys.forEach((key) => {
    if (!map.hasLayer(G[key])) return;
    const info = potParcelLayerInfo.get(key);
    if (info) addItem(info.label, "is-construccion", info.color, layerOpacity(key, 0.72));
  });
  if (visible("ver")) addItem("Límite veredal Piedras Blancas", layerMode("ver") === "fill" ? "is-filled-boundary" : "is-vereda", layerColor("ver", "#e2a400"), layerOpacity("ver"));
  if (visible("cor")) addItem("Corregimiento Santa Elena", layerMode("cor") === "fill" ? "is-filled-boundary" : "is-corregimiento", layerColor("cor", "#6b3fa0"), layerOpacity("cor"));
  if (visible("cons")) addItem("Construcciones registradas", layerMode("cons", "fill") === "fill" ? "is-construccion" : "is-line-layer", layerColor("cons", "#ef573f"), layerOpacity("cons", 0.58));
  if (selectedAttributeIndices?.size) addItem(`Selección por atributos · ${selectedAttributeIndices.size.toLocaleString("es-CO")}`, "is-selection");
  importedLayers.forEach((entry) => { if (map.hasLayer(entry.layer) && entry.layer.getLayers().length) addItem(entry.name, entry.mode === "line" ? "is-line-layer" : "is-imported", entry.color, entry.opacity); });
  const content = projectLegend.getContainer()?.querySelector(".project-legend-items");
  const control = projectLegend.getContainer();
  if (control) control.style.display = items.length ? "" : "none";
  if (content) content.innerHTML = items.join("");
  const potLegend = $("#lgP");
  if (potLegend) potLegend.hidden = !visible("pot");
  const mapKey = $(".map-key");
  if (mapKey) {
    let hasMapKeyEntries = false;
    mapKey.querySelectorAll("[data-layer-legend]").forEach((entry) => {
      const active = visible(entry.dataset.layerLegend);
      entry.hidden = !active;
      hasMapKeyEntries ||= active;
    });
    mapKey.hidden = !hasMapKeyEntries;
  }
};
const attributeTableDialog = $("#attributeTableDialog");
let activeAttributeLayerId = null;
let activeAttributeFeatures = [];
let activeAttributeRows = [];
let activeAttributeFields = [];
let activeAttributeLayerName = "";
let activeAttributeFilter = null;
let attributeTablePage = 0;
let selectedAttributeIndices = new Set();
let attributeSelectionLayer = null;
let attributeSelectionHalo = null;
let localShapesLoaded = false;
const ATTRIBUTE_PAGE_SIZE = 50;
const attributeValue = (value) => value == null ? "" : typeof value === "object" ? JSON.stringify(value) : String(value);
const normalizedAttributeValue = (value) => attributeValue(value).trim().toLocaleLowerCase("es");
const applyLayerStyle = (layer, color, mode = "fill", opacity = 0.35) => {
  const alpha = Math.max(0, Math.min(1, Number(opacity)));
  if (typeof layer?.setStyle === "function") layer.setStyle({
    color,
    fillColor: color,
    fill: mode === "fill",
    opacity: mode === "fill" ? 1 : alpha,
    fillOpacity: mode === "fill" ? alpha : 0,
  });
};
function updateAttributeSelection() {
  if (attributeSelectionLayer) map.removeLayer(attributeSelectionLayer);
  if (attributeSelectionHalo) map.removeLayer(attributeSelectionHalo);
  attributeSelectionLayer = null;
  attributeSelectionHalo = null;
  const selectedFeatures = [...selectedAttributeIndices]
    .map((index) => activeAttributeFeatures[index])
    .filter((feature) => feature?.geometry);
  $("#attributeSelectionCount").textContent = `${selectedAttributeIndices.size.toLocaleString("es-CO")} seleccionados`;
  $("#clearAttributeSelection").disabled = selectedAttributeIndices.size === 0;
  $("#zoomAttributeSelection").disabled = selectedFeatures.length === 0;
  $("#attributeQueryStatus").textContent = selectedAttributeIndices.size
    ? `Clic izquierdo en una entidad resaltada para ver sus atributos.`
    : "";
  if (!selectedFeatures.length) {
    renderProjectLegend();
    return;
  }
  const selectionData = { type: "FeatureCollection", features: selectedFeatures };
  attributeSelectionHalo = L.geoJSON(selectionData, {
    renderer: L.canvas({ padding: 0.5 }),
    style: { color: "#ffffff", weight: 8, fillColor: "#ffffff", fillOpacity: 0.12 },
    pointToLayer: (feature, latlng) => L.circleMarker(latlng, { radius: 11, color: "#ffffff", weight: 5, fillColor: "#ffffff", fillOpacity: 0.65 }),
  }).addTo(map);
  attributeSelectionLayer = L.geoJSON(selectionData, {
    renderer: L.canvas({ padding: 0.5 }),
    style: { color: "#e6007e", weight: 4, fillColor: "#ff4fa3", fillOpacity: 0.42 },
    pointToLayer: (feature, latlng) => L.circleMarker(latlng, { radius: 8, color: "#ffffff", weight: 2, fillColor: "#e6007e", fillOpacity: 1 }),
    onEachFeature: (feature, layer) => layer.on("click", (event) => {
      L.DomEvent.stopPropagation(event.originalEvent);
      showFeatureAttributes(feature, activeAttributeLayerName, event.latlng);
    }),
  }).addTo(map);
  attributeSelectionLayer.eachLayer((layer) => layer.bringToFront?.());
  attributeSelectionHalo.eachLayer((layer) => layer.bringToFront?.());
  attributeSelectionLayer.eachLayer((layer) => layer.bringToFront?.());
  renderProjectLegend();
}
function featureContainsLatLng(feature, latlng) {
  const geometry = feature?.geometry;
  if (!geometry) return false;
  const point = turf.point([latlng.lng, latlng.lat]);
  const pixel = map.latLngToContainerPoint(latlng);
  const tolerancePoint = map.containerPointToLatLng(pixel.add([12, 0]));
  const toleranceMeters = map.distance(latlng, tolerancePoint);
  try {
    if (geometry.type === "GeometryCollection") {
      return geometry.geometries.some((part) => featureContainsLatLng({ ...feature, geometry: part }, latlng));
    }
      if ((geometry.type === "Polygon" || geometry.type === "MultiPolygon") && turf.booleanPointInPolygon(point, feature)) return true;
      if (geometry.type === "Point") {
        const [lng, lat] = geometry.coordinates;
        return map.distance(latlng, L.latLng(lat, lng)) <= toleranceMeters;
      }
      if (geometry.type === "MultiPoint") return geometry.coordinates.some(([lng, lat]) => map.distance(latlng, L.latLng(lat, lng)) <= toleranceMeters);
      const lines = geometry.type === "LineString" ? [geometry.coordinates] : geometry.type === "MultiLineString" ? geometry.coordinates : [];
      return lines.some((coordinates) => turf.pointToLineDistance(point, turf.lineString(coordinates), { units: "meters" }) <= toleranceMeters);
  } catch (error) {
    console.warn("No se pudo comprobar la geometría de la entidad:", error);
    return false;
  }
}
function selectedAttributeFeatureAt(latlng) {
  for (const index of selectedAttributeIndices) {
    const feature = activeAttributeFeatures[index];
    if (featureContainsLatLng(feature, latlng)) return feature;
  }
  return null;
}
function importedFeatureAt(latlng) {
  const layers = [...importedLayers.values()].reverse();
  for (const entry of layers) {
    if (!map.hasLayer(entry.layer)) continue;
    const features = entry.data?.type === "FeatureCollection" ? entry.data.features : entry.data?.type === "Feature" ? [entry.data] : [];
    for (const feature of [...features].reverse()) {
      if (featureContainsLatLng(feature, latlng)) return { feature, name: entry.name };
    }
  }
  return null;
}
function thematicFeatureAt(latlng) {
  const labels = { ver: "Límite veredal Piedras Blancas · DATA", cor: "Corregimiento Santa Elena · DATA", barrios: "Barrios y veredas · SHP DATA", comunas: "Comunas y corregimientos · SHP DATA", cons: "Construcciones registradas · DATA" };
  for (const key of ["cons", "ver", "cor"]) {
    const layer = G[key];
    if (!layer || !map.hasLayer(layer)) continue;
    const features = layer.toGeoJSON()?.features || [];
    for (const feature of [...features].reverse()) {
      if (featureContainsLatLng(feature, latlng)) return { feature, name: labels[key] };
    }
  }
  return null;
}
function showFeatureAttributes(feature, layerName, latlng) {
  const properties = feature?.properties || {};
  const entries = Object.entries(properties);
  const rows = entries.length
    ? entries.map(([field, value]) => {
        const formatted = attributeValue(value);
        return row(safeText(field), safeText(formatted === "" ? "Sin dato" : formatted));
      }).join("")
    : row("Atributos", "La entidad seleccionada no tiene campos asociados.");
  const title = layerName || "Entidad seleccionada";
  const table = `<table class="ft">${rows}</table>`;
  $("#ficha").innerHTML = `<h3>Selección · ${safeText(title)}</h3><p class="nt">Atributos de la entidad seleccionada en el mapa.</p>${table}`;
  $$("nav button")[2].textContent = "Atributos";
  tab(2);
  L.popup({ maxWidth: 380, maxHeight: 300 })
    .setLatLng(latlng)
    .setContent(`<div class="attribute-feature-popup"><b>${safeText(title)}</b>${table}</div>`)
    .openOn(map);
}
function renderAttributeTable() {
  const query = $("#attributeTableSearch").value.trim().toLocaleLowerCase("es");
  const matchingRows = activeAttributeRows.map((properties, index) => ({ properties, index })).filter(({ properties }) =>
    (!query || activeAttributeFields.some((field) => attributeValue(properties[field]).toLocaleLowerCase("es").includes(query))) &&
    (!activeAttributeFilter || normalizedAttributeValue(properties[activeAttributeFilter.field]) === activeAttributeFilter.value),
  );
  const pageCount = Math.max(1, Math.ceil(matchingRows.length / ATTRIBUTE_PAGE_SIZE));
  attributeTablePage = Math.min(attributeTablePage, pageCount - 1);
  const start = attributeTablePage * ATTRIBUTE_PAGE_SIZE;
  const pageRows = matchingRows.slice(start, start + ATTRIBUTE_PAGE_SIZE);
  const table = $("#attributeTable");
  const head = table.querySelector("thead");
  const body = table.querySelector("tbody");
  head.replaceChildren();
  body.replaceChildren();
  const headerRow = document.createElement("tr");
  ["Sel.", "#", ...activeAttributeFields].forEach((field) => {
    const cell = document.createElement("th");
    cell.scope = "col";
    cell.textContent = field;
    headerRow.append(cell);
  });
  head.append(headerRow);
  pageRows.forEach(({ properties, index: featureIndex }, index) => {
    const row = document.createElement("tr");
    if (selectedAttributeIndices.has(featureIndex)) row.classList.add("attribute-row-selected");
    const selectCell = document.createElement("td");
    const select = document.createElement("input");
    select.type = "checkbox";
    select.checked = selectedAttributeIndices.has(featureIndex);
    select.setAttribute("aria-label", `Seleccionar registro ${start + index + 1}`);
    select.addEventListener("change", () => {
      if (select.checked) selectedAttributeIndices.add(featureIndex);
      else selectedAttributeIndices.delete(featureIndex);
      row.classList.toggle("attribute-row-selected", select.checked);
      updateAttributeSelection();
    });
    selectCell.append(select);
    row.append(selectCell);
    const number = document.createElement("td");
    number.textContent = String(start + index + 1);
    row.append(number);
    activeAttributeFields.forEach((field) => {
      const cell = document.createElement("td");
      cell.textContent = attributeValue(properties[field]);
      row.append(cell);
    });
    body.append(row);
  });
  if (!pageRows.length) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.colSpan = activeAttributeFields.length + 2;
    cell.className = "attribute-table-empty";
    cell.textContent = activeAttributeRows.length ? "No hay registros que coincidan con la búsqueda." : "Esta capa no contiene atributos.";
    row.append(cell);
    body.append(row);
  }
  $("#attributeTableCount").textContent = `${matchingRows.length.toLocaleString("es-CO")} de ${activeAttributeRows.length.toLocaleString("es-CO")} registros`;
  $("#attributeTablePage").textContent = `Página ${attributeTablePage + 1} de ${pageCount}`;
  $("#attributeTablePrev").disabled = attributeTablePage === 0;
  $("#attributeTableNext").disabled = attributeTablePage >= pageCount - 1;
}
function openAttributeTable(id, entry) {
  const features = entry.data?.type === "FeatureCollection" ? entry.data.features : entry.data?.type === "Feature" ? [entry.data] : [];
  if (attributeSelectionLayer) map.removeLayer(attributeSelectionLayer);
  if (attributeSelectionHalo) map.removeLayer(attributeSelectionHalo);
  attributeSelectionLayer = null;
  attributeSelectionHalo = null;
  selectedAttributeIndices.clear();
  activeAttributeLayerId = id;
  activeAttributeLayerName = entry.name;
  activeAttributeFeatures = features;
  activeAttributeRows = features.map((feature) => feature.properties || {});
  activeAttributeFields = [...new Set(activeAttributeRows.flatMap((properties) => Object.keys(properties)))];
  activeAttributeFilter = null;
  attributeTablePage = 0;
  $("#attributeTableHeading").textContent = `Atributos · ${entry.name}`;
  $("#attributeTableSummary").textContent = `${activeAttributeRows.length.toLocaleString("es-CO")} registros · ${activeAttributeFields.length} campos`;
  $("#attributeTableSearch").value = "";
  const fieldSelect = $("#attributeFieldSelect");
  fieldSelect.replaceChildren();
  activeAttributeFields.forEach((field) => {
    const option = document.createElement("option");
    option.value = field;
    option.textContent = field;
    fieldSelect.append(option);
  });
  fieldSelect.disabled = activeAttributeFields.length === 0;
  $("#attributeValueInput").value = "";
  $("#attributeValueInput").disabled = activeAttributeFields.length === 0;
  $("#selectByAttribute").disabled = activeAttributeFields.length === 0;
  $("#attributeQueryStatus").textContent = "";
  updateAttributeValueSuggestions();
  updateAttributeSelection();
  renderAttributeTable();
  if (!attributeTableDialog.open) attributeTableDialog.showModal();
}
function updateAttributeValueSuggestions() {
  const field = $("#attributeFieldSelect").value;
  const input = $("#attributeValueInput").value.trim().toLocaleLowerCase("es");
  const values = [...new Set(activeAttributeRows.map((properties) => attributeValue(properties[field])).filter((value) => value !== ""))];
  const suggestions = input ? values.filter((value) => value.toLocaleLowerCase("es").includes(input)).slice(0, 100) : values.slice(0, 100);
  const list = $("#attributeValueSuggestions");
  list.replaceChildren();
  suggestions.forEach((value) => {
    const option = document.createElement("option");
    option.value = value;
    list.append(option);
  });
  $("#attributeValueCount").textContent = `${values.length.toLocaleString("es-CO")} valores${values.length > suggestions.length ? " · escribe para filtrar sugerencias" : ""}`;
}
$("#attributeFieldSelect").addEventListener("change", () => {
  $("#attributeValueInput").value = "";
  $("#attributeQueryStatus").textContent = "";
  updateAttributeValueSuggestions();
});
$("#attributeValueInput").addEventListener("input", updateAttributeValueSuggestions);
$("#selectByAttribute").onclick = () => {
  const field = $("#attributeFieldSelect").value;
  const rawValue = $("#attributeValueInput").value.trim();
  if (!field || !rawValue) {
    $("#attributeQueryStatus").textContent = "Elige un campo y escribe o selecciona uno de sus valores.";
    return;
  }
  const value = normalizedAttributeValue(rawValue);
  activeAttributeFilter = { field, value };
  selectedAttributeIndices.clear();
  activeAttributeRows.forEach((properties, index) => {
    if (normalizedAttributeValue(properties[field]) === value) selectedAttributeIndices.add(index);
  });
  attributeTablePage = 0;
  updateAttributeSelection();
  renderAttributeTable();
  $("#attributeQueryStatus").textContent = `${selectedAttributeIndices.size.toLocaleString("es-CO")} registro(s) donde ${field} = ${rawValue}. Haz clic izquierdo en uno resaltado para ver sus atributos.`;
};
$("#selectAttributeMatches").onclick = () => {
  const query = $("#attributeTableSearch").value.trim().toLocaleLowerCase("es");
  activeAttributeRows.forEach((properties, index) => {
    const matches = (!query || activeAttributeFields.some((field) => attributeValue(properties[field]).toLocaleLowerCase("es").includes(query))) &&
      (!activeAttributeFilter || normalizedAttributeValue(properties[activeAttributeFilter.field]) === activeAttributeFilter.value);
    if (matches) selectedAttributeIndices.add(index);
  });
  updateAttributeSelection();
  renderAttributeTable();
};
$("#clearAttributeSelection").onclick = () => {
  selectedAttributeIndices.clear();
  updateAttributeSelection();
  renderAttributeTable();
};
$("#zoomAttributeSelection").onclick = () => {
  const bounds = attributeSelectionLayer?.getBounds();
  if (bounds?.isValid()) map.fitBounds(bounds.pad(0.12), { maxZoom: 17, padding: [24, 24] });
};
$("#closeAttributeTable").onclick = () => attributeTableDialog.close();
const attributeTableHeader = attributeTableDialog.querySelector(".attribute-table-header");
let attributeTableDrag = null;
attributeTableHeader.addEventListener("pointerdown", (event) => {
  if (event.target.closest("button, input, a") || (event.pointerType === "mouse" && event.button !== 0)) return;
  const rect = attributeTableDialog.getBoundingClientRect();
  attributeTableDialog.style.left = rect.left + "px";
  attributeTableDialog.style.top = rect.top + "px";
  attributeTableDialog.style.transform = "none";
  attributeTableDrag = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, left: rect.left, top: rect.top };
  attributeTableHeader.setPointerCapture(event.pointerId);
  event.preventDefault();
});
attributeTableHeader.addEventListener("pointermove", (event) => {
  if (!attributeTableDrag || attributeTableDrag.pointerId !== event.pointerId) return;
  const maxLeft = Math.max(0, window.innerWidth - attributeTableDialog.offsetWidth);
  const maxTop = Math.max(0, window.innerHeight - attributeTableDialog.offsetHeight);
  attributeTableDialog.style.left = Math.min(maxLeft, Math.max(0, attributeTableDrag.left + event.clientX - attributeTableDrag.x)) + "px";
  attributeTableDialog.style.top = Math.min(maxTop, Math.max(0, attributeTableDrag.top + event.clientY - attributeTableDrag.y)) + "px";
});
const stopAttributeTableDrag = (event) => {
  if (attributeTableDrag?.pointerId !== event.pointerId) return;
  attributeTableDrag = null;
  if (attributeTableHeader.hasPointerCapture(event.pointerId)) attributeTableHeader.releasePointerCapture(event.pointerId);
};
attributeTableHeader.addEventListener("pointerup", stopAttributeTableDrag);
attributeTableHeader.addEventListener("pointercancel", stopAttributeTableDrag);
window.addEventListener("resize", () => {
  if (!attributeTableDialog.open || !attributeTableDialog.style.left) return;
  const left = Math.min(Math.max(0, window.innerWidth - attributeTableDialog.offsetWidth), parseFloat(attributeTableDialog.style.left) || 0);
  const top = Math.min(Math.max(0, window.innerHeight - attributeTableDialog.offsetHeight), parseFloat(attributeTableDialog.style.top) || 0);
  attributeTableDialog.style.left = left + "px";
  attributeTableDialog.style.top = top + "px";
});
$("#attributeTableSearch").addEventListener("input", () => { attributeTablePage = 0; renderAttributeTable(); });
$("#attributeTablePrev").onclick = () => { attributeTablePage--; renderAttributeTable(); };
$("#attributeTableNext").onclick = () => { attributeTablePage++; renderAttributeTable(); };
const zoomToLayerBounds = (layer, name = "la capa") => {
  const bounds = layer?.getBounds?.();
  if (!bounds?.isValid?.()) {
    toast(`No hay elementos visibles para acercar a ${name}.`);
    return;
  }
  map.fitBounds(bounds.pad(0.08), { padding: [24, 24], maxZoom: 18, animate: true });
};
function renderImportedLayers() {
  const container = $("#userLayersList");
  if (!container) return;
  container.replaceChildren();
  importedLayers.forEach((entry, id) => {
    const row = document.createElement("div");
    row.className = "user-layer-row";
    const label = document.createElement("label");
    label.className = "user-layer-name";
    const toggle = document.createElement("input");
    toggle.type = "checkbox";
    toggle.checked = map.hasLayer(entry.layer);
    toggle.setAttribute("aria-label", `Mostrar ${entry.name}`);
    toggle.addEventListener("change", () => {
      if (toggle.checked) entry.layer.addTo(map);
      else map.removeLayer(entry.layer);
      if (toggle.checked) miniLayers.addLayer(entry.miniLayer);
      else miniLayers.removeLayer(entry.miniLayer);
      renderProjectLegend();
    });
    const name = document.createElement("span");
    name.textContent = entry.name;
    label.append(toggle, name);
    const attributes = document.createElement("button");
    attributes.type = "button";
    attributes.className = "user-layer-remove user-layer-table";
    attributes.textContent = "Atributos";
    attributes.title = `Ver tabla de atributos de ${entry.name}`;
    attributes.addEventListener("click", () => openAttributeTable(id, entry));
    const zoomToLayer = document.createElement("button");
    zoomToLayer.type = "button";
    zoomToLayer.className = "user-layer-table user-layer-zoom";
    zoomToLayer.textContent = "Acercar";
    zoomToLayer.title = `Acercar a todos los elementos de ${entry.name}`;
    zoomToLayer.addEventListener("click", () => zoomToLayerBounds(entry.layer, entry.name));
    const color = document.createElement("input");
    color.type = "color";
    color.className = "user-layer-color";
    color.value = entry.color || "#e34a33";
    color.setAttribute("aria-label", `Cambiar el color de ${entry.name}`);
    color.title = `Cambiar el color de ${entry.name}`;
    color.addEventListener("input", () => {
      entry.color = color.value;
      applyLayerStyle(entry.layer, color.value, mode.value, entry.opacity);
      applyLayerStyle(entry.miniLayer, color.value, mode.value, entry.opacity);
      renderProjectLegend();
    });
    const mode = document.createElement("select");
    mode.className = "user-layer-mode";
    mode.title = `Estilo de polígono de ${entry.name}`;
    mode.setAttribute("aria-label", `Mostrar ${entry.name} como línea o relleno`);
    [["line", "Línea"], ["fill", "Relleno"]].forEach(([value, label]) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      mode.append(option);
    });
    mode.value = entry.mode || "fill";
    mode.addEventListener("change", () => {
      entry.mode = mode.value;
      applyLayerStyle(entry.layer, color.value, mode.value, entry.opacity);
      applyLayerStyle(entry.miniLayer, color.value, mode.value, entry.opacity);
      renderProjectLegend();
    });
    const colorField = document.createElement("label");
    colorField.className = "symbology-field";
    const colorCaption = document.createElement("span");
    colorCaption.textContent = "Color";
    colorField.append(colorCaption, color);
    const modeField = document.createElement("label");
    modeField.className = "symbology-field";
    const modeCaption = document.createElement("span");
    modeCaption.textContent = "Representación";
    modeField.append(modeCaption, mode);
    const symbology = document.createElement("details");
    symbology.className = "layer-symbology";
    const symbologyTitle = document.createElement("summary");
    symbologyTitle.textContent = "Simbología";
    symbology.append(symbologyTitle);
    const symbologyControls = document.createElement("div");
    symbologyControls.className = "layer-symbology-controls";
    const opacityWrap = document.createElement("label");
    opacityWrap.className = "user-layer-opacity-control";
    opacityWrap.title = `Opacidad de ${entry.name}`;
    const opacity = document.createElement("input");
    opacity.type = "range";
    opacity.min = "0";
    opacity.max = "100";
    opacity.value = String(Math.round((entry.opacity ?? 0.35) * 100));
    opacity.className = "user-layer-opacity";
    opacity.setAttribute("aria-label", `Opacidad de ${entry.name}`);
    const opacityValue = document.createElement("span");
    opacityValue.className = "user-layer-opacity-value";
    opacityValue.textContent = `${opacity.value}%`;
    opacity.addEventListener("input", () => {
      entry.opacity = Number(opacity.value) / 100;
      opacityValue.textContent = `${opacity.value}%`;
      applyLayerStyle(entry.layer, color.value, mode.value, entry.opacity);
      applyLayerStyle(entry.miniLayer, color.value, mode.value, entry.opacity);
      renderProjectLegend();
    });
    opacityWrap.append(document.createTextNode("Opacidad"), opacity, opacityValue);
    symbologyControls.append(colorField, modeField, opacityWrap);
    symbology.append(symbologyControls);
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "user-layer-remove";
    remove.textContent = "Quitar";
    remove.title = `Quitar la capa ${entry.name}`;
    remove.addEventListener("click", () => {
      map.removeLayer(entry.layer);
      miniLayers.removeLayer(entry.miniLayer);
      importedLayers.delete(id);
      if (activeAttributeLayerId === id) {
        selectedAttributeIndices.clear();
        updateAttributeSelection();
        attributeTableDialog.close();
      }
      renderImportedLayers();
      renderProjectLegend();
      $("#userLayerStatus").textContent = importedLayers.size ? `${importedLayers.size} capa(s) añadida(s).` : "Se quitaron todas las capas añadidas.";
    });
    const tools = document.createElement("div");
    tools.className = "user-layer-tools";
    tools.append(zoomToLayer, attributes, symbology, remove);
    row.append(label, tools);
    container.append(row);
  });
}
const thematicLayerOptions = new Map();
const chk = (el, arr) => {
  $(el).innerHTML = arr
    .map(([k, t, on, options = {}]) => {
      thematicLayerOptions.set(k, options);
      const modeControl = options.mode ? `<label class="symbology-field"><span>Representación</span><select class="user-layer-mode" data-mode-k="${k}" aria-label="Mostrar ${t} como línea o relleno" title="Estilo de ${t}"><option value="line" ${options.mode === "line" ? "selected" : ""}>Línea</option><option value="fill" ${options.mode === "fill" ? "selected" : ""}>Relleno</option></select></label>` : "";
      const opacityControl = options.opacity != null ? `<label class="user-layer-opacity-control" title="Opacidad de ${t}"><span>Opacidad</span><input class="user-layer-opacity" type="range" min="0" max="100" value="${Math.round(options.opacity * 100)}" data-opacity-k="${k}" aria-label="Opacidad de ${t}"><span class="user-layer-opacity-value" data-opacity-output="${k}">${Math.round(options.opacity * 100)}%</span></label>` : "";
      const colorControl = options.color ? `<label class="symbology-field"><span>Color</span><input class="user-layer-color" type="color" data-color-k="${k}" value="${options.color}" aria-label="Cambiar color de ${t}" title="Cambiar color de ${t}"></label>` : "";
      const symbology = options.color || options.mode ? `<details class="layer-symbology"><summary>Simbología</summary><div class="layer-symbology-controls">${colorControl}${modeControl}${opacityControl}</div></details>` : "";
      return `<div class="thematic-layer-row"><label class="thematic-layer-name"><input type="checkbox" data-k="${k}" ${on ? "checked" : ""}> <span>${t}</span></label><div class="thematic-layer-tools">${options.table ? `<button class="user-layer-remove user-layer-table" type="button" data-attribute-k="${k}" title="Abrir tabla de atributos" ${localShapesLoaded ? "" : "disabled"}>Atributos</button>` : ""}</div>${symbology}</div>`;
    })
    .join("");
  $$(el + ' input[type="checkbox"]').forEach((i) => {
    const f = () => {
      const key = i.dataset.k;
      if (i.checked) G[key].addTo(map);
      else map.removeLayer(G[key]);
      renderProjectLegend();
      const miniLayer = miniReferenceLayers[key];
      if (miniLayer) {
        if (i.checked) miniLayers.addLayer(miniLayer);
        else miniLayers.removeLayer(miniLayer);
      }
    };
    i.onchange = f;
    f();
  });
  $$(el + " [data-attribute-k]").forEach((attributeButton) => {
    const zoomButton = document.createElement("button");
    zoomButton.type = "button";
    zoomButton.className = "user-layer-table user-layer-zoom";
    zoomButton.textContent = "Acercar";
    const layerKey = attributeButton.dataset.attributeK;
    const layerName = attributeButton.closest(".thematic-layer-row")?.querySelector(".thematic-layer-name span")?.textContent.trim() || layerKey;
    zoomButton.title = `Acercar a todos los elementos de ${layerName}`;
    zoomButton.addEventListener("click", () => zoomToLayerBounds(G[layerKey], layerName));
    attributeButton.parentElement.prepend(zoomButton);
  });
  $$(el + " [data-attribute-k]").forEach((button) => {
    button.addEventListener("click", () => {
      const key = button.dataset.attributeK;
      const label = arr.find(([layerKey]) => layerKey === key)?.[1] || key;
      openAttributeTable(`builtin:${key}`, { name: label, data: G[key].toGeoJSON() });
    });
  });
  $$(el + " [data-color-k]").forEach((input) => {
    input.addEventListener("input", () => {
      const key = input.dataset.colorK;
      const options = thematicLayerOptions.get(key) || {};
      const mode = document.querySelector(`[data-mode-k="${key}"]`)?.value || options.mode || "line";
      applyLayerStyle(G[key], input.value, mode, options.opacity ?? 0.25);
      applyLayerStyle(miniReferenceLayers[key], input.value, mode, layerOpacity(key, options.opacity ?? 0.35));
      renderProjectLegend();
    });
  });
  $$(el + " [data-mode-k]").forEach((select) => {
    select.addEventListener("change", () => {
      const key = select.dataset.modeK;
      const options = thematicLayerOptions.get(key) || {};
      const color = document.querySelector(`[data-color-k="${key}"]`)?.value || "#467a9d";
      applyLayerStyle(G[key], color, select.value, options.opacity ?? 0.25);
      applyLayerStyle(miniReferenceLayers[key], color, select.value, layerOpacity(key, options.opacity ?? 0.35));
      renderProjectLegend();
    });
  });
  $$(el + " [data-opacity-k]").forEach((input) => {
    input.addEventListener("input", () => {
      const key = input.dataset.opacityK;
      const options = thematicLayerOptions.get(key) || {};
      options.opacity = Number(input.value) / 100;
      const output = document.querySelector(`[data-opacity-output="${key}"]`);
      if (output) output.textContent = `${input.value}%`;
      const color = document.querySelector(`[data-color-k="${key}"]`)?.value || "#467a9d";
      const mode = document.querySelector(`[data-mode-k="${key}"]`)?.value || options.mode || "line";
      applyLayerStyle(G[key], color, mode, options.opacity);
      applyLayerStyle(miniReferenceLayers[key], color, mode, options.opacity);
      renderProjectLegend();
    });
  });
};
chk("#k1", [["pot", "Zonificación POT 2014 · Piedras Blancas", 0]]);
chk("#k2-limits", [
  ["ver", "Límite veredal Piedras Blancas · DATA", 0, { table: true, color: "#ffd400", mode: "line", opacity: 1, miniOpacity: 0.8 }],
  ["cor", "Corregimiento Santa Elena · DATA", 0, { table: true, color: "#c084fc", mode: "line", opacity: 0.95, miniOpacity: 0.8 }],
]);
chk("#k2-buildings", [
  ["cons", "Construcciones registradas · 5.266", 0, { table: true, color: "#ef573f", mode: "fill", opacity: 0.58, miniOpacity: 0.7 }],
]);
const loadLocalGeoJSON = async (filename) => {
  const response = await fetch(`./DATA/${filename}`);
  if (!response.ok) throw new Error(`${filename}: HTTP ${response.status}`);
  const data = await response.json();
  if (data.type !== "FeatureCollection" || !Array.isArray(data.features))
    throw new Error(`${filename}: formato GeoJSON no válido`);
  return data;
};
const loadLocalShapefile = async (filename) => {
  if (typeof window.shp !== "function") throw new Error("No se cargó el lector de shapefiles (SHPJS).");
  return window.shp(`./DATA/${filename}`);
};
const loadOptionalShapefile = async (shapeFilename, geoJsonFilename) => {
  try {
    const data = await loadLocalShapefile(shapeFilename);
    const collections = Array.isArray(data) ? data : [data];
    if (collections.some((collection) => collection?.type === "FeatureCollection" && collection.features?.length)) return data;
    throw new Error("El lector SHP no devolvió entidades.");
  } catch (error) {
    console.warn(`No se pudo leer ${shapeFilename}; se usará ${geoJsonFilename}:`, error);
    try { return await loadLocalGeoJSON(geoJsonFilename); }
    catch (fallbackError) {
      console.warn(`No se pudo cargar el respaldo GeoJSON ${geoJsonFilename}:`, fallbackError);
      return { type: "FeatureCollection", features: [] };
    }
  }
};
const loadShapefileOrGeoJSON = async (shapeFilename, geojsonFilename) => {
  try {
    const data = await loadLocalShapefile(shapeFilename);
    const collections = Array.isArray(data) ? data : [data];
    if (collections.some((collection) => collection?.type === "FeatureCollection" && collection.features?.length)) return data;
    throw new Error("El lector SHP no devolvió entidades.");
  }
  catch (error) {
    console.warn(`No se pudo reproyectar ${shapeFilename}; se usará su GeoJSON WGS84:`, error);
    return loadLocalGeoJSON(geojsonFilename);
  }
};
Promise.all([
  loadLocalGeoJSON("corregimiento_santa_elena.geojson"),
  loadLocalGeoJSON("piedras_blancas.geojson"),
  loadLocalGeoJSON("construcciones_piedras_blancas.geojson"),
  loadLocalGeoJSON("pot_piedras_blancas.geojson"),
])
  .then(([corregimiento, vereda, construcciones, pot]) => {
    G.cor.clearLayers().addData(corregimiento);
    G.ver.clearLayers().addData(vereda);
    G.cons.addData(construcciones);
    constructionFeatures = construcciones.features || [];
    renderConstructionSummary(constructionFeatures);
    if ($$(".tab")[3]?.classList.contains("on")) charts();
    potFeatures = pot.features || [];
    potFeatures.forEach((feature) => {
      const p = feature.properties || {};
      const key = String(p.cod_cat_us ?? p.areagralus ?? "sin-clasificar");
      p._potKey = key;
      if (!POT[key]) {
        const label = p.areagralus || "Uso general sin nombre";
        POT[key] = { s: label, c: POT_COLORS[Object.keys(POT).length % POT_COLORS.length] };
        ZN[key] = [];
      }
      ZN[key].push(feature);
    });
    G.pot.addData(pot);
    $("#lgP").innerHTML = Object.values(POT)
      .map((zone) => `<div><i style="background:${zone.c}"></i>${safeText(zone.s)}</div>`)
      .join("");
    renderProjectLegend();
    miniReferenceLayers = {
      cor: L.geoJSON(corregimiento, { style: { color: "#6b3fa0", weight: 1, fill: false } }),
      ver: L.geoJSON(vereda, { style: { color: "#e6a700", weight: 1.5, fill: false } }),
      cons: L.geoJSON(construcciones, {
        renderer: L.canvas(),
        style: { color: "#7f1d1d", weight: 0.25, fillColor: "#ef573f", fillOpacity: 0.7 },
      }),
      pot: L.geoJSON(G.pot.toGeoJSON(), {
        style: (feature) => ({
          color: POT[feature.properties?._potKey]?.c || "#475569",
          fillColor: POT[feature.properties?._potKey]?.c || "#475569",
          fillOpacity: 0.28,
          weight: 0.8,
        }),
      }),
    };
    map.removeLayer(G.pot);
    const categoryControls = [];
    const shapeNames = {
      "1": "POT_areas_baja_mixtura",
      "4": "POT_espacio_publico_existente",
      "5": "POT_espacio_publico_proyectado",
      "6": "POT_uso_dotacional",
    };
    Object.entries(POT).forEach(([zoneKey, zone]) => {
      const layerKey = `pot_${zoneKey}`;
      const features = ZN[zoneKey] || [];
      potCategoryLayerKeys.push(layerKey);
      G[layerKey] = L.geoJSON({ type: "FeatureCollection", features }, G.pot.options);
      miniReferenceLayers[layerKey] = L.geoJSON({ type: "FeatureCollection", features }, {
        style: (feature) => ({ color: zone.c, weight: 0.7, fillColor: zone.c, fillOpacity: 0.28 }),
      });
      categoryControls.push([layerKey, `${zone.s} · ${features.length} polígonos`, 0, { table: true, color: zone.c, mode: "fill", opacity: 0.2, miniOpacity: 0.28 }]);
    });
    localShapesLoaded = true;
    chk("#k1", categoryControls);
    const potZoneContainer = $("#k1");
    categoryControls.forEach(([layerKey, label]) => {
      const zoneKey = layerKey.slice(4);
      const name = shapeNames[zoneKey];
      const checkbox = document.querySelector(`[data-k="${layerKey}"]`);
      const row = checkbox?.closest(".thematic-layer-row");
      const card = document.createElement("section");
      card.className = "pot-shp-card";
      const heading = document.createElement("h4");
      heading.textContent = `Zona POT · ${label}`;
      const tools = row?.querySelector(".thematic-layer-tools");
      if (row) {
        const symbol = row.nextElementSibling?.matches(".layer-symbology") ? row.nextElementSibling : null;
        const rowLabel = row.querySelector(".thematic-layer-name span");
        if (rowLabel) rowLabel.textContent = "Polígonos POT";
        potZoneContainer.insertBefore(card, row);
        card.append(heading, row);
        if (symbol) card.append(symbol);
      }
      if (!tools || !name) return;
      const download = document.createElement("a");
      download.className = "user-layer-table pot-shp-download";
      download.href = `./DATA/${name}.zip`;
      download.download = `${name}.zip`;
      download.textContent = "SHP";
      download.title = `Descargar shapefile: ${label}`;
      download.setAttribute("aria-label", `Descargar shapefile ${label}`);
      tools.append(download);
    });
    $("#lgP").innerHTML = Object.entries(POT)
      .map(([key, zone]) => `<div><i style="background:${zone.c}"></i>${safeText(zone.s)} · ${ZN[key].length} polígonos</div>`)
      .join("");
    renderProjectLegend();
    $$("[data-color-k]").forEach((input) => {
      const key = input.dataset.colorK;
      const options = thematicLayerOptions.get(key) || {};
      const mode = document.querySelector(`[data-mode-k="${key}"]`)?.value || options.mode || "line";
      applyLayerStyle(G[key], input.value, mode, options.opacity ?? 0.25);
      applyLayerStyle(miniReferenceLayers[key], input.value, mode, layerOpacity(key, options.opacity ?? 0.35));
    });
    Object.entries(miniReferenceLayers).forEach(([key, layer]) => {
      if (map.hasLayer(G[key])) miniLayers.addLayer(layer);
    });
    const parcelDefinitions = [
      { code: "1", file: "areas_baja_mixtura", color: "#2563eb", name: "Áreas de baja mixtura" },
      { code: "4", file: "espacio_publico_existente", color: "#0f766e", name: "Espacio público existente" },
      { code: "5", file: "espacio_publico_proyectado", color: "#9333ea", name: "Espacio público proyectado" },
      { code: "6", file: "uso_dotacional", color: "#d97706", name: "Uso dotacional" },
    ];
    Promise.all(parcelDefinitions.map((definition) => loadLocalGeoJSON(`predios_POT_${definition.file}.geojson`)))
      .then((collections) => {
        const controls = [];
        collections.forEach((collection, index) => {
          const definition = parcelDefinitions[index];
          const key = `prediosPot${definition.code}`;
          const features = collection.features || [];
          G[key] = L.geoJSON(collection, {
            style: { color: definition.color, weight: 0.8, fillColor: definition.color, fillOpacity: 0.78 },
            onEachFeature: (feature, layer) => {
              const p = feature.properties || {};
              layer.bindPopup(`<b>${safeText(p.POT_USO)}</b><br>${safeText(p.POT_SUBCAT)}<br><b>Construcción</b><br>ID: ${safeText(p.id_constru)} · CBML: ${safeText(p.cbml)}<br>Tipo: ${safeText(p.tipo_const)} · Pisos: ${safeText(p.numero_pis)}<br>Área construida: ${fmt(Number(p.area_const) || 0, 1)} m²<br>Códigos POT: ${safeText(p.POT_CODS)} · Subcategorías asociadas: ${safeText(p.POT_SUBCD)}<br>Polígonos POT relacionados: ${safeText(p.POT_IDS)} (${safeText(p.POT_MATCHN)})`);
            },
          });
          potParcelLayerKeys.push(key);
          potParcelLayerInfo.set(key, { label: `${definition.name} · ${features.length} predios`, color: definition.color, file: `predios_POT_${definition.file}` });
          controls.push([key, `${definition.name} · ${features.length} predios`, 0, { table: true, color: definition.color, mode: "fill", opacity: 0.78 }]);
        });
        chk("#potBuildingsLayers", controls);
        const container = $("#potBuildingsLayers");
        controls.forEach(([key]) => {
          const info = potParcelLayerInfo.get(key);
          const checkbox = document.querySelector(`[data-k="${key}"]`);
          const row = checkbox?.closest(".thematic-layer-row");
          const card = document.createElement("section");
          card.className = "pot-shp-card";
          const heading = document.createElement("h4");
          heading.textContent = info?.label || "Capa de predios POT";
          const tools = row?.querySelector(".thematic-layer-tools");
          if (row) {
            const symbol = row.nextElementSibling?.matches(".layer-symbology") ? row.nextElementSibling : null;
            const label = row.querySelector(".thematic-layer-name span");
            if (label) label.textContent = "Predios asociados";
            container.insertBefore(card, row);
            card.append(heading, row);
            if (symbol) card.append(symbol);
          }
          if (!tools || !info) return;
          const download = document.createElement("a");
          download.className = "user-layer-table pot-shp-download";
          download.href = `./DATA/${info.file}.zip`;
          download.download = `${info.file}.zip`;
          download.textContent = "SHP";
          download.title = `Descargar construcciones asociadas: ${info.label}`;
          download.setAttribute("aria-label", `Descargar shapefile: ${info.label}`);
          tools.append(download);
        });
        $("#potBuildingsStatus").textContent = `${collections.reduce((total, item) => total + item.features.length, 0).toLocaleString("es-CO")} asociaciones predio–POT organizadas en cuatro capas. Los datos fuente de cada construcción y sus categorías POT se conservan.`;
        renderProjectLegend();
      })
      .catch((error) => {
        console.error("No se pudieron cargar las construcciones separadas por POT:", error);
        $("#potBuildingsStatus").textContent = "No se pudieron cargar las capas de construcciones asociadas al POT desde DATA.";
      });
    const area = construcciones.features.reduce(
      (total, feature) => total + (Number(feature.properties?.area_const) || 0),
      0,
    );
    const potAreaHa = potFeatures.reduce((total, feature) => total + turf.area(feature) / 10000, 0);
    const veredaAreaHa = vereda.features.reduce((total, feature) => total + turf.area(feature) / 10000, 0);
    $("#realDataStatus").textContent = `${construcciones.features.length.toLocaleString("es-CO")} construcciones registradas · ${fmt(area / 10000, 2)} ha construidas. POT 2014: ${potFeatures.length} polígonos en ${fmt(potAreaHa, 2)} ha de ${fmt(veredaAreaHa, 0)} ha de la vereda.`;
    $("#demo").textContent = "Límites y construcciones · DATA";
    const center = turf.centroid(vereda.features[0]).geometry.coordinates;
    PL["Piedras Blancas"] = [center[1], center[0]];
    $("#dl").innerHTML = Object.keys(PL).map((name) => `<option value="${name}">`).join("");
    map.fitBounds(G.ver.getBounds().pad(0.08));
  })
  .catch((error) => {
    $("#realDataStatus").textContent = "No se pudieron cargar los datos espaciales. Abre el geovisor con Live Server y revisa que DATA contenga los SHP y archivos .prj asociados.";
    $("#constructionAnalysisStatus").textContent = "No se pudo cargar el análisis de construcciones desde DATA/construcciones_piedras_blancas.shp.";
    console.error("Error al cargar capas de DATA:", error);
  });
$("#bm").innerHTML = Object.keys(BM)
  .map(
    (k, i) =>
      `<label><input type="radio" name="bm" value="${k}" ${k === defaultBaseName ? "checked" : ""}> ${k}</label>`,
  )
  .join("");
$$("[name=bm]").forEach(
  (r) =>
    (r.onchange = () => {
      map.removeLayer(base);
      base = BM[r.value];
      tileErrs = 0;
      if (!sw.on) base.addTo(map).bringToBack();
      if (r.value === defaultBaseName) satelliteLabels.addTo(map);
      else map.removeLayer(satelliteLabels);
    }),
);
$("#lgP").innerHTML = "<p class=\"nt\">Cargando categorías POT…</p>";

/* ---------- Coberturas y cortinilla ---------- */
let lay = [];
const sw = { on: false, o: "v", f: 0.5, l: null, r: null };
let waybackItems = [];
const waybackFallback = {
  l: { requested: null, attempts: new Map() },
  r: { requested: null, attempts: new Map() },
};
const waybackTileUrl = (item, coords) => item.itemURL
  .replace("{level}", String(coords.z))
  .replace("{row}", String(coords.y))
  .replace("{col}", String(coords.x));
const canLoadWaybackTile = (item, coords) => new Promise((resolve) => {
  const image = new Image();
  let finished = false;
  const done = (loaded) => {
    if (finished) return;
    finished = true;
    clearTimeout(timeout);
    resolve(loaded);
  };
  const timeout = setTimeout(() => done(false), 2500);
  image.onload = () => done(true);
  image.onerror = () => done(false);
  image.src = waybackTileUrl(item, coords);
});
const nearbyWaybackItems = (releaseNum) => {
  const selected = waybackItems.find((item) => item.releaseNum === Number(releaseNum));
  if (!selected) return [];
  const selectedTime = Date.parse(selected.releaseDateLabel);
  const nearby = waybackItems
    .filter((item) => item.releaseNum !== selected.releaseNum)
    .sort((a, b) => Math.abs(Date.parse(a.releaseDateLabel) - selectedTime) - Math.abs(Date.parse(b.releaseDateLabel) - selectedTime))
    .slice(0, 4);
  const yearly = [];
  for (let year = 2014; year <= new Date().getFullYear(); year += 2) {
    const target = Date.parse(String(year) + "-07-01");
    const closest = waybackItems.reduce((best, item) =>
      Math.abs(Date.parse(item.releaseDateLabel) - target) < Math.abs(Date.parse(best.releaseDateLabel) - target) ? item : best,
    waybackItems[0]);
    yearly.push(closest);
  }
  return [...new Map([...nearby, ...yearly, waybackItems[waybackItems.length - 1]]
    .filter((item) => item.releaseNum !== selected.releaseNum)
    .map((item) => [item.releaseNum, item])).values()]
    .sort((a, b) => Math.abs(Date.parse(a.releaseDateLabel) - selectedTime) - Math.abs(Date.parse(b.releaseDateLabel) - selectedTime));
};
const findWaybackFallback = async (releaseNum, coords, side, layer) => {
  const state = waybackFallback[side];
  const tileKey = String(coords.z) + "/" + coords.x + "/" + coords.y;
  let tried = state.attempts.get(tileKey);
  if (!tried) {
    tried = new Set();
    state.attempts.set(tileKey, tried);
  }
  if (tried.has(Number(releaseNum))) return;
  tried.add(Number(releaseNum));
  const original = waybackItems.find((item) => item.releaseNum === Number(releaseNum));
  if (!original || !(await canLoadWaybackTile(original, coords)) || !map.hasLayer(layer)) {
    if (!original || !map.hasLayer(layer)) return;
    const candidates = nearbyWaybackItems(state.requested ?? releaseNum)
      .filter((candidate) => !tried.has(candidate.releaseNum));
    candidates.forEach((candidate) => tried.add(candidate.releaseNum));
    const available = await Promise.all(candidates.map(async (candidate) =>
      (await canLoadWaybackTile(candidate, coords)) ? candidate : null));
    const fallback = available.find(Boolean);
    if (fallback && map.hasLayer(layer)) {
      sw[side] = fallback.releaseNum;
      state.requested = fallback.releaseNum;
      $(side === "l" ? "#yl" : "#yr").value = String(fallback.releaseNum);
      $("#waybackStatus").textContent = "La versión " + original.releaseDateLabel + " no tiene imagen disponible en esta zona y nivel de zoom. Se muestra la versión cercana " + fallback.releaseDateLabel + ".";
      paint();
      return;
    }
    $("#waybackStatus").textContent = "No hay mosaicos disponibles para " + original.releaseDateLabel + " ni para versiones cercanas en esta zona y nivel de zoom.";
  } else if (map.hasLayer(layer)) {
    layer.redraw();
  }
};
const waybackTile = (releaseNum, pane) => {
  const item = waybackItems.find((entry) => entry.releaseNum === Number(releaseNum));
  if (!item?.itemURL) return null;
  const url = item.itemURL
    .replace("{level}", "{z}")
    .replace("{row}", "{y}")
    .replace("{col}", "{x}");
  const layer = L.tileLayer(url, {
    pane,
    attribution: "Esri, World Imagery Wayback",
    maxZoom: 19,
    crossOrigin: true,
  });
  const side = pane === "izq" ? "l" : "r";
  layer.on("tileerror", (event) => {
    layer._waybackTileErrors = (layer._waybackTileErrors || 0) + 1;
    if (layer._waybackTileErrors < 2 || layer._waybackFallbackBusy || !event.coords) return;
    layer._waybackFallbackBusy = true;
    findWaybackFallback(releaseNum, event.coords, side, layer)
      .finally(() => { layer._waybackFallbackBusy = false; });
  });
  return layer;
};
function paint() {
  lay.forEach((l) => map.removeLayer(l));
  lay = [];
  if (sw.on && waybackItems.length) {
    // Oculta el mosaico base actual para que nunca se mezcle con el histórico.
    if (map.hasLayer(base)) map.removeLayer(base);
    lay = [waybackTile(sw.l, "izq"), waybackTile(sw.r, "der")].filter(Boolean);
  } else {
    if (!map.hasLayer(base)) base.addTo(map).bringToBack();
  }
  lay.forEach((l) => l.addTo(map));
  clip();
}
function clip() {
  const c = $("#cort"),
    b = $("#ban");
  c.style.display = b.style.display = sw.on ? "block" : "none";
  if (!sw.on) return;
  const s = map.getSize(),
    nw = map.containerPointToLayerPoint([0, 0]),
    se = map.containerPointToLayerPoint(s);
  let a, z;
  if (sw.o === "v") {
    const x = nw.x + s.x * sw.f;
    a = `rect(${nw.y}px,${x}px,${se.y}px,${nw.x}px)`;
    z = `rect(${nw.y}px,${se.x}px,${se.y}px,${x}px)`;
    c.style.left = sw.f * 100 + "%";
    c.style.top = "";
  } else {
    const y = nw.y + s.y * sw.f;
    a = `rect(${nw.y}px,${se.x}px,${y}px,${nw.x}px)`;
    z = `rect(${y}px,${se.x}px,${se.y}px,${nw.x}px)`;
    c.style.top = sw.f * 100 + "%";
    c.style.left = "";
  }
  map.getPane("izq").style.clip = a;
  map.getPane("der").style.clip = z;
  c.className = sw.o;
  const label = (release) =>
    waybackItems.find((item) => item.releaseNum === Number(release))?.releaseDateLabel || "—";
  b.textContent = `${label(sw.l)} (${sw.o === "v" ? "izquierda" : "arriba"}) · ${label(sw.r)} (${sw.o === "v" ? "derecha" : "abajo"})`;
  c.setAttribute("aria-orientation", sw.o === "v" ? "horizontal" : "vertical");
  c.setAttribute("aria-valuenow", String(Math.round(sw.f * 100)));
  c.setAttribute(
    "aria-valuetext",
    `${Math.round(sw.f * 100)} por ciento; ${label(sw.l)} a la izquierda o arriba y ${label(sw.r)} a la derecha o abajo`,
  );
}
map.on("move zoom resize", clip);
const refreshWaybackLink = () => {
  const bounds = map.getBounds();
  const extent = [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()]
    .map((value) => value.toFixed(5))
    .join(",");
  const center = map.getCenter();
  const view = [center.lng.toFixed(5), center.lat.toFixed(5), map.getZoom()].join(",");
  $("#waybackLink").href = `https://livingatlas.arcgis.com/wayback/?ext=${encodeURIComponent(extent)}&mapCenter=${encodeURIComponent(view)}&localChangesOnly=true`;
};
map.on("moveend zoomend", refreshWaybackLink);
refreshWaybackLink();
const loadWaybackCatalog = async () => {
  const response = await fetch("https://s3-us-west-2.amazonaws.com/config.maptiles.arcgis.com/waybackconfig.json");
  if (!response.ok) throw new Error("No se pudo consultar el catálogo histórico de Esri.");
  const catalog = await response.json();
  waybackItems = Object.entries(catalog)
    .filter(([key, item]) => /^\d+$/.test(key) && item?.itemURL && item?.itemTitle)
    .map(([key, item]) => {
      const date = item.itemTitle.match(/\d{4}-\d{2}-\d{2}/)?.[0];
      return date ? { ...item, releaseNum: Number(key), releaseDateLabel: date } : null;
    })
    .filter(Boolean)
    .sort((a, b) => a.releaseDateLabel.localeCompare(b.releaseDateLabel));
  if (waybackItems.length < 2) throw new Error("Esri no devolvió suficientes fechas históricas.");
  const options = waybackItems
    .map((item) => `<option value="${item.releaseNum}">${item.releaseDateLabel}</option>`)
    .join("");
  ["yl", "yr"].forEach((id) => {
    $("#" + id).innerHTML = options;
    $("#" + id).onchange = (e) => {
      const side = id === "yl" ? "l" : "r";
      sw[side] = Number(e.target.value);
      waybackFallback[side].requested = sw[side];
      waybackFallback[side].attempts.clear();
      paint();
    };
  });
  const mid2020 = new Date("2020-07-01").getTime();
  const release2020 = waybackItems.reduce((closest, item) =>
    Math.abs(Date.parse(item.releaseDateLabel) - mid2020) <
    Math.abs(Date.parse(closest.releaseDateLabel) - mid2020)
      ? item
      : closest,
  );
  sw.l = release2020.releaseNum;
  sw.r = waybackItems[waybackItems.length - 1].releaseNum;
  waybackFallback.l.requested = sw.l;
  waybackFallback.r.requested = sw.r;
  $("#yl").value = String(sw.l);
  $("#yr").value = String(sw.r);
  $("#sw").disabled = false;
  $("#waybackStatus").textContent = `${waybackItems.length} versiones disponibles. Inicia comparando ${release2020.releaseDateLabel} con ${waybackItems[waybackItems.length - 1].releaseDateLabel}; puedes cambiar cualquiera de las dos fechas.`;
  paint();
};
loadWaybackCatalog().catch((error) => {
  $("#waybackStatus").textContent = "No se pudieron cargar las imágenes históricas de Esri. Revisa la conexión y vuelve a intentarlo.";
  $("#sw").disabled = true;
  console.error("Error al cargar el archivo Wayback de Esri:", error);
});
$("#sw").onchange = (e) => {
  sw.on = e.target.checked;
  paint();
};
$$("[name=o]").forEach(
  (r) =>
    (r.onchange = () => {
      sw.o = r.value;
      sw.f = 0.5;
      paint();
    }),
);
let drag = false;
let dragOffset = 0;
const cort = $("#cort");
L.DomEvent.disableClickPropagation(cort);
L.DomEvent.disableScrollPropagation(cort);
const moveDivider = (e) => {
  const r = $("#map").getBoundingClientRect();
  const origin = sw.o === "v" ? r.left : r.top;
  const size = sw.o === "v" ? r.width : r.height;
  const pointer = sw.o === "v" ? e.clientX : e.clientY;
  sw.f = Math.min(
    0.98,
    Math.max(0.02, (pointer - origin - dragOffset) / size),
  );
  clip();
};
cort.onpointerdown = (e) => {
  if (!sw.on) return;
  e.preventDefault();
  e.stopPropagation();
  const r = $("#map").getBoundingClientRect();
  const origin = sw.o === "v" ? r.left : r.top;
  const size = sw.o === "v" ? r.width : r.height;
  const pointer = sw.o === "v" ? e.clientX : e.clientY;
  const divider = origin + sw.f * size;
  // Al tomar el mando circular conserva el punto de agarre; al tocar la guía, salta a ese punto.
  dragOffset = Math.abs(pointer - divider) <= 26 ? pointer - divider : 0;
  drag = true;
  cort.setPointerCapture(e.pointerId);
  if (!dragOffset) moveDivider(e);
};
cort.onpointermove = (e) => {
  if (!drag) return;
  e.preventDefault();
  e.stopPropagation();
  moveDivider(e);
};
const stopDividerDrag = (e) => {
  e.stopPropagation();
  drag = false;
};
cort.onpointerup = stopDividerDrag;
cort.onpointercancel = stopDividerDrag;
cort.onkeydown = (e) => {
  const step = e.shiftKey ? 0.1 : 0.02;
  let next = sw.f;
  if (sw.o === "v" && e.key === "ArrowLeft") next -= step;
  else if (sw.o === "v" && e.key === "ArrowRight") next += step;
  else if (sw.o === "h" && e.key === "ArrowUp") next -= step;
  else if (sw.o === "h" && e.key === "ArrowDown") next += step;
  else return;
  e.preventDefault();
  e.stopPropagation();
  sw.f = Math.min(0.98, Math.max(0.02, next));
  clip();
};
paint();

/* ---------- Ficha POT ---------- */
const row = (a, b) => `<tr><th>${a}</th><td>${b}</td></tr>`;
function ficha(ll) {
  const r = at(ll);
  if (!r.z)
    return `<p>Este punto no tiene una categoría en la capa de usos generales POT 2014 recortada a Piedras Blancas. La fuente no cubre toda la vereda.</p>`;
  const z = POT[r.z];
  const p = r.feature.properties || {};
  return `<h3 style="color:${z.c}">${safeText(p.areagralus)}</h3><table class="ft">${row("Corregimiento", "Santa Elena")}${row("Vereda", "Piedras Blancas")}${row("Uso general POT", safeText(p.areagralus))}${row("Subcategoría", safeText(p.subcategor))}${row("Código de uso", safeText(p.cod_cat_us))}${row("Código de subcategoría", safeText(p.cod_subcat))}</table><p class="nt">Fuente: capa Usos Generales del POT de Medellín (2014), recortada al límite veredal de Piedras Blancas. Las categorías describen esta capa y no sustituyen la consulta normativa vigente.</p>`;
}
let drawing = false;
map.on("click", (e) => {
  if (drawing || pickingPlace) return;
  const selectedFeature = selectedAttributeFeatureAt(e.latlng);
  if (selectedFeature) {
    showFeatureAttributes(selectedFeature, activeAttributeLayerName, e.latlng);
    return;
  }
  const importedFeature = importedFeatureAt(e.latlng);
  if (importedFeature) {
    showFeatureAttributes(importedFeature.feature, importedFeature.name, e.latlng);
    return;
  }
  const thematicFeature = thematicFeatureAt(e.latlng);
  if (thematicFeature) {
    showFeatureAttributes(thematicFeature.feature, thematicFeature.name, e.latlng);
    return;
  }
  $$("nav button")[2].textContent = "Norma POT";
  const r = at(e.latlng);
  $("#ficha").innerHTML = ficha(e.latlng);
  L.popup({ maxWidth: 300 })
    .setLatLng(e.latlng)
    .setContent(
      `<b>${r.z ? safeText(POT[r.z].s) : "Sin categoría POT en esta fuente"}</b><br>Corregimiento Santa Elena · Vereda Piedras Blancas<br><a href="#" onclick="tab(2);return false">Ver ficha completa</a>`,
    )
    .openOn(map);
});

/* ---------- Análisis de las construcciones DATA ---------- */
let floorChart, typeChart, areaChart;
let constructionFeatures = [];
const renderConstructionSummary = (features) => {
  const areas = features
    .map((feature) => Number(feature.properties?.area_const))
    .filter((area) => Number.isFinite(area) && area > 0)
    .sort((a, b) => a - b);
  const totalArea = areas.reduce((total, area) => total + area, 0);
  const averageArea = areas.length ? totalArea / areas.length : 0;
  const middle = Math.floor(areas.length / 2);
  const medianArea = areas.length
    ? areas.length % 2 ? areas[middle] : (areas[middle - 1] + areas[middle]) / 2
    : 0;
  const card = (value, label, detail) =>
    '<div class="k"><b>' + value + '</b><span>' + label + '</span><em>' + detail + '</em></div>';
  $("#kp").innerHTML = [
    card(fmt(features.length, 0), "Construcciones registradas", "Elementos en la capa DATA"),
    card(fmt(totalArea / 10000, 2) + " ha", "Área construida total", fmt(areas.length, 0) + " construcciones con área válida"),
    card(fmt(averageArea, 1) + " m²", "Área promedio", "Por construcción registrada"),
    card(fmt(medianArea, 1) + " m²", "Área mediana", "La mitad tiene esta área o menos"),
  ].join("");
  $("#constructionAnalysisStatus").textContent =
    "Resumen de " + fmt(features.length, 0) + " construcciones del archivo DATA de Piedras Blancas. Es una fotografía del catastro disponible; no representa crecimiento por años.";
};
function charts() {
  if (!constructionFeatures.length || floorChart) return;
  const textColor = document.body.dataset.theme === "dark" ? "#e6edf7" : "#1b2a41";
  const gridColor = document.body.dataset.theme === "dark" ? "#334154" : "#d9dee5";
  const chartOptions = {
    responsive: true,
    plugins: { legend: { labels: { color: textColor } } },
    scales: {
      x: { ticks: { color: textColor }, grid: { color: gridColor } },
      y: { ticks: { color: textColor }, grid: { color: gridColor } },
    },
  };
  const floors = { "1 piso": 0, "2 pisos": 0, "3 o más pisos": 0, "Sin dato o 0": 0 };
  const types = new Map();
  const areas = { "Menos de 50 m²": 0, "50–99 m²": 0, "100–199 m²": 0, "200 m² o más": 0, "Sin área": 0 };
  constructionFeatures.forEach((feature) => {
    const properties = feature.properties || {};
    const storeys = Number(properties.numero_pis);
    if (storeys === 1) floors["1 piso"]++;
    else if (storeys === 2) floors["2 pisos"]++;
    else if (storeys >= 3) floors["3 o más pisos"]++;
    else floors["Sin dato o 0"]++;
    const type = String(properties.tipo_const || "Sin código");
    types.set(type, (types.get(type) || 0) + 1);
    const area = Number(properties.area_const);
    if (!Number.isFinite(area) || area <= 0) areas["Sin área"]++;
    else if (area < 50) areas["Menos de 50 m²"]++;
    else if (area < 100) areas["50–99 m²"]++;
    else if (area < 200) areas["100–199 m²"]++;
    else areas["200 m² o más"]++;
  });
  floorChart = new Chart($("#cb"), {
    type: "bar",
    data: {
      labels: Object.keys(floors),
      datasets: [{ label: "Construcciones", data: Object.values(floors), backgroundColor: "#3979b9" }],
    },
    options: { ...chartOptions, indexAxis: "y", plugins: { legend: { display: false } } },
  });
  const typeRows = [...types.entries()].sort((a, b) => b[1] - a[1]);
  typeChart = new Chart($("#cd"), {
    type: "bar",
    data: {
      labels: typeRows.map(([code]) => "Código " + code),
      datasets: [{ label: "Construcciones", data: typeRows.map(([, count]) => count), backgroundColor: "#2d8b83" }],
    },
    options: { ...chartOptions, indexAxis: "y", plugins: { legend: { display: false } } },
  });
  areaChart = new Chart($("#ca"), {
    type: "bar",
    data: {
      labels: Object.keys(areas),
      datasets: [{ label: "Construcciones", data: Object.values(areas), backgroundColor: "#d49b35" }],
    },
    options: { ...chartOptions, plugins: { legend: { display: false } } },
  });
}

/* ---------- Análisis espacial ---------- */
const dr = L.featureGroup().addTo(map);
let tool = null,
  last = null;
const inter = (a, b) => {
  try {
    const i = turf.intersect(a, b);
    return i ? turf.area(i) / 1e4 : 0;
  } catch (e) {
    return 0;
  }
};
function repArea(g) {
  const a = turf.area(g);
  let h = `<b>Área:</b> ${fmt(a, 0)} m² · ${fmt(a / 1e4, 2)} ha<h3>Zonificación POT que impacta</h3><div class="lg">`;
  for (const k in ZN) {
    const v = ZN[k].reduce((total, feature) => total + inter(g, feature), 0);
    if (v > 0)
      h += `<div><i style="background:${POT[k].c}"></i>${POT[k].s}: ${fmt(v, 2)} ha (${fmt(((v * 1e4) / a) * 100, 0)} %)</div>`;
  }
  h += '</div><h3>Cobertura 2024 dentro de la zona</h3><div class="lg">';
  for (const k in CL) {
    const v = DATA[2024][k] ? inter(g, DATA[2024][k]) : 0;
    if (v > 0) h += `<div><i style="background:${CL[k][1]}"></i>${CL[k][0]}: ${fmt(v, 2)} ha</div>`;
  }
  return h + "</div>";
}
function start(t) {
  if (tool) tool.disable();
  tab(4);
  tool =
    t === "l"
      ? new L.Draw.Polyline(map, { shapeOptions: { color: "#ce1126" } })
      : new L.Draw.Polygon(map, { showArea: false, shapeOptions: { color: "#ce1126", weight: 2 } });
  tool.enable();
}
map.on("draw:drawstart", () => (drawing = true));
map.on("draw:drawstop", () => setTimeout(() => (drawing = false), 60));
map.on("draw:created", (e) => {
  dr.addLayer(e.layer);
  last = e.layer;
  const g = e.layer.toGeoJSON();
  if (g.geometry.type === "LineString") {
    const k = turf.length(g, { units: "kilometers" });
    $("#res").innerHTML = `<b>Distancia:</b> ${fmt(k * 1000, 0)} m (${fmt(k, 2)} km)`;
  } else $("#res").innerHTML = repArea(g);
});
$("#dl1").onclick = $("#bm1").onclick = () => start("l");
$("#dp").onclick = () => start("p");
$("#dc").onclick = () => {
  dr.clearLayers();
  last = null;
  $("#res").innerHTML = "";
};
$("#bb").onclick = () => {
  if (!last) return toast("Primero dibuja una línea o un polígono");
  const r = +$("#br").value,
    b = turf.buffer(last.toGeoJSON(), r / 1000, { units: "kilometers" });
  L.geoJSON(b, {
    style: { color: "#ce1126", dashArray: "6 4", weight: 1.5, fillOpacity: 0.1 },
    interactive: false,
  }).addTo(dr);
  $("#res").innerHTML = `<b>Buffer de ${r} m</b><br>` + repArea(b);
};

/* ---------- Búsqueda, vistas, ubicación, exportación ---------- */
const flat = (s) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
$("#q").onkeydown = (e) => {
  if (e.key !== "Enter") return;
  const v = e.target.value.trim(),
    m = v.match(/(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)/);
  let p;
  if (m) {
    let a = +m[1],
      b = +m[2];
    if (Math.abs(a) > 90) [a, b] = [b, a];
    p = [a, b];
  } else {
    const n = Object.keys(PL).find((n) => flat(n).includes(flat(v)));
    if (n && v) p = PL[n];
  }
  if (!p)
    return toast("No se encontró «" + v + "». Prueba con un lugar o con «lat, lon».");
  map.flyTo(p, 16);
  L.marker(p).addTo(map).bindPopup(v).openPopup();
};
$("#vw").onchange = (e) => {
  const v = e.target.value;
  if (v === "v") map.fitBounds(G.ver.getBounds());
  else if (v === "a") map.flyTo(PL["Parque Arví"], 14);
  else map.fitBounds(G.cor.getBounds());
};
let selectedMapPoint = map.getCenter();
let pickingPlace = false;
let placeMarker = null;
const placeCoordinates = $("#placeCoordinates");
const placeStatus = $("#placeStatus");
const streetViewPanel = $("#streetViewPanel");
const streetViewFrame = $("#streetViewFrame");
const streetViewStatus = $("#streetViewStatus");
let streetViewOpen = false;
const streetViewDragHandle = $("#streetViewDragHandle");
let streetViewDrag = null;
streetViewDragHandle.addEventListener("pointerdown", (event) => {
  if (event.target.closest("button") || (event.pointerType === "mouse" && event.button !== 0)) return;
  const rect = streetViewPanel.getBoundingClientRect();
  streetViewPanel.style.left = rect.left + "px";
  streetViewPanel.style.top = rect.top + "px";
  streetViewPanel.style.right = "auto";
  streetViewPanel.style.bottom = "auto";
  streetViewDrag = { id: event.pointerId, x: event.clientX, y: event.clientY, left: rect.left, top: rect.top };
  streetViewDragHandle.setPointerCapture(event.pointerId);
  event.preventDefault();
});
streetViewDragHandle.addEventListener("pointermove", (event) => {
  if (!streetViewDrag || streetViewDrag.id !== event.pointerId) return;
  const maxLeft = Math.max(0, window.innerWidth - streetViewPanel.offsetWidth);
  const maxTop = Math.max(0, window.innerHeight - streetViewPanel.offsetHeight);
  const left = Math.min(maxLeft, Math.max(0, streetViewDrag.left + event.clientX - streetViewDrag.x));
  const top = Math.min(maxTop, Math.max(0, streetViewDrag.top + event.clientY - streetViewDrag.y));
  streetViewPanel.style.left = left + "px";
  streetViewPanel.style.top = top + "px";
});
const stopStreetViewDrag = (event) => {
  if (streetViewDrag?.id !== event.pointerId) return;
  streetViewDrag = null;
  if (streetViewDragHandle.hasPointerCapture(event.pointerId)) streetViewDragHandle.releasePointerCapture(event.pointerId);
};
streetViewDragHandle.addEventListener("pointerup", stopStreetViewDrag);
streetViewDragHandle.addEventListener("pointercancel", stopStreetViewDrag);
window.addEventListener("resize", () => {
  if (streetViewPanel.hidden || !streetViewPanel.style.left) return;
  const left = Math.min(Math.max(0, window.innerWidth - streetViewPanel.offsetWidth), parseFloat(streetViewPanel.style.left) || 0);
  const top = Math.min(Math.max(0, window.innerHeight - streetViewPanel.offsetHeight), parseFloat(streetViewPanel.style.top) || 0);
  streetViewPanel.style.left = left + "px";
  streetViewPanel.style.top = top + "px";
});
function refreshStreetView() {
  $("#streetViewPointLabel").textContent = selectedMapPoint.lat.toFixed(5) + ", " + selectedMapPoint.lng.toFixed(5);
  if (!streetViewOpen) return;
  const params = new URLSearchParams({
    layer: "c",
    cbll: selectedMapPoint.lat + "," + selectedMapPoint.lng,
    cbp: [12, $("#streetViewHeading").value, 0, $("#streetViewPitch").value, $("#streetViewZoom").value].join(","),
    output: "svembed",
  });
  streetViewFrame.src = "https://maps.google.com/maps?" + params.toString();
  streetViewFrame.hidden = false;
  streetViewStatus.textContent = "Panorama actualizado. Este método clásico no está documentado y puede no funcionar en todos los navegadores o ubicaciones.";
}
function closeStreetView() {
  streetViewOpen = false;
  streetViewPanel.hidden = true;
  streetViewFrame.removeAttribute("src");
  $("#streetViewButton").setAttribute("aria-expanded", "false");
  $("#streetViewButton").textContent = "Street View";
}
const showPlace = (point, message, pan = false, showCoordinateMarker = false) => {
  selectedMapPoint = L.latLng(point.lat, point.lng);
  if (showCoordinateMarker) {
    if (!placeMarker) placeMarker = L.marker(selectedMapPoint, { keyboard: false, riseOnHover: true }).addTo(map);
    else placeMarker.setLatLng(selectedMapPoint).addTo(map);
  } else if (placeMarker) {
    map.removeLayer(placeMarker);
    placeMarker = null;
  }
  placeCoordinates.value = selectedMapPoint.lat.toFixed(6) + ", " + selectedMapPoint.lng.toFixed(6);
  placeStatus.textContent = message + " · " + selectedMapPoint.lat.toFixed(5) + ", " + selectedMapPoint.lng.toFixed(5);
  if (pan) map.flyTo(selectedMapPoint, Math.max(map.getZoom(), 16));
  refreshStreetView();
};
showPlace(selectedMapPoint, "Punto inicial");
$("#choosePlaceButton").onclick = () => {
  pickingPlace = true;
  $("#placeExplorer").classList.add("is-picking");
  placeStatus.textContent = "Haz clic sobre el lugar que quieres visualizar";
  map.getContainer().style.cursor = "crosshair";
};
$("#goToPlaceButton").onclick = () => {
  const values = placeCoordinates.value.split(/[;,\s]+/).filter(Boolean).map(Number);
  if (values.length !== 2 || values.some((value) => !Number.isFinite(value)) || Math.abs(values[0]) > 90 || Math.abs(values[1]) > 180) {
    placeStatus.textContent = "Escribe latitud, longitud; por ejemplo: 6.29, -75.49";
    return;
  }
  pickingPlace = false;
  $("#placeExplorer").classList.remove("is-picking");
  map.getContainer().style.cursor = "";
  showPlace({ lat: values[0], lng: values[1] }, "Ubicación indicada", true, true);
};
placeCoordinates.onkeydown = (event) => {
  if (event.key === "Enter") $("#goToPlaceButton").click();
};
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && pickingPlace) {
    pickingPlace = false;
    $("#placeExplorer").classList.remove("is-picking");
    map.getContainer().style.cursor = "";
    placeStatus.textContent = "Selección cancelada";
  } else if (event.key === "Escape" && streetViewOpen) closeStreetView();
});
map.on("click", (event) => {
  if (pickingPlace) {
    pickingPlace = false;
    $("#placeExplorer").classList.remove("is-picking");
    map.getContainer().style.cursor = "";
    showPlace(event.latlng, "Lugar seleccionado");
  } else if (streetViewOpen) {
    showPlace(event.latlng, "Ubicación del panorama");
  }
});
$("#streetViewButton").onclick = () => {
  if (streetViewOpen) return closeStreetView();
  streetViewOpen = true;
  streetViewPanel.hidden = false;
  $("#streetViewButton").setAttribute("aria-expanded", "true");
  $("#streetViewButton").textContent = "Cerrar Street View";
  showPlace(map.getCenter(), "Centro del mapa");
};
$("#closeStreetView").onclick = closeStreetView;
$("#streetViewReloadCenter").onclick = () => showPlace(map.getCenter(), "Centro del mapa");
$("#updateStreetView").onclick = refreshStreetView;
[["streetViewHeading", "streetViewHeadingValue", "°"], ["streetViewPitch", "streetViewPitchValue", "°"], ["streetViewZoom", "streetViewZoomValue", ""]].forEach(([inputId, outputId, unit]) => {
  const input = $("#" + inputId);
  const output = $("#" + outputId);
  input.addEventListener("input", () => { output.textContent = input.value + unit; });
});
$("#googleEarthButton").onclick = () => {
  const point = selectedMapPoint || map.getCenter();
  const url = "https://earth.google.com/web/@" + point.lat + "," + point.lng + ",2500a,0d,0y,0h,0t,0r";
  window.open(url, "_blank", "noopener,noreferrer");
};
$("#bpng").onclick = () =>
  html2canvas($("#map"), { useCORS: true })
    .then((c) => {
      const a = document.createElement("a");
      a.download = "geovisor-piedras-blancas.png";
      a.href = c.toDataURL();
      a.click();
    })
    .catch(() => toast("No se pudo exportar el PNG"));
const pdfLayoutDialog = $("#pdfLayoutDialog");
const pdfLayoutFrame = $("#pdfLayoutMapFrame");
const pdfMapElement = $("#map");
let pdfMapPlaceholder = null;
let pdfOriginalDocumentTitle = null;
const mountPdfLayoutMap = () => {
  if (pdfMapElement.parentElement === pdfLayoutFrame) return;
  pdfMapPlaceholder = document.createComment("geovisor-map-position");
  pdfMapElement.parentElement.insertBefore(pdfMapPlaceholder, pdfMapElement);
  pdfLayoutFrame.append(pdfMapElement);
  requestAnimationFrame(() => map.invalidateSize({ pan: false }));
};
const restorePdfLayoutMap = () => {
  if (!pdfMapPlaceholder?.parentNode) return;
  pdfMapPlaceholder.parentNode.insertBefore(pdfMapElement, pdfMapPlaceholder);
  pdfMapPlaceholder.remove();
  pdfMapPlaceholder = null;
  requestAnimationFrame(() => map.invalidateSize({ pan: false }));
};
pdfLayoutDialog.addEventListener("close", restorePdfLayoutMap);
const renderPdfLayout = () => {
  $("#pdfLayoutTitlePreview").textContent = $("#pdfLayoutTitle").value.trim() || "Mapa sin título";
  $("#pdfLayoutSubtitlePreview").textContent = $("#pdfLayoutSubtitle").value.trim();
  $("#pdfLayoutSourcePreview").textContent = $("#pdfLayoutSource").value.trim();
  const paper = $("#pdfLayoutPaper");
  [["pdfLayoutShowLegend", "pdf-layout-hide-legend"], ["pdfLayoutShowData", "pdf-layout-hide-data"], ["pdfLayoutShowScale", "pdf-layout-hide-scale"], ["pdfLayoutShowNorth", "pdf-layout-hide-north"]].forEach(([id, cls]) => paper.classList.toggle(cls, !$("#" + id).checked));
  const legend = $(".project-legend-items")?.cloneNode(true);
  $("#pdfLayoutLegendContent").replaceChildren(...(legend ? [legend] : []));
  const rows = [];
  $$(".thematic-layer-row").forEach((row) => {
    const checkbox = row.querySelector('input[type="checkbox"][data-k]');
    if (!checkbox?.checked) return;
    const label = row.querySelector(".thematic-layer-name span")?.textContent.trim() || checkbox.dataset.k;
    const color = document.querySelector(`[data-color-k="${checkbox.dataset.k}"]`)?.value || "#d7e4f2";
    const item = document.createElement("div");
    item.className = "pdf-layout-layer";
    const swatch = document.createElement("i");
    swatch.style.setProperty("--layer-color", color);
    const text = document.createElement("span");
    text.textContent = label;
    item.append(swatch, text);
    rows.push(item);
  });
  const dataStatus = $("#realDataStatus")?.textContent.trim();
  const details = document.createElement("div");
  details.className = "pdf-layout-layer";
  details.textContent = `${map.getCenter().lat.toFixed(5)}, ${map.getCenter().lng.toFixed(5)} · Zoom ${map.getZoom().toFixed(1)}${dataStatus ? ` · ${dataStatus}` : ""}`;
  $("#pdfLayoutDataContent").replaceChildren(...rows, details);
  updatePdfLayoutScale();
};
const updatePdfLayoutScale = () => {
  if (!pdfLayoutFrame.clientWidth || !map.getSize().x) return;
  const paper = $("#pdfLayoutPaper");
  const pageWidthMm = 279.4;
  const previewToPrint = pageWidthMm * 96 / 25.4 / paper.getBoundingClientRect().width;
  const groundResolution = 156543.03392 * Math.cos(map.getCenter().lat * Math.PI / 180) / (2 ** map.getZoom());
  const imageScale = Math.min(pdfLayoutFrame.clientWidth * previewToPrint / map.getSize().x, pdfLayoutFrame.clientHeight * previewToPrint / map.getSize().y);
  const metersPerLayoutPixel = groundResolution / imageScale;
  const denominator = Math.round(metersPerLayoutPixel / (0.0254 / 96) / 100) * 100;
  const desiredWidth = Math.min(90, pdfLayoutFrame.clientWidth * .13);
  const candidates = [1, 2, 5, 10, 20, 25, 50, 100, 250, 500, 1000, 2000, 5000, 10000, 25000, 50000];
  const distance = candidates.filter((meters) => meters / metersPerLayoutPixel <= desiredWidth).pop() || candidates[0];
  $("#pdfLayoutScaleBar").style.width = `${Math.max(1, distance / metersPerLayoutPixel / previewToPrint)}px`;
  $("#pdfLayoutScaleText").textContent = `0 — ${distance >= 1000 ? `${fmt(distance / 1000, 1)} km` : `${fmt(distance, 0)} m`} · 1:${denominator.toLocaleString("es-CO")}`;
};
const refreshPdfLayoutMap = async () => {
  const status = $("#pdfLayoutStatus");
  status.textContent = "Mostrando el mapa y las capas visibles…";
  mountPdfLayoutMap();
  map.invalidateSize({ pan: false });
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  renderPdfLayout();
  await new Promise((resolve) => setTimeout(resolve, 700));
  status.textContent = "Mapa listo. Arrastra los elementos para organizar la hoja.";
  return true;
};
["#pdfLayoutTitle", "#pdfLayoutSubtitle", "#pdfLayoutSource", "#pdfLayoutShowLegend", "#pdfLayoutShowData", "#pdfLayoutShowScale", "#pdfLayoutShowNorth"].forEach((selector) => {
  $(selector).addEventListener("input", renderPdfLayout);
  $(selector).addEventListener("change", renderPdfLayout);
});
$("#pdfLayoutRefresh").onclick = refreshPdfLayoutMap;
$("#pdfLayoutClose").onclick = () => pdfLayoutDialog.close();
$("#pdfLayoutPrint").onclick = async () => {
  if (pdfMapElement.parentElement !== pdfLayoutFrame) await refreshPdfLayoutMap();
  renderPdfLayout();
  const paper = $("#pdfLayoutPaper");
  const paperRect = paper.getBoundingClientRect();
  paper.style.setProperty("--pdf-print-width", `${paperRect.width}px`);
  paper.style.setProperty("--pdf-print-height", `${paperRect.height}px`);
  paper.style.setProperty("--pdf-print-scale", String(1056 / paperRect.width));
  pdfOriginalDocumentTitle = document.title;
  document.title = ($( "#pdfLayoutTitle").value.trim() || $("#pdfLayoutSubtitle").value.trim() || "Mapa").replace(/[\\/:*?"<>|]/g, "-").replace(/\s+/g, " ").trim().slice(0, 100);
  $("#pdfLayoutStatus").textContent = "Preparando la misma composición del editor para Carta…";
  document.body.classList.add("pdf-layout-print-preparing");
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  window.print();
};
window.addEventListener("afterprint", () => {
  document.body.classList.remove("pdf-layout-print-preparing");
  if (pdfOriginalDocumentTitle !== null) document.title = pdfOriginalDocumentTitle;
  pdfOriginalDocumentTitle = null;
  const paper = $("#pdfLayoutPaper");
  ["--pdf-print-width", "--pdf-print-height", "--pdf-print-scale"].forEach((property) => paper.style.removeProperty(property));
});
$("#bpdf").onclick = async () => {
  renderPdfLayout();
  pdfLayoutDialog.showModal();
  await refreshPdfLayoutMap();
};
let pdfLayoutDrag = null;
pdfLayoutFrame.querySelectorAll("[data-pdf-part]").forEach((part) => {
  const handle = document.createElement("span");
  handle.className = "pdf-layout-resize";
  handle.setAttribute("aria-label", `Cambiar tamaño: ${part.dataset.pdfPart}`);
  handle.title = "Arrastra para cambiar el tamaño";
  part.append(handle);
});
pdfLayoutFrame.addEventListener("pointerdown", (event) => {
  const part = event.target.closest("[data-pdf-part]");
  if (!part || (event.pointerType === "mouse" && event.button !== 0)) return;
  const frame = pdfLayoutFrame.getBoundingClientRect();
  const resizing = event.target.closest(".pdf-layout-resize");
  let rect = part.getBoundingClientRect();
  if (resizing) {
    const frameContentLeft = frame.left + pdfLayoutFrame.clientLeft;
    const frameContentTop = frame.top + pdfLayoutFrame.clientTop;
    part.style.left = `${(rect.left - frameContentLeft) / pdfLayoutFrame.clientWidth * 100}%`;
    part.style.top = `${(rect.top - frameContentTop) / pdfLayoutFrame.clientHeight * 100}%`;
    part.style.right = "auto";
    part.style.bottom = "auto";
    rect = part.getBoundingClientRect();
  }
  pdfLayoutDrag = { part, id: event.pointerId, dx: event.clientX - rect.left, dy: event.clientY - rect.top, frame, resizing: !!resizing, width: rect.width, height: rect.height };
  if (resizing) part.classList.add("is-resizing");
  (resizing || part).setPointerCapture(event.pointerId);
  event.preventDefault();
});
pdfLayoutFrame.addEventListener("pointermove", (event) => {
  if (!pdfLayoutDrag || event.pointerId !== pdfLayoutDrag.id) return;
  const { part, dx, dy, frame, resizing, width, height } = pdfLayoutDrag;
  if (resizing) {
    const rect = part.getBoundingClientRect();
    const frameContentRight = frame.right - pdfLayoutFrame.clientLeft;
    const frameContentBottom = frame.bottom - pdfLayoutFrame.clientTop;
    const minWidth = part.dataset.pdfPart === "north" ? 26 : 72;
    part.style.maxWidth = "none";
    part.style.maxHeight = "none";
    part.style.width = `${Math.max(minWidth, Math.min(frameContentRight - rect.left, width + event.clientX - (rect.left + width)))}px`;
    part.style.height = `${Math.max(32, Math.min(frameContentBottom - rect.top, height + event.clientY - (rect.top + height)))}px`;
    return;
  }
  const x = Math.max(0, Math.min(frame.width - part.offsetWidth, event.clientX - frame.left - dx));
  const y = Math.max(0, Math.min(frame.height - part.offsetHeight, event.clientY - frame.top - dy));
  part.style.left = `${x / frame.width * 100}%`;
  part.style.top = `${y / frame.height * 100}%`;
  part.style.right = "auto";
  part.style.bottom = "auto";
});
const finishPdfLayoutDrag = (event) => {
  if (pdfLayoutDrag?.id !== event.pointerId) return;
  pdfLayoutDrag.part.classList.remove("is-resizing");
  pdfLayoutDrag = null;
};
pdfLayoutFrame.addEventListener("pointerup", finishPdfLayoutDrag);
pdfLayoutFrame.addEventListener("pointercancel", finishPdfLayoutDrag);
window.addEventListener("resize", () => { if (pdfLayoutDialog.open) updatePdfLayoutScale(); });
$("#bhelp").onclick = () => $("#ay").showModal();

/* ---------- Panel ---------- */
function tab(i) {
  $("aside").classList.remove("c");
  setTimeout(() => map.invalidateSize(), 250);
  $$("nav button").forEach((b, j) => b.classList.toggle("on", i === j));
  $$(".tab").forEach((t, j) => t.classList.toggle("on", i === j));
  if (i !== 1 && sw.on) {
    sw.on = false;
    $("#sw").checked = false;
    paint();
  }
  if (i === 3 && !floorChart) charts();
}
$$("nav button").forEach((b, i) => (b.onclick = () => tab(i)));
$("#tg").onclick = () => {
  $("aside").classList.toggle("c");
  setTimeout(() => map.invalidateSize(), 250);
};
const themeToggle = $("#themeToggle");
const setTheme = (theme) => {
  document.body.dataset.theme = theme;
  themeToggle.querySelector(".theme-label").textContent = theme === "dark" ? "Modo claro" : "Modo oscuro";
  themeToggle.setAttribute("aria-pressed", String(theme === "dark"));
  themeToggle.title = theme === "dark" ? "Cambiar a modo claro" : "Cambiar a modo oscuro";
  if (floorChart) {
    floorChart.destroy();
    typeChart.destroy();
    areaChart.destroy();
    floorChart = typeChart = areaChart = null;
    if ($$(".tab")[3]?.classList.contains("on")) charts();
  }
};
try {
  setTheme(localStorage.getItem("geovisor-theme") === "dark" ? "dark" : "light");
} catch {
  setTheme("light");
}
themeToggle.onclick = () => {
  const theme = document.body.dataset.theme === "dark" ? "light" : "dark";
  setTheme(theme);
  try { localStorage.setItem("geovisor-theme", theme); } catch { /* El tema sigue activo durante esta sesión. */ }
};
if (innerWidth < 800) $("aside").classList.add("c");
window.addEventListener("resize", () => setTimeout(() => map.invalidateSize(), 120));
const assistantDialog = $("#ay");
const assistantMessages = $("#assistantMessages");
const assistantQuestion = $("#assistantQuestion");
const normalizeAssistantQuestion = (text) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const assistantKnowledge = [
  ["concepto-shp", /\b(que es un shp|que significa shp|para que sirve un shp|para que sirve shp|que es shapefile|que es un shapefile)\b/, "Un SHP o shapefile es un formato para guardar objetos geográficos, como límites, zonas o predios, junto con sus atributos. Puedes cargarlo en un SIG como QGIS o ArcGIS, compartirlo o descargar una capa del geovisor para trabajarla por separado."],
  ["concepto-capa", /\b(que es una capa|para que sirve una capa|para que sirve capa|que significa capa|que son las capas)\b/, "Piensa en las capas como hojas transparentes de un mapa: una puede mostrar límites, otra construcciones y otra zonas POT. Puedes prenderlas o apagarlas para ver la información que te interesa sin perder el contexto del mapa."],
  ["concepto-geojson", /\b(que es geojson|para que sirve geojson|que significa geojson)\b/, "GeoJSON es un formato de archivo para guardar puntos, líneas o polígonos con sus datos. Puedes añadirlo al geovisor igual que un SHP y verlo como una capa."],
  ["fuentes", /\b(fuente|de donde salen|de donde vienen|datos reales|datos oficiales|actualizado|actualizacion|confiable)\b/, "El geovisor combina archivos locales del proyecto —como límites, construcciones y zonificación POT 2014— con mapas de fondo que se cargan desde internet. Las fechas y el alcance dependen de cada fuente; para una decisión oficial, verifica la información vigente con la entidad responsable."],
  ["empezar", /\b(que hago primero|primer paso|como comienzo|como inicio|me ensenas|necesito una guia|estoy perdido|no se que hacer|guiame)\b/, "Empecemos por algo sencillo: acerca el mapa al lugar que te interesa con el buscador de arriba. Luego, en «Capas», activa la información que quieras consultar. Si haces clic en un elemento, puedes ver sus datos; dime qué lugar o tema buscas y te acompaño."],
  ["donde", /\b(donde estoy|que lugar es|que zona estoy viendo|donde queda|que muestra el mapa)\b/, "El mapa está centrado en la vereda Piedras Blancas, en el corregimiento de Santa Elena, Medellín. Puedes explorar otras zonas con el buscador superior o acercarte con + y −. Las capas activas te muestran la información disponible para cada lugar."],
  ["general", /\b(que hace|que puedo hacer|para que sirve|que es el geovisor|que hace este visor|para que es este mapa|que hago aqui|que herramientas tiene|como empiezo|como empezar|por donde empiezo|ayudame|que puedo consultar)\b/, "Este geovisor te ayuda a explorar el mapa de Piedras Blancas, revisar las capas disponibles y consultar información POT y construcciones. También puedes comparar imágenes históricas, medir distancias o áreas y preparar mapas para descargar. Si me dices qué quieres hacer, te voy guiando paso a paso."],
  ["saludo", /\b(hola|buenos dias|buenas tardes|buenas noches|que mas|hey|buenas)\b/, "¡Hola! Cuéntame qué necesitas hacer en el geovisor y te explico cómo. Puedes preguntarme, por ejemplo, cómo buscar un lugar, activar una capa, consultar el POT o preparar un PDF."],
  ["gracias", /\b(gracias|muchas gracias|te agradezco|perfecto|listo ya)\b/, "¡Con gusto! Si quieres, seguimos con el siguiente paso. ¿Qué más necesitas consultar o hacer en el mapa?"],
  ["despedida", /\b(chao|adios|hasta luego|nos vemos)\b/, "¡Listo! Aquí estaré si necesitas otra ayuda con el geovisor."],
  ["no-capa", /\b(no veo|no puedo ver|no aparece|no me aparece|no sale|desaparecio|capa en blanco|mapa en blanco|no puedo cargar|no puedo activar|no activa|no carga|no se carga|no funciona)\b/, "Vamos a revisarlo: primero confirma que la casilla de la capa esté activada. Después revisa que haya un mapa de fondo seleccionado y que tengas conexión, porque los fondos se cargan de internet. Si es un archivo que añadiste, mira el mensaje bajo «Añadir archivos SHP o GeoJSON»; cuéntame qué dice y qué formato estás usando."],
  ["error-descarga", /\b(no puedo descargar|no descarga|no baja|fallo la descarga|error al descargar)\b/, "Uy, revisemos eso. Comprueba que la capa terminó de cargar y pulsa otra vez «SHP» en su fila. Si no pasa nada, mira si el navegador bloqueó la descarga o pregunta dónde guardar el archivo. ¿Te ocurre con una capa específica?"],
  ["error-pdf", /\b(pdf en blanco|pdf sale blanco|pdf diferente|pdf no sale|no sale el pdf|fallo el pdf|error pdf)\b/, "Vamos a revisar el PDF. Primero pulsa «Actualizar mapa» en el diseñador y espera a que el mapa termine de aparecer. Verifica que las capas que quieres estén visibles y que el diseño se vea completo en la hoja; luego guarda como PDF desde el botón del diseñador. Si aún cambia, dime qué parte se ve distinta."],
  ["shp", /\b(shp|shape|shapefile|descarg|exportar capa|archivo de la capa)\b/, "Claro. Para bajar una capa, ve a su fila en el panel Capas y pulsa «SHP». Se descarga un ZIP con los archivos necesarios. Si lo que quieres es cargar tu propio shapefile, abre «Añadir archivos SHP o GeoJSON» y elige el ZIP; también puedes seleccionar juntos sus archivos .shp, .shx, .dbf y .prj."],
  ["pdf", /\b(layout|pdf|informe|imprimir|hoja|mapa para imprimir|descargar mapa)\b/, "Para armar tu mapa, pulsa «Informe PDF» arriba. Ahí puedes cambiar el título, mostrar u ocultar la leyenda, los datos, la escala y el norte. En la hoja puedes acomodar esos elementos y cambiarles el tamaño. Cuando se vea como quieres, pulsa «Guardar como PDF» y en la ventana del navegador elige ese mismo destino."],
  ["medir", /\b(medir|medicion|distancia|longitud|cuanto mide)\b/, "Si quieres medir un recorrido, abre «Análisis» y pulsa «Medir distancia». Luego marca los puntos sobre el mapa; al terminar con doble clic verás la longitud. Si en realidad quieres medir una superficie, usa «Dibujar polígono»."],
  ["area", /\b(poligono|dibujar|area|superficie|hectarea)\b/, "Para medir una zona, entra en «Análisis» y pulsa «Dibujar polígono». Marca sus esquinas en el mapa y termina con doble clic. El geovisor calcula el área. Si solo querías marcar una zona sin calcularla, también puedes usar esta herramienta."],
  ["buffer", /\b(buffer|radio|alrededor|distancia alrededor|zona de influencia)\b/, "Puedes crear una zona alrededor de un dibujo. Primero traza una línea o un polígono desde «Análisis», escribe el radio en metros y pulsa «Aplicar al último dibujo». Por ejemplo, con 100 m crearás una franja de 100 metros alrededor."],
  ["limpiar", /\b(limpiar|borrar dibujo|quitar medicion|eliminar dibujo)\b/, "Para quitar las mediciones y dibujos que hiciste, abre «Análisis» y pulsa «Limpiar». Eso borra los dibujos del mapa, no las capas de datos."],
  ["pot", /\b(pot|norma|zonificacion|uso del suelo|uso general|categoria|subcategoria|codigo pot)\b/, "Para consultar el uso POT, activa la capa de zonificación en «Capas temáticas» y haz clic en el polígono que te interesa. También puedes abrir «Norma POT» para ver la ficha y los códigos. La capa corresponde al POT 2014 disponible en el geovisor; úsala como referencia y confirma la norma vigente con la autoridad competente."],
  ["atributos", /\b(atributo|tabla|registro|seleccionar por|datos del predio|informacion del predio)\b/, "En la fila de una capa pulsa «Atributos» para abrir su tabla. Puedes buscar dentro de los registros o elegir un campo y un valor para seleccionar entidades; después puedes acercarte a esa selección. Si me dices qué dato buscas, te indico por dónde empezar."],
  ["seleccionar", /\b(seleccionar|seleccion|elegir poligono|consultar poligono|ver informacion del mapa|hacer clic)\b/, "Haz clic directamente sobre una entidad visible del mapa para consultar su información. Para un polígono POT, el geovisor abre su ficha; desde ahí también puedes acercarte al polígono."],
  ["zoom", /\b(zoom|acerc|alejar|encuadr|extender mapa|ver toda la capa)\b/, "Para acercarte o alejarte, usa los botones + y − del mapa o la rueda del ratón. Para encuadrar todas las entidades de una capa, pulsa «Acercar» en su fila. En un polígono POT seleccionado, el botón con la mira te lleva a esa zona."],
  ["buscar", /\b(buscar|busco|encontrar|coordenada|latitud|longitud|lugar|ubicacion|llegar a|ir a)\b/, "Escribe el nombre del lugar o sus coordenadas en el buscador de arriba; por ejemplo: 6.29, -75.49. Elige la sugerencia para que el mapa vaya allí. También puedes usar «Explorar un lugar» y seleccionar el punto directamente en el mapa."],
  ["activar-capa", /\b(activar capa|prender capa|encender capa|mostrar capa|ocultar capa|quitar capa|apagar capa)\b/, "Sí, es fácil: en el panel «Capas» busca la capa y marca su casilla para mostrarla. Si la desmarcas, la ocultas. Puedes combinar varias para comparar la información."],
  ["identidad", /\b(quien eres|que eres|eres una ia|eres un robot|eres una persona)\b/, "Soy el ayudante del geovisor. No soy una persona ni un modelo generativo conectado a internet; tengo una guía de las herramientas del mapa y trato de explicártelas de forma sencilla. Si una pregunta se me escapa, dime qué estás intentando hacer y buscamos la opción más cercana."],
  ["capas", /\b(capa|geojson|agregar|anadir|importar|cargar archivo|subir archivo|mis datos)\b/, "Para añadir tus datos, abre «Añadir archivos SHP o GeoJSON» en el panel Capas y selecciona el archivo. Se aceptan GeoJSON y shapefiles en ZIP. Cuando termine la carga, activa la casilla de la capa para verla. Si no aparece, dime qué formato tienes y qué mensaje te muestra."],
  ["fondo", /\b(base|satelite|mapa de fondo|mapa base|calles|topografico|fondo cartografico)\b/, "En el panel Capas abre «Mapa de fondo» y elige el estilo que prefieras: satélite, calles o topográfico, entre los disponibles. El fondo necesita conexión a internet."],
  ["simbologia", /\b(leyenda|convencion|simbologia|color|opacidad|relleno|linea|apariencia)\b/, "La leyenda resume los símbolos de las capas que están visibles. Para cambiar cómo se ve una capa, abre «Simbología» debajo de ella; ahí puedes ajustar color, opacidad y si se dibuja como línea o como relleno, según la capa."],
  ["comparar", /\b(comparar|histor|fecha|antes|despues|cortinilla|imagen antigua)\b/, "Entra en «Comparar» para mirar imágenes satelitales de distintas fechas. Activa la comparación, escoge las fechas disponibles a cada lado y mueve la cortinilla sobre el mapa. Así puedes revisar visualmente cómo cambió el lugar."],
  ["street", /\b(street|panorama|google earth|vista de calle)\b/, "En «Explorar un lugar», elige un punto en el mapa o escribe sus coordenadas. Después pulsa «Street View» para abrir el panorama si hay cobertura en ese sitio. «Google Earth» abre la ubicación en ese servicio."],
  ["estadisticas", /\b(estadistic|grafica|construccion|predio|cuantas|cuantos|cantidad)\b/, "La pestaña «Estadísticas» muestra resúmenes y gráficas de las construcciones registradas en los datos disponibles. En «Capas temáticas» puedes activar las construcciones y las capas de predios asociados a las categorías POT."],
  ["png", /\b(png|imagen|captura|guardar imagen)\b/, "Pulsa «Exportar PNG» en la barra superior para guardar una imagen de la vista actual del mapa. Si necesitas una hoja con título, leyenda, escala y norte, usa «Informe PDF»."],
  ["norte-escala", /\b(norte|escala|kilometro|metros en el mapa)\b/, "La barra de escala del mapa te ayuda a estimar distancias. Para incluirla en una composición, abre «Informe PDF» y activa escala y flecha norte; puedes acomodarlas en la hoja antes de guardar."],
  ["privacidad", /\b(guarda mis datos|se guarda|guardar proyecto|guardar mapa|guardar cambios)\b/, "El botón «Guardar como PDF» crea un archivo para descargar; no guarda una sesión editable del proyecto. Las capas que añades se cargan para la sesión actual. Si me dices qué necesitas conservar —el mapa, una capa o la composición— te recomiendo la opción disponible."],
];
const addAssistantMessage = (text, role) => {
  const message = document.createElement("div");
  message.className = `assistant-message ${role}`;
  message.textContent = text;
  assistantMessages.append(message);
  assistantMessages.scrollTop = assistantMessages.scrollHeight;
};
let lastAssistantTopic = "";
const assistantFollowups = {
  general: "Empecemos por centrar el mapa en el lugar que te interesa. Usa el buscador de arriba; luego activa una capa en el panel Capas y haz clic en una entidad para consultar sus datos. Dime qué tema buscas y seguimos desde ahí.",
  fuentes: "Abre la pestaña o capa que estábamos viendo y revisa su descripción. La información depende de los datos disponibles en el proyecto; dime qué dato quieres verificar y te ayudo a ubicarlo.",
  donde: "Puedes usar el buscador superior para encontrar un sitio o mover el mapa con el ratón. Para volver al área de estudio, busca Piedras Blancas, Santa Elena, Medellín.",
  "no-capa": "Primero confirma que la casilla junto a la capa esté marcada. Si sigue sin verse, dime el nombre de la capa y qué mensaje aparece debajo; revisamos juntos si cargó o si hay que acercar el mapa.",
  shp: "Ve a la lista de capas del panel izquierdo y busca la fila de la capa. El botón «SHP» está a la derecha; al pulsarlo se descarga un archivo ZIP.",
  pdf: "Pulsa «Informe PDF» en la parte superior. Se abrirá una hoja de diseño a la derecha del mapa. Puedes editar los textos y mover o redimensionar los elementos antes de guardar.",
  medir: "Abre la pestaña «Análisis» del panel izquierdo. Allí encontrarás «Medir distancia»; luego solo marca los puntos sobre el mapa.",
  area: "Abre «Análisis» y pulsa «Dibujar polígono». Marca cada esquina de la zona en el mapa y termina con doble clic.",
  buffer: "Primero crea un dibujo en «Análisis». Escribe la distancia en metros en el control del radio y pulsa «Aplicar al último dibujo».",
  pot: "Vuelve a «Capas», abre «Capas temáticas» y activa la casilla de Zonificación POT. Luego haz clic en una zona coloreada del mapa.",
  atributos: "En el panel Capas, localiza la capa y pulsa «Atributos» en su fila. Se abrirá una ventana con sus registros y herramientas de búsqueda.",
  seleccionar: "Haz clic en la entidad que quieres consultar. Si es un predio o una zona POT, se abrirá su información; también puedes abrir «Atributos» en la capa para buscar registros.",
  buscar: "El buscador está arriba. Escribe el sitio o las coordenadas y elige una sugerencia para centrar el mapa allí.",
  capas: "El control está en «Añadir archivos SHP o GeoJSON», dentro del panel Capas. Pulsa el selector, elige tu GeoJSON o ZIP y espera el mensaje de carga.",
  comparar: "Pulsa la pestaña «Comparar» arriba del panel. Desde ahí puedes activar la comparación y escoger las fechas disponibles.",
  street: "Busca «Explorar un lugar» en el panel Capas. Después de elegir un punto, pulsa el botón «Street View».",
  estadisticas: "Pulsa «Estadísticas» en la fila de pestañas del panel izquierdo, junto a Norma POT y Análisis.",
  png: "El botón «Exportar PNG» está en la barra superior, junto a «Medir» e «Informe PDF».",
  fondo: "En «Capas», despliega el grupo «Mapa de fondo» y selecciona uno de los mapas de la lista.",
  simbologia: "En Capas temáticas, abre «Simbología» debajo del nombre de la capa para ver sus opciones visuales.",
  "norte-escala": "La barra de escala está sobre el mapa. La flecha norte y la escala para la hoja se activan en «Informe PDF».",
  limpiar: "En «Análisis», pulsa «Limpiar». Así quitas los dibujos del mapa sin borrar las capas.",
  privacidad: "El botón de descarga prepara un PDF, pero el proyecto no se guarda como sesión editable. Las capas importadas quedan disponibles durante esta sesión.",
};
const answerAssistantQuestion = (question) => {
  const normalized = normalizeAssistantQuestion(question);
  const match = assistantKnowledge.find(([, pattern]) => pattern.test(normalized));
  if (match) {
    if (!["saludo", "gracias", "despedida"].includes(match[0])) lastAssistantTopic = match[0];
    return match[2];
  }
  if (/\b(eso|esa|ese|lo hago|como sigo|que hago despues|que hago ahora|y luego|y ahora|y despues|donde esta|donde lo|no entendi|explicame mejor|mas sencillo|paso a paso)\b/.test(normalized)) {
    const followup = assistantFollowups[lastAssistantTopic];
    if (followup) return `Claro, te indico dónde está: ${followup}`;
    return "Claro, te lo explico de otra manera. ¿A qué parte te refieres: buscar un sitio, activar una capa, consultar el POT, medir o descargar el mapa?";
  }
  if (/\b(que mas|otra cosa|tambien puedo|algo mas|otras herramientas)\b/.test(normalized)) {
    return "También puedes añadir tus propios archivos, consultar atributos, ver imágenes de otras fechas, usar Street View y cambiar el estilo de las capas. Si me dices qué resultado buscas, te recomiendo por dónde empezar.";
  }
  return "Mmm, no estoy seguro de haber entendido bien. ¿Qué quieres lograr en el mapa? Por ejemplo: encontrar un lugar, ver qué uso POT tiene, medir una zona, cargar tus datos o guardar un PDF. Si me cuentas qué ves en pantalla, lo miramos paso a paso.";
};
$("#bhelp").onclick = () => {
  assistantDialog.showModal();
  if (!assistantMessages.childElementCount) addAssistantMessage("¡Hola! Me alegra ayudarte. Puedes preguntarme lo que quieras hacer en el mapa; por ejemplo: «¿para qué sirve este geovisor?», «¿cómo encuentro un predio?» o «¿cómo descargo el mapa?». Vamos paso a paso.", "bot");
  assistantQuestion.focus();
};
$("#assistantForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const question = assistantQuestion.value.trim();
  if (!question) return;
  addAssistantMessage(question, "user");
  addAssistantMessage(answerAssistantQuestion(question), "bot");
  assistantQuestion.value = "";
  assistantQuestion.focus();
});
$$(".assistant-suggestion").forEach((button) => button.addEventListener("click", () => {
  assistantQuestion.value = button.textContent;
  $("#assistantForm").requestSubmit();
}));
