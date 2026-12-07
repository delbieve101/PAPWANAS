import React, { useEffect, useRef, useState, useMemo } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
window.type = true;
import 'leaflet-draw';
import 'leaflet-draw/dist/leaflet.draw.css';
import * as turf from '@turf/turf';
import {
  Layers, Map as MapIcon, Filter, Maximize2,
  ChevronLeft, ChevronRight, BarChart3, Crosshair, Download,
  Pentagon, Trash2, X, ChevronUp, ChevronDown,
  Scale, Database, Flame, ShieldAlert, Sliders, Hand, Calendar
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
    name: 'OpenStreetMap',
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap'
  }
};

// 2. KONSTANTA WILAYAH & BOBOT SINTESIS 8 LITERATUR
const REGENCIES = [
  'Manokwari', 'Manokwari Selatan', 'Pegunungan Arfak',
  'Teluk Wondama', 'Teluk Bintuni', 'Fakfak', 'Kaimana'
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

const DATA_INVENTORY = [
  {
    param: 'Titik Api & Validasi Model',
    source: 'NASA FIRMS (VIIRS 375 m) & SiPongi KLHK',
    res: '375 m | Atribut AQC_Date',
    prep: 'Validasi model dengan Kurva ROC/AUC (Success Rate 2022–2025 & Prediction Rate 2026).'
  },
  {
    param: 'Tutupan / Penggunaan Lahan (27%)',
    source: 'MapBiomas Indonesia 4.1',
    res: '30 m → Reproject 375 m',
    prep: 'Pengelompokan 9 kelas tutupan lahan (Hutan, Mangrove, Pemukiman, Sungai, Danau, Laut, Sawit, Sawah, Gambut) & skoring.'
  },
  {
    param: 'Lahan Gambut (25%)',
    source: 'GFW Indonesia Peat Lands / KHG',
    res: 'Vektor → Raster 375 m',
    prep: 'Skoring biner: Gambut (skor = 5) vs Non-Gambut (skor = 1) sesuai kerentanan hidrologis.'
  },
  {
    param: 'Aksesibilitas Jarak Jalan (20%)',
    source: 'OpenStreetMap (OSM) & RBI BIG',
    res: 'Euclidean Distance (m)',
    prep: 'Perhitungan jarak dari jaringan jalan (0–500 m s.d. > 5 km) & reklasifikasi skor kedekatan aktivitas manusia.'
  },
  {
    param: 'Curah Hujan (13%)',
    source: 'CHIRPS V3 Daily Precipitation (2022–2025)',
    res: '0,05° (~5,5 km) → 375 m',
    prep: 'Agregasi curah hujan harian, resampling ke EPSG:32753, dan reklasifikasi 1–5 (0–18 mm/hari).'
  },
  {
    param: 'Suhu Udara (9%)',
    source: 'ERA5-Land Reanalysis (2022–2025)',
    res: '0,1° (~9 km) → 375 m',
    prep: 'Ekstraksi suhu udara 2m (°C), resampling ke grid 375 m, dan skoring kerentanan termal (0–35 °C).'
  },
  {
    param: 'Kemiringan Lereng / Slope (6%)',
    source: 'DEMNAS (BIG)',
    res: '8 m → 375 m',
    prep: 'Turunan kemiringan lereng (%), penyeragaman proyeksi UTM Zona 53S (EPSG:32753), dan skoring 1–5.'
  }
];

const BASELINE_CLASS_STATS = {
  1: { luasHa: 1419118, sel: 100915, hs: 356, pctLuas: 23.76, pctHs: 2.70 },
  2: { luasHa: 2847953, sel: 202521, hs: 120, pctLuas: 47.67, pctHs: 0.91 },
  3: { luasHa: 1312187, sel: 93307, hs: 141, pctLuas: 21.97, pctHs: 1.07 },
  4: { luasHa: 372692, sel: 26502, hs: 4168, pctLuas: 6.24, pctHs: 31.61 },
  5: { luasHa: 21866, sel: 1555, hs: 8399, pctLuas: 0.37, pctHs: 63.71 }
};

// 9 KELAS TUTUPAN LAHAN RESMI SESUAI DATA & LEGENDA SKOR BARU
const LULC_CLASSES_9 = [
  { code: 1, name: '1 - Hutan', color: '#1b5e20', score: 4, scoreLabel: 'Skor 4 - Hutan alam lahan kering' },
  { code: 2, name: '2 - Mangrove', color: '#00bfa5', score: 3, scoreLabel: 'Skor 3 - Pertanian, perkebunan, hutan rawa dan mangrove' },
  { code: 3, name: '3 - Pemukiman', color: '#e53935', score: 2, scoreLabel: 'Skor 2 - Lahan terbuka dan permukiman' },
  { code: 4, name: '4 - Sungai', color: '#29b6f6', score: 1, scoreLabel: 'Skor 1 - Badan air' },
  { code: 5, name: '5 - Danau', color: '#0288d1', score: 1, scoreLabel: 'Skor 1 - Badan air' },
  { code: 6, name: '6 - Laut', color: '#1a237e', score: 1, scoreLabel: 'Skor 1 - Badan air' },
  { code: 7, name: '7 - Sawit', color: '#ef6c00', score: 3, scoreLabel: 'Skor 3 - Pertanian, perkebunan, hutan rawa dan mangrove' },
  { code: 8, name: '8 - Sawah', color: '#c0ca33', score: 3, scoreLabel: 'Skor 3 - Pertanian, perkebunan, hutan rawa dan mangrove' },
  { code: 9, name: '9 - Gambut', color: '#5d4037', score: 5, scoreLabel: 'Skor 5 - Vegetasi terbuka' }
];

function extractRawAttrValue(props) {
  if (!props) return null;
  const candidateKeys = [
    'kelas', 'KELAS', 'Kelas',
    'skor', 'SKOR', 'Skor',
    'nilai', 'NILAI', 'Nilai',
    'gridcode', 'GRIDCODE',
    'DN', 'dn',
    'VALUE', 'value',
    'kode', 'KODE'
  ];
  for (const key of candidateKeys) {
    if (props[key] !== undefined && props[key] !== null && String(props[key]).trim() !== '') {
      return Number(props[key]);
    }
  }
  return null;
}

function resolveLulcInfo(props) {
  const rawCode = extractRawAttrValue(props);
  const found = LULC_CLASSES_9.find(c => c.code === rawCode);
  if (found) return found;

  return {
    code: rawCode ?? 1,
    name: `Kelas TL (${rawCode ?? '-'})`,
    color: '#64748b',
    score: 1,
    scoreLabel: 'Skor 1'
  };
}

function getLulcScoreColor(score) {
  if (score === 5) return '#d73027';
  if (score === 4) return '#fc8d59';
  if (score === 3) return '#fee08b';
  if (score === 2) return '#91cf60';
  return '#1a9850';
}

function bboxesOverlap(b1, b2) {
  return !(b2[0] > b1[2] || b2[2] < b1[0] || b2[1] > b1[3] || b2[3] < b1[1]);
}

function buildRoadBufferGeoJSON(roadGeojson, boundaryFeatures) {
  if (!roadGeojson?.features?.length) return null;

  const lineFeatures = roadGeojson.features.filter(f =>
    f.geometry?.type === 'LineString' || f.geometry?.type === 'MultiLineString'
  );
  if (lineFeatures.length === 0) return null;

  const simplifiedLines = lineFeatures.map(f => {
    try {
      return turf.simplify(f, { tolerance: 0.0025, highQuality: false });
    } catch {
      return f;
    }
  });
  const fcLines = turf.featureCollection(simplifiedLines);

  const rings = [
    { skor: 2, distKm: 5.0, label: '2 - 5 km (Rendah)' },
    { skor: 3, distKm: 2.0, label: '1 - 2 km (Sedang)' },
    { skor: 4, distKm: 1.0, label: '500 - 1.000 m (Tinggi)' },
    { skor: 5, distKm: 0.5, label: '0 - 500 m (Sangat Tinggi)' }
  ];

  const outputFeatures = [];

  if (boundaryFeatures?.length) {
    boundaryFeatures.forEach(bf => {
      if (bf.geometry?.type === 'Polygon' || bf.geometry?.type === 'MultiPolygon') {
        outputFeatures.push({
          type: 'Feature',
          properties: { skor: 1, nilai_label: '> 5 km (Sangat Rendah)' },
          geometry: bf.geometry
        });
      }
    });
  }

  for (const r of rings) {
    try {
      const buffered = turf.buffer(fcLines, r.distKm, { units: 'kilometers', steps: 6 });
      if (buffered?.features?.length) {
        buffered.features.forEach(bf => {
          if (bf?.geometry) {
            outputFeatures.push({
              type: 'Feature',
              properties: { skor: r.skor, nilai_label: r.label },
              geometry: bf.geometry
            });
          }
        });
      }
    } catch {
      // Skip invalid segment
    }
  }

  return { type: 'FeatureCollection', features: outputFeatures };
}

const MONTHS_SHORT = [
  'JAN', 'FEB', 'MAR', 'APR', 'MEI', 'JUN',
  'JUL', 'AGU', 'SEP', 'OKT', 'NOV', 'DES'
];

const HAZARD_CLASSES = {
  5: {
    label: '5 - Sangat Tinggi (4,21-5,00)',
    short: 'Sangat Tinggi',
    color: '#d73027',
    impact: 'Potensi paparan penyalaan api ekstrem pada gambut bawah permukaan serta risiko paparan asap dan kebakaran di zona permukiman dan jaringan jalan.'
  },
  4: {
    label: '4 - Tinggi (3,41-4,20)',
    short: 'Tinggi',
    color: '#fc8d59',
    impact: 'Potensi paparan penjalaran api cepat pada semak belukar, lahan terbuka, dan koridor dekat jalan; berpotensi menurunkan jarak pandang transportasi.'
  },
  3: {
    label: '3 - Sedang (2,61-3,40)',
    short: 'Sedang',
    color: '#fee08b',
    impact: 'Potensi paparan moderat saat anomali kemarau (El Niño) pada zona pertanian/perkebunan warga apabila terjadi aktivitas pembukaan lahan dengan api.'
  },
  2: {
    label: '2 - Rendah (1,81-2,60)',
    short: 'Rendah',
    color: '#91cf60',
    impact: 'Kelembapan tajuk dan curah hujan relatif menjaga stabilitas ekosistem; potensi paparan terbatas pada koridor aktivitas manusia.'
  },
  1: {
    label: '1 - Sangat Rendah (1,00-1,80)',
    short: 'Sangat Rendah',
    color: '#1a9850',
    impact: 'Ekosistem hutan primer basah / badan air terjaga dengan tingkat potensi paparan api minimal.'
  }
};

// NAMA LAYER PARAMETER
const PARAMETERS_META = [
  {
    id: 'lulc',
    name: 'Tutupan Lahan',
    file: './data_tutupan_lahan.geojson',
    defaultColor: '#1b5e20',
    scoreItems: [
      { score: 5, color: '#d73027', label: 'Skor 5 - Vegetasi terbuka' },
      { score: 4, color: '#fc8d59', label: 'Skor 4 - Hutan alam lahan kering' },
      { score: 3, color: '#fee08b', label: 'Skor 3 - Pertanian, perkebunan, hutan rawa dan mangrove' },
      { score: 2, color: '#91cf60', label: 'Skor 2 - Lahan terbuka dan permukiman' },
      { score: 1, color: '#1a9850', label: 'Skor 1 - Badan air' }
    ],
    valueItems: LULC_CLASSES_9.map(c => ({ color: c.color, label: c.name }))
  },
  {
    id: 'peat',
    name: 'Gambut',
    file: './data_gambut.geojson',
    defaultColor: '#6d4c41',
    scoreItems: [
      { score: 5, color: '#d73027', label: 'Skor 5 - Sangat Rawan (Lahan Gambut)' },
      { score: 1, color: '#1a9850', label: 'Skor 1 - Tidak Rawan (Bukan Gambut)' }
    ],
    valueItems: [
      { color: '#5d4037', label: 'Lahan Gambut (Tanah Organik / KHG)' },
      { color: '#d7ccc8', label: 'Non-Gambut (Tanah Mineral)' }
    ]
  },
  {
    id: 'access',
    name: 'Jarak Jalan',
    file: './data_jarak_jalan.geojson',
    defaultColor: '#fc8d59',
    scoreItems: [
      { score: 5, color: '#d73027', label: 'Skor 5 - Sangat Rawan (0 – 500 m)' },
      { score: 4, color: '#fc8d59', label: 'Skor 4 - Rawan (500 – 1.000 m)' },
      { score: 3, color: '#fee08b', label: 'Skor 3 - Cukup Rawan (1.000 – 2.000 m)' },
      { score: 2, color: '#91cf60', label: 'Skor 2 - Kurang Rawan (2.000 – 5.000 m)' },
      { score: 1, color: '#1a9850', label: 'Skor 1 - Tidak Rawan (> 5.000 m)' }
    ],
    valueItems: [
      { color: '#7f2704', label: '0 – 500 m dari Jaringan Jalan' },
      { color: '#d94801', label: '500 – 1.000 m dari Jaringan Jalan' },
      { color: '#f16913', label: '1 – 2 km dari Jaringan Jalan' },
      { color: '#fdae6b', label: '2 – 5 km dari Jaringan Jalan' },
      { color: '#fee6ce', label: '> 5 km dari Jaringan Jalan' }
    ]
  },
  {
    id: 'rain',
    name: 'Curah Hujan',
    file: './data_curah_hujan.geojson',
    defaultColor: '#91cf60',
    scoreItems: [
      { score: 5, color: '#d73027', label: 'Skor 5 - Sangat Rawan (0 – 3,5 mm/hari)' },
      { score: 4, color: '#fc8d59', label: 'Skor 4 - Rawan (3,5 – 7,0 mm/hari)' },
      { score: 3, color: '#fee08b', label: 'Skor 3 - Cukup Rawan (7,0 – 10,5 mm/hari)' },
      { score: 2, color: '#91cf60', label: 'Skor 2 - Kurang Rawan (10,5 – 14,0 mm/hari)' },
      { score: 1, color: '#1a9850', label: 'Skor 1 - Tidak Rawan (14,0 – 18,0 mm/hari)' }
    ],
    valueItems: [
      { color: '#8c510a', label: '0 – 3,5 mm/hari (Sangat Kering)' },
      { color: '#d8b365', label: '3,5 – 7,0 mm/hari (Kering)' },
      { color: '#f6e8c3', label: '7,0 – 10,5 mm/hari (Menengah)' },
      { color: '#5ab4ac', label: '10,5 – 14,0 mm/hari (Basah)' },
      { color: '#01665e', label: '14,0 – 18,0 mm/hari (Sangat Basah)' }
    ]
  },
  {
    id: 'temp',
    name: 'Suhu Udara',
    file: './data_suhu_udara.geojson',
    defaultColor: '#f46d43',
    scoreItems: [
      { score: 5, color: '#d73027', label: 'Skor 5 - Sangat Rawan (25,0 – 35,0 °C)' },
      { score: 4, color: '#fc8d59', label: 'Skor 4 - Rawan (22,8 – 25,0 °C)' },
      { score: 3, color: '#fee08b', label: 'Skor 3 - Cukup Rawan (20,6 – 22,8 °C)' },
      { score: 2, color: '#91cf60', label: 'Skor 2 - Kurang Rawan (18,4 – 20,6 °C)' },
      { score: 1, color: '#1a9850', label: 'Skor 1 - Tidak Rawan (< 18,4 °C)' }
    ],
    valueItems: [
      { color: '#a50026', label: '25,0 – 35,0 °C (Sangat Panas)' },
      { color: '#f46d43', label: '22,8 – 25,0 °C (Panas)' },
      { color: '#fee08b', label: '20,6 – 22,8 °C (Hangat)' },
      { color: '#74add1', label: '18,4 – 20,6 °C (Sejuk)' },
      { color: '#313695', label: '< 18,4 °C (Dingin / Pegunungan)' }
    ]
  },
  {
    id: 'slope',
    name: 'Lereng',
    file: './data_lereng.geojson',
    defaultColor: '#fee08b',
    scoreItems: [
      { score: 5, color: '#d73027', label: 'Skor 5 - Sangat Rawan (0 – 8 %)' },
      { score: 4, color: '#fc8d59', label: 'Skor 4 - Rawan (8 – 15 %)' },
      { score: 3, color: '#fee08b', label: 'Skor 3 - Cukup Rawan (15 – 25 %)' },
      { score: 2, color: '#91cf60', label: 'Skor 2 - Kurang Rawan (25 – 45 %)' },
      { score: 1, color: '#1a9850', label: 'Skor 1 - Tidak Rawan (> 45 %)' }
    ],
    valueItems: [
      { color: '#006837', label: '0 – 8 % (Datar / Sangat Landai)' },
      { color: '#78c679', label: '8 – 15 % (Landai)' },
      { color: '#ffffcc', label: '15 – 25 % (Agak Curam)' },
      { color: '#fd8d3c', label: '25 – 45 % (Curam)' },
      { color: '#bd0026', label: '> 45 % (Sangat Curam / Terjal)' }
    ]
  }
];

function getScoreColor(s) {
  const num = Number(s);
  if (num >= 5) return '#d73027';
  if (num === 4) return '#fc8d59';
  if (num === 3) return '#fee08b';
  if (num === 2) return '#91cf60';
  return '#1a9850';
}

function extractPhysicalValue(paramId, props) {
  if (!props) return null;
  if (paramId === 'temp') {
    const v = props.suhu_mean ?? props.SUHU_MEAN ?? props.suhu ?? props.temp_mean;
    return v !== undefined && v !== null ? Number(v) : null;
  }
  if (paramId === 'rain') {
    const v = props.ch_mean ?? props.CH_MEAN ?? props.curah_mean ?? props.rain_mean;
    return v !== undefined && v !== null ? Number(v) : null;
  }
  if (paramId === 'slope') {
    const v = props.slope_mean ?? props.SLOPE_MEAN ?? props.lereng_mean;
    return v !== undefined && v !== null ? Number(v) : null;
  }
  return null;
}

function normalizeRawScore(paramId, props) {
  if (paramId === 'lulc') {
    const info = resolveLulcInfo(props);
    return info.score;
  }

  const raw = extractRawAttrValue(props);
  if (raw !== null && !isNaN(raw) && raw >= 1 && raw <= 5) {
    return Math.round(raw);
  }

  if (paramId === 'peat') {
    const isGambut = String(props?.layer_revi || '').toLowerCase() === 'gambut';
    return isGambut ? 5 : 1;
  }

  const phys = extractPhysicalValue(paramId, props);
  if (phys !== null && !isNaN(phys)) {
    if (paramId === 'temp') {
      if (phys >= 25.0) return 5;
      if (phys >= 22.8) return 4;
      if (phys >= 20.6) return 3;
      if (phys >= 18.4) return 2;
      return 1;
    }
    if (paramId === 'rain') {
      if (phys <= 3.5) return 5;
      if (phys <= 7.0) return 4;
      if (phys <= 10.5) return 3;
      if (phys <= 14.0) return 2;
      return 1;
    }
    if (paramId === 'slope') {
      if (phys <= 8) return 5;
      if (phys <= 15) return 4;
      if (phys <= 25) return 3;
      if (phys <= 45) return 2;
      return 1;
    }
  }

  if (paramId === 'access' && raw !== null && !isNaN(raw)) {
    if (raw <= 500) return 5;
    if (raw <= 1000) return 4;
    if (raw <= 2000) return 3;
    if (raw <= 5000) return 2;
    return 1;
  }
  return 1;
}

function getParameterFeatureStyle(paramId, feature, defaultColor, opacityVal, viewMode = 'nilai') {
  const props = feature?.properties || {};
  const score = normalizeRawScore(paramId, props);

  if (viewMode === 'skor') {
    if (paramId === 'lulc') {
      const info = resolveLulcInfo(props);
      const c = getLulcScoreColor(info.score);
      return { color: c, fillColor: c, weight: 0.25, fillOpacity: opacityVal };
    }
    if (paramId === 'peat') {
      const isGambut = score >= 4 || String(props.layer_revi || '').toLowerCase() === 'gambut';
      const c = isGambut ? '#d73027' : '#1a9850';
      return { color: c, fillColor: c, weight: 0.3, fillOpacity: opacityVal };
    }
    const c = getScoreColor(score);
    return { color: c, fillColor: c, weight: 0.25, fillOpacity: opacityVal };
  }

  if (paramId === 'lulc') {
    const info = resolveLulcInfo(props);
    return { color: info.color, fillColor: info.color, weight: 0.25, fillOpacity: opacityVal };
  }

  if (paramId === 'peat') {
    const isGambut = score >= 4 || String(props.layer_revi || '').toLowerCase() === 'gambut';
    return {
      color: isGambut ? '#4e342e' : '#bcaaa4',
      fillColor: isGambut ? '#5d4037' : '#d7ccc8',
      weight: 0.3,
      fillOpacity: opacityVal
    };
  }

  if (paramId === 'access') {
    const roadValueColors = { 5: '#7f2704', 4: '#d94801', 3: '#f16913', 2: '#fdae6b', 1: '#fee6ce' };
    const c = roadValueColors[score] || '#fee6ce';
    return { color: c, fillColor: c, weight: 0.2, fillOpacity: opacityVal };
  }

  if (paramId === 'rain') {
    const rainValueColors = { 5: '#8c510a', 4: '#d8b365', 3: '#f6e8c3', 2: '#5ab4ac', 1: '#01665e' };
    const c = rainValueColors[score] || '#01665e';
    return { color: c, fillColor: c, weight: 0.25, fillOpacity: opacityVal };
  }

  if (paramId === 'temp') {
    const tempValueColors = { 5: '#a50026', 4: '#f46d43', 3: '#fee08b', 2: '#74add1', 1: '#313695' };
    const c = tempValueColors[score] || '#313695';
    return { color: c, fillColor: c, weight: 0.25, fillOpacity: opacityVal };
  }

  if (paramId === 'slope') {
    const slopeValueColors = { 5: '#006837', 4: '#78c679', 3: '#ffffcc', 2: '#fd8d3c', 1: '#bd0026' };
    const c = slopeValueColors[score] || '#006837';
    return { color: c, fillColor: c, weight: 0.25, fillOpacity: opacityVal };
  }

  const c = getScoreColor(score);
  return { color: c, fillColor: c, weight: 0.25, fillOpacity: opacityVal };
}

function getRawAqcDate(props) {
  if (!props) return null;
  const direct = props.AQC_Date ?? props.AQC_DATE ?? props.aqc_date ?? props.ACQ_Date ?? props.ACQ_DATE ?? props.acq_date ?? props.tanggal ?? props.DATE ?? props.date;
  if (direct !== undefined && direct !== null && String(direct).trim() !== '') return direct;
  const foundKey = Object.keys(props).find(k => /^(aqc|acq)_?date$/i.test(k));
  return foundKey ? props[foundKey] : null;
}

function parseHotspotDate(props) {
  const raw = getRawAqcDate(props);
  if (raw === null || raw === undefined) return { year: null, month: null, day: null, dateKey: null, formattedDmy: '-' };

  if (typeof raw === 'number' && raw > 30000 && raw < 60000) {
    const utcDays = Math.floor(raw - 25569);
    const dObj = new Date(utcDays * 86400 * 1000);
    if (!isNaN(dObj.getTime())) {
      const y = dObj.getUTCFullYear();
      const m = dObj.getUTCMonth() + 1;
      const d = dObj.getUTCDate();
      const dd = String(d).padStart(2, '0');
      const mm = String(m).padStart(2, '0');
      return { year: y, month: m, day: d, dateKey: `${y}-${mm}-${dd}`, formattedDmy: `${dd}-${mm}-${y}` };
    }
  }

  const str = String(raw).trim();
  const ymdMatch = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (ymdMatch) {
    const y = Number(ymdMatch[1]);
    const m = Number(ymdMatch[2]);
    const d = Number(ymdMatch[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      const dd = String(d).padStart(2, '0');
      const mm = String(m).padStart(2, '0');
      return { year: y, month: m, day: d, dateKey: `${y}-${mm}-${dd}`, formattedDmy: `${dd}-${mm}-${y}` };
    }
  }

  const dmyMatch = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (dmyMatch) {
    const p1 = Number(dmyMatch[1]);
    const p2 = Number(dmyMatch[2]);
    const y = Number(dmyMatch[3]);
    const d = p2 > 12 ? p2 : p1;
    const m = p2 > 12 ? p1 : p2;
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      const dd = String(d).padStart(2, '0');
      const mm = String(m).padStart(2, '0');
      return { year: y, month: m, day: d, dateKey: `${y}-${mm}-${dd}`, formattedDmy: `${dd}-${mm}-${y}` };
    }
  }

  const compactMatch = str.match(/^(\d{4})(\d{2})(\d{2})/);
  if (compactMatch) {
    const y = Number(compactMatch[1]);
    const m = Number(compactMatch[2]);
    const d = Number(compactMatch[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      const dd = String(d).padStart(2, '0');
      const mm = String(m).padStart(2, '0');
      return { year: y, month: m, day: d, dateKey: `${y}-${mm}-${dd}`, formattedDmy: `${dd}-${mm}-${y}` };
    }
  }

  const dObj = new Date(str);
  if (!isNaN(dObj.getTime())) {
    const y = dObj.getFullYear();
    const m = dObj.getMonth() + 1;
    const d = dObj.getDate();
    const dd = String(d).padStart(2, '0');
    const mm = String(m).padStart(2, '0');
    return { year: y, month: m, day: d, dateKey: `${y}-${mm}-${dd}`, formattedDmy: `${dd}-${mm}-${y}` };
  }

  return { year: null, month: null, day: null, dateKey: null, formattedDmy: str || '-' };
}

function parseAucCsvText(text) {
  const lines = text.trim().split(/\r?\n/);
  const points = [];
  let aucValue = 0;
  let totalCells = 0;
  let totalHotspots = 0;

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',');
    if (cols.length < 9) continue;
    const no = cols[0].trim();
    if (no.toUpperCase() === 'TOTAL') {
      totalCells = Number(cols[2]) || 0;
      totalHotspots = Number(cols[3]) || 0;
      aucValue = parseFloat(cols[8]) || 0;
    } else {
      const x = parseFloat(cols[6]);
      const y = parseFloat(cols[7]);
      if (!isNaN(x) && !isNaN(y)) {
        points.push({ x: +(x * 100).toFixed(2), y: +(y * 100).toFixed(2) });
      }
    }
  }
  return { points, aucValue, totalCells, totalHotspots };
}

// PENJELASAN DAMPAK RINGKAS PER PARAMETER BERDASARKAN SKOR (1 - 5)
function buildParameterImpactText(paramId, score) {
  const s = Number(score || 1);
  if (paramId === 'lulc') {
    if (s >= 5) return 'Bahan bakar organik melimpah, sangat mudah memicu api permukaan maupun bawah tanah.';
    if (s === 4) return 'Tajuk hutan kering berisiko terbakar cepat saat kelembapan turun di musim kemarau.';
    if (s === 3) return 'Vegetasi budidaya/pesisir rentan terbakar akibat aktivitas manusia saat kemarau.';
    if (s === 2) return 'Area terbuka/permukiman berpotensi terpapar asap dan rambatan api sekitar.';
    return 'Badan air dengan bahan bakar minim, berfungsi sebagai sekat bakar alami.';
  }
  if (paramId === 'peat') {
    if (s >= 4) return 'Risiko tinggi kebakaran gambut bawah permukaan (smoldering) & asap pekat.';
    return 'Tanah mineral; penjalaran api terbatas di permukaan tanpa kebakaran bawah tanah.';
  }
  if (paramId === 'access') {
    if (s >= 4) return 'Akses manusia sangat dekat (pemicu api tinggi), namun memudahkan pemadaman.';
    if (s === 3) return 'Paparan moderat dari koridor transportasi dan pembukaan lahan warga.';
    return 'Jauh dari jalan; pemicu manusia minim, namun akses pemadaman darat sulit.';
  }
  if (paramId === 'rain') {
    if (s >= 4) return 'Kondisi kering menurunkan kadar air serasah sehingga mudah tersulut api.';
    if (s === 3) return 'Potensi kekeringan musiman perlu diwaspadai saat anomali kemarau.';
    return 'Kelembapan tinggi menekan peluang penyalaan dan penjalaran api alami.';
  }
  if (paramId === 'temp') {
    if (s >= 4) return 'Suhu tinggi mempercepat penguapan dan pengeringan serasah permukaan.';
    if (s === 3) return 'Pemanasan permukaan moderat pada siang hari.';
    return 'Suhu sejuk/dingin menahan laju pengeringan bahan bakar vegetasi.';
  }
  if (paramId === 'slope') {
    if (s >= 4) return 'Topografi landai–datar memudahkan pembukaan lahan sehingga rawan titik api.';
    if (s === 3) return 'Topografi agak curam memengaruhi arah rambatan api mengikuti kontur.';
    return 'Medan curam/terjal membatasi aktivitas warga namun menyulitkan pemadaman.';
  }
  return '';
}

export default function App() {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const tileLayerRef = useRef(null);
  const drawnItemsRef = useRef(null);
  const polyDrawerRef = useRef(null);

  const hazardLayerGroupRef = useRef(null);
  const paramLayerGroupRef = useRef(null);
  const boundaryLayerGroupRef = useRef(null);
  const hotspotModelLayerGroupRef = useRef(null);
  const hotspotValLayerGroupRef = useRef(null);

  // Data Spasial & CSV Validasi
  const [boundaryData, setBoundaryData] = useState(null);
  const [hazardData, setHazardData] = useState(null);
  const [hotspotData, setHotspotData] = useState(null);
  const [hotspot2026Data, setHotspot2026Data] = useState(null);
  const [paramGeojsons, setParamGeojsons] = useState({});
  const [csvSuccessRate, setCsvSuccessRate] = useState(null);
  const [csvPredictionRate, setCsvPredictionRate] = useState(null);
  const [kabImpactJson, setKabImpactJson] = useState(null);

  // UI & Font Scale State (Standar font diperbesar)
  const [fontScale, setFontScale] = useState(1.05);
  const [activeBasemap, setActiveBasemap] = useState('imagery');
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isRightPanelOpen, setIsRightPanelOpen] = useState(true);
  const [isHazardLegendOpen, setIsHazardLegendOpen] = useState(false);
  const [showTimelineBar, setShowTimelineBar] = useState(true);

  // Tab Panel Kanan: 'impact' | 'validation'
  const [rightTab, setRightTab] = useState('impact');

  // Modal Khusus
  const [activeInfoModal, setActiveInfoModal] = useState(null);

  // Simulasi Skor On-the-Fly
  const [simScores, setSimScores] = useState({
    lulc: 4, peat: 5, access: 4, rain: 3, temp: 4, slope: 2
  });

  // Filter Wilayah & Kelas
  const [selectedRegencies, setSelectedRegencies] = useState(REGENCIES);
  const [selectedClassFilter, setSelectedClassFilter] = useState('ALL');

  // Timeline Bar Berbasis Tanggal Unik dari AQC_Date
  const [isAllTime, setIsAllTime] = useState(true);
  const [selectedDateIdx, setSelectedDateIdx] = useState(0);

  // Layer Visibility & Opacity
  const [showHazard, setShowHazard] = useState(true);
  const [hazardOpacity, setHazardOpacity] = useState(0.9);
  const [showHotspotModel, setShowHotspotModel] = useState(true);
  const [hotspotModelOpacity, setHotspotModelOpacity] = useState(1.0);
  const [showHotspotVal, setShowHotspotVal] = useState(true);
  const [hotspotValOpacity, setHotspotValOpacity] = useState(1.0);
  const [showBoundary, setShowBoundary] = useState(true);
  const [boundaryOpacity, setBoundaryOpacity] = useState(1.0);

  const [activeParams, setActiveParams] = useState({});
  const [paramViewModes, setParamViewModes] = useState({
    lulc: 'nilai', peat: 'nilai', access: 'nilai', rain: 'nilai', temp: 'nilai', slope: 'nilai'
  });
  const [paramOpacities, setParamOpacities] = useState({
    lulc: 0.85, rain: 0.85, peat: 0.85, access: 0.85, temp: 0.85, slope: 0.85
  });
  const [popupParamLegend, setPopupParamLegend] = useState(null);

  // Mode Gambar Poligon ('NONE' = Navigasi | 'POLYGON' = Membuat Poligon)
  const [drawMode, setDrawMode] = useState('NONE');
  const [spatialAnalysis, setSpatialAnalysis] = useState(null);

  // Pop-up Hover Kursor Otomatis (Hanya aktif saat mode Navigasi / drawMode === 'NONE')
  const [hoverInfo, setHoverInfo] = useState(null);
  const hoverPopupRef = useRef(null);
  const drawModeRef = useRef(drawMode);

  useEffect(() => {
    drawModeRef.current = drawMode;
    if (drawMode === 'POLYGON') {
      setHoverInfo(null);
    }
  }, [drawMode]);

  useEffect(() => {
    document.documentElement.style.setProperty('--font-scale', fontScale);
  }, [fontScale]);

  const processedRoadGeojson = useMemo(() => {
    const rawAccess = paramGeojsons.access;
    if (!rawAccess?.features?.length) return null;
    const firstGeomType = rawAccess.features[0]?.geometry?.type;
    if (firstGeomType === 'LineString' || firstGeomType === 'MultiLineString') {
      return buildRoadBufferGeoJSON(rawAccess, boundaryData?.features || []);
    }
    return rawAccess;
  }, [paramGeojsons.access, boundaryData]);

  // Precompute bbox untuk tiap fitur batas, kelas bahaya, dan 6 parameter agar hover instan & ringan
  const indexedSpatialLayers = useMemo(() => {
    const indexFeatures = (fc) => {
      if (!fc?.features?.length) return [];
      const list = [];
      for (const f of fc.features) {
        const gType = f.geometry?.type;
        if (gType !== 'Polygon' && gType !== 'MultiPolygon') continue;
        try {
          list.push({ feature: f, bbox: turf.bbox(f) });
        } catch { /* skip */ }
      }
      return list;
    };

    return {
      boundary: indexFeatures(boundaryData),
      hazard: indexFeatures(hazardData),
      params: {
        lulc: indexFeatures(paramGeojsons.lulc),
        peat: indexFeatures(paramGeojsons.peat),
        access: indexFeatures(processedRoadGeojson),
        rain: indexFeatures(paramGeojsons.rain),
        temp: indexFeatures(paramGeojsons.temp),
        slope: indexFeatures(paramGeojsons.slope)
      }
    };
  }, [boundaryData, hazardData, paramGeojsons, processedRoadGeojson]);

  const indexedLayersRef = useRef(indexedSpatialLayers);
  useEffect(() => {
    indexedLayersRef.current = indexedSpatialLayers;
  }, [indexedSpatialLayers]);

  const { hotspotsModel2022, hotspotsVal2026, uniqueAqcDates } = useMemo(() => {
    const modelList = [];
    const valList = [];

    (hotspotData?.features || []).forEach(f => {
      const parsed = parseHotspotDate(f.properties);
      if (parsed.year === 2026) {
        valList.push({ ...f, _is2026: true, _parsedDate: parsed });
      } else {
        modelList.push({ ...f, _is2026: false, _parsedDate: parsed });
      }
    });

    (hotspot2026Data?.features || []).forEach(f => {
      const parsed = parseHotspotDate(f.properties);
      valList.push({ ...f, _is2026: true, _parsedDate: parsed });
    });

    const combined = [...modelList, ...valList];
    const dateMap = new Map();
    combined.forEach(f => {
      const p = f._parsedDate;
      if (p && p.dateKey) {
        if (!dateMap.has(p.dateKey)) {
          dateMap.set(p.dateKey, {
            dateKey: p.dateKey,
            year: p.year,
            month: p.month,
            day: p.day,
            count: 0
          });
        }
        dateMap.get(p.dateKey).count += 1;
      }
    });

    const sortedDates = Array.from(dateMap.values()).sort((a, b) => a.dateKey.localeCompare(b.dateKey));
    return {
      hotspotsModel2022: modelList,
      hotspotsVal2026: valList,
      uniqueAqcDates: sortedDates.length > 0
        ? sortedDates
        : [{ dateKey: '2026-10-26', year: 2026, month: 10, day: 26, count: 0 }]
    };
  }, [hotspotData, hotspot2026Data]);

  useEffect(() => {
    if (uniqueAqcDates.length > 0 && selectedDateIdx >= uniqueAqcDates.length) {
      setSelectedDateIdx(uniqueAqcDates.length - 1);
    }
  }, [uniqueAqcDates, selectedDateIdx]);

  const activeDateObj = uniqueAqcDates[selectedDateIdx] || {
    dateKey: '2026-10-26', year: 2026, month: 10, day: 26, count: 0
  };

  const filteredHotspotsModel = useMemo(() => {
    if (isAllTime) return hotspotsModel2022;
    return hotspotsModel2022.filter(f => f._parsedDate?.dateKey === activeDateObj.dateKey);
  }, [hotspotsModel2022, isAllTime, activeDateObj]);

  const filteredHotspotsVal = useMemo(() => {
    if (isAllTime) return hotspotsVal2026;
    return hotspotsVal2026.filter(f => f._parsedDate?.dateKey === activeDateObj.dateKey);
  }, [hotspotsVal2026, isAllTime, activeDateObj]);

  // Ref titik hotspot yang tampil saat ini agar terdeteksi instan saat kursor menyentuh titik hotspot
  const activeHotspotsRef = useRef({ model: [], val: [], showModel: true, showVal: true });
  useEffect(() => {
    activeHotspotsRef.current = {
      model: filteredHotspotsModel,
      val: filteredHotspotsVal,
      showModel: showHotspotModel,
      showVal: showHotspotVal
    };
  }, [filteredHotspotsModel, filteredHotspotsVal, showHotspotModel, showHotspotVal]);

  const totalDisplayedHotspots = useMemo(() => {
    let total = 0;
    if (showHotspotModel) total += filteredHotspotsModel.length;
    if (showHotspotVal) total += filteredHotspotsVal.length;
    return total;
  }, [showHotspotModel, showHotspotVal, filteredHotspotsModel, filteredHotspotsVal]);

  const uniqueYearsList = useMemo(() => {
    const s = new Set(uniqueAqcDates.map(d => d.year));
    return Array.from(s).sort((a, b) => a - b);
  }, [uniqueAqcDates]);

  const selectedBoundaryPolys = useMemo(() => {
    if (!boundaryData?.features || selectedRegencies.length === 0) return [];
    const normalizedSelected = new Set(selectedRegencies.map(normalizeKabName));
    return boundaryData.features.filter(f => {
      const gType = f.geometry?.type;
      if (gType !== 'Polygon' && gType !== 'MultiPolygon') return false;
      const props = f.properties || {};
      const rawKab = props.kabupaten_resmi ?? props.WADMKK ?? props.wadmkk ?? props.KABUPATEN ?? props.NAMOBJ ?? '';
      if (!rawKab) return true;
      return normalizedSelected.has(normalizeKabName(rawKab));
    });
  }, [boundaryData, selectedRegencies]);

  // EVALUASI DAMPAK PER PARAMETER UNTUK TITIK KOORDINAT (HOVER) ATAU POLIGON GAMBAR
  const evaluateParametersForTarget = (targetGeom, targetType, layersSnapshot) => {
    const targetBbox = targetType === 'POINT'
      ? [targetGeom.geometry.coordinates[0], targetGeom.geometry.coordinates[1], targetGeom.geometry.coordinates[0], targetGeom.geometry.coordinates[1]]
      : turf.bbox(targetGeom);

    return PARAMETERS_META.map((p) => {
      const indexedList = layersSnapshot.params[p.id] || [];
      if (indexedList.length === 0) {
        return {
          id: p.id,
          name: p.name,
          score: null,
          conditionLabel: 'Memuat data...',
          impact: 'Sedang memuat layer parameter.'
        };
      }

      let matchedProps = null;

      if (targetType === 'POINT') {
        for (const item of indexedList) {
          if (!bboxesOverlap(targetBbox, item.bbox)) continue;
          try {
            if (turf.booleanPointInPolygon(targetGeom, item.feature)) {
              matchedProps = item.feature.properties || {};
              if (p.id !== 'access' || Number(matchedProps.skor) > 1) break;
            }
          } catch { /* skip */ }
        }
      } else {
        let maxArea = -1;
        for (const item of indexedList) {
          if (!bboxesOverlap(targetBbox, item.bbox)) continue;
          try {
            if (turf.booleanIntersects(targetGeom, item.feature)) {
              let overlapHa = 0;
              try {
                const inter = turf.intersect(turf.featureCollection([targetGeom, item.feature]));
                overlapHa = inter ? turf.area(inter) / 10000 : 0.01;
              } catch {
                overlapHa = 0.01;
              }
              if (overlapHa > maxArea) {
                maxArea = overlapHa;
                matchedProps = item.feature.properties || {};
              }
            }
          } catch { /* skip */ }
        }
      }

      if (!matchedProps) {
        return {
          id: p.id,
          name: p.name,
          score: null,
          conditionLabel: 'Di luar cakupan daratan',
          impact: 'Area berada di luar cakupan poligon daratan.'
        };
      }

      const score = normalizeRawScore(p.id, matchedProps);
      let conditionLabel = `Skor ${score}`;

      if (p.id === 'lulc') {
        const info = resolveLulcInfo(matchedProps);
        conditionLabel = `${info.name} (Skor ${score})`;
      } else if (p.id === 'peat') {
        const isGambut = score >= 4 || String(matchedProps.layer_revi || '').toLowerCase() === 'gambut';
        conditionLabel = isGambut ? 'Lahan Gambut (Skor 5)' : 'Non-Gambut / Mineral (Skor 1)';
      } else {
        const physVal = extractPhysicalValue(p.id, matchedProps);
        const valMeta = p.valueItems[5 - score];
        const unit = p.id === 'temp' ? '°C' : p.id === 'rain' ? 'mm/hari' : p.id === 'slope' ? '%' : '';
        const physStr = physVal !== null && !isNaN(physVal) ? ` [${physVal.toFixed(2)} ${unit}]` : '';
        conditionLabel = `${valMeta ? valMeta.label : `Kelas ${score}`}${physStr} (Skor ${score})`;
      }

      return {
        id: p.id,
        name: p.name,
        score,
        conditionLabel,
        impact: buildParameterImpactText(p.id, score)
      };
    });
  };

  // ANALISIS POLIGON YANG DIGAMBAR
  const analyzeDrawnPolygon = (geomFeature) => {
    const areaHa = turf.area(geomFeature) / 10000;
    const classBreakdown = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let dominantClass = null;

    if (hazardData?.features) {
      let maxOverlap = 0;
      for (const f of hazardData.features) {
        const gType = f.geometry?.type;
        if (gType !== 'Polygon' && gType !== 'MultiPolygon') continue;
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
          try {
            const centerPt = turf.pointOnFeature(f);
            if (turf.booleanPointInPolygon(centerPt, geomFeature)) {
              const k = Number(f.properties?.kelas || 1);
              const approxHa = Number(f.properties?.luas_ha) || (turf.area(f) / 10000);
              if (classBreakdown[k] !== undefined) classBreakdown[k] += approxHa;
              if (approxHa > maxOverlap) {
                maxOverlap = approxHa;
                dominantClass = k;
              }
            }
          } catch { /* skip */ }
        }
      }
    }

    let hotspotCount = 0;
    const checkList = [
      ...(showHotspotModel ? filteredHotspotsModel : []),
      ...(showHotspotVal ? filteredHotspotsVal : [])
    ];
    checkList.forEach(hs => {
      if (hs.geometry?.type === 'Point' && turf.booleanPointInPolygon(hs, geomFeature)) {
        hotspotCount++;
      }
    });

    const paramImpacts = evaluateParametersForTarget(geomFeature, 'POLYGON', indexedLayersRef.current);

    setSpatialAnalysis({
      areaHa: areaHa.toFixed(2),
      dominantClass,
      hotspotCount,
      classBreakdown,
      paramImpacts
    });
    setIsRightPanelOpen(true);
  };

  const analyzeFnRef = useRef(analyzeDrawnPolygon);
  useEffect(() => {
    analyzeFnRef.current = analyzeDrawnPolygon;
  });

  // INISIALISASI PETA + SKALA DINAMIS + CUSTOM PANES + HOVER POPUP OTOMATIS
  useEffect(() => {
    if (mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, { zoomControl: false }).setView([-1.95, 133.2], 7);
    tileLayerRef.current = L.tileLayer(BASEMAPS[activeBasemap].url, {
      attribution: BASEMAPS[activeBasemap].attribution
    }).addTo(map);

    L.control.zoom({ position: 'bottomright' }).addTo(map);
    L.control.scale({ position: 'bottomleft', imperial: false, metric: true }).addTo(map);

    map.createPane('hazardPane').style.zIndex = 410;
    map.createPane('paramPane').style.zIndex = 420;
    map.createPane('boundaryPane').style.zIndex = 480;
    map.createPane('hotspotPane').style.zIndex = 650;
    map.createPane('drawPane').style.zIndex = 700;

    hazardLayerGroupRef.current = L.layerGroup().addTo(map);
    paramLayerGroupRef.current = L.layerGroup().addTo(map);
    boundaryLayerGroupRef.current = L.layerGroup().addTo(map);
    hotspotModelLayerGroupRef.current = L.layerGroup().addTo(map);
    hotspotValLayerGroupRef.current = L.layerGroup().addTo(map);

    const drawnItems = new L.FeatureGroup([], { pane: 'drawPane' });
    map.addLayer(drawnItems);
    drawnItemsRef.current = drawnItems;

    map.on(L.Draw.Event.CREATED, (e) => {
      drawnItems.clearLayers();
      drawnItems.addLayer(e.layer);
      analyzeFnRef.current(e.layer.toGeoJSON());
      setDrawMode('NONE');
      polyDrawerRef.current = null;
    });

    // Event hover kursor hanya muncul saat berada di dalam area Papua Barat (nonaktif saat mode Membuat Poligon)
    let hoverRaf = null;
    const handleMouseMove = (e) => {
      if (drawModeRef.current === 'POLYGON') return;
      if (hoverRaf) cancelAnimationFrame(hoverRaf);
      hoverRaf = requestAnimationFrame(() => {
        if (drawModeRef.current === 'POLYGON') return;
        const { lat, lng } = e.latlng;
        const pt = turf.point([lng, lat]);
        const ptBbox = [lng, lat, lng, lat];
        const snap = indexedLayersRef.current;

        let isInsidePapuaBarat = false;
        for (const item of snap.boundary || []) {
          if (!bboxesOverlap(ptBbox, item.bbox)) continue;
          try {
            if (turf.booleanPointInPolygon(pt, item.feature)) {
              isInsidePapuaBarat = true;
              break;
            }
          } catch { /* skip */ }
        }

        if (!isInsidePapuaBarat) {
          setHoverInfo(null);
          return;
        }

        // Cek apakah kursor tepat mengenai titik hotspot (Model atau Validasi)
        let hoveredHotspot = null;
        let minDistPx = 10;
        const hsSnap = activeHotspotsRef.current;
        const candidates = [];
        if (hsSnap.showVal) {
          for (const f of hsSnap.val) candidates.push({ f, label: 'Hotspot Validasi' });
        }
        if (hsSnap.showModel) {
          for (const f of hsSnap.model) candidates.push({ f, label: 'Hotspot Model' });
        }

        for (const item of candidates) {
          const coords = item.f.geometry?.coordinates;
          if (!coords || coords.length < 2) continue;
          const hsLng = coords[0];
          const hsLat = coords[1];
          if (Math.abs(hsLng - lng) > 0.08 || Math.abs(hsLat - lat) > 0.08) continue;
          const hsPx = map.latLngToContainerPoint([hsLat, hsLng]);
          const distPx = Math.hypot(hsPx.x - e.containerPoint.x, hsPx.y - e.containerPoint.y);
          if (distPx <= minDistPx) {
            minDistPx = distPx;
            const rawDate = getRawAqcDate(item.f.properties);
            const dateStr = item.f._parsedDate?.formattedDmy || (rawDate !== null && rawDate !== undefined ? String(rawDate) : '-');
            hoveredHotspot = {
              text: `${item.label} : Tanggal ${dateStr}`
            };
          }
        }

        let dominantClass = null;
        for (const item of snap.hazard) {
          if (!bboxesOverlap(ptBbox, item.bbox)) continue;
          try {
            if (turf.booleanPointInPolygon(pt, item.feature)) {
              dominantClass = Number(item.feature.properties?.kelas || 1);
              break;
            }
          } catch { /* skip */ }
        }

        const paramImpacts = evaluateParametersForTarget(pt, 'POINT', snap);

        setHoverInfo({
          x: e.containerPoint.x,
          y: e.containerPoint.y,
          coords: `${lat.toFixed(4)}, ${lng.toFixed(4)}`,
          hoveredHotspot,
          dominantClass,
          paramImpacts
        });
      });
    };

    const handleMouseOut = () => {
      if (hoverRaf) cancelAnimationFrame(hoverRaf);
      setHoverInfo(null);
    };

    map.on('mousemove', handleMouseMove);
    map.on('mouseout', handleMouseOut);

    mapInstanceRef.current = map;

    // Muat seluruh GeoJSON termasuk 6 parameter sejak awal agar hover instan di seluruh area
    Promise.allSettled([
      fetch('./batas_kabupaten.geojson').then(r => r.ok ? r.json() : null),
      fetch('./kelas_bahaya.geojson').then(r => r.ok ? r.json() : null),
      fetch('./hotspot.geojson').then(r => r.ok ? r.json() : null),
      fetch('./hotspot_2026.geojson').then(r => r.ok ? r.json() : null),
      fetch('./data_tutupan_lahan.geojson').then(r => r.ok ? r.json() : null),
      fetch('./data_gambut.geojson').then(r => r.ok ? r.json() : null),
      fetch('./data_jarak_jalan.geojson').then(r => r.ok ? r.json() : null),
      fetch('./data_curah_hujan.geojson').then(r => r.ok ? r.json() : null),
      fetch('./data_suhu_udara.geojson').then(r => r.ok ? r.json() : null),
      fetch('./data_lereng.geojson').then(r => r.ok ? r.json() : null),
      fetch('./AUC_success_rate_2022_2025.csv').then(r => r.ok ? r.text() : null),
      fetch('./AUC_prediction_rate_2026.csv').then(r => r.ok ? r.text() : null),
      fetch('./dampak_kabupaten.json').then(r => r.ok ? r.json() : null)
    ]).then(([
      resB, resH, resHs, resHs26,
      resLulc, resPeat, resAccess, resRain, resTemp, resSlope,
      resCsvSr, resCsvPr, resKabImp
    ]) => {
      if (resB.value) setBoundaryData(resB.value);
      if (resH.value) setHazardData(resH.value);
      if (resHs.value) setHotspotData(resHs.value);
      if (resHs26.value) setHotspot2026Data(resHs26.value);

      const loadedParams = {};
      if (resLulc.value) loadedParams.lulc = resLulc.value;
      if (resPeat.value) loadedParams.peat = resPeat.value;
      if (resAccess.value) loadedParams.access = resAccess.value;
      if (resRain.value) loadedParams.rain = resRain.value;
      if (resTemp.value) loadedParams.temp = resTemp.value;
      if (resSlope.value) loadedParams.slope = resSlope.value;
      if (Object.keys(loadedParams).length > 0) {
        setParamGeojsons(prev => ({ ...prev, ...loadedParams }));
      }

      if (resCsvSr.value) setCsvSuccessRate(parseAucCsvText(resCsvSr.value));
      if (resCsvPr.value) setCsvPredictionRate(parseAucCsvText(resCsvPr.value));
      if (resKabImp.value) setKabImpactJson(resKabImp.value);
    });

    return () => {
      map.off('mousemove', handleMouseMove);
      map.off('mouseout', handleMouseOut);
      map.remove();
      mapInstanceRef.current = null;
    };
  }, []);

  // KONTROL MODE NAVIGASI / MEMBUAT POLIGON
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (drawMode !== 'POLYGON' && polyDrawerRef.current) {
      try {
        polyDrawerRef.current.disable();
      } catch { /* ignore */ }
      polyDrawerRef.current = null;
    }

    if (drawMode === 'POLYGON') {
      const drawer = new L.Draw.Polygon(map, {
        shapeOptions: {
          pane: 'drawPane',
          color: '#ff3131',
          fillColor: '#ff914d',
          fillOpacity: 0.45,
          weight: 3
        }
      });
      polyDrawerRef.current = drawer;
      drawer.enable();
    }
  }, [drawMode]);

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

  const handleChangeParamMode = (paramObj, mode) => {
    setParamViewModes(prev => ({ ...prev, [paramObj.id]: mode }));
    setActiveParams(prev => ({ ...prev, [paramObj.id]: true }));
    setPopupParamLegend(paramObj);
    if (!paramGeojsons[paramObj.id]) {
      fetch(paramObj.file)
        .then(r => r.ok ? r.json() : null)
        .then(data => {
          if (data) setParamGeojsons(prev => ({ ...prev, [paramObj.id]: data }));
        });
    }
  };

  // RENDER SEMUA LAYER PETA
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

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

    paramLayerGroupRef.current.clearLayers();
    PARAMETERS_META.forEach(p => {
      const sourceGeo = p.id === 'access' ? processedRoadGeojson : paramGeojsons[p.id];
      if (activeParams[p.id] && sourceGeo) {
        const mode = paramViewModes[p.id] || 'nilai';
        L.geoJSON(sourceGeo, {
          pane: 'paramPane',
          style: (feature) => getParameterFeatureStyle(
            p.id,
            feature,
            p.defaultColor,
            paramOpacities[p.id] ?? 0.85,
            mode
          )
        }).addTo(paramLayerGroupRef.current);
      }
    });

    boundaryLayerGroupRef.current.clearLayers();
    const isSubsetRegency = selectedRegencies.length > 0 && selectedRegencies.length < REGENCIES.length;
    if ((showBoundary || isSubsetRegency) && selectedBoundaryPolys.length > 0) {
      const bLayer = L.geoJSON({ type: 'FeatureCollection', features: selectedBoundaryPolys }, {
        pane: 'boundaryPane',
        style: {
          color: '#111827',
          weight: isSubsetRegency ? 1.25 : 0.75,
          opacity: boundaryOpacity,
          fillColor: isSubsetRegency ? '#2563eb' : 'transparent',
          fillOpacity: isSubsetRegency ? 0.26 : 0
        }
      }).addTo(boundaryLayerGroupRef.current);

      map.fitBounds(bLayer.getBounds(), { padding: [25, 25] });
    }

    hotspotModelLayerGroupRef.current.clearLayers();
    if (showHotspotModel && filteredHotspotsModel.length > 0) {
      L.geoJSON({ type: 'FeatureCollection', features: filteredHotspotsModel }, {
        pane: 'hotspotPane',
        pointToLayer: (f, latlng) => L.circleMarker(latlng, {
          pane: 'hotspotPane',
          radius: 2.8,
          fillColor: '#ff0000',
          color: '#ffffff',
          weight: 0.6,
          fillOpacity: hotspotModelOpacity
        }),
        onEachFeature: (f, layer) => {
          const tgl = getRawAqcDate(f.properties) || '-';
          layer.bindPopup(`<b>Hotspot Model (2022–2025)</b><br/>AQC_Date: ${tgl}`);
        }
      }).addTo(hotspotModelLayerGroupRef.current);
    }

    hotspotValLayerGroupRef.current.clearLayers();
    if (showHotspotVal && filteredHotspotsVal.length > 0) {
      L.geoJSON({ type: 'FeatureCollection', features: filteredHotspotsVal }, {
        pane: 'hotspotPane',
        pointToLayer: (f, latlng) => L.circleMarker(latlng, {
          pane: 'hotspotPane',
          radius: 3.5,
          fillColor: '#facc15',
          color: '#111827',
          weight: 0.6,
          fillOpacity: hotspotValOpacity
        }),
        onEachFeature: (f, layer) => {
          const tgl = getRawAqcDate(f.properties) || '-';
          layer.bindPopup(`<b>Hotspot Validasi (2026)</b><br/>AQC_Date: ${tgl}`);
        }
      }).addTo(hotspotValLayerGroupRef.current);
    }
  }, [
    boundaryData, hazardData,
    filteredHotspotsModel, filteredHotspotsVal,
    selectedRegencies, selectedBoundaryPolys, selectedClassFilter,
    showBoundary, boundaryOpacity, showHazard, hazardOpacity,
    showHotspotModel, hotspotModelOpacity, showHotspotVal, hotspotValOpacity,
    activeParams, paramViewModes, paramGeojsons, processedRoadGeojson, paramOpacities
  ]);

  // KALKULASI LUAS PER KELAS, PAPARAN PER KABUPATEN, DAN 9 TUTUPAN LAHAN ZONA RAWAN
  const dashboardStats = useMemo(() => {
    const areaByClass = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    const hsByClass = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };

    if (hazardData?.features?.length) {
      hazardData.features.forEach(f => {
        const k = Math.round(Number(f.properties?.kelas || 0));
        if (areaByClass[k] !== undefined) {
          const attrArea = Number(f.properties?.luas_ha);
          if (!isNaN(attrArea) && attrArea > 0) {
            areaByClass[k] += attrArea;
          } else if (f.geometry) {
            areaByClass[k] += turf.area(f) / 10000;
          }
        }
      });
    } else {
      for (let k = 1; k <= 5; k++) areaByClass[k] = BASELINE_CLASS_STATS[k].luasHa;
    }

    const activeHs = [
      ...(showHotspotModel ? filteredHotspotsModel : []),
      ...(showHotspotVal ? filteredHotspotsVal : [])
    ];
    const hasClassifiedHotspots = activeHs.some(f => f.properties?.kelas !== undefined);
    if (hasClassifiedHotspots) {
      activeHs.forEach(f => {
        const k = Math.round(Number(f.properties?.kelas || 0));
        if (hsByClass[k] !== undefined) hsByClass[k] += 1;
      });
    } else {
      for (let k = 1; k <= 5; k++) hsByClass[k] = BASELINE_CLASS_STATS[k].hs;
    }

    const totArea = Object.values(areaByClass).reduce((a, b) => a + b, 0);
    const totHs = Object.values(hsByClass).reduce((a, b) => a + b, 0);

    const highArea = Math.round(areaByClass[4]) + Math.round(areaByClass[5]);
    const highHs = hsByClass[4] + hsByClass[5];
    const highHsPct = totHs > 0 ? ((highHs / totHs) * 100).toFixed(1) : '95.3';
    const highAreaPct = totArea > 0 ? ((highArea / totArea) * 100).toFixed(1) : '6.6';

    let regencyExposureRows = [];
    let regencyExposureTotal = {
      kabupaten: 'Total',
      hutanHa: 0,
      permukimanHa: 0,
      gambutHa: 0,
      totalHa: 0
    };
    const lulcTotalsByCode = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0, 9: 0 };

    if (kabImpactJson?.rows?.length && kabImpactJson?.lulcBreakdown) {
      regencyExposureRows = kabImpactJson.rows.map(r => {
        const hutanHa = Number(r.hutanHa || 0);
        const permukimanHa = Number(r.permukimanHa || 0);
        const gambutHa = Number(r.gambutHa || 0);
        const totalHa = hutanHa + permukimanHa + gambutHa;
        return { kabupaten: r.kabupaten, hutanHa, permukimanHa, gambutHa, totalHa };
      });
      regencyExposureTotal = regencyExposureRows.reduce((acc, r) => ({
        kabupaten: 'Total',
        hutanHa: acc.hutanHa + r.hutanHa,
        permukimanHa: acc.permukimanHa + r.permukimanHa,
        gambutHa: acc.gambutHa + r.gambutHa,
        totalHa: acc.totalHa + r.totalHa
      }), regencyExposureTotal);

      Object.assign(lulcTotalsByCode, kabImpactJson.lulcBreakdown);
      lulcTotalsByCode[1] = regencyExposureTotal.hutanHa;
      lulcTotalsByCode[3] = regencyExposureTotal.permukimanHa;
      lulcTotalsByCode[9] = regencyExposureTotal.gambutHa;

      const sum9 = Object.values(lulcTotalsByCode).reduce((a, b) => a + Number(b || 0), 0);
      if (highArea > 0 && sum9 !== highArea) {
        lulcTotalsByCode[6] = Math.max(0, Number(lulcTotalsByCode[6] || 0) + (highArea - sum9));
      }
    } else if (boundaryData?.features?.length && hazardData?.features?.length && paramGeojsons.lulc?.features?.length) {
      const kabPolys = REGENCIES.map(name => {
        const feats = boundaryData.features.filter(f => {
          const p = f.properties || {};
          const raw = p.kabupaten_resmi ?? p.WADMKK ?? p.wadmkk ?? p.KABUPATEN ?? p.NAMOBJ ?? '';
          return normalizeKabName(raw) === normalizeKabName(name);
        });
        return { name, feats };
      });

      const highHaz = [];
      hazardData.features.forEach(f => {
        const kl = Math.round(Number(f.properties?.kelas || 0));
        if ((kl === 4 || kl === 5) && f.geometry) {
          try {
            const parts = turf.flatten(f).features.filter(p => p.geometry?.type === 'Polygon');
            const geomAreas = parts.map(p => turf.area(p) / 10000);
            const totalGeomHa = geomAreas.reduce((a, b) => a + b, 0);
            const attrHa = Number(f.properties?.luas_ha);
            const useHa = (!isNaN(attrHa) && attrHa > 0) ? attrHa : totalGeomHa;

            parts.forEach((p, idx) => {
              const shareHa = totalGeomHa > 0 ? useHa * (geomAreas[idx] / totalGeomHa) : 0;
              highHaz.push({ poly: p, bbox: turf.bbox(p), areaHa: shareHa });
            });
          } catch { /* skip */ }
        }
      });

      const lulcPolys = [];
      paramGeojsons.lulc.features.forEach(f => {
        const kd = extractRawAttrValue(f.properties);
        if (kd >= 1 && kd <= 9 && f.geometry) {
          try {
            turf.flatten(f).features.forEach(part => {
              if (part.geometry?.type === 'Polygon') lulcPolys.push({ kd, poly: part, bbox: turf.bbox(part) });
            });
          } catch { /* skip */ }
        }
      });

      const rawKab = {};
      REGENCIES.forEach(k => { rawKab[k] = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0, 9: 0 }; });
      const rawLulc = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0, 9: 0 };

      highHaz.forEach(h => {
        const stepKm = Math.max(0.5, Math.min(2.0, Math.sqrt(h.areaHa / 80) * 0.3));
        const grid = turf.pointGrid(h.bbox, stepKm, { units: 'kilometers', mask: h.poly });
        const pts = grid.features.length > 0 ? grid.features : [turf.pointOnFeature(h.poly)];
        const wHa = h.areaHa / pts.length;

        pts.forEach(pt => {
          const foundKab = kabPolys.find(kp => kp.feats.some(f => turf.booleanPointInPolygon(pt, f)));
          const kabKey = foundKab ? foundKab.name : 'Manokwari';
          const c = pt.geometry.coordinates;
          const ptBbox = [c[0], c[1], c[0], c[1]];
          const hitL = lulcPolys.find(lp => bboxesOverlap(ptBbox, lp.bbox) && turf.booleanPointInPolygon(pt, lp.poly));
          const kd = hitL ? hitL.kd : 1;

          rawKab[kabKey][kd] += wHa;
          rawLulc[kd] += wHa;
        });
      });

      const sumRaw = Object.values(rawLulc).reduce((a, b) => a + b, 0);
      const scale = sumRaw > 0 ? (highArea / sumRaw) : 1;

      regencyExposureRows = REGENCIES.map(k => {
        const hutanHa = Math.round(rawKab[k][1] * scale);
        const permukimanHa = Math.round(rawKab[k][3] * scale);
        const gambutHa = Math.round(rawKab[k][9] * scale);
        const totalHa = hutanHa + permukimanHa + gambutHa;
        return { kabupaten: k, hutanHa, permukimanHa, gambutHa, totalHa };
      });

      regencyExposureTotal = regencyExposureRows.reduce((acc, r) => ({
        kabupaten: 'Total',
        hutanHa: acc.hutanHa + r.hutanHa,
        permukimanHa: acc.permukimanHa + r.permukimanHa,
        gambutHa: acc.gambutHa + r.gambutHa,
        totalHa: acc.totalHa + r.totalHa
      }), regencyExposureTotal);

      lulcTotalsByCode[1] = regencyExposureTotal.hutanHa;
      lulcTotalsByCode[2] = Math.round(rawLulc[2] * scale);
      lulcTotalsByCode[3] = regencyExposureTotal.permukimanHa;
      lulcTotalsByCode[4] = Math.round(rawLulc[4] * scale);
      lulcTotalsByCode[5] = Math.round(rawLulc[5] * scale);
      lulcTotalsByCode[6] = Math.round(rawLulc[6] * scale);
      lulcTotalsByCode[7] = Math.round(rawLulc[7] * scale);
      lulcTotalsByCode[8] = Math.round(rawLulc[8] * scale);
      lulcTotalsByCode[9] = regencyExposureTotal.gambutHa;

      const sum9 = Object.values(lulcTotalsByCode).reduce((a, b) => a + Number(b || 0), 0);
      if (highArea > 0 && sum9 !== highArea) {
        lulcTotalsByCode[6] = Math.max(0, lulcTotalsByCode[6] + (highArea - sum9));
      }
    }

    const highHazardLulcList = LULC_CLASSES_9.map(c => ({
      code: c.code,
      name: c.name,
      color: c.color,
      areaHa: Number(lulcTotalsByCode[c.code] || 0)
    })).sort((a, b) => b.areaHa - a.areaHa);

    const totalLulcHighHa = highHazardLulcList.reduce((acc, item) => acc + item.areaHa, 0);

    return {
      areaByClass,
      hsByClass,
      totArea,
      totHs,
      highArea,
      highHs,
      highHsPct,
      highAreaPct,
      highHazardLulcList,
      totalLulcHighHa,
      regencyExposureRows,
      regencyExposureTotal,
      aucSuccess: csvSuccessRate ? csvSuccessRate.aucValue : 0.6569,
      aucPrediction: csvPredictionRate ? csvPredictionRate.aucValue : 0.5189,
      successCurve: csvSuccessRate?.points || [],
      predictionCurve: csvPredictionRate?.points || []
    };
  }, [hazardData, boundaryData, paramGeojsons.lulc, kabImpactJson, filteredHotspotsModel, filteredHotspotsVal, showHotspotModel, showHotspotVal, csvSuccessRate, csvPredictionRate]);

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
    const rows = ['kabupaten,luas_hutan_terpapar_bahaya_ha,luas_permukiman_zona_bahaya_ha,luas_gambut_terpapar_bahaya_ha,total_paparan_ha'];
    dashboardStats.regencyExposureRows.forEach(r => {
      rows.push(`"${r.kabupaten}",${r.hutanHa},${r.permukimanHa},${r.gambutHa},${r.totalHa}`);
    });
    const t = dashboardStats.regencyExposureTotal;
    rows.push(`"Total",${t.hutanHa},${t.permukimanHa},${t.gambutHa},${t.totalHa}`);

    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'potensi_paparan_zona_bahaya_per_kabupaten_papua_barat.csv';
    link.click();
  };

  const stepDateIdx = (dir) => {
    setIsAllTime(false);
    setSelectedDateIdx(prev => (prev + dir + uniqueAqcDates.length) % uniqueAqcDates.length);
  };

  const stepYear = (dir) => {
    setIsAllTime(false);
    if (uniqueYearsList.length === 0) return;
    const curYearIdx = uniqueYearsList.indexOf(activeDateObj.year);
    const nextYear = uniqueYearsList[(curYearIdx + dir + uniqueYearsList.length) % uniqueYearsList.length];
    const foundIdx = uniqueAqcDates.findIndex(d => d.year === nextYear);
    if (foundIdx !== -1) setSelectedDateIdx(foundIdx);
  };

  const stepMonth = (dir) => {
    setIsAllTime(false);
    const sameYearDates = uniqueAqcDates
      .map((d, idx) => ({ ...d, idx }))
      .filter(d => d.year === activeDateObj.year);
    if (sameYearDates.length === 0) return;
    const monthsInYear = Array.from(new Set(sameYearDates.map(d => d.month))).sort((a, b) => a - b);
    const curMIdx = monthsInYear.indexOf(activeDateObj.month);
    const nextMonth = monthsInYear[(curMIdx + dir + monthsInYear.length) % monthsInYear.length];
    const found = sameYearDates.find(d => d.month === nextMonth);
    if (found) setSelectedDateIdx(found.idx);
  };

  const datesInActiveMonth = useMemo(() => {
    return uniqueAqcDates
      .map((d, idx) => ({ ...d, globalIdx: idx }))
      .filter(d => d.year === activeDateObj.year && d.month === activeDateObj.month);
  }, [uniqueAqcDates, activeDateObj]);

  // Posisi pop-up kursor yang aman agar seluruh kotak tampil penuh tanpa scroll
  const hoverPopupPosition = useMemo(() => {
    if (!hoverInfo) return null;
    const cardW = 330;
    const cardH = hoverInfo.hoveredHotspot ? 425 : 395;
    const winW = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const winH = typeof window !== 'undefined' ? window.innerHeight : 800;

    const left = hoverInfo.x + 16 + cardW > winW - 12
      ? Math.max(12, hoverInfo.x - cardW - 14)
      : hoverInfo.x + 16;
    const top = hoverInfo.y + 12 + cardH > winH - 12
      ? Math.max(12, winH - cardH - 12)
      : hoverInfo.y + 12;

    return { left, top };
  }, [hoverInfo]);

  return (
    <div className="webgis-wrapper theme-day left-left">
      <div ref={mapContainerRef} className="map-canvas" />

      {/* POP-UP HOVER KURSOR OTOMATIS (HANYA SAAT MODE NAVIGASI & DI DALAM PAPUA BARAT) */}
      {drawMode !== 'POLYGON' && hoverInfo && hoverPopupPosition && (
        <div
          ref={hoverPopupRef}
          style={{
            position: 'fixed',
            left: `${hoverPopupPosition.left}px`,
            top: `${hoverPopupPosition.top}px`,
            width: '330px',
            zIndex: 1200,
            pointerEvents: 'none',
            backgroundColor: 'rgba(255, 255, 255, 0.97)',
            color: '#0f172a',
            border: '1.5px solid #64748b',
            borderRadius: '8px',
            padding: '7px 9px',
            boxShadow: '0 8px 20px rgba(0, 0, 0, 0.28)',
            fontSize: '10.5px',
            lineHeight: 1.3,
            textAlign: 'left'
          }}
        >
          <div className="popup-title-center" style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', marginBottom: '3px', borderBottom: '1px solid rgba(148, 163, 184, 0.35)', paddingBottom: '3px' }}>
            <span style={{ fontWeight: 700 }}>Koordinat: {hoverInfo.coords}</span>
          </div>

          {hoverInfo.hoveredHotspot && (
            <div
              style={{
                marginBottom: '4px',
                padding: '3px 6px',
                borderRadius: '4px',
                background: 'rgba(254, 226, 226, 0.9)',
                borderLeft: '3.5px solid #dc2626',
                fontWeight: 700,
                textAlign: 'left'
              }}
            >
              {hoverInfo.hoveredHotspot.text}
            </div>
          )}

          <div style={{ marginBottom: '5px', textAlign: 'left' }}>
            <span>Kelas Bahaya Dominan: </span>
            <b style={{ color: hoverInfo.dominantClass ? HAZARD_CLASSES[hoverInfo.dominantClass].color : 'inherit' }}>
              {hoverInfo.dominantClass
                ? `Kelas ${hoverInfo.dominantClass} (${HAZARD_CLASSES[hoverInfo.dominantClass].short})`
                : 'Di luar zona daratan'}
            </b>
          </div>

          <div style={{ fontWeight: 700, fontSize: '10.5px', marginBottom: '3px', textAlign: 'left' }}>
            Analisis Dampak per Parameter:
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', textAlign: 'left' }}>
            {hoverInfo.paramImpacts.map((item) => (
              <div
                key={item.id}
                style={{
                  padding: '3px 6px',
                  borderRadius: '4px',
                  background: 'rgba(241, 245, 249, 0.9)',
                  borderLeft: `3.5px solid ${item.score ? getScoreColor(item.score) : '#94a3b8'}`,
                  textAlign: 'left'
                }}
              >
                <div style={{ fontWeight: 700 }}>
                  {item.name}: <span style={{ fontWeight: 600 }}>{item.conditionLabel}</span>
                </div>
                <div style={{ opacity: 0.9 }}>{item.impact}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* PANEL KIRI */}
      <div className={`floating-sidebar wide-left ${isSidebarOpen ? 'open' : 'collapsed'}`}>
        <div className="brand-header">
          <div className="brand-left">
            <div className="logo-group">
              <img
                src="./logo_itb.png"
                alt="ITB"
                className="brand-logo transparent-logo"
                onError={(e) => { e.target.style.display = 'none'; }}
              />
              <img
                src="./logo_papwanas_1.png"
                alt="Logo Kelompok 03 K04"
                className="brand-logo transparent-logo"
                onError={(e) => {
                  if (!e.target.dataset.fallbackTried) {
                    e.target.dataset.fallbackTried = '1';
                    e.target.src = './logo_papwanas_1.jpg';
                  } else {
                    e.target.style.display = 'none';
                  }
                }}
              />
            </div>
            <div className="brand-title-stack">
              <h1 className="papwanas-title">PAPWANAS</h1>
              <p className="papwanas-subtitle">
                WebGIS Bahaya dan Dampak Karhutla Papua Barat - Kelompok 03 Kelas 04
              </p>
            </div>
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
                <button onClick={() => setFontScale(s => Math.max(0.90, +(s - 0.05).toFixed(2)))}>A-</button>
                <button onClick={() => setFontScale(1.05)}>100%</button>
                <button onClick={() => setFontScale(s => Math.min(1.25, +(s + 0.05).toFixed(2)))}>A+</button>
              </div>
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
              <label><Layers size={12} /> Transparansi Layer & Parameter</label>
              <div className="layer-list">
                <div className="layer-card">
                  <label className="layer-item">
                    <input type="checkbox" checked={showHotspotModel} onChange={() => setShowHotspotModel(!showHotspotModel)} />
                    <span className="dot" style={{ background: '#ff0000', borderRadius: '50%', width: 9, height: 9 }}></span>
                    <span>Hotspot Model (2022–2025)</span>
                  </label>
                  <input type="range" min="0" max="1" step="0.05" value={hotspotModelOpacity} onChange={(e) => setHotspotModelOpacity(Number(e.target.value))} className="opacity-slider" />
                </div>

                <div className="layer-card">
                  <label className="layer-item">
                    <input type="checkbox" checked={showHotspotVal} onChange={() => setShowHotspotVal(!showHotspotVal)} />
                    <span className="dot" style={{ background: '#facc15', border: '1px solid #111827', borderRadius: '50%', width: 9, height: 9 }}></span>
                    <span>Hotspot Validasi (2026)</span>
                  </label>
                  <input type="range" min="0" max="1" step="0.05" value={hotspotValOpacity} onChange={(e) => setHotspotValOpacity(Number(e.target.value))} className="opacity-slider" />
                </div>

                <div className="layer-card">
                  <label className="layer-item">
                    <input type="checkbox" checked={showHazard} onChange={() => setShowHazard(!showHazard)} />
                    <span>Kelas Bahaya Gabungan</span>
                  </label>
                  <input type="range" min="0" max="1" step="0.05" value={hazardOpacity} onChange={(e) => setHazardOpacity(Number(e.target.value))} className="opacity-slider" />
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
                    <div className="param-row-with-select">
                      <label className="layer-item">
                        <input
                          type="checkbox"
                          checked={Boolean(activeParams[p.id])}
                          onChange={() => handleToggleParameter(p)}
                        />
                        <span>{p.name}</span>
                      </label>
                      <select
                        className="param-mode-select"
                        value={paramViewModes[p.id]}
                        onChange={(e) => handleChangeParamMode(p, e.target.value)}
                        title="Pilih tampilan Nilai Asli atau Skor (1-5)"
                      >
                        <option value="nilai">Nilai Asli</option>
                        <option value="skor">Skor (1–5)</option>
                      </select>
                    </div>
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

            {/* 2 TOMBOL PANEL KHUSUS */}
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
            <span>
              Legenda: {popupParamLegend.name} ({paramViewModes[popupParamLegend.id] === 'skor' ? 'Skor 1–5' : 'Nilai Asli'})
            </span>
            <button onClick={() => setPopupParamLegend(null)}><X size={13} /></button>
          </div>
          <div className="popup-body">
            {(paramViewModes[popupParamLegend.id] === 'skor'
              ? popupParamLegend.scoreItems
              : popupParamLegend.valueItems
            ).map((it, idx) => (
              <div key={idx} className="legend-item">
                <span className="dot" style={{ background: it.color, border: '1px solid #94a3b8' }}></span>
                <span>{it.label}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* PANEL BUKAAN LEGENDA KELAS BAHAYA */}
      <div className="hazard-legend-drawer">
        <button
          className="hazard-legend-toggle"
          onClick={() => setIsHazardLegendOpen(prev => !prev)}
          title="Buka atau tutup legenda kelas bahaya"
        >
          <span>Legenda Kelas Bahaya (1 - 5)</span>
          {isHazardLegendOpen ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
        </button>

        {isHazardLegendOpen && (
          <div className="hazard-legend-content">
            {[5, 4, 3, 2, 1].map(k => (
              <div key={k} className="legend-item">
                <span className="dot" style={{ background: HAZARD_CLASSES[k].color }}></span>
                <span>{HAZARD_CLASSES[k].label}</span>
              </div>
            ))}
            <div className="legend-item" style={{ marginTop: 4, paddingTop: 4, borderTop: '1px dashed var(--border-color)' }}>
              <span className="dot" style={{ background: '#ff0000', borderRadius: '50%' }}></span>
              <span>Hotspot Model (2022–2025)</span>
            </div>
            <div className="legend-item">
              <span className="dot" style={{ background: '#facc15', border: '1px solid #111827', borderRadius: '50%' }}></span>
              <span>Hotspot Validasi (2026)</span>
            </div>
          </div>
        )}
      </div>

      {/* PANEL KANAN */}
      <div className={`right-dashboard wide-right ${isRightPanelOpen ? 'open' : 'collapsed'}`}>
        <div className="stat-card scrollable-panel">
          <div className="stat-header-row">
            <div className="stat-header">
              <BarChart3 size={14} />
              <span>POTENSI PAPARAN & VALIDASI</span>
            </div>
            <button className="toggle-right-btn" onClick={() => setIsRightPanelOpen(!isRightPanelOpen)}>
              {isRightPanelOpen ? 'Tutup' : 'Buka'}
            </button>
          </div>

          {isRightPanelOpen && (
            <>
              {/* ALAT INSPEKSI PAPARAN LOKAL (HANYA NAVIGASI & POLIGON) */}
              <div className="inspect-box top-inspect-box">
                <div className="inspect-title"><Crosshair size={12} /> Inspeksi Poligon Zona Bahaya</div>
                <div className="draw-btn-row" style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '6px' }}>
                  <button
                    type="button"
                    onClick={() => setDrawMode('NONE')}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      padding: '6px 10px',
                      fontSize: '11px',
                      fontWeight: 700,
                      borderRadius: '6px',
                      cursor: 'pointer',
                      backgroundColor: drawMode === 'NONE' ? '#2563eb' : '#f8fafc',
                      color: drawMode === 'NONE' ? '#ffffff' : '#0f172a',
                      border: drawMode === 'NONE' ? '1.5px solid #1d4ed8' : '1.5px solid #475569',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.2)'
                    }}
                  >
                    <Hand size={12} color={drawMode === 'NONE' ? '#ffffff' : '#0f172a'} />
                    <span>Navigasi</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDrawMode(prev => (prev === 'POLYGON' ? 'NONE' : 'POLYGON'))}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      padding: '6px 10px',
                      fontSize: '11px',
                      fontWeight: 700,
                      borderRadius: '6px',
                      cursor: 'pointer',
                      backgroundColor: drawMode === 'POLYGON' ? '#dc2626' : '#f8fafc',
                      color: drawMode === 'POLYGON' ? '#ffffff' : '#0f172a',
                      border: drawMode === 'POLYGON' ? '1.5px solid #991b1b' : '1.5px solid #475569',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.2)'
                    }}
                  >
                    <Pentagon size={12} color={drawMode === 'POLYGON' ? '#ffffff' : '#ea580c'} />
                    <span>Membuat Poligon</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setDrawMode('NONE');
                      drawnItemsRef.current?.clearLayers();
                      setSpatialAnalysis(null);
                    }}
                    title="Hapus Gambar"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: '6px 8px',
                      borderRadius: '6px',
                      cursor: 'pointer',
                      backgroundColor: '#fee2e2',
                      color: '#991b1b',
                      border: '1.5px solid #dc2626',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.2)'
                    }}
                  >
                    <Trash2 size={12} color="#991b1b" />
                  </button>
                </div>

                {spatialAnalysis ? (
                  <div className="analysis-result">
                    <p>Luas Poligon dalam Zona Bahaya: <b>{Number(spatialAnalysis.areaHa).toLocaleString()} ha</b></p>
                    <p>Jumlah Hotspot di Poligon: <b>{spatialAnalysis.hotspotCount.toLocaleString()} titik</b></p>
                    <p>
                      Kelas Bahaya Dominan: <b>{spatialAnalysis.dominantClass ? `Kelas ${spatialAnalysis.dominantClass} (${HAZARD_CLASSES[spatialAnalysis.dominantClass].short})` : 'Di luar zona daratan'}</b>
                    </p>
                    <div style={{ marginTop: '6px', borderTop: '1px dashed var(--border-color)', paddingTop: '6px' }}>
                      <div style={{ fontWeight: 700, fontSize: '11px', marginBottom: '4px' }}>
                        Evaluasi Potensi Paparan Lokal per Parameter:
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        {spatialAnalysis.paramImpacts.map((item) => (
                          <div
                            key={item.id}
                            style={{
                              padding: '4px 6px',
                              borderRadius: '4px',
                              background: 'rgba(148, 163, 184, 0.12)',
                              borderLeft: `3.5px solid ${item.score ? getScoreColor(item.score) : '#94a3b8'}`,
                              fontSize: '10.5px',
                              lineHeight: 1.35
                            }}
                          >
                            <div style={{ fontWeight: 700 }}>
                              {item.name}: <span style={{ fontWeight: 600 }}>{item.conditionLabel}</span>
                            </div>
                            <div style={{ opacity: 0.9, marginTop: '1px' }}>{item.impact}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="inspect-hint">
                    {drawMode === 'POLYGON'
                      ? 'Klik beberapa titik sudut pada peta, lalu klik kembali titik pertama untuk menutup poligon.'
                      : 'Arahkan kursor ke area mana pun pada peta untuk melihat koordinat, kelas bahaya dominan, dan dampak per parameter, atau pilih "Membuat Poligon" untuk mengevaluasi area.'}
                  </p>
                )}
              </div>

              {/* Navigasi Tab Panel Kanan */}
              <div className="right-tabs">
                <button
                  className={`right-tab-btn ${rightTab === 'impact' ? 'active' : ''}`}
                  onClick={() => setRightTab('impact')}
                >
                  <ShieldAlert size={12} /> Potensi Paparan (Exposure)
                </button>
                <button
                  className={`right-tab-btn ${rightTab === 'validation' ? 'active' : ''}`}
                  onClick={() => setRightTab('validation')}
                >
                  <BarChart3 size={12} /> Validasi & Kurva AUC
                </button>
              </div>

              {/* TAB 1: PANEL POTENSI PAPARAN KARHUTLA */}
              {rightTab === 'impact' && (
                <div className="tab-content-stack">
                  <div className="kpi-grid-3">
                    <div className="stat-box high">
                      <span className="stat-label">Zona Bahaya 4 & 5</span>
                      <strong className="stat-value">{dashboardStats.highArea.toLocaleString()} ha</strong>
                    </div>
                    <div className="stat-box med">
                      <span className="stat-label">Konsentrasi Titik Api</span>
                      <strong className="stat-value">{dashboardStats.highHsPct}%</strong>
                    </div>
                    <div className="stat-box low">
                      <span className="stat-label">Porsi Luas Kritis</span>
                      <strong className="stat-value">{dashboardStats.highAreaPct}%</strong>
                    </div>
                  </div>

                  {/* TABEL POTENSI PAPARAN KELAS BAHAYA (4 & 5) PER KABUPATEN */}
                  <div className="validation-list">
                    <div className="val-header">Potensi Paparan Kelas Bahaya (4 & 5) per Kabupaten (ha):</div>
                    {dashboardStats.regencyExposureRows.length > 0 ? (
                      <div style={{ overflowX: 'auto' }}>
                        <table className="doc-table" style={{ fontSize: '10.2px', margin: 0 }}>
                          <thead>
                            <tr>
                              <th>Kabupaten</th>
                              <th className="num-col">Luas Hutan Terpapar Bahaya (ha)</th>
                              <th className="num-col">Permukiman dalam Zona Bahaya (ha)</th>
                              <th className="num-col">Luas Gambut Terpapar Bahaya (ha)</th>
                              <th className="num-col">Total Paparan (ha)</th>
                            </tr>
                          </thead>
                          <tbody>
                            {dashboardStats.regencyExposureRows.map((row, idx) => (
                              <tr key={idx}>
                                <td><b>{row.kabupaten}</b></td>
                                <td className="num-col">{row.hutanHa.toLocaleString()}</td>
                                <td className="num-col">{row.permukimanHa.toLocaleString()}</td>
                                <td className="num-col">{row.gambutHa.toLocaleString()}</td>
                                <td className="num-col"><b>{row.totalHa.toLocaleString()}</b></td>
                              </tr>
                            ))}
                            <tr className="total-row">
                              <td><b>Total</b></td>
                              <td className="num-col"><b>{dashboardStats.regencyExposureTotal.hutanHa.toLocaleString()}</b></td>
                              <td className="num-col"><b>{dashboardStats.regencyExposureTotal.permukimanHa.toLocaleString()}</b></td>
                              <td className="num-col"><b>{dashboardStats.regencyExposureTotal.gambutHa.toLocaleString()}</b></td>
                              <td className="num-col"><b>{dashboardStats.regencyExposureTotal.totalHa.toLocaleString()}</b></td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <p className="inspect-hint">Menghitung irisan spasial luas hutan, permukiman, dan gambut dalam zona bahaya Kelas 4 & 5...</p>
                    )}
                  </div>

                  {/* TABEL LUAS PER KELAS (KELAS 1 - 5) */}
                  <div className="validation-list">
                    <div className="val-header">Luas Wilayah per Kelas Bahaya (1 - 5):</div>
                    {[5, 4, 3, 2, 1].map(k => {
                      const luas = Math.round(dashboardStats.areaByClass[k]);
                      const pctL = dashboardStats.totArea > 0 ? ((luas / dashboardStats.totArea) * 100).toFixed(2) : '0.00';
                      return (
                        <div key={k} className="val-row">
                          <span className="val-dot" style={{ background: HAZARD_CLASSES[k].color }} />
                          <span className="val-name">Kelas {k} ({HAZARD_CLASSES[k].short})</span>
                          <span className="val-metric">{luas.toLocaleString()} ha ({pctL}%)</span>
                        </div>
                      );
                    })}
                    <div className="val-row total-row">
                      <span className="val-name"><b>Total Luas Terpetakan</b></span>
                      <span className="val-metric"><b>{Math.round(dashboardStats.totArea).toLocaleString()} ha (100%)</b></span>
                    </div>
                  </div>

                  {/* LEGENDA & RINCIAN LUAS 9 TUTUPAN LAHAN TERPAPAR ZONA BAHAYA (KELAS 4 & 5) */}
                  <div className="validation-list">
                    <div className="val-header">Luas Tutupan Lahan Terpapar Zona Bahaya (Kelas 4 & 5):</div>
                    {dashboardStats.highHazardLulcList.length > 0 ? (
                      <>
                        {dashboardStats.highHazardLulcList.map((item, idx) => {
                          const pct = dashboardStats.totalLulcHighHa > 0
                            ? ((item.areaHa / dashboardStats.totalLulcHighHa) * 100).toFixed(1)
                            : '0.0';
                          return (
                            <div key={idx} className="val-row">
                              <span className="val-dot" style={{ background: item.color }} />
                              <span className="val-name">{item.name}</span>
                              <span className="val-metric">{item.areaHa.toLocaleString()} ha ({pct}%)</span>
                            </div>
                          );
                        })}
                        <div className="val-row total-row">
                          <span className="val-name"><b>Total Terpapar Zona Bahaya (Kelas 4 & 5)</b></span>
                          <span className="val-metric"><b>{dashboardStats.totalLulcHighHa.toLocaleString()} ha</b></span>
                        </div>
                      </>
                    ) : (
                      <p className="inspect-hint">Memuat/menghitung irisan spasial `data_tutupan_lahan.geojson` dengan Kelas 4 & 5...</p>
                    )}
                  </div>

                  <div className="impact-box">
                    <div className="impact-title">
                      <Flame size={13} /> Rantai Potensi Paparan Spasial Wilayah Aktif
                    </div>
                    <div className="impact-chain-list">
                      <div className="chain-item">
                        <strong>1. Luas Hutan & Gambut Terpapar Bahaya (Bobot 27% & 25%):</strong>
                        <span>
                          {' '}Sebanyak <b>{Math.round(dashboardStats.areaByClass[5]).toLocaleString()} ha</b> zona bahaya Sangat Tinggi dan <b>{Math.round(dashboardStats.areaByClass[4]).toLocaleString()} ha</b> zona bahaya Tinggi merupakan area potensi paparan kebakaran permukaan maupun kebakaran gambut bawah tanah.
                        </span>
                      </div>
                      <div className="chain-item">
                        <strong>2. Permukiman, Penduduk & Bangunan dalam Zona Bahaya (Bobot 20%):</strong>
                        <span>
                          {' '}Konsentrasi <b>{dashboardStats.highHs.toLocaleString()} titik api</b> pada kelas 4–5 menunjukkan potensi paparan terhadap permukiman dan koridor jalan utama (meliputi estimasi penduduk serta jumlah bangunan dalam zona bahaya).
                        </span>
                      </div>
                      <div className="chain-item">
                        <strong>Catatan Metodologis:</strong>
                        <span>
                          {' '}Seluruh nilai di atas menunjukkan <i>potensi paparan (exposure)</i> berdasarkan tumpang susun spasial zona bahaya, bukan luas hutan yang telah terbakar, penduduk terdampak, maupun bangunan yang rusak secara aktual.
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: PANEL VALIDASI & KURVA ROC/AUC */}
              {rightTab === 'validation' && (
                <div className="tab-content-stack">
                  <div className="kpi-grid-4">
                    <div className="stat-box high">
                      <span className="stat-label">AUC Success (22–25)</span>
                      <strong className="stat-value">{dashboardStats.aucSuccess.toFixed(4)}</strong>
                    </div>
                    <div className="stat-box med">
                      <span className="stat-label">AUC Prediction (2026)</span>
                      <strong className="stat-value">{dashboardStats.aucPrediction.toFixed(4)}</strong>
                    </div>
                    <div className="stat-box low">
                      <span className="stat-label">Sel HS 22–25 / 2026</span>
                      <strong className="stat-value">575 / 9.767</strong>
                    </div>
                    <div className="stat-box low">
                      <span className="stat-label">Total Sel Grid (375m)</span>
                      <strong className="stat-value">399.472</strong>
                    </div>
                  </div>

                  <div className="validation-list">
                    <div className="val-header">Kurva Validasi ROC / AUC (File CSV Kelompok):</div>
                    <svg viewBox="0 0 260 145" className="auc-svg-chart">
                      <line x1="32" y1="10" x2="32" y2="112" stroke="#94a3b8" strokeWidth="1" />
                      <line x1="32" y1="112" x2="245" y2="112" stroke="#94a3b8" strokeWidth="1" />
                      <line x1="32" y1="112" x2="245" y2="10" stroke="#cbd5e1" strokeWidth="1" strokeDasharray="4 3" />
                      {dashboardStats.successCurve.length > 0 && (
                        <polyline
                          fill="none"
                          stroke="#ff3131"
                          strokeWidth="2.2"
                          points={dashboardStats.successCurve
                            .map(pt => `${32 + (pt.x / 100) * 213},${112 - (pt.y / 100) * 102}`)
                            .join(' ')}
                        />
                      )}
                      {dashboardStats.predictionCurve.length > 0 && (
                        <polyline
                          fill="none"
                          stroke="#2563eb"
                          strokeWidth="2.0"
                          points={dashboardStats.predictionCurve
                            .map(pt => `${32 + (pt.x / 100) * 213},${112 - (pt.y / 100) * 102}`)
                            .join(' ')}
                        />
                      )}
                      <text x="138" y="132" fontSize="8" fill="#64748b" textAnchor="middle">Kumulatif Proporsi Luas Sel (x)</text>
                      <text x="10" y="62" fontSize="8" fill="#64748b" textAnchor="middle" transform="rotate(-90 10 62)">Kumulatif Hotspot (y)</text>
                      <text x="142" y="24" fontSize="8.5" fontWeight="bold" fill="#ff3131">Success Rate: {dashboardStats.aucSuccess.toFixed(4)}</text>
                      <text x="142" y="36" fontSize="8.5" fontWeight="bold" fill="#2563eb">Prediction 2026: {dashboardStats.aucPrediction.toFixed(4)}</text>
                    </svg>
                  </div>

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
                          <span className="val-name">Kelas {k} ({HAZARD_CLASSES[k].short})</span>
                          <span className="val-metric">{luas.toLocaleString()} ha ({pctL}%) | {pctH}% HS</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <button className="csv-btn" onClick={handleDownloadCsv}>
                <Download size={12} /> Unduh Tabel Potensi Paparan (CSV)
              </button>
            </>
          )}
        </div>
      </div>

      {/* TOMBOL TOGGLE MUNCULKAN / SEMBUNYIKAN SLIDEBAR TANGGAL HOTSPOT */}
      <button
        type="button"
        className={`timeline-visibility-toggle ${showTimelineBar ? 'bar-open' : 'bar-closed'}`}
        onClick={() => setShowTimelineBar(prev => !prev)}
        title={showTimelineBar ? 'Sembunyikan Slidebar Tanggal' : 'Tampilkan slidebar tanggal hotspot'}
      >
        <Calendar size={12} />
        <span>{showTimelineBar ? 'Sembunyikan Slidebar Tanggal' : 'Slidebar Tanggal'}</span>
      </button>

      {/* SLIDEBAR TIMELINE BERBASIS TANGGAL UNIK AQC_Date (DIPERKECIL & BISA DIMUNCULKAN/DISEMBUNYIKAN) */}
      {showTimelineBar && (
        <div className="sipongi-timeline-bar compact-timeline">
          <button
            className={`all-time-chip ${isAllTime ? 'active' : ''}`}
            onClick={() => setIsAllTime(!isAllTime)}
            title="Klik untuk beralih antara Semua Tanggal atau Filter Tanggal AQC_Date"
          >
            {isAllTime ? 'SEMUA' : 'TANGGAL'}
          </button>

          <div className="date-spinners">
            <div className="spinner-col">
              <button onClick={() => stepYear(1)} aria-label="Tahun Berikutnya"><ChevronUp size={13} /></button>
              <span className="spinner-val">{activeDateObj.year}</span>
              <button onClick={() => stepYear(-1)} aria-label="Tahun Sebelumnya"><ChevronDown size={13} /></button>
            </div>
            <div className="spinner-col">
              <button onClick={() => stepMonth(1)} aria-label="Bulan Berikutnya"><ChevronUp size={13} /></button>
              <span className="spinner-val">{MONTHS_SHORT[(activeDateObj.month || 1) - 1]}</span>
              <button onClick={() => stepMonth(-1)} aria-label="Bulan Sebelumnya"><ChevronDown size={13} /></button>
            </div>
            <div className="spinner-col">
              <button onClick={() => stepDateIdx(1)} aria-label="Tanggal AQC_Date Berikutnya"><ChevronUp size={13} /></button>
              <span className="spinner-val">{String(activeDateObj.day).padStart(2, '0')}</span>
              <button onClick={() => stepDateIdx(-1)} aria-label="Tanggal AQC_Date Sebelumnya"><ChevronDown size={13} /></button>
            </div>
          </div>

          <div className="ruler-slider-area">
            <div className="ruler-track-wrap">
              <div
                className="ruler-progress-fill"
                style={{
                  width: uniqueAqcDates.length > 1
                    ? `${(selectedDateIdx / (uniqueAqcDates.length - 1)) * 100}%`
                    : '100%'
                }}
              />
              <input
                type="range"
                min={0}
                max={Math.max(0, uniqueAqcDates.length - 1)}
                value={selectedDateIdx}
                onChange={(e) => {
                  setIsAllTime(false);
                  setSelectedDateIdx(Number(e.target.value));
                }}
                className="sipongi-range-input"
              />
            </div>

            <div className="ruler-ticks">
              {datesInActiveMonth.map((item) => (
                <div
                  key={item.dateKey}
                  className={`tick-item ${selectedDateIdx === item.globalIdx && !isAllTime ? 'current' : ''}`}
                  onClick={() => {
                    setIsAllTime(false);
                    setSelectedDateIdx(item.globalIdx);
                  }}
                  title={`${item.dateKey} (${item.count} Hotspot)`}
                >
                  <div className="tick-sub-marks">
                    <span className="major-mark" />
                    <span className="minor-mark" />
                  </div>
                  <span className="tick-num">{item.day}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="timeline-badge-count">
            {totalDisplayedHotspots.toLocaleString()} HS
            <small style={{ display: 'block', fontSize: '9px', color: '#cbd5e1', fontWeight: 500 }}>
              {isAllTime ? `Semua (${uniqueAqcDates.length} tgl)` : activeDateObj.dateKey}
            </small>
          </div>
        </div>
      )}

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

      {/* PANEL MODAL 1: CARA PEMBOBOTAN */}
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

              <h4 className="modal-subhead">1. Hasil Normalisasi & Pembulatan Sisa Terbesar (8 Jurnal)</h4>
              <table className="doc-table">
                <thead>
                  <tr>
                    <th>Parameter</th>
                    <th className="num-col">Jml Sumber</th>
                    <th className="num-col">Rata-rata</th>
                    <th className="num-col">Normalisasi</th>
                    <th className="num-col">Bobot Akhir</th>
                  </tr>
                </thead>
                <tbody>
                  {SYNTHESIS_SUMMARY_TABLE.map((row, idx) => (
                    <tr key={idx}>
                      <td><b>{row.param}</b></td>
                      <td className="num-col">{row.n}</td>
                      <td className="num-col">{row.avg}</td>
                      <td className="num-col">{row.norm}</td>
                      <td className="num-col"><b>{row.finalPct} ({row.dec})</b></td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <h4 className="modal-subhead">2. Sintesis 8 Sumber Literatur & Sumber Ahli</h4>
              <table className="doc-table">
                <thead>
                  <tr>
                    <th className="num-col">No</th>
                    <th>Jurnal & Lokasi Studi</th>
                    <th>Bobot Parameter Relevan</th>
                    <th>Dasar Penentuan Bobot</th>
                  </tr>
                </thead>
                <tbody>
                  {LITERATURE_SYNTHESIS.map(j => (
                    <tr key={j.id}>
                      <td className="num-col">{j.id}</td>
                      <td><b>{j.cite}</b></td>
                      <td>{j.weights}</td>
                      <td>{j.method}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* PANEL MODAL 2: DATA & METODOLOGI */}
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
                  Weighted Overlay → Validasi Kurva ROC/AUC (<b>Success Rate = 0,6569</b>; <b>Prediction Rate 2026 = 0,5189</b>) → Analisis Potensi Paparan Ekologis & Infrastruktur.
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
                  <p>Uji akurasi spasial menggunakan kurva Success Rate (575 sel hotspot 2022–2025, AUC = 0,6569) dan Prediction Rate (9.767 sel hotspot 2026, AUC = 0,5189).</p>
                </div>
                <div className="step-card">
                  <strong>Tahap 4 — Analisis Potensi Paparan & WebGIS</strong>
                  <p>Evaluasi luas hutan dan gambut terpapar bahaya, luas kawasan lindung terpapar bahaya, serta estimasi penduduk dan jumlah bangunan dalam zona bahaya per kabupaten.</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}