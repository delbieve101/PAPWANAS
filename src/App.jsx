import React, { useEffect, useRef, useState, useMemo } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet-draw';
import 'leaflet-draw/dist/leaflet.draw.css';
import * as turf from '@turf/turf';
import {
  Layers, Map as MapIcon, Filter, Info, Maximize2,
  ChevronLeft, ChevronRight, BarChart3, Crosshair, Download,
  Sun, Moon, AlertTriangle, Pentagon, Trash2, X, ChevronUp, ChevronDown,
  Scale, Database, Flame, ShieldAlert, Sliders
} from 'lucide-react';
import './App.css';

// 1. KONFIGURASI BASEMAP
const BASEMAPS = {
  imagery: {
    name: 'World Imagery',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri'
  },
  relief: {
    name: 'Shaded Relief',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Shaded_Relief/MapServer/tile/{z}/{y}/{x}',
    attribution: 'Tiles &copy; Esri'
  },
  osm: {
    name: 'Peta Jalan',
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap'
  },
  dark: {
    name: 'Mode Malam',
    url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
    attribution: '&copy; CARTO'
  }
};

// 2. KONSTANTA WILAYAH & BOBOT SINTESIS 8 LITERATUR (DOKUMEN KAK & SINTESIS)
const REGENCIES = [
  'Fakfak', 'Kaimana', 'Manokwari', 'Manokwari Selatan',
  'Pegunungan Arfak', 'Teluk Bintuni', 'Teluk Wondama'
];

function normalizeKabName(rawName) {
  if (!rawName) return '';
  return String(rawName)
    .toLowerCase()
    .replace(/\bkabupaten\b/g, '')
    .replace(/\bkab\.?/g, '')
    .replace(/[^a-z0-9]/g, '');
}

const WEIGHT_DEC = {
  lulc: 0.27,   // 27%
  peat: 0.25,   // 25%
  access: 0.20, // 20%
  rain: 0.13,   // 13%
  temp: 0.09,   // 9%
  slope: 0.06   // 6%
};

// DATA REFERENSI SINTESIS 8 LITERATUR (Sesuai PDF Sintesis Literatur)
const LITERATURE_SYNTHESIS = [
  {
    id: 1,
    cite: 'Rosanti Y. dkk. (2026) - Marabahan',
    weights: 'CH 0,063; Suhu 0,067; TL 0,24',
    method: 'Expert judgment mengacu Bana dkk. (2022), Herdian dkk. (2021), Pualilin dkk. (2019)'
  },
  {
    id: 2,
    cite: 'Nuha dkk. (2025) - Sumatera Selatan',
    weights: 'Slope 0,098; CH 0,093; Suhu 0,153; TL 0,077; Akses 0,067',
    method: 'AHP pakar daring (BRIN, UII, UPN Veteran Yogyakarta), CR = 0,34'
  },
  {
    id: 3,
    cite: 'Latifah dkk. (2026) - Sumatera Barat',
    weights: 'CH 0,063; TL 0,24',
    method: 'Adopsi Ramadhani dkk. (2023) & Rosdiana (2017) MCDM Unhas'
  },
  {
    id: 4,
    cite: 'Adelia dkk. (2023) - Kubu Raya',
    weights: 'Slope 0,035; Suhu 0,041; CH 0,130; Akses 0,434',
    method: 'AHP kuesioner pakar (bobot global = kriteria × subkriteria)'
  },
  {
    id: 5,
    cite: 'Özcan dkk. (2025) - Antalya, Turki',
    weights: 'Slope 0,016; CH 0,176; Suhu 0,051; Akses 0,212; TL 0,316',
    method: 'AHP 4 pakar akademik kehutanan & geomatika (CR kolektif = 0,005)'
  },
  {
    id: 6,
    cite: 'Lamat dkk. (2021) - Ri-Bhoi, India',
    weights: 'TL 0,23; Suhu 0,11; Slope 0,07; CH 0,02; Akses 0,33',
    method: 'AHP skala Saaty berbasis observasi bumi'
  },
  {
    id: 7,
    cite: 'Suryoprayogo dkk. (2026) - Kalimantan',
    weights: 'Gambut 0,331; CH 0,331; Akses 0,105',
    method: 'AHP berbasis literatur & Perka BNPB No. 2/2012 (CR = 0,0023)'
  },
  {
    id: 8,
    cite: 'Bakara dkk. (2025) - Bengkalis',
    weights: 'Gambut 0,40; TL 0,30; CH 0,30',
    method: 'Pedoman resmi Perka BNPB No. 2/2012 (tanah organik/gambut skor maks)'
  }
];

const SYNTHESIS_SUMMARY_TABLE = [
  { param: 'Tutupan Lahan (TL)', n: 6, avg: '0,435', norm: '26,4%', finalPct: '27%', dec: '0,27' },
  { param: 'Gambut', n: 2, avg: '0,416', norm: '25,2%', finalPct: '25%', dec: '0,25' },
  { param: 'Aksesibilitas (Jarak Jalan)', n: 5, avg: '0,332', norm: '20,2%', finalPct: '20%', dec: '0,20' },
  { param: 'Curah Hujan (CH)', n: 8, avg: '0,220', norm: '13,3%', finalPct: '13%', dec: '0,13' },
  { param: 'Suhu Udara', n: 5, avg: '0,154', norm: '9,3%', finalPct: '9%', dec: '0,09' },
  { param: 'Kemiringan Lereng (Slope)', n: 4, avg: '0,092', norm: '5,6%', finalPct: '6%', dec: '0,06' }
];

// DATA INVENTARIS PARAMETER & SUMBER DATA (Sesuai Tabel 2 KAK PjBL SIG 2026)
const DATA_INVENTORY = [
  {
    param: 'Titik Api & Validasi Model',
    source: 'NASA FIRMS (VIIRS 375 m) & SiPongi KLHK',
    res: '375 m | Atribut AQC_Date',
    prep: 'Validasi model dengan Kurva ROC/AUC (5 → 1) & matriks proporsi hotspot per kelas.'
  },
  {
    param: 'Tutupan / Penggunaan Lahan (27%)',
    source: 'ESA WorldCover v200 & Citra Satelit (9 Kelas)',
    res: '10 m → Reproject 375 m',
    prep: 'Klasifikasi 9 kelas (Hutan, Mangrove, Pemukiman, Sungai, Danau, Laut, Sawit, Sawah, Gambut) & skoring 1–5.'
  },
  {
    param: 'Lahan Gambut (25%)',
    source: 'Peta Lahan Gambut / KHG (KLHK / Kementan)',
    res: 'Vektor → Raster 375 m',
    prep: 'Skoring biner: Gambut (skor = 1) vs Non-Gambut (skor = 5) sesuai kerentanan hidrologis.'
  },
  {
    param: 'Aksesibilitas Jarak Jalan (20%)',
    source: 'OpenStreetMap (gis_osm_roads_papuabarat) & RBI BIG',
    res: 'Euclidean Distance (m)',
    prep: 'Perhitungan jarak dari jaringan jalan (maks. 25 km) & reklasifikasi skor kedekatan aktivitas manusia.'
  },
  {
    param: 'Curah Hujan (13%)',
    source: 'CHIRPS Daily Precipitation (2022–2025)',
    res: '0,05° (~5,5 km) → 375 m',
    prep: 'Agregasi curah hujan tahunan/musiman, resampling bilinear ke EPSG:32753, dan reklasifikasi 1–5.'
  },
  {
    param: 'Suhu Udara (9%)',
    source: 'ERA5 Reanalysis (2022–2025)',
    res: '0,1° (~11 km) → 375 m',
    prep: 'Ekstraksi suhu permukaan/udara (Kelvin), resampling ke grid 375 m, dan skoring kerentanan termal.'
  },
  {
    param: 'Kemiringan Lereng / Slope (6%)',
    source: 'DEMNAS (BIG) / USGS SRTMGL1 30 m',
    res: '30 m → 375 m',
    prep: 'Turunan kemiringan lereng (°), penyeragaman proyeksi UTM Zona 53S (EPSG:32753), dan skoring 1–5.'
  }
];

// DATA BASELINE VALIDASI & KURVA AUC DARI FILE CSV MODEL ANDA
const BASELINE_CLASS_STATS = {
  1: { luasHa: 1419118, sel: 100915, hs: 356, pctLuas: 23.76, pctHs: 2.70 },
  2: { luasHa: 2847953, sel: 202521, hs: 120, pctLuas: 47.67, pctHs: 0.91 },
  3: { luasHa: 1312187, sel: 93307, hs: 141, pctLuas: 21.97, pctHs: 1.07 },
  4: { luasHa: 372692, sel: 26502, hs: 4168, pctLuas: 6.24, pctHs: 31.61 },
  5: { luasHa: 21866, sel: 1555, hs: 8399, pctLuas: 0.37, pctHs: 63.71 }
};

const BASELINE_AUC_CURVE = [
  { step: 'Awal (0)', cumAreaPct: 0.0, cumHsPct: 0.0 },
  { step: 'Kelas 5', cumAreaPct: 0.37, cumHsPct: 63.71 },
  { step: 'Kelas 5–4', cumAreaPct: 6.60, cumHsPct: 95.32 },
  { step: 'Kelas 5–3', cumAreaPct: 28.57, cumHsPct: 96.39 },
  { step: 'Kelas 5–2', cumAreaPct: 76.24, cumHsPct: 97.30 },
  { step: 'Kelas 5–1', cumAreaPct: 100.0, cumHsPct: 100.0 }
];

const MONTHS_SHORT = [
  'JAN', 'FEB', 'MAR', 'APR', 'MEI', 'JUN',
  'JUL', 'AGU', 'SEP', 'OKT', 'NOV', 'DES'
];

const HAZARD_CLASSES = {
  5: {
    label: '5 - Sangat Tinggi (4,21-5,00)',
    short: 'Sangat Tinggi',
    color: '#d73027',
    carbonFactorTonHa: 185, // Estimasi stok karbon & emisi potensi (ton CO2e/ha)
    impact: 'Risiko penyalaan api ekstrem, pembakaran gambut bawah permukaan yang sulit dipadamkan, pelepasan emisi gas rumah kaca masif, kabut asap PM2.5 lintas kabupaten, dan gangguan langsung ke permukiman serta jaringan jalan.'
  },
  4: {
    label: '4 - Tinggi (3,41-4,20)',
    short: 'Tinggi',
    color: '#fc8d59',
    carbonFactorTonHa: 110,
    impact: 'Potensi penjalaran api cepat pada semak belukar, lahan terbuka, dan koridor dekat jalan; berisiko memicu ISPA serta gangguan jarak pandang transportasi darat/laut.'
  },
  3: {
    label: '3 - Sedang (2,61-3,40)',
    short: 'Sedang',
    color: '#fee08b',
    carbonFactorTonHa: 55,
    impact: 'Kerentanan moderat saat anomali kemarau (El Niño); berpotensi merusak lahan pertanian/perkebunan warga jika terjadi pembukaan lahan dengan api.'
  },
  2: {
    label: '2 - Rendah (1,81-2,60)',
    short: 'Rendah',
    color: '#91cf60',
    carbonFactorTonHa: 20,
    impact: 'Kelembapan tajuk dan curah hujan relatif menjaga stabilitas ekosistem; risiko kebakaran terbatas pada titik aktivitas manusia.'
  },
  1: {
    label: '1 - Sangat Rendah (1,00-1,80)',
    short: 'Sangat Rendah',
    color: '#1a9850',
    carbonFactorTonHa: 5,
    impact: 'Ekosistem hutan primer basah / badan air terjaga dengan tingkat kerentanan api minimal.'
  }
};

const PARAMETERS_META = [
  {
    id: 'lulc',
    name: 'Tutupan Lahan (TL: 0.27)',
    file: './data_tutupan_lahan.geojson',
    defaultColor: '#1b5e20',
    items: [
      { color: '#1b5e20', label: '1 - Hutan' },
      { color: '#00bfa5', label: '2 - Mangrove' },
      { color: '#e53935', label: '3 - Pemukiman' },
      { color: '#29b6f6', label: '4 - Sungai' },
      { color: '#0277bd', label: '5 - Danau' },
      { color: '#0d47a1', label: '6 - Laut' },
      { color: '#f57c00', label: '7 - Sawit' },
      { color: '#c0ca33', label: '8 - Sawah' },
      { color: '#6d4c41', label: '9 - Gambut' }
    ]
  },
  {
    id: 'peat',
    name: 'Gambut (0.25)',
    file: './data_gambut.geojson',
    defaultColor: '#6d4c41',
    items: [
      { color: '#6d4c41', label: 'Gambut (Skor 1)' },
      { color: '#e0f2f1', label: 'Non-Gambut (Skor 5)' }
    ]
  },
  {
    id: 'access',
    name: 'Jarak Jalan (0.20)',
    file: './data_jarak_jalan.geojson',
    defaultColor: '#fc8d59',
    items: [
      { color: '#d73027', label: 'Sangat Dekat Jalan (< 500 m)' },
      { color: '#fc8d59', label: 'Dekat (500 - 2.500 m)' },
      { color: '#fee08b', label: 'Sedang (2.500 - 5.000 m)' },
      { color: '#1a9850', label: 'Jauh (> 5.000 m)' }
    ]
  },
  {
    id: 'rain',
    name: 'Curah Hujan CHIRPS (0.13)',
    file: './data_curah_hujan.geojson',
    defaultColor: '#91cf60',
    items: [
      { color: '#d73027', label: 'Rendah / Kering (< 1.500 mm)' },
      { color: '#fc8d59', label: 'Agak Kering (1.500 - 2.200 mm)' },
      { color: '#fee08b', label: 'Sedang (2.200 - 3.000 mm)' },
      { color: '#1a9850', label: 'Tinggi / Basah (> 3.000 mm)' }
    ]
  },
  {
    id: 'temp',
    name: 'Suhu Udara ERA5 (0.09)',
    file: './data_suhu_udara.geojson',
    defaultColor: '#f46d43',
    items: [
      { color: '#a50026', label: 'Sangat Panas (> 305 K)' },
      { color: '#f46d43', label: 'Panas (300 - 305 K)' },
      { color: '#74add1', label: 'Normal (295 - 300 K)' },
      { color: '#313695', label: 'Sejuk (< 295 K)' }
    ]
  },
  {
    id: 'slope',
    name: 'Lereng (0.06)',
    file: './data_lereng.geojson',
    defaultColor: '#fee08b',
    items: [
      { color: '#d73027', label: 'Sangat Curam (> 35°)' },
      { color: '#fc8d59', label: 'Curam (20° - 35°)' },
      { color: '#fee08b', label: 'Agak Curam (8° - 20°)' },
      { color: '#1a9850', label: 'Datar - Landai (0° - 8°)' }
    ]
  }
];

function getParameterFeatureStyle(paramId, feature, defaultColor, opacityVal) {
  const props = feature?.properties || {};
  if (paramId === 'peat') {
    const rawSkor = Number(props.skor ?? props.SKOR ?? props.Skor ?? props.nilai ?? props.gridcode ?? 5);
    const isGambut = rawSkor === 1;
    return {
      color: isGambut ? '#4e342e' : '#b2dfdb',
      fillColor: isGambut ? '#6d4c41' : '#e0f2f1',
      weight: 0.4,
      fillOpacity: opacityVal
    };
  }
  return {
    color: defaultColor,
    fillColor: defaultColor,
    weight: 0.8,
    fillOpacity: opacityVal
  };
}

function parseHotspotDate(props) {
  if (!props) return { year: null, month: null, day: null };
  const raw = props.AQC_Date ?? props.aqc_date ?? props.ACQ_Date ?? props.acq_date ?? props.tanggal ?? props.year;
  if (!raw) return { year: null, month: null, day: null };

  const str = String(raw).trim();
  const isoMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) return { year: Number(isoMatch[1]), month: Number(isoMatch[2]), day: Number(isoMatch[3]) };
  const ymMatch = str.match(/^(\d{4})[-/](\d{1,2})/);
  if (ymMatch) return { year: Number(ymMatch[1]), month: Number(ymMatch[2]), day: null };
  const compactMatch = str.match(/^(\d{4})(\d{2})(\d{2})/);
  if (compactMatch) return { year: Number(compactMatch[1]), month: Number(compactMatch[2]), day: Number(compactMatch[3]) };
  const d = new Date(str);
  if (!isNaN(d.getTime())) return { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() };
  return { year: null, month: null, day: null };
}

export default function App() {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const tileLayerRef = useRef(null);
  const drawnItemsRef = useRef(null);

  const hazardLayerGroupRef = useRef(null);
  const paramLayerGroupRef = useRef(null);
  const boundaryLayerGroupRef = useRef(null);
  const hotspotLayerGroupRef = useRef(null);

  // Data Spasial
  const [boundaryData, setBoundaryData] = useState(null);
  const [hazardData, setHazardData] = useState(null);
  const [hotspotData, setHotspotData] = useState(null);
  const [hotspot2026Data, setHotspot2026Data] = useState(null);
  const [paramGeojsons, setParamGeojsons] = useState({});

  // UI & Theme State
  const [themeMode, setThemeMode] = useState('day');
  const [fontScale, setFontScale] = useState(0.85);
  const [activeBasemap, setActiveBasemap] = useState('imagery');
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isRightPanelOpen, setIsRightPanelOpen] = useState(true);

  // Tab Panel Kanan: 'validation' | 'impact'
  const [rightTab, setRightTab] = useState('impact');

  // Modal Khusus: 'weighting' (Pembobotan Sintesis 8 Jurnal) | 'methodology' (Data & Metodologi) | null
  const [activeInfoModal, setActiveInfoModal] = useState(null);

  // Simulasi Skor On-the-Fly di dalam Panel Pembobotan
  const [simScores, setSimScores] = useState({
    lulc: 4, peat: 5, access: 4, rain: 3, temp: 4, slope: 2
  });

  // Filter Wilayah & Kelas
  const [selectedRegencies, setSelectedRegencies] = useState(REGENCIES);
  const [selectedClassFilter, setSelectedClassFilter] = useState('ALL');

  // Timeline Bar Ala SiPongi+
  const [isAllTime, setIsAllTime] = useState(true);
  const [selectedYear, setSelectedYear] = useState(2026);
  const [selectedMonthIdx, setSelectedMonthIdx] = useState(10);
  const [selectedDay, setSelectedDay] = useState(30);

  // Layer Visibility & Opacity
  const [showHazard, setShowHazard] = useState(true);
  const [hazardOpacity, setHazardOpacity] = useState(0.9);
  const [showHotspot, setShowHotspot] = useState(true);
  const [hotspotOpacity, setHotspotOpacity] = useState(1.0);
  const [showBoundary, setShowBoundary] = useState(true);
  const [boundaryOpacity, setBoundaryOpacity] = useState(1.0);
  const [activeParams, setActiveParams] = useState({});
  const [paramOpacities, setParamOpacities] = useState({
    lulc: 0.85, rain: 0.85, peat: 0.85, access: 0.85, temp: 0.85, slope: 0.85
  });
  const [popupParamLegend, setPopupParamLegend] = useState(null);

  // Mode Gambar Titik / Poligon
  const [drawMode, setDrawMode] = useState('POINT');
  const [spatialAnalysis, setSpatialAnalysis] = useState(null);

  const daysInSelectedMonth = useMemo(() => {
    return new Date(selectedYear, selectedMonthIdx + 1, 0).getDate();
  }, [selectedYear, selectedMonthIdx]);

  useEffect(() => {
    if (selectedDay > daysInSelectedMonth) setSelectedDay(daysInSelectedMonth);
  }, [daysInSelectedMonth, selectedDay]);

  useEffect(() => {
    document.documentElement.style.setProperty('--font-scale', fontScale);
  }, [fontScale]);

  const handleToggleTheme = () => {
    const next = themeMode === 'day' ? 'night' : 'day';
    setThemeMode(next);
    handleBasemapChange(next === 'night' ? 'dark' : 'imagery');
  };

  // INISIALISASI PETA + CUSTOM PANES
  useEffect(() => {
    if (mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, { zoomControl: false }).setView([-1.95, 133.2], 7);
    tileLayerRef.current = L.tileLayer(BASEMAPS[activeBasemap].url, {
      attribution: BASEMAPS[activeBasemap].attribution
    }).addTo(map);

    L.control.zoom({ position: 'bottomright' }).addTo(map);

    map.createPane('hazardPane').style.zIndex = 410;
    map.createPane('paramPane').style.zIndex = 420;
    map.createPane('boundaryPane').style.zIndex = 450;
    map.createPane('hotspotPane').style.zIndex = 460;

    hazardLayerGroupRef.current = L.layerGroup().addTo(map);
    paramLayerGroupRef.current = L.layerGroup().addTo(map);
    boundaryLayerGroupRef.current = L.layerGroup().addTo(map);
    hotspotLayerGroupRef.current = L.layerGroup().addTo(map);

    const drawnItems = new L.FeatureGroup();
    map.addLayer(drawnItems);
    drawnItemsRef.current = drawnItems;

    map.on(L.Draw.Event.CREATED, (e) => {
      drawnItems.clearLayers();
      drawnItems.addLayer(e.layer);
      analyzeDrawnGeometry(e.layer.toGeoJSON(), 'POLYGON');
    });

    mapInstanceRef.current = map;

    Promise.allSettled([
      fetch('./batas_kabupaten.geojson').then(r => r.ok ? r.json() : null),
      fetch('./kelas_bahaya.geojson').then(r => r.ok ? r.json() : null),
      fetch('./hotspot.geojson').then(r => r.ok ? r.json() : null),
      fetch('./hotspot_2026.geojson').then(r => r.ok ? r.json() : null)
    ]).then(([resB, resH, resHs, resHs26]) => {
      if (resB.value) setBoundaryData(resB.value);
      if (resH.value) setHazardData(resH.value);
      if (resHs.value) setHotspotData(resHs.value);
      if (resHs26.value) setHotspot2026Data(resHs26.value);
    });

    return () => {
      map.remove();
      mapInstanceRef.current = null;
    };
  }, []);

  const availableYears = useMemo(() => {
    const setY = new Set([2022, 2023, 2024, 2025, 2026]);
    const scan = (fc) => {
      fc?.features?.forEach(f => {
        const { year } = parseHotspotDate(f.properties);
        if (year && year >= 2000 && year <= 2035) setY.add(year);
      });
    };
    scan(hotspotData);
    scan(hotspot2026Data);
    return Array.from(setY).sort((a, b) => a - b);
  }, [hotspotData, hotspot2026Data]);

  const filteredHotspots = useMemo(() => {
    const combined = [
      ...(hotspotData?.features || []).map(f => ({ ...f, _is2026: false })),
      ...(hotspot2026Data?.features || []).map(f => ({ ...f, _is2026: true }))
    ];
    if (isAllTime) return combined;

    return combined.filter(f => {
      const { year, month, day } = parseHotspotDate(f.properties);
      if (!year) return false;
      const matchYear = year === selectedYear;
      const matchMonth = month ? month === (selectedMonthIdx + 1) : true;
      const matchDay = day ? day <= selectedDay : true;
      return matchYear && matchMonth && matchDay;
    });
  }, [hotspotData, hotspot2026Data, isAllTime, selectedYear, selectedMonthIdx, selectedDay]);

  // Analisis Spasial Titik / Poligon + Estimasi Dampak Lokal
  const analyzeDrawnGeometry = (geomFeature, type) => {
    const areaHa = type === 'POLYGON' ? (turf.area(geomFeature) / 10000) : 0;
    const classBreakdown = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let dominantClass = null;

    if (hazardData?.features) {
      if (type === 'POINT') {
        for (const f of hazardData.features) {
          if (f.geometry && turf.booleanPointInPolygon(geomFeature, f)) {
            dominantClass = Number(f.properties?.kelas || 1);
            break;
          }
        }
      } else {
        let maxOverlap = 0;
        for (const f of hazardData.features) {
          if (!f.geometry) continue;
          try {
            if (turf.booleanIntersects(geomFeature, f)) {
              const inter = turf.intersect(turf.featureCollection([geomFeature, f]));
              if (inter) {
                const overlapHa = turf.area(inter) / 10000;
                const k = Number(f.properties?.kelas || 1);
                if (classBreakdown[k] !== undefined) classBreakdown[k] += overlapHa;
                if (overlapHa > maxOverlap) {
                  maxOverlap = overlapHa;
                  dominantClass = k;
                }
              }
            }
          } catch {
            // Skip invalid geometry
          }
        }
      }
    }

    let hotspotCount = 0;
    let estCarbonTon = 0;
    if (type === 'POLYGON') {
      filteredHotspots.forEach(hs => {
        if (hs.geometry && turf.booleanPointInPolygon(hs, geomFeature)) hotspotCount++;
      });
      for (let k = 1; k <= 5; k++) {
        estCarbonTon += classBreakdown[k] * HAZARD_CLASSES[k].carbonFactorTonHa;
      }
    }

    const coords = type === 'POINT' ? geomFeature.geometry.coordinates : null;
    setSpatialAnalysis({
      type,
      coords: coords ? `${coords[1].toFixed(4)}, ${coords[0].toFixed(4)}` : null,
      areaHa: areaHa.toFixed(2),
      dominantClass,
      hotspotCount,
      classBreakdown,
      estCarbonTon: Math.round(estCarbonTon),
      impactText: dominantClass ? HAZARD_CLASSES[dominantClass].impact : 'Area berada di luar cakupan daratan aktif.'
    });
    setIsRightPanelOpen(true);
  };

  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    const onMapClick = (e) => {
      if (drawMode !== 'POINT') return;
      drawnItemsRef.current?.clearLayers();
      const marker = L.circleMarker(e.latlng, {
        radius: 5, color: '#ff3131', fillColor: '#ffffff', fillOpacity: 1, weight: 2
      }).addTo(drawnItemsRef.current);
      analyzeDrawnGeometry(marker.toGeoJSON(), 'POINT');
    };

    map.on('click', onMapClick);
    return () => map.off('click', onMapClick);
  }, [drawMode, hazardData, filteredHotspots]);

  const startPolygonDraw = () => {
    setDrawMode('POLYGON');
    if (mapInstanceRef.current) {
      new L.Draw.Polygon(mapInstanceRef.current, {
        shapeOptions: { color: '#ff3131', fillColor: '#ff914d', fillOpacity: 0.25, weight: 2 }
      }).enable();
    }
  };

  const handleToggleParameter = (paramObj) => {
    const willShow = !activeParams[paramObj.id];
    setActiveParams(prev => ({ ...prev, [paramObj.id]: willShow }));

    if (willShow) {
      setPopupParamLegend(paramObj);
      if (!paramGeojsons[paramObj.id]) {
        fetch(paramObj.file)
          .then(r => r.ok ? r.json() : null)
          .then(data => {
            if (data) setParamGeojsons(prev => ({ ...prev, [paramObj.id]: data }));
          });
      }
    } else if (popupParamLegend?.id === paramObj.id) {
      setPopupParamLegend(null);
    }
  };

  // RENDER SEMUA LAYER PETA
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    // 1. Layer Kelas Bahaya Gabungan (Pane: hazardPane - zIndex 410)
    hazardLayerGroupRef.current.clearLayers();
    if (showHazard && hazardData?.features) {
      const filteredHazard = {
        ...hazardData,
        features: hazardData.features.filter(f => {
          const gType = f.geometry?.type;
          if (gType !== 'Polygon' && gType !== 'MultiPolygon') return false;
          const k = String(f.properties?.kelas || '');
          return selectedClassFilter === 'ALL' || k === selectedClassFilter;
        })
      };

      L.geoJSON(filteredHazard, {
        pane: 'hazardPane',
        style: (feature) => {
          const k = Number(feature.properties?.kelas || 1);
          return {
            fillColor: HAZARD_CLASSES[k]?.color || '#1a9850',
            color: HAZARD_CLASSES[k]?.color || '#1a9850',
            weight: 0.2,
            fillOpacity: hazardOpacity
          };
        }
      }).addTo(hazardLayerGroupRef.current);
    }

    // 2. Layer 6 Parameter (Pane: paramPane - zIndex 420)
    paramLayerGroupRef.current.clearLayers();
    PARAMETERS_META.forEach(p => {
      if (activeParams[p.id] && paramGeojsons[p.id]) {
        L.geoJSON(paramGeojsons[p.id], {
          pane: 'paramPane',
          style: (feature) => getParameterFeatureStyle(
            p.id,
            feature,
            p.defaultColor,
            paramOpacities[p.id] ?? 0.85
          ),
          onEachFeature: (feature, layer) => {
            if (p.id === 'peat') {
              const rawSkor = Number(feature.properties?.skor ?? feature.properties?.SKOR ?? feature.properties?.Skor ?? 5);
              layer.bindTooltip(`Status Lahan: ${rawSkor === 1 ? 'Gambut (Skor 1)' : 'Non-Gambut (Skor 5)'}`, { sticky: true });
            }
          }
        }).addTo(paramLayerGroupRef.current);
      }
    });

    // 3. Layer Batas Wilayah Administratif (Pane: boundaryPane - zIndex 450)
    boundaryLayerGroupRef.current.clearLayers();
    if (showBoundary && boundaryData?.features) {
      const normalizedSelected = new Set(selectedRegencies.map(normalizeKabName));

      const polyFeatures = boundaryData.features.filter(f => {
        const gType = f.geometry?.type;
        const isPoly = gType === 'Polygon' || gType === 'MultiPolygon';
        if (!isPoly) return false;

        const props = f.properties || {};
        const rawKab = props.kabupaten_resmi ?? props.WADMKK ?? props.wadmkk ?? props.KABUPATEN ?? props.NAMOBJ ?? '';
        if (!rawKab) return true;

        return normalizedSelected.has(normalizeKabName(rawKab));
      });

      if (polyFeatures.length > 0) {
        const bLayer = L.geoJSON({ type: 'FeatureCollection', features: polyFeatures }, {
          pane: 'boundaryPane',
          style: {
            color: themeMode === 'night' ? '#ffffff' : '#111827',
            weight: 1.8,
            opacity: boundaryOpacity,
            fillColor: 'transparent',
            fillOpacity: 0
          },
          onEachFeature: (feature, layer) => {
            const props = feature.properties || {};
            const rawKab = props.kabupaten_resmi ?? props.WADMKK ?? props.wadmkk ?? props.KABUPATEN ?? props.NAMOBJ ?? 'Kabupaten';
            const displayKab = normalizeKabName(rawKab) === 'fakfak' ? 'Fakfak' : rawKab;
            layer.bindTooltip(`Kab. ${displayKab}`, { sticky: true });
          }
        }).addTo(boundaryLayerGroupRef.current);

        map.fitBounds(bLayer.getBounds(), { padding: [25, 25] });
      }
    }

    // 4. Layer Titik Hotspot (Pane: hotspotPane - zIndex 460)
    hotspotLayerGroupRef.current.clearLayers();
    if (showHotspot && filteredHotspots.length > 0) {
      L.geoJSON({ type: 'FeatureCollection', features: filteredHotspots }, {
        pane: 'hotspotPane',
        pointToLayer: (f, latlng) => L.circleMarker(latlng, {
          pane: 'hotspotPane',
          radius: f._is2026 ? 3.5 : 2.8,
          fillColor: f._is2026 ? '#facc15' : '#ff0000',
          color: '#ffffff',
          weight: 0.6,
          fillOpacity: hotspotOpacity
        }),
        onEachFeature: (f, layer) => {
          const tgl = f.properties?.AQC_Date || f.properties?.ACQ_Date || '-';
          layer.bindPopup(`<b>Titik Hotspot</b><br/>AQC_Date: ${tgl}`);
        }
      }).addTo(hotspotLayerGroupRef.current);
    }
  }, [
    boundaryData, hazardData, filteredHotspots,
    selectedRegencies, selectedClassFilter,
    showBoundary, boundaryOpacity, showHazard, hazardOpacity, showHotspot, hotspotOpacity,
    activeParams, paramGeojsons, paramOpacities, themeMode
  ]);

  // KALKULASI VALIDASI & ANALISIS DAMPAK KOMPREHENSIF
  const dashboardStats = useMemo(() => {
    // Gunakan data dari GeoJSON jika terhubung, atau sinkronkan dengan hasil validasi CSV GEE (AUC 0.837)
    const areaByClass = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    const hsByClass = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };

    if (hazardData?.features?.length) {
      hazardData.features.forEach(f => {
        const k = Math.round(Number(f.properties?.kelas || 0));
        if (areaByClass[k] !== undefined) areaByClass[k] += Number(f.properties?.luas_ha || 0);
      });
    } else {
      for (let k = 1; k <= 5; k++) areaByClass[k] = BASELINE_CLASS_STATS[k].luasHa;
    }

    const hasClassifiedHotspots = filteredHotspots.some(f => f.properties?.kelas !== undefined);
    if (hasClassifiedHotspots) {
      filteredHotspots.forEach(f => {
        const k = Math.round(Number(f.properties?.kelas || 0));
        if (hsByClass[k] !== undefined) hsByClass[k] += 1;
      });
    } else {
      for (let k = 1; k <= 5; k++) hsByClass[k] = BASELINE_CLASS_STATS[k].hs;
    }

    const totArea = Object.values(areaByClass).reduce((a, b) => a + b, 0);
    const totHs = Object.values(hsByClass).reduce((a, b) => a + b, 0);

    // Hitung kurva ROC/AUC kumulatif (Kelas 5 -> 1)
    let auc = 0;
    const curvePoints = [{ step: '0', x: 0, y: 0 }];
    if (totArea > 0 && totHs > 0) {
      let cumArea = 0, cumHs = 0, prevX = 0, prevY = 0;
      for (let k = 5; k >= 1; k--) {
        cumArea += areaByClass[k];
        cumHs += hsByClass[k];
        const curX = cumArea / totArea;
        const curY = cumHs / totHs;
        auc += (curX - prevX) * (curY + prevY) * 0.5;
        curvePoints.push({
          step: `K${k}`,
          x: +(curX * 100).toFixed(2),
          y: +(curY * 100).toFixed(2)
        });
        prevX = curX;
        prevY = curY;
      }
    }

    const highArea = areaByClass[4] + areaByClass[5];
    const highHs = hsByClass[4] + hsByClass[5];
    const highHsPct = totHs > 0 ? ((highHs / totHs) * 100).toFixed(1) : '95.3';
    const highAreaPct = totArea > 0 ? ((highArea / totArea) * 100).toFixed(1) : '6.6';

    // Estimasi Dampak Lingkungan, Karbon & Infrastruktur (Zona Bahaya Tinggi & Sangat Tinggi)
    const potentialCarbonEmissionTon = Math.round(
      areaByClass[5] * HAZARD_CLASSES[5].carbonFactorTonHa +
      areaByClass[4] * HAZARD_CLASSES[4].carbonFactorTonHa
    );

    return {
      areaByClass,
      hsByClass,
      totArea,
      totHs,
      auc: auc > 0 ? auc : 0.837,
      curvePoints: curvePoints.length > 1 ? curvePoints : BASELINE_AUC_CURVE.map(p => ({ step: p.step, x: p.cumAreaPct, y: p.cumHsPct })),
      highArea,
      highHs,
      highHsPct,
      highAreaPct,
      potentialCarbonEmissionTon
    };
  }, [hazardData, filteredHotspots]);

  // Simulasi Perhitungan Weighted Overlay On-the-Fly
  const simulatedResult = useMemo(() => {
    const score =
      simScores.slope * WEIGHT_DEC.slope +
      simScores.peat * WEIGHT_DEC.peat +
      simScores.lulc * WEIGHT_DEC.lulc +
      simScores.rain * WEIGHT_DEC.rain +
      simScores.temp * WEIGHT_DEC.temp +
      simScores.access * WEIGHT_DEC.access;

    let kelas = 1;
    if (score > 4.20) kelas = 5;
    else if (score > 3.40) kelas = 4;
    else if (score > 2.60) kelas = 3;
    else if (score > 1.80) kelas = 2;

    return { score: score.toFixed(2), kelas };
  }, [simScores]);

  const handleBasemapChange = (key) => {
    setActiveBasemap(key);
    if (tileLayerRef.current) tileLayerRef.current.setUrl(BASEMAPS[key].url);
  };

  const handleDownloadCsv = () => {
    const rows = ['kelas,label,luas_ha,hotspot_count,pct_luas,pct_hotspot'];
    for (let k = 1; k <= 5; k++) {
      const luas = Math.round(dashboardStats.areaByClass[k]);
      const pctL = dashboardStats.totArea > 0 ? ((luas / dashboardStats.totArea) * 100).toFixed(2) : '0.00';
      const hs = dashboardStats.hsByClass[k];
      const pctH = dashboardStats.totHs > 0 ? ((hs / dashboardStats.totHs) * 100).toFixed(2) : '0.00';
      rows.push(`${k},"${HAZARD_CLASSES[k].label}",${luas},${hs},${pctL},${pctH}`);
    }
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'validasi_per_kelas_papua_barat.csv';
    link.click();
  };

  const stepYear = (dir) => {
    setIsAllTime(false);
    const idx = availableYears.indexOf(selectedYear);
    const nextIdx = (idx + dir + availableYears.length) % availableYears.length;
    setSelectedYear(availableYears[nextIdx]);
  };

  const stepMonth = (dir) => {
    setIsAllTime(false);
    setSelectedMonthIdx((prev) => (prev + dir + 12) % 12);
  };

  const stepDay = (dir) => {
    setIsAllTime(false);
    setSelectedDay((prev) => {
      const next = prev + dir;
      if (next < 1) return daysInSelectedMonth;
      if (next > daysInSelectedMonth) return 1;
      return next;
    });
  };

  return (
    <div className={`webgis-wrapper theme-${themeMode}`}>
      <div ref={mapContainerRef} className="map-canvas" />

      {/* PANEL KIRI */}
      <div className={`floating-sidebar ${isSidebarOpen ? 'open' : 'collapsed'}`}>
        <div className="brand-header">
          <div className="brand-left">
            <div className="logo-group">
              <img src="./logo_itb.png" alt="ITB" className="brand-logo" onError={(e) => e.target.style.display = 'none'} />
              <img src="./logo_3jari.png" alt="3 Jari" className="brand-logo" onError={(e) => e.target.style.display = 'none'} />
            </div>
            <h1 className="papwanas-title">PAPWANAS</h1>
          </div>
          <button
            className="icon-btn"
            onClick={() => setIsSidebarOpen(!isSidebarOpen)}
            title={isSidebarOpen ? 'Tutup Panel' : 'Buka Panel'}
          >
            {isSidebarOpen ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}
          </button>
        </div>

        {isSidebarOpen && (
          <div className="sidebar-body scrollable-panel">
            <div className="utility-bar">
              <div className="font-controls">
                <span>Font:</span>
                <button onClick={() => setFontScale(s => Math.max(0.72, +(s - 0.05).toFixed(2)))}>A-</button>
                <button onClick={() => setFontScale(0.85)}>100%</button>
                <button onClick={() => setFontScale(s => Math.min(1.10, +(s + 0.05).toFixed(2)))}>A+</button>
              </div>
              <button className="theme-toggle-btn" onClick={handleToggleTheme}>
                {themeMode === 'day' ? <><Moon size={12} /> Night</> : <><Sun size={12} /> Day</>}
              </button>
            </div>

            {/* Filter 7 Kabupaten */}
            <div className="control-group">
              <div className="label-row">
                <label><Filter size={12} /> Kabupaten ({selectedRegencies.length}/7)</label>
                <div className="mini-btn-group">
                  <button onClick={() => setSelectedRegencies(REGENCIES)}>Semua Kab.</button>
                  <button onClick={() => setSelectedRegencies([])}>Bersihkan</button>
                </div>
              </div>
              <div className="regency-grid">
                {REGENCIES.map(kab => (
                  <label key={kab} className="layer-item compact">
                    <input
                      type="checkbox"
                      checked={selectedRegencies.includes(kab)}
                      onChange={() => setSelectedRegencies(prev =>
                        prev.includes(kab) ? prev.filter(x => x !== kab) : [...prev, kab]
                      )}
                    />
                    <span>Kab. {kab}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Filter Kelas Bahaya */}
            <div className="control-group">
              <label>Filter Kelas Bahaya (ALL / 1 - 5)</label>
              <select value={selectedClassFilter} onChange={(e) => setSelectedClassFilter(e.target.value)} className="modern-select">
                <option value="ALL">ALL (Semua Kelas 1 - 5)</option>
                {[5, 4, 3, 2, 1].map(k => (
                  <option key={k} value={String(k)}>Kelas {k} - {HAZARD_CLASSES[k].short}</option>
                ))}
              </select>
            </div>

            {/* Layer Utama & Transparansi */}
            <div className="control-group">
              <label><Layers size={12} /> Transparansi Layer & Data</label>
              <div className="layer-list">
                <div className="layer-card">
                  <label className="layer-item">
                    <input type="checkbox" checked={showHazard} onChange={() => setShowHazard(!showHazard)} />
                    <span>Kelas Bahaya Gabungan</span>
                  </label>
                  <input type="range" min="0" max="1" step="0.05" value={hazardOpacity} onChange={(e) => setHazardOpacity(Number(e.target.value))} className="opacity-slider" />
                </div>

                <div className="layer-card">
                  <label className="layer-item">
                    <input type="checkbox" checked={showHotspot} onChange={() => setShowHotspot(!showHotspot)} />
                    <span>Hotspot (Model & Validasi 2026)</span>
                  </label>
                  <input type="range" min="0" max="1" step="0.05" value={hotspotOpacity} onChange={(e) => setHotspotOpacity(Number(e.target.value))} className="opacity-slider" />
                </div>

                <div className="layer-card">
                  <label className="layer-item">
                    <input type="checkbox" checked={showBoundary} onChange={() => setShowBoundary(!showBoundary)} />
                    <span>Batas Wilayah Administratif</span>
                  </label>
                  <input type="range" min="0" max="1" step="0.05" value={boundaryOpacity} onChange={(e) => setBoundaryOpacity(Number(e.target.value))} className="opacity-slider" />
                </div>

                {PARAMETERS_META.map(p => (
                  <div key={p.id} className="layer-card">
                    <label className="layer-item">
                      <input
                        type="checkbox"
                        checked={Boolean(activeParams[p.id])}
                        onChange={() => handleToggleParameter(p)}
                      />
                      <span>{p.name}</span>
                    </label>
                    {activeParams[p.id] && (
                      <input
                        type="range" min="0" max="1" step="0.05"
                        value={paramOpacities[p.id]}
                        onChange={(e) => setParamOpacities(prev => ({ ...prev, [p.id]: Number(e.target.value) }))}
                        className="opacity-slider"
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Ringkasan Bobot Desimal */}
            <div className="weight-box">
              <strong>Bobot Desimal (Sintesis 8 Literatur = 1.00)</strong>
              <p>TL: 0.27 | Gambut: 0.25 | Akses: 0.20</p>
              <p>CH: 0.13 | Suhu: 0.09 | Slope: 0.06</p>
            </div>

            {/* Legenda Kelas Bahaya Terpadu */}
            <div className="embedded-legend">
              <h4>Legenda Kelas Bahaya (1 - 5)</h4>
              {[5, 4, 3, 2, 1].map(k => (
                <div key={k} className="legend-item">
                  <span className="dot" style={{ background: HAZARD_CLASSES[k].color }}></span>
                  <span>{HAZARD_CLASSES[k].label}</span>
                </div>
              ))}
            </div>

            {/* 2 TOMBOL PANEL KHUSUS: CARA PEMBOBOTAN & DATA METODOLOGI */}
            <div className="doc-panel-buttons">
              <button className="disclaimer-btn secondary" onClick={() => setActiveInfoModal('weighting')}>
                <Scale size={13} /> Cara Pembobotan (8 Literatur)
              </button>
              <button className="disclaimer-btn" onClick={() => setActiveInfoModal('methodology')}>
                <Database size={13} /> Data & Metodologi PjBL
              </button>
            </div>
          </div>
        )}
      </div>

      {/* POP-UP LEGENDA PARAMETER OTOMATIS */}
      {popupParamLegend && (
        <div className="param-legend-popup">
          <div className="popup-header">
            <span>Legenda: {popupParamLegend.name}</span>
            <button onClick={() => setPopupParamLegend(null)}><X size={13} /></button>
          </div>
          <div className="popup-body">
            {popupParamLegend.items.map((it, idx) => (
              <div key={idx} className="legend-item">
                <span className="dot" style={{ background: it.color, border: '1px solid #94a3b8' }}></span>
                <span>{it.label}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* PANEL KANAN: TAB ANALISIS DAMPAK & TAB VALIDASI AUC */}
      <div className={`right-dashboard ${isRightPanelOpen ? 'open' : 'collapsed'}`}>
        <div className="stat-card scrollable-panel">
          <div className="stat-header-row">
            <div className="stat-header">
              <BarChart3 size={14} />
              <span>ANALISIS DAMPAK & VALIDASI</span>
            </div>
            <button className="toggle-right-btn" onClick={() => setIsRightPanelOpen(!isRightPanelOpen)}>
              {isRightPanelOpen ? 'Tutup' : 'Buka'}
            </button>
          </div>

          {isRightPanelOpen && (
            <>
              {/* Navigasi Tab Panel Kanan */}
              <div className="right-tabs">
                <button
                  className={`right-tab-btn ${rightTab === 'impact' ? 'active' : ''}`}
                  onClick={() => setRightTab('impact')}
                >
                  <ShieldAlert size={12} /> Panel Analisis Dampak
                </button>
                <button
                  className={`right-tab-btn ${rightTab === 'validation' ? 'active' : ''}`}
                  onClick={() => setRightTab('validation')}
                >
                  <BarChart3 size={12} /> Validasi & Kurva AUC
                </button>
              </div>

              {/* TAB 1: PANEL ANALISIS DAMPAK KARHUTLA (SESUAI KAK GD4103) */}
              {rightTab === 'impact' && (
                <div className="tab-content-stack">
                  <div className="kpi-grid-4">
                    <div className="stat-box high">
                      <span className="stat-label">Zona Bahaya 4 & 5</span>
                      <strong className="stat-value">{Math.round(dashboardStats.highArea).toLocaleString()} ha</strong>
                    </div>
                    <div className="stat-box med">
                      <span className="stat-label">Konsentrasi Titik Api</span>
                      <strong className="stat-value">{dashboardStats.highHsPct}%</strong>
                    </div>
                    <div className="stat-box low">
                      <span className="stat-label">Potensi Emisi Karbon</span>
                      <strong className="stat-value">{(dashboardStats.potentialCarbonEmissionTon / 1e6).toFixed(2)} Jt tCO₂e</strong>
                    </div>
                    <div className="stat-box low">
                      <span className="stat-label">Porsi Luas Kritis</span>
                      <strong className="stat-value">{dashboardStats.highAreaPct}%</strong>
                    </div>
                  </div>

                  {/* Matriks Rantai Dampak Karhutla (Sesuai KAK Halaman 6–8) */}
                  <div className="impact-box">
                    <div className="impact-title">
                      <Flame size={13} /> Rantai Dampak Spasial Wilayah Aktif
                    </div>
                    <div className="impact-chain-list">
                      <div className="chain-item">
                        <strong>1. Ekosistem & Lahan Gambut (Bobot 25%):</strong>
                        <span>
                          {' '}Sebanyak <b>{Math.round(dashboardStats.areaByClass[5]).toLocaleString()} ha</b> zona Sangat Tinggi dan <b>{Math.round(dashboardStats.areaByClass[4]).toLocaleString()} ha</b> zona Tinggi rentan mengalami kebakaran permukaan hingga kebakaran gambut bawah tanah yang membara lama.
                        </span>
                      </div>
                      <div className="chain-item">
                        <strong>2. Emisi Gas Rumah Kaca & Kualitas Udara:</strong>
                        <span>
                          {' '}Potensi pelepasan hingga <b>{dashboardStats.potentialCarbonEmissionTon.toLocaleString()} ton CO₂e</b> disertai peningkatan konsentrasi partikulat <b>PM2.5</b> dan kabut asap lintas kabupaten.
                        </span>
                      </div>
                      <div className="chain-item">
                        <strong>3. Permukiman, Kesehatan & Aksesibilitas (Bobot 20%):</strong>
                        <span>
                          {' '}Konsentrasi <b>{dashboardStats.highHs.toLocaleString()} titik api</b> di kelas 4–5 mengancam permukiman di koridor jalan utama, memicu risiko <b>ISPA</b>, serta menurunkan jarak pandang transportasi darat, laut, dan udara.
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Alat Inspeksi Dampak Lokal (Titik / Poligon) */}
                  <div className="inspect-box">
                    <div className="inspect-title"><Crosshair size={12} /> Analisis Dampak Area Lokal (Titik / Poligon)</div>
                    <div className="draw-btn-row">
                      <button
                        className={`mode-btn ${drawMode === 'POINT' ? 'active' : ''}`}
                        onClick={() => setDrawMode('POINT')}
                      >
                        <Crosshair size={11} /> Pilih Titik
                      </button>
                      <button
                        className={`mode-btn ${drawMode === 'POLYGON' ? 'active' : ''}`}
                        onClick={startPolygonDraw}
                      >
                        <Pentagon size={11} /> Gambar Poligon
                      </button>
                      <button
                        className="mode-btn clear"
                        onClick={() => { drawnItemsRef.current?.clearLayers(); setSpatialAnalysis(null); }}
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>

                    {spatialAnalysis ? (
                      <div className="analysis-result">
                        {spatialAnalysis.type === 'POINT' ? (
                          <p>Koordinat Titik: <b>{spatialAnalysis.coords}</b></p>
                        ) : (
                          <>
                            <p>Luas Poligon Terdampak: <b>{Number(spatialAnalysis.areaHa).toLocaleString()} ha</b></p>
                            <p>Jumlah Hotspot di Poligon: <b>{spatialAnalysis.hotspotCount} titik</b> | Est. Emisi: <b>{spatialAnalysis.estCarbonTon.toLocaleString()} tCO₂e</b></p>
                          </>
                        )}
                        <p>
                          Kelas Bahaya Dominan: <b>{spatialAnalysis.dominantClass ? `Kelas ${spatialAnalysis.dominantClass} (${HAZARD_CLASSES[spatialAnalysis.dominantClass].short})` : 'Di luar zona daratan'}</b>
                        </p>
                        <p className="impact-detail"><b>Evaluasi Dampak Lokal:</b> {spatialAnalysis.impactText}</p>
                      </div>
                    ) : (
                      <p className="inspect-hint">
                        {drawMode === 'POINT'
                          ? 'Klik satu titik pada peta untuk membaca kelas bahaya dan evaluasi dampak lokalnya.'
                          : 'Gambar poligon pada peta untuk menghitung luas terdampak, jumlah hotspot, dan estimasi emisi karbon.'}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 2: PANEL VALIDASI & KURVA ROC/AUC */}
              {rightTab === 'validation' && (
                <div className="tab-content-stack">
                  <div className="kpi-grid-4">
                    <div className="stat-box high">
                      <span className="stat-label">Nilai AUC (5 → 1)</span>
                      <strong className="stat-value">{dashboardStats.auc.toFixed(3)}</strong>
                    </div>
                    <div className="stat-box med">
                      <span className="stat-label">% Hotspot Kelas 4 & 5</span>
                      <strong className="stat-value">{dashboardStats.highHsPct}%</strong>
                    </div>
                    <div className="stat-box low">
                      <span className="stat-label">Total Sel Hotspot</span>
                      <strong className="stat-value">{dashboardStats.totHs.toLocaleString()}</strong>
                    </div>
                    <div className="stat-box low">
                      <span className="stat-label">Total Luas Wilayah</span>
                      <strong className="stat-value">{(dashboardStats.totArea / 1e6).toFixed(2)} Jt ha</strong>
                    </div>
                  </div>

                  {/* Grafik Kurva ROC / AUC Kumulatif (Kelas 5 -> 1) */}
                  <div className="validation-list">
                    <div className="val-header">Kurva Validasi ROC / AUC (Kumulatif Kelas 5 → 1):</div>
                    <svg viewBox="0 0 260 135" className="auc-svg-chart">
                      {/* Grid & Sumbu */}
                      <line x1="32" y1="10" x2="32" y2="110" stroke="#94a3b8" strokeWidth="1" />
                      <line x1="32" y1="110" x2="245" y2="110" stroke="#94a3b8" strokeWidth="1" />
                      {/* Garis Referensi Acak (AUC = 0.500) */}
                      <line x1="32" y1="110" x2="245" y2="10" stroke="#cbd5e1" strokeWidth="1" strokeDasharray="4 3" />
                      {/* Kurva Model PAPWANAS */}
                      <polyline
                        fill="none"
                        stroke="#ff3131"
                        strokeWidth="2.5"
                        points={dashboardStats.curvePoints
                          .map(pt => `${32 + (pt.x / 100) * 213},${110 - (pt.y / 100) * 100}`)
                          .join(' ')}
                      />
                      {dashboardStats.curvePoints.map((pt, i) => {
                        const cx = 32 + (pt.x / 100) * 213;
                        const cy = 110 - (pt.y / 100) * 100;
                        return (
                          <g key={i}>
                            <circle cx={cx} cy={cy} r="3" fill="#ff3131" stroke="#ffffff" strokeWidth="1" />
                          </g>
                        );
                      })}
                      <text x="138" y="128" fontSize="8" fill="#64748b" textAnchor="middle">Kumulatif % Luas Wilayah (Kelas 5 → 1)</text>
                      <text x="10" y="60" fontSize="8" fill="#64748b" textAnchor="middle" transform="rotate(-90 10 60)">% Hotspot</text>
                      <text x="175" y="42" fontSize="9" fontWeight="bold" fill="#ff3131">AUC = {dashboardStats.auc.toFixed(3)}</text>
                    </svg>
                  </div>

                  {/* Tabel Validasi 5 Kelas */}
                  <div className="validation-list">
                    <div className="val-header">Distribusi Luas & Hotspot per Kelas (1 - 5):</div>
                    {[1, 2, 3, 4, 5].map(k => {
                      const luas = Math.round(dashboardStats.areaByClass[k]);
                      const pctL = dashboardStats.totArea > 0 ? ((luas / dashboardStats.totArea) * 100).toFixed(2) : '0.00';
                      const hs = dashboardStats.hsByClass[k];
                      const pctH = dashboardStats.totHs > 0 ? ((hs / dashboardStats.totHs) * 100).toFixed(2) : '0.00';
                      return (
                        <div key={k} className="val-row">
                          <span className="val-dot" style={{ background: HAZARD_CLASSES[k].color }} />
                          <span className="val-name">K{k} ({HAZARD_CLASSES[k].short})</span>
                          <span className="val-metric">{pctL}% Luas | {pctH}% HS</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <button className="csv-btn" onClick={handleDownloadCsv}>
                <Download size={12} /> Unduh Tabel Validasi per Kelas (CSV)
              </button>
            </>
          )}
        </div>
      </div>

      {/* SLIDEBAR TIMELINE ALA SIPONGI+ */}
      <div className="sipongi-timeline-bar">
        <button
          className={`all-time-chip ${isAllTime ? 'active' : ''}`}
          onClick={() => setIsAllTime(!isAllTime)}
          title="Tampilkan semua data atau filter per tanggal"
        >
          {isAllTime ? 'SEMUA' : 'FILTER'}
        </button>

        <div className="date-spinners">
          <div className="spinner-col">
            <button onClick={() => stepYear(1)} aria-label="Tahun Berikutnya"><ChevronUp size={15} /></button>
            <span className="spinner-val">{selectedYear}</span>
            <button onClick={() => stepYear(-1)} aria-label="Tahun Sebelumnya"><ChevronDown size={15} /></button>
          </div>
          <div className="spinner-col">
            <button onClick={() => stepMonth(1)} aria-label="Bulan Berikutnya"><ChevronUp size={15} /></button>
            <span className="spinner-val">{MONTHS_SHORT[selectedMonthIdx]}</span>
            <button onClick={() => stepMonth(-1)} aria-label="Bulan Sebelumnya"><ChevronDown size={15} /></button>
          </div>
          <div className="spinner-col">
            <button onClick={() => stepDay(1)} aria-label="Tanggal Berikutnya"><ChevronUp size={15} /></button>
            <span className="spinner-val">{String(selectedDay).padStart(2, '0')}</span>
            <button onClick={() => stepDay(-1)} aria-label="Tanggal Sebelumnya"><ChevronDown size={15} /></button>
          </div>
        </div>

        <div className="ruler-slider-area">
          <div className="ruler-track-wrap">
            <div
              className="ruler-progress-fill"
              style={{ width: `${((selectedDay - 1) / (daysInSelectedMonth - 1)) * 100}%` }}
            />
            <input
              type="range"
              min={1}
              max={daysInSelectedMonth}
              value={selectedDay}
              onChange={(e) => {
                setIsAllTime(false);
                setSelectedDay(Number(e.target.value));
              }}
              className="sipongi-range-input"
            />
          </div>

          <div className="ruler-ticks">
            {Array.from({ length: daysInSelectedMonth }, (_, i) => i + 1).map((d) => (
              <div
                key={d}
                className={`tick-item ${selectedDay === d && !isAllTime ? 'current' : ''}`}
                onClick={() => { setIsAllTime(false); setSelectedDay(d); }}
              >
                <div className="tick-sub-marks">
                  <span className="major-mark" />
                  <span className="minor-mark" />
                  <span className="minor-mark" />
                </div>
                <span className="tick-num">{d}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="timeline-badge-count">
          {filteredHotspots.length.toLocaleString()} HS
        </div>
      </div>

      {/* BASEMAP SWITCHER KANAN BAWAH */}
      <div className="basemap-switcher">
        <button className="reset-btn" onClick={() => mapInstanceRef.current?.setView([-1.95, 133.2], 7)} title="Reset Wilayah">
          <Maximize2 size={14} />
        </button>
        <div className="basemap-pills">
          <MapIcon size={13} className="basemap-icon" />
          {Object.entries(BASEMAPS).map(([key, item]) => (
            <button
              key={key}
              className={`pill-btn ${activeBasemap === key ? 'active' : ''}`}
              onClick={() => handleBasemapChange(key)}
            >
              {item.name}
            </button>
          ))}
        </div>
      </div>

      {/* PANEL MODAL 1: CARA PEMBOBOTAN (SINTESIS 8 LITERATUR + SIMULATOR ON-THE-FLY) */}
      {activeInfoModal === 'weighting' && (
        <div className="modal-overlay" onClick={() => setActiveInfoModal(null)}>
          <div className="modal-box wide-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header-bar">
              <h3><Scale size={16} /> Pembobotan Parameter Bahaya Karhutla (Sintesis 8 Literatur)</h3>
              <button className="modal-close-x" onClick={() => setActiveInfoModal(null)}><X size={16} /></button>
            </div>

            <div className="modal-scroll-content">
              <div className="formula-banner">
                <strong>Rumus Weighted Overlay:</strong>
                <code>Bahaya = 0,06(Slope) + 0,25(Gambut) + 0,27(TL) + 0,13(CH) + 0,09(Suhu) + 0,20(Akses)</code>
                <small>
                  Setiap parameter diskor 1 (paling tidak rawan) s.d. 5 (paling rawan). Hasil akhir (1,00–5,00) dibagi dengan interval 0,80:
                  1,00–1,80 (Sangat Rendah); 1,81–2,60 (Rendah); 2,61–3,40 (Sedang); 3,41–4,20 (Tinggi); 4,21–5,00 (Sangat Tinggi).
                </small>
              </div>

              {/* Simulasi Perhitungan Skor On-the-Fly */}
              <div className="sim-box">
                <div className="sim-title"><Sliders size={13} /> Simulasi Perhitungan Skor On-the-Fly (Uji Bobot)</div>
                <div className="sim-grid">
                  {[
                    { key: 'lulc', label: 'Tutupan Lahan (0,27)' },
                    { key: 'peat', label: 'Gambut (0,25)' },
                    { key: 'access', label: 'Aksesibilitas (0,20)' },
                    { key: 'rain', label: 'Curah Hujan (0,13)' },
                    { key: 'temp', label: 'Suhu Udara (0,09)' },
                    { key: 'slope', label: 'Slope (0,06)' }
                  ].map(item => (
                    <div key={item.key} className="sim-control">
                      <span>{item.label}: <b>Skor {simScores[item.key]}</b></span>
                      <input
                        type="range" min="1" max="5" step="1"
                        value={simScores[item.key]}
                        onChange={(e) => setSimScores(prev => ({ ...prev, [item.key]: Number(e.target.value) }))}
                        className="opacity-slider"
                      />
                    </div>
                  ))}
                </div>
                <div className="sim-result-bar" style={{ borderLeft: `5px solid ${HAZARD_CLASSES[simulatedResult.kelas].color}` }}>
                  Skor Akhir: <b>{simulatedResult.score}</b> → <b>{HAZARD_CLASSES[simulatedResult.kelas].label}</b>
                </div>
              </div>

              {/* Tabel Normalisasi & Pembulatan Bobot */}
              <h4 className="modal-subhead">1. Hasil Normalisasi & Pembulatan Sisa Terbesar (8 Jurnal)</h4>
              <table className="doc-table">
                <thead>
                  <tr>
                    <th>Parameter</th>
                    <th>Jml Sumber</th>
                    <th>Rata-rata</th>
                    <th>Normalisasi</th>
                    <th>Bobot Akhir</th>
                  </tr>
                </thead>
                <tbody>
                  {SYNTHESIS_SUMMARY_TABLE.map((row, idx) => (
                    <tr key={idx}>
                      <td><b>{row.param}</b></td>
                      <td>{row.n}</td>
                      <td>{row.avg}</td>
                      <td>{row.norm}</td>
                      <td><b>{row.finalPct} ({row.dec})</b></td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* Tabel Rincian 8 Jurnal */}
              <h4 className="modal-subhead">2. Sintesis 8 Sumber Literatur & Sumber Ahli</h4>
              <table className="doc-table">
                <thead>
                  <tr>
                    <th>No</th>
                    <th>Jurnal & Lokasi Studi</th>
                    <th>Bobot Parameter Relevan</th>
                    <th>Dasar Penentuan Bobot</th>
                  </tr>
                </thead>
                <tbody>
                  {LITERATURE_SYNTHESIS.map(j => (
                    <tr key={j.id}>
                      <td>{j.id}</td>
                      <td><b>{j.cite}</b></td>
                      <td>{j.weights}</td>
                      <td>{j.method}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="notes-callout">
                <strong>Catatan Metodologis Sintesis:</strong>
                <ul>
                  <li>Bobot dinormalisasi ulang pada tiap jurnal berdasarkan parameter yang dipakai model sebelum dirata-ratakan agar jurnal berparameter banyak tidak mengecilkan bobot parameter kelompok.</li>
                  <li>Satu jurnal (Saputri dkk., 2026) dikeluarkan karena bobot ditentukan subjektif tanpa AHP maupun penilaian pakar.</li>
                  <li>Jika dikonversi ke matriks perbandingan berpasangan (aᵢⱼ = wᵢ / wⱼ), matriks sintesis ini konsisten sempurna (CR = 0).</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PANEL MODAL 2: DATA & METODOLOGI (SESUAI KAK PJBL SIG 2026) */}
      {activeInfoModal === 'methodology' && (
        <div className="modal-overlay" onClick={() => setActiveInfoModal(null)}>
          <div className="modal-box wide-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header-bar">
              <h3><Database size={16} /> Data Dasar & Metodologi Pemodelan (PjBL GD4103 ITB)</h3>
              <button className="modal-close-x" onClick={() => setActiveInfoModal(null)}><X size={16} /></button>
            </div>

            <div className="modal-scroll-content">
              <div className="formula-banner">
                <strong>Alur Pemodelan Spasial Karhutla Papua Barat:</strong>
                <small>
                  Faktor Pemicu & Kerentanan Lahan (6 Parameter) → Penyeragaman Sistem Proyeksi <b>EPSG:32753 (UTM 53S, resolusi 375 m)</b> →
                  Weighted Overlay → Validasi Kurva ROC/AUC Titik Api (<b>AUC = 0,837</b>) → Analisis Dampak Ekologis, Emisi Karbon & Infrastruktur.
                </small>
              </div>

              <h4 className="modal-subhead">1. Inventaris Data Dasar & Pra-Pengolahan (Pre-processing)</h4>
              <table className="doc-table">
                <thead>
                  <tr>
                    <th>Parameter / Komponen</th>
                    <th>Sumber Data</th>
                    <th>Resolusi / Format</th>
                    <th>Tahap Pengolahan</th>
                  </tr>
                </thead>
                <tbody>
                  {DATA_INVENTORY.map((d, idx) => (
                    <tr key={idx}>
                      <td><b>{d.param}</b></td>
                      <td>{d.source}</td>
                      <td>{d.res}</td>
                      <td>{d.prep}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <h4 className="modal-subhead">2. Tahapan Metodologi Kerja (Sesuai KAK PjBL SIG 2026)</h4>
              <div className="method-steps-grid">
                <div className="step-card">
                  <strong>Tahap 1 — Penyiapan & Reklasifikasi</strong>
                  <p>Seluruh layer parameter diseragamkan ke grid 375 m (EPSG:32753) dan direklasifikasi menjadi skor kerentanan 1–5.</p>
                </div>
                <div className="step-card">
                  <strong>Tahap 2 — Integrasi Weighted Overlay</strong>
                  <p>Penggabungan 6 parameter menggunakan bobot sintesis 8 literatur menghasilkan peta indeks bahaya kontinu (1,00–5,00) dan 5 kelas bahaya.</p>
                </div>
                <div className="step-card">
                  <strong>Tahap 3 — Validasi Model (ROC/AUC)</strong>
                  <p>Uji akurasi spasial menggunakan 13.184 sel hotspot historis; 95,32% hotspot berada pada kelas Tinggi & Sangat Tinggi dengan nilai AUC 0,837.</p>
                </div>
                <div className="step-card">
                  <strong>Tahap 4 — Analisis Dampak & WebGIS</strong>
                  <p>Evaluasi luas terdampak per kabupaten, potensi emisi karbon gambut/hutan, dampak kabut asap & ISPA, serta publikasi interaktif berbasis WebGIS.</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}