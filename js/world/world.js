window.Leonida = window.Leonida || {};

window.Leonida.World = (function () {
  const WIDTH = 6400;
  const HEIGHT = 8000;
  const SIZE = 8000;
  const WATER_Y = 6400;

  // =========================================================================
  // GEOMETRY HELPERS (Catmull-Rom splines, AABB, point-in-polygon, edge proj)
  // =========================================================================

  function catmullRomSubdivide(controlPts, segmentsPerSpan, closed) {
    const n = controlPts.length;
    if (n < 2) return controlPts.map((p) => ({ x: p.x, y: p.y }));
    const out = [];
    const steps = Math.max(1, segmentsPerSpan || 4);
    const count = closed ? n : n - 1;
    for (let i = 0; i < count; i++) {
      const p0 = controlPts[(i - 1 + n) % n];
      const p1 = controlPts[i];
      const p2 = controlPts[(i + 1) % n];
      const p3 = controlPts[(i + 2) % n];
      const a0 = !closed && i === 0 ? p1 : p0;
      const a3 = !closed && i === n - 2 ? p2 : p3;
      const jEnd = (!closed && i === count - 1) ? steps : steps - 1;
      for (let j = 0; j <= jEnd; j++) {
        const t = j / steps;
        const t2 = t * t;
        const t3 = t2 * t;
        const x = 0.5 * (
          (2 * p1.x) +
          (-a0.x + p2.x) * t +
          (2 * a0.x - 5 * p1.x + 4 * p2.x - a3.x) * t2 +
          (-a0.x + 3 * p1.x - 3 * p2.x + a3.x) * t3
        );
        const y = 0.5 * (
          (2 * p1.y) +
          (-a0.y + p2.y) * t +
          (2 * a0.y - 5 * p1.y + 4 * p2.y - a3.y) * t2 +
          (-a0.y + 3 * p1.y - 3 * p2.y + a3.y) * t3
        );
        out.push({ x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 });
      }
    }
    return out;
  }

  function computePolyBBox(points) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    return { minX, minY, maxX, maxY };
  }

  function computePolyCentroid(points) {
    let sx = 0, sy = 0;
    for (let i = 0; i < points.length; i++) {
      sx += points[i].x;
      sy += points[i].y;
    }
    const n = points.length || 1;
    return { x: sx / n, y: sy / n };
  }

  function pointInPoly(x, y, poly) {
    if (!poly) return false;
    const isArr = Array.isArray(poly);
    const pts = isArr ? poly : poly.points;
    if (!pts || pts.length < 3) return false;
    if (!isArr) {
      if (typeof poly.minX === 'number') {
        if (x < poly.minX || x > poly.maxX || y < poly.minY || y > poly.maxY) return false;
      } else if (poly.bbox) {
        const b = poly.bbox;
        if (x < b.minX || x > b.maxX || y < b.minY || y > b.maxY) return false;
      }
    }
    let inside = false;
    const n = pts.length;
    if (Array.isArray(pts[0])) {
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const pi = pts[i];
        const pj = pts[j];
        const xi = pi[0], yi = pi[1];
        const xj = pj[0], yj = pj[1];
        if (((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)) {
          inside = !inside;
        }
      }
    } else {
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const pi = pts[i];
        const pj = pts[j];
        const xi = pi.x, yi = pi.y;
        const xj = pj.x, yj = pj.y;
        if (((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)) {
          inside = !inside;
        }
      }
    }
    return inside;
  }

  function closestPointOnPolyEdge(x, y, poly) {
    const pts = poly && poly.points ? poly.points : poly;
    let bestDistSq = Infinity;
    let bestX = x, bestY = y;
    let bestNx = 0, bestNy = -1;
    for (let i = 0, n = pts.length; i < n; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const lenSq = dx * dx + dy * dy;
      let t = 0;
      if (lenSq > 0.0001) {
        t = ((x - a.x) * dx + (y - a.y) * dy) / lenSq;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
      }
      const cx = a.x + t * dx;
      const cy = a.y + t * dy;
      const ex = x - cx;
      const ey = y - cy;
      const dSq = ex * ex + ey * ey;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestX = cx;
        bestY = cy;
        const len = Math.sqrt(lenSq) || 1;
        bestNx = -dy / len;
        bestNy = dx / len;
      }
    }
    return { x: bestX, y: bestY, distSq: bestDistSq, nx: bestNx, ny: bestNy };
  }

  function shrinkPolygon(points, insetPx) {
    const c = computePolyCentroid(points);
    return points.map((p) => {
      const dx = c.x - p.x;
      const dy = c.y - p.y;
      const dist = Math.hypot(dx, dy) || 1;
      const shift = Math.min(insetPx, dist * 0.35);
      return {
        x: Math.round((p.x + (dx / dist) * shift) * 10) / 10,
        y: Math.round((p.y + (dy / dist) * shift) * 10) / 10
      };
    });
  }

  function buildShorelineBeachBand(outerCtrl, innerCtrl) {
    const outer = catmullRomSubdivide(outerCtrl, 3, false);
    const inner = catmullRomSubdivide(innerCtrl, 3, false).reverse();
    return outer.concat(inner);
  }

  // =========================================================================
  // STATE OF LEONIDA V16 LANDMASSES (6400 x 8000 PORTRAIT SILHOUETTE)
  // =========================================================================

  // 1. Mainland Peninsula (clockwise):
  //    - Northern Mount Kalaga crown (x: 2450..4650, y: 580..1850)
  //    - Eastern Vice City coast (x: 4750..5100, y: 3150..5650) with harbor seawall at x: 4960
  //    - Sweeping southwest Grassrivers delta (x: 2050..4350, y: 5250..6380) & Hamlet (4360, 6220)
  //    - Indented western Gulf coast around Port Gellhorn (x: 1280..2550, y: 1750..3650)
  //      with Bocamar Bay inlet at y: 1920..2130 (spanned by Bocamar Bridge at x: 1850)
  const mainIslandPoints = [
    // Northern Mount Kalaga Crown (west to east)
    { x: 2460, y: 1020 },
    { x: 2620, y: 760 },
    { x: 2940, y: 615 },
    { x: 3360, y: 580 },
    { x: 3840, y: 595 },
    { x: 4280, y: 660 },
    { x: 4610, y: 840 },
    { x: 4740, y: 1180 },
    { x: 4790, y: 1620 },
    // Northeast Coast east of Lake Leonida & I-97
    { x: 4840, y: 2120 },
    { x: 4870, y: 2640 },
    { x: 4920, y: 3150 },
    // Eastern Vice City Waterfront facing Vice Bay (x ~ 4960..5020)
    { x: 4970, y: 3560 },
    { x: 4975, y: 3960 },
    { x: 4975, y: 4360 },
    // Vice Harbor Pier seawall notch (pier at x: 4920..5060, y: 4620..4706)
    { x: 4960, y: 4580 },
    { x: 4960, y: 4760 },
    { x: 4975, y: 5120 },
    { x: 4990, y: 5480 },
    { x: 4860, y: 5760 },
    // Southeast Hamlet Headland (connects to Bahia Honda Bridge at x: 4330..4398)
    { x: 4660, y: 6080 },
    { x: 4460, y: 6320 },
    { x: 4240, y: 6340 },
    // Sweeping Southwest Grassrivers Delta (x: 2050..4240, y: 5250..6380)
    { x: 3860, y: 6370 },
    { x: 3420, y: 6350 },
    { x: 2940, y: 6330 },
    { x: 2480, y: 6260 },
    { x: 2120, y: 6060 },
    { x: 1960, y: 5720 },
    { x: 1740, y: 5480 },
    // Western Gulf Coast south of Port Gellhorn (west of Route 27 at x: 1850)
    { x: 1660, y: 4980 },
    { x: 1640, y: 4420 },
    { x: 1580, y: 3860 },
    // Port Gellhorn Peninsula & Indented Gulf Coast (connects to Draper Causeway at y: 2550, x: 1520)
    { x: 1460, y: 3420 },
    { x: 1340, y: 3020 },
    { x: 1480, y: 2660 },
    { x: 1510, y: 2480 },
    { x: 1440, y: 2220 },
    { x: 1680, y: 2160 },
    // Bocamar Bay coastal inlet (cuts east to x: 1990 so Bocamar Bridge x: 1850, y: 1880..2160 spans water)
    { x: 1990, y: 2110 },
    { x: 1990, y: 1930 },
    // Northwest Headland north of Bocamar Bay (enclosing Route 27 y: 1550..1880)
    { x: 1740, y: 1880 },
    { x: 1680, y: 1520 },
    { x: 2020, y: 1360 },
    { x: 2320, y: 1240 }
  ];

  // 2. Vice Beach Barrier Island (x: 5340..5920, y: 3180..5480)
  const viceBeachControl = [
    { x: 5440, y: 3190 },
    { x: 5760, y: 3220 },
    { x: 5910, y: 3560 },
    { x: 5920, y: 4160 },
    { x: 5915, y: 4780 },
    { x: 5860, y: 5340 },
    { x: 5620, y: 5480 },
    { x: 5390, y: 5420 },
    { x: 5345, y: 4960 },
    { x: 5355, y: 4360 },
    { x: 5355, y: 3740 },
    { x: 5370, y: 3360 }
  ];
  const viceBeachPoints = catmullRomSubdivide(viceBeachControl, 2, true);

  // 3. Starfish Island in Vice Bay (x: 5060..5280, y: 4160..4440)
  const starfishControl = [
    { x: 5110, y: 4165 },
    { x: 5230, y: 4170 },
    { x: 5280, y: 4250 },
    { x: 5280, y: 4395 },
    { x: 5245, y: 4442 },
    { x: 5092, y: 4442 },
    { x: 5058, y: 4395 },
    { x: 5062, y: 4240 }
  ];
  const starfishPoints = catmullRomSubdivide(starfishControl, 2, true);

  // 4. Port Vice City Cargo Island in Vice Bay (x: 4980..5260, y: 4920..5260)
  const portViceControl = [
    { x: 5020, y: 4925 },
    { x: 5210, y: 4925 },
    { x: 5260, y: 5010 },
    { x: 5258, y: 5180 },
    { x: 5200, y: 5255 },
    { x: 5020, y: 5255 },
    { x: 4980, y: 5175 },
    { x: 4982, y: 5005 }
  ];
  const portVicePoints = catmullRomSubdivide(portViceControl, 2, true);

  // 5. Draper Island offshore west of Port Gellhorn (x: 780..1240, y: 2180..2920)
  const draperControl = [
    { x: 920, y: 2185 },
    { x: 1130, y: 2220 },
    { x: 1235, y: 2420 },
    { x: 1238, y: 2660 },
    { x: 1170, y: 2860 },
    { x: 980, y: 2920 },
    { x: 830, y: 2840 },
    { x: 782, y: 2610 },
    { x: 795, y: 2360 }
  ];
  const draperPoints = catmullRomSubdivide(draperControl, 2, true);

  // 6. Southern Leonida Keys Archipelago (4 organic islands curving southwest)
  // 6a. Bahia Honda Key (x: 4120..4620, y: 6380..6750)
  const bahiaHondaControl = [
    { x: 4260, y: 6385 },
    { x: 4480, y: 6385 },
    { x: 4615, y: 6480 },
    { x: 4590, y: 6620 },
    { x: 4420, y: 6735 },
    { x: 4175, y: 6748 },
    { x: 4118, y: 6660 },
    { x: 4145, y: 6490 }
  ];
  const bahiaHondaPoints = catmullRomSubdivide(bahiaHondaControl, 2, true);

  // 6b. Catalan Key (x: 3320..3940, y: 6630..7100 — NE lobe reaches y: 6630 for Seven Mile Bridge East)
  const catalanKeyControl = [
    { x: 3740, y: 6635 },
    { x: 3930, y: 6665 },
    { x: 3925, y: 6860 },
    { x: 3845, y: 7065 },
    { x: 3540, y: 7105 },
    { x: 3340, y: 7075 },
    { x: 3320, y: 6930 },
    { x: 3480, y: 6755 }
  ];
  const catalanKeyPoints = catmullRomSubdivide(catalanKeyControl, 2, true);

  // 6c. Gator Key (x: 2440..3080, y: 6940..7280) — Gator Keys Trailer Park & Dot's Diner
  const gatorKeyControl = [
    { x: 2560, y: 6945 },
    { x: 2880, y: 6945 },
    { x: 3075, y: 7010 },
    { x: 3065, y: 7175 },
    { x: 2910, y: 7275 },
    { x: 2610, y: 7275 },
    { x: 2445, y: 7195 },
    { x: 2445, y: 7035 }
  ];
  const gatorKeyPoints = catmullRomSubdivide(gatorKeyControl, 2, true);

  // 6d. Key Lento (x: 1460..2260, y: 6680..7320) — iconic triangular western key with airstrip & marina
  const keyLentoControl = [
    { x: 1840, y: 6685 },
    { x: 2080, y: 6780 },
    { x: 2255, y: 6970 },
    { x: 2245, y: 7170 },
    { x: 2060, y: 7310 },
    { x: 1720, y: 7315 },
    { x: 1475, y: 7190 },
    { x: 1465, y: 6960 },
    { x: 1620, y: 6780 }
  ];
  const keyLentoPoints = catmullRomSubdivide(keyLentoControl, 2, true);

  // 7. Northern Mount Kalaga Barrier Islands (3 cays off N/NW tip, y: 340..620)
  const kalagaNwCayPoints = catmullRomSubdivide([
    { x: 2290, y: 470 }, { x: 2470, y: 465 }, { x: 2560, y: 525 },
    { x: 2525, y: 595 }, { x: 2350, y: 605 }, { x: 2245, y: 550 }
  ], 2, true);
  const kalagaNorthKeyPoints = catmullRomSubdivide([
    { x: 2880, y: 355 }, { x: 3160, y: 350 }, { x: 3260, y: 410 },
    { x: 3205, y: 478 }, { x: 2930, y: 485 }, { x: 2825, y: 425 }
  ], 2, true);
  const kalagaNeCayPoints = catmullRomSubdivide([
    { x: 3600, y: 370 }, { x: 3870, y: 368 }, { x: 3960, y: 428 },
    { x: 3905, y: 492 }, { x: 3640, y: 495 }, { x: 3545, y: 435 }
  ], 2, true);

  // 8. Southwest Gulf Barrier Keys (2 offshore keys south of Port Gellhorn / west of Grassrivers, x: 1180..1760, y: 4250..5350)
  const capriBarrierKeyPoints = catmullRomSubdivide([
    { x: 1290, y: 4280 }, { x: 1455, y: 4310 }, { x: 1510, y: 4460 },
    { x: 1485, y: 4630 }, { x: 1350, y: 4680 }, { x: 1225, y: 4580 }, { x: 1220, y: 4410 }
  ], 2, true);
  const pelicanShoalKeyPoints = catmullRomSubdivide([
    { x: 1330, y: 4880 }, { x: 1490, y: 4920 }, { x: 1540, y: 5090 },
    { x: 1500, y: 5270 }, { x: 1365, y: 5315 }, { x: 1265, y: 5190 }, { x: 1265, y: 5010 }
  ], 2, true);

  // 9. Venetian Islands (2 luxury residential islands in Vice Bay along Venetian Causeway, north of Starfish Island)
  const venetianWestPoints = catmullRomSubdivide([
    { x: 5055, y: 3550 }, { x: 5130, y: 3550 }, { x: 5152, y: 3620 },
    { x: 5152, y: 3760 }, { x: 5130, y: 3825 }, { x: 5055, y: 3825 },
    { x: 5030, y: 3760 }, { x: 5030, y: 3620 }
  ], 2, true);
  const venetianEastPoints = catmullRomSubdivide([
    { x: 5212, y: 3550 }, { x: 5288, y: 3550 }, { x: 5310, y: 3620 },
    { x: 5310, y: 3760 }, { x: 5288, y: 3825 }, { x: 5212, y: 3825 },
    { x: 5190, y: 3760 }, { x: 5190, y: 3620 }
  ], 2, true);

  // 10. Stiltsville (cluster of iconic stilt-house piers/decks in shallow turquoise bay south of Vice Beach)
  const stiltsvilleNorthPierPoints = [
    { x: 5255, y: 5625 }, { x: 5365, y: 5625 },
    { x: 5365, y: 5725 }, { x: 5255, y: 5725 }
  ];
  const stiltsvilleSouthPierPoints = [
    { x: 5370, y: 5740 }, { x: 5480, y: 5740 },
    { x: 5480, y: 5850 }, { x: 5370, y: 5850 }
  ];

  const landPolygons = [
    {
      id: 'main_leonida',
      name: 'LEONIDA MAINLAND',
      isMainland: true,
      points: mainIslandPoints,
      bbox: computePolyBBox(mainIslandPoints),
      centroid: computePolyCentroid(mainIslandPoints)
    },
    {
      id: 'vice_beach_island',
      name: 'VICE BEACH',
      isMainland: false,
      points: viceBeachPoints,
      bbox: computePolyBBox(viceBeachPoints),
      centroid: computePolyCentroid(viceBeachPoints)
    },
    {
      id: 'starfish_island',
      name: 'STARFISH ISLAND',
      isMainland: false,
      points: starfishPoints,
      bbox: computePolyBBox(starfishPoints),
      centroid: computePolyCentroid(starfishPoints)
    },
    {
      id: 'port_vice_island',
      name: 'PORT VICE CITY',
      isMainland: false,
      points: portVicePoints,
      bbox: computePolyBBox(portVicePoints),
      centroid: computePolyCentroid(portVicePoints)
    },
    {
      id: 'draper_island',
      name: 'DRAPER ISLAND',
      isMainland: false,
      points: draperPoints,
      bbox: computePolyBBox(draperPoints),
      centroid: computePolyCentroid(draperPoints)
    },
    {
      id: 'bahia_honda_key',
      name: 'BAHIA HONDA KEY',
      isMainland: false,
      points: bahiaHondaPoints,
      bbox: computePolyBBox(bahiaHondaPoints),
      centroid: computePolyCentroid(bahiaHondaPoints)
    },
    {
      id: 'catalan_key',
      name: 'CATALAN KEY',
      isMainland: false,
      points: catalanKeyPoints,
      bbox: computePolyBBox(catalanKeyPoints),
      centroid: computePolyCentroid(catalanKeyPoints)
    },
    {
      id: 'gator_key',
      name: 'GATOR KEY',
      isMainland: false,
      points: gatorKeyPoints,
      bbox: computePolyBBox(gatorKeyPoints),
      centroid: computePolyCentroid(gatorKeyPoints)
    },
    {
      id: 'key_lento',
      name: 'KEY LENTO',
      isMainland: false,
      points: keyLentoPoints,
      bbox: computePolyBBox(keyLentoPoints),
      centroid: computePolyCentroid(keyLentoPoints)
    },
    {
      id: 'kalaga_nw_cay',
      name: 'KALAGA NORTHWEST CAY',
      isMainland: false,
      points: kalagaNwCayPoints,
      bbox: computePolyBBox(kalagaNwCayPoints),
      centroid: computePolyCentroid(kalagaNwCayPoints)
    },
    {
      id: 'kalaga_north_key',
      name: 'KALAGA BARRIER KEY',
      isMainland: false,
      points: kalagaNorthKeyPoints,
      bbox: computePolyBBox(kalagaNorthKeyPoints),
      centroid: computePolyCentroid(kalagaNorthKeyPoints)
    },
    {
      id: 'kalaga_ne_cay',
      name: 'KALAGA NORTHEAST CAY',
      isMainland: false,
      points: kalagaNeCayPoints,
      bbox: computePolyBBox(kalagaNeCayPoints),
      centroid: computePolyCentroid(kalagaNeCayPoints)
    },
    {
      id: 'capri_barrier_key',
      name: 'CAPRI BARRIER KEY',
      isMainland: false,
      points: capriBarrierKeyPoints,
      bbox: computePolyBBox(capriBarrierKeyPoints),
      centroid: computePolyCentroid(capriBarrierKeyPoints)
    },
    {
      id: 'pelican_shoal_key',
      name: 'PELICAN SHOAL KEY',
      isMainland: false,
      points: pelicanShoalKeyPoints,
      bbox: computePolyBBox(pelicanShoalKeyPoints),
      centroid: computePolyCentroid(pelicanShoalKeyPoints)
    },
    {
      id: 'venetian_west_island',
      name: 'VENETIAN ISLANDS',
      isMainland: false,
      points: venetianWestPoints,
      bbox: computePolyBBox(venetianWestPoints),
      centroid: computePolyCentroid(venetianWestPoints)
    },
    {
      id: 'venetian_east_island',
      name: 'VENETIAN ISLANDS',
      isMainland: false,
      points: venetianEastPoints,
      bbox: computePolyBBox(venetianEastPoints),
      centroid: computePolyCentroid(venetianEastPoints)
    },
    {
      id: 'stiltsville_north_pier',
      name: 'STILTSVILLE',
      isMainland: false,
      points: stiltsvilleNorthPierPoints,
      bbox: computePolyBBox(stiltsvilleNorthPierPoints),
      centroid: computePolyCentroid(stiltsvilleNorthPierPoints)
    },
    {
      id: 'stiltsville_south_pier',
      name: 'STILTSVILLE',
      isMainland: false,
      points: stiltsvilleSouthPierPoints,
      bbox: computePolyBBox(stiltsvilleSouthPierPoints),
      centroid: computePolyCentroid(stiltsvilleSouthPierPoints)
    }
  ];
  // Precompute flat { minX, maxX, minY, maxY } AABBs on every landPolygon for O(1) early-reject in isWater()
  for (let i = 0; i < landPolygons.length; i++) {
    const lp = landPolygons[i];
    const b = lp.bbox || computePolyBBox(lp.points);
    lp.bbox = b;
    lp.minX = b.minX;
    lp.maxX = b.maxX;
    lp.minY = b.minY;
    lp.maxY = b.maxY;
  }

  // Backward-compatible islands array referencing organic polygons
  const islands = [
    { x: 5340, y: 3180, w: 580, h: 2300, name: 'VICE BEACH', beachPad: true, polygon: viceBeachPoints },
    { x: 5060, y: 4160, w: 220, h: 280, name: 'STARFISH ISLAND', beachPad: true, polygon: starfishPoints },
    { x: 4980, y: 4920, w: 280, h: 340, name: 'PORT VICE CITY', beachPad: false, polygon: portVicePoints },
    { x: 780, y: 2180, w: 460, h: 740, name: 'DRAPER ISLAND', beachPad: true, polygon: draperPoints },
    { x: 4120, y: 6380, w: 500, h: 340, name: 'BAHIA HONDA KEY', beachPad: true, polygon: bahiaHondaPoints },
    { x: 3320, y: 6680, w: 620, h: 420, name: 'CATALAN KEY', beachPad: true, polygon: catalanKeyPoints },
    { x: 2440, y: 6940, w: 640, h: 340, name: 'GATOR KEY', beachPad: true, polygon: gatorKeyPoints },
    { x: 1460, y: 6680, w: 800, h: 640, name: 'KEY LENTO', beachPad: true, polygon: keyLentoPoints },
    { x: 2245, y: 465, w: 315, h: 140, name: 'KALAGA NORTHWEST CAY', beachPad: true, polygon: kalagaNwCayPoints },
    { x: 2825, y: 350, w: 435, h: 135, name: 'KALAGA BARRIER KEY', beachPad: true, polygon: kalagaNorthKeyPoints },
    { x: 3545, y: 368, w: 415, h: 127, name: 'KALAGA NORTHEAST CAY', beachPad: true, polygon: kalagaNeCayPoints },
    { x: 1220, y: 4280, w: 290, h: 400, name: 'CAPRI BARRIER KEY', beachPad: true, polygon: capriBarrierKeyPoints },
    { x: 1265, y: 4880, w: 275, h: 435, name: 'PELICAN SHOAL KEY', beachPad: true, polygon: pelicanShoalKeyPoints },
    { x: 5030, y: 3550, w: 122, h: 275, name: 'VENETIAN ISLANDS', beachPad: true, polygon: venetianWestPoints },
    { x: 5190, y: 3550, w: 120, h: 275, name: 'VENETIAN ISLANDS', beachPad: true, polygon: venetianEastPoints },
    { x: 5255, y: 5625, w: 110, h: 100, name: 'STILTSVILLE', beachPad: false, polygon: stiltsvilleNorthPierPoints },
    { x: 5370, y: 5740, w: 110, h: 110, name: 'STILTSVILLE', beachPad: false, polygon: stiltsvilleSouthPierPoints }
  ];
  const starfishIsland = islands[1];

  // =========================================================================
  // INLAND LAKES (Lake Leonida, Cottonmouth Lake, Kalaga Alpine Lake)
  // =========================================================================

  function makeOrganicLake(id, name, cx, cy, rx, ry, vertexCount, wobbleSeed, eastCapX) {
    const poly = [];
    const points = [];
    for (let i = 0; i < vertexCount; i++) {
      const a = (i / vertexCount) * Math.PI * 2;
      const w = 1 + 0.08 * Math.sin(a * 3 + wobbleSeed) + 0.05 * Math.cos(a * 5 - wobbleSeed * 1.7);
      let px = Math.round(cx + Math.cos(a) * rx * w);
      const py = Math.round(cy + Math.sin(a) * ry * w);
      if (typeof eastCapX === 'number' && px > eastCapX) px = eastCapX;
      poly.push([px, py]);
      points.push({ x: px, y: py });
    }
    return {
      id,
      name,
      poly,
      points,
      cx,
      cy,
      rx,
      ry,
      bbox: computePolyBBox(points),
      centroid: { x: cx, y: cy }
    };
  }

  const inlandLakes = [
    // Lake Leonida: centered at (4150, 2480), 16-vertex rounded lake (east shore capped at x: 4485 clear of I-97)
    makeOrganicLake('lake_leonida', 'LAKE LEONIDA', 4150, 2480, 410, 430, 16, 0.7, 4485),
    // Cottonmouth Lake: centered at (3050, 3950), 14-vertex marsh lake
    makeOrganicLake('cottonmouth_lake', 'COTTONMOUTH LAKE', 3050, 3950, 300, 260, 14, 2.1, null),
    // Kalaga Alpine Lake: centered at (3300, 1280), 12-vertex mountain lake (east shore capped at 3425 clear of Peak)
    makeOrganicLake('kalaga_alpine_lake', 'KALAGA ALPINE LAKE', 3300, 1280, 170, 120, 12, 3.4, 3425)
  ];
  // Precompute flat { minX, maxX, minY, maxY } AABBs on every inlandLake for O(1) early-reject in isWater()
  for (let i = 0; i < inlandLakes.length; i++) {
    const lk = inlandLakes[i];
    const b = lk.bbox || computePolyBBox(lk.points);
    lk.bbox = b;
    lk.minX = b.minX;
    lk.maxX = b.maxX;
    lk.minY = b.minY;
    lk.maxY = b.maxY;
  }

  // =========================================================================
  // BEACH POLYGONS (Vice Beach Golden Atlantic Shore + Keys Beaches)
  // =========================================================================

  const viceBeachAtlanticSand = buildShorelineBeachBand(
    [
      { x: 5760, y: 3220 },
      { x: 5910, y: 3560 },
      { x: 5920, y: 4160 },
      { x: 5915, y: 4780 },
      { x: 5860, y: 5340 },
      { x: 5620, y: 5480 }
    ],
    [
      { x: 5690, y: 3270 },
      { x: 5770, y: 3580 },
      { x: 5775, y: 4160 },
      { x: 5775, y: 4780 },
      { x: 5740, y: 5300 },
      { x: 5580, y: 5400 }
    ]
  );

  const draperWestBeach = buildShorelineBeachBand(
    [
      { x: 920, y: 2185 },
      { x: 795, y: 2360 },
      { x: 782, y: 2610 },
      { x: 830, y: 2840 },
      { x: 980, y: 2920 }
    ],
    [
      { x: 940, y: 2245 },
      { x: 865, y: 2385 },
      { x: 855, y: 2605 },
      { x: 890, y: 2800 },
      { x: 995, y: 2860 }
    ]
  );

  const beachPolygons = [
    {
      id: 'beach_vice_atlantic',
      name: 'VICE BEACH ATLANTIC SANDS',
      points: viceBeachAtlanticSand,
      color: '#e6cf9c',
      border: '#d4bb82',
      bbox: computePolyBBox(viceBeachAtlanticSand)
    },
    {
      id: 'beach_draper_west',
      name: 'DRAPER ISLAND GULF BEACH',
      points: draperWestBeach,
      color: '#e6cf9c',
      border: '#d4bb82',
      bbox: computePolyBBox(draperWestBeach)
    },
    {
      id: 'beach_starfish',
      name: 'STARFISH ISLAND BEACH',
      points: starfishPoints,
      innerPoints: shrinkPolygon(starfishPoints, 26),
      color: '#e6cf9c',
      border: '#d4bb82',
      bbox: computePolyBBox(starfishPoints)
    },
    {
      id: 'beach_bahia_honda',
      name: 'BAHIA HONDA KEY BEACH',
      points: bahiaHondaPoints,
      innerPoints: shrinkPolygon(bahiaHondaPoints, 34),
      color: '#e6cf9c',
      border: '#d4bb82',
      bbox: computePolyBBox(bahiaHondaPoints)
    },
    {
      id: 'beach_catalan_key',
      name: 'CATALAN KEY BEACH',
      points: catalanKeyPoints,
      innerPoints: shrinkPolygon(catalanKeyPoints, 34),
      color: '#e6cf9c',
      border: '#d4bb82',
      bbox: computePolyBBox(catalanKeyPoints)
    },
    {
      id: 'beach_gator_key',
      name: 'GATOR KEY BEACH',
      points: gatorKeyPoints,
      innerPoints: shrinkPolygon(gatorKeyPoints, 32),
      color: '#e6cf9c',
      border: '#d4bb82',
      bbox: computePolyBBox(gatorKeyPoints)
    },
    {
      id: 'beach_key_lento',
      name: 'KEY LENTO BEACH',
      points: keyLentoPoints,
      innerPoints: shrinkPolygon(keyLentoPoints, 38),
      color: '#e6cf9c',
      border: '#d4bb82',
      bbox: computePolyBBox(keyLentoPoints)
    },
    {
      id: 'beach_kalaga_nw_cay',
      name: 'KALAGA NW CAY BEACH',
      points: kalagaNwCayPoints,
      innerPoints: shrinkPolygon(kalagaNwCayPoints, 20),
      color: '#e6cf9c',
      border: '#d4bb82',
      bbox: computePolyBBox(kalagaNwCayPoints)
    },
    {
      id: 'beach_kalaga_north_key',
      name: 'KALAGA BARRIER KEY BEACH',
      points: kalagaNorthKeyPoints,
      innerPoints: shrinkPolygon(kalagaNorthKeyPoints, 22),
      color: '#e6cf9c',
      border: '#d4bb82',
      bbox: computePolyBBox(kalagaNorthKeyPoints)
    },
    {
      id: 'beach_kalaga_ne_cay',
      name: 'KALAGA NE CAY BEACH',
      points: kalagaNeCayPoints,
      innerPoints: shrinkPolygon(kalagaNeCayPoints, 22),
      color: '#e6cf9c',
      border: '#d4bb82',
      bbox: computePolyBBox(kalagaNeCayPoints)
    },
    {
      id: 'beach_capri_barrier_key',
      name: 'CAPRI BARRIER KEY BEACH',
      points: capriBarrierKeyPoints,
      innerPoints: shrinkPolygon(capriBarrierKeyPoints, 24),
      color: '#e6cf9c',
      border: '#d4bb82',
      bbox: computePolyBBox(capriBarrierKeyPoints)
    },
    {
      id: 'beach_pelican_shoal_key',
      name: 'PELICAN SHOAL KEY BEACH',
      points: pelicanShoalKeyPoints,
      innerPoints: shrinkPolygon(pelicanShoalKeyPoints, 24),
      color: '#e6cf9c',
      border: '#d4bb82',
      bbox: computePolyBBox(pelicanShoalKeyPoints)
    },
    {
      id: 'beach_venetian_west',
      name: 'VENETIAN WEST BEACH',
      points: venetianWestPoints,
      innerPoints: shrinkPolygon(venetianWestPoints, 16),
      color: '#e6cf9c',
      border: '#d4bb82',
      bbox: computePolyBBox(venetianWestPoints)
    },
    {
      id: 'beach_venetian_east',
      name: 'VENETIAN EAST BEACH',
      points: venetianEastPoints,
      innerPoints: shrinkPolygon(venetianEastPoints, 16),
      color: '#e6cf9c',
      border: '#d4bb82',
      bbox: computePolyBBox(venetianEastPoints)
    }
  ];

  // Legacy coastline polyline along southern Grassrivers / Hamlet shore for fallback renderers
  const coastline = [
    [1740, 5480], [1960, 5720], [2120, 6060], [2480, 6260],
    [2940, 6330], [3420, 6350], [3860, 6370], [4240, 6340],
    [4460, 6320], [4660, 6080], [4860, 5760], [4990, 5480]
  ];

  // Shallow turquoise offshore sandbar shoals in Vice Bay, Gulf & Leonida Keys
  const sandbars = [
    { x: 5180, y: 3880, rx: 110, ry: 44, rot: 0.14 },
    { x: 5180, y: 4680, rx: 95, ry: 40, rot: -0.18 },
    { x: 6060, y: 4120, rx: 85, ry: 185, rot: 0.05 },
    { x: 6040, y: 4920, rx: 78, ry: 165, rot: -0.08 },
    { x: 1320, y: 2040, rx: 120, ry: 48, rot: 0.25 },
    { x: 1120, y: 3180, rx: 140, ry: 52, rot: -0.15 },
    { x: 4040, y: 6560, rx: 125, ry: 44, rot: -0.22 },
    { x: 3180, y: 6880, rx: 130, ry: 46, rot: 0.18 },
    { x: 2320, y: 7220, rx: 120, ry: 42, rot: -0.12 },
    { x: 1320, y: 7020, rx: 95, ry: 110, rot: 0.3 },
    { x: 5365, y: 5740, rx: 165, ry: 155, rot: 0.12 },
    { x: 3100, y: 520, rx: 160, ry: 38, rot: -0.05 },
    { x: 1460, y: 4780, rx: 85, ry: 120, rot: 0.08 }
  ];

  // =========================================================================
  // WINDING STATE RIVERS & GRASSRIVERS BRAIDED CANALS (World.rivers)
  // Roads & bridges cleanly override isWater so traffic drives across smoothly
  // =========================================================================
  function buildRiver(id, name, width, pts) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const pad = width * 0.5 + 32;
    for (let i = 0; i < pts.length; i++) {
      const px = pts[i][0];
      const py = pts[i][1];
      if (px < minX) minX = px;
      if (py < minY) minY = py;
      if (px > maxX) maxX = px;
      if (py > maxY) maxY = py;
    }
    return {
      id,
      name,
      width,
      pts,
      bbox: { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad }
    };
  }

  const rivers = [
    buildRiver('kalaga_river', 'KALAGA RIVER', 36, [
      [3300, 1340], [3370, 1465], [3490, 1580], [3625, 1695],
      [3775, 1815], [3920, 1935], [4060, 2060]
    ]),
    buildRiver('gellhorn_river', 'GELLHORN RIVER', 38, [
      [2680, 1780], [2500, 1835], [2310, 1895], [2120, 1965],
      [1940, 2030], [1780, 2080], [1650, 2120]
    ]),
    buildRiver('grassrivers_west_canal', 'GRASSRIVERS WEST CANAL', 32, [
      [3000, 4200], [2920, 4440], [2820, 4720], [2760, 5020],
      [2680, 5340], [2760, 5660], [2690, 5980], [2620, 6280]
    ]),
    buildRiver('grassrivers_east_canal', 'GRASSRIVERS EAST CANAL', 32, [
      [3100, 4200], [3220, 4460], [3340, 4740], [3440, 5040],
      [3380, 5360], [3460, 5680], [3390, 6000], [3340, 6280]
    ])
  ];

  // =========================================================================
  // 5 OFFICIAL STATE OF LEONIDA V16 COUNTIES (World.counties)
  // =========================================================================
  const counties = [
    {
      id: 'lummox_county',
      name: 'LUMMOX COUNTY',
      labelX: 3560,
      labelY: 890,
      x: 3560,
      y: 890,
      color: '#4ade80',
      boundary: [
        [2220, 450], [4020, 340], [4780, 820], [4840, 1860],
        [2720, 1860], [2320, 1340], [2220, 450]
      ]
    },
    {
      id: 'kelly_county',
      name: 'KELLY COUNTY',
      labelX: 1940,
      labelY: 2880,
      x: 1940,
      y: 2880,
      color: '#fbbf24',
      boundary: [
        [760, 2150], [1660, 1480], [2320, 1340], [2720, 1860],
        [2720, 4340], [1200, 4340], [760, 2960], [760, 2150]
      ]
    },
    {
      id: 'leonard_county',
      name: 'LEONARD COUNTY',
      labelX: 3640,
      labelY: 2360,
      x: 3640,
      y: 2360,
      color: '#f97316',
      boundary: [
        [2720, 1860], [4840, 1860], [4940, 3380], [3520, 3380],
        [2720, 3380], [2720, 1860]
      ]
    },
    {
      id: 'vice_dale_county',
      name: 'VICE-DALE COUNTY',
      labelX: 4680,
      labelY: 4240,
      x: 4680,
      y: 4240,
      color: '#ff4fa3',
      boundary: [
        [3520, 3380], [5950, 3160], [5950, 5880], [4880, 5880],
        [3520, 5360], [3520, 3380]
      ]
    },
    {
      id: 'mariana_county',
      name: 'MARIANA COUNTY',
      labelX: 3080,
      labelY: 5620,
      x: 3080,
      y: 5620,
      color: '#38bdf8',
      boundary: [
        [1200, 4340], [3520, 4340], [3520, 5360], [4880, 5880],
        [4660, 6780], [1440, 7350], [1200, 5350], [1200, 4340]
      ]
    }
  ];

  // =========================================================================
  // GRASSRIVERS WETLAND POOLS (14 organic swamp pools: x 2150..3950, y 5300..6250)
  // =========================================================================
  const swampPools = [
    { x: 2160, y: 5340, w: 230, h: 115 },
    { x: 2490, y: 5420, w: 260, h: 125 },
    { x: 2840, y: 5320, w: 240, h: 110 },
    { x: 3190, y: 5410, w: 250, h: 120 },
    { x: 3540, y: 5350, w: 220, h: 110 },
    { x: 2220, y: 5610, w: 240, h: 120 },
    { x: 2580, y: 5720, w: 270, h: 130 },
    { x: 2960, y: 5620, w: 250, h: 115 },
    { x: 3320, y: 5710, w: 240, h: 120 },
    { x: 2340, y: 5940, w: 250, h: 125 },
    { x: 2720, y: 6020, w: 280, h: 130 },
    { x: 3110, y: 5960, w: 260, h: 120 },
    { x: 3490, y: 6040, w: 240, h: 115 },
    { x: 3780, y: 5940, w: 190, h: 110 }
  ];

  // =========================================================================
  // STATE HIGHWAY NETWORK, URBAN GRID, BRIDGES, RUNWAYS & RACEWAY
  // =========================================================================

  // Bridges over Vice Bay, Gulf inlets, Inland Lakes & Leonida Keys
  const bridges = [
    // Vice Bay Causeway Bridges (split around Starfish Island & Port Vice City so islands sit flat at z = 0)
    { x: 4930, y: 3650, w: 120, h: 72, dir: 'h', name: 'VENETIAN CAUSEWAY WEST' },
    { x: 5138, y: 3650, w: 66, h: 72, dir: 'h', name: 'VENETIAN CAUSEWAY CENTER' },
    { x: 5296, y: 3650, w: 94, h: 72, dir: 'h', name: 'VENETIAN CAUSEWAY EAST' },
    { x: 4930, y: 4300, w: 155, h: 120, dir: 'h', name: 'STARFISH CAUSEWAY WEST' },
    { x: 5255, y: 4300, w: 135, h: 120, dir: 'h', name: 'STARFISH CAUSEWAY EAST' },
    { x: 4930, y: 5050, w: 75, h: 72, dir: 'h', name: 'PORT VICE CAUSEWAY WEST' },
    { x: 5235, y: 5050, w: 155, h: 72, dir: 'h', name: 'PORT VICE CAUSEWAY EAST' },
    // Draper Causeway Bridge (Draper Island -> Port Gellhorn on Route 4)
    { x: 1180, y: 2550, w: 400, h: 92, dir: 'h', name: 'DRAPER CAUSEWAY' },
    // Bocamar Bridge (Route 27 across Bocamar Bay inlet)
    { x: 1850, y: 1880, w: 92, h: 280, dir: 'v', name: 'BOCAMAR BRIDGE' },
    // Lake Leonida Causeway (Route 4 across southern Lake Leonida)
    { x: 3730, y: 2550, w: 790, h: 92, dir: 'h', name: 'LAKE LEONIDA CAUSEWAY' },
    // Kalaga Alpine Bridge (Mount Kalaga Scenic Hwy across Kalaga Alpine Lake, z = 0 -> arch 14 -> 0)
    { x: 3110, y: 1220, w: 325, h: 78, dir: 'h', baseZ: 0, archH: 14, name: 'KALAGA ALPINE BRIDGE' },
    // Overseas Highway & Southern Leonida Keys Bridges
    { x: 4330, y: 6220, w: 68, h: 230, dir: 'v', name: 'BAHIA HONDA BRIDGE' },
    { x: 3820, y: 6660, w: 380, h: 66, dir: 'h', name: 'SEVEN MILE BRIDGE EAST' },
    { x: 3020, y: 6990, w: 350, h: 66, dir: 'h', name: 'GATOR KEY BRIDGE' },
    { x: 2190, y: 7060, w: 295, h: 66, dir: 'h', name: 'KEY LENTO CAUSEWAY' }
  ];

  // Major State Highways & Vice City Urban Grid
  const roads = [
    // 1. I-97 Leonida East Turnpike (4-lane divided N-S highway, x: 4520, y: 1200..5950, w: 120)
    { id: 'i97_turnpike', x: 4520, y: 1200, w: 120, h: 4750, isHighway: true, dir: 'v' },
    // 2. I-404 Vice City Expressway (4-lane divided E-W highway, y: 4300, x: 1850..5640, h: 120)
    { id: 'i404_expressway', x: 1850, y: 4300, w: 3790, h: 120, isHighway: true, dir: 'h' },
    // 3. Route 27 Gulf Coast Highway (N-S highway, x: 1850, y: 1550..5450, w: 92)
    { id: 'route_27', x: 1850, y: 1550, w: 92, h: 3900, isHighway: false, dir: 'v' },
    // 4. Route 4 Cross-State Highway (E-W highway, y: 2550, x: 1050..4640, h: 92)
    { id: 'route_4', x: 1050, y: 2550, w: 3590, h: 92, isHighway: false, dir: 'h' },
    // 5. Mount Kalaga Scenic Highway (E-W y: 1220, x: 2550..4520, h: 78 + N-S mountain connectors)
    { id: 'kalaga_scenic_hwy', x: 2550, y: 1220, w: 2090, h: 78, isHighway: false, dir: 'h' },
    { id: 'kalaga_west_conn', x: 2550, y: 1220, w: 74, h: 1330, isHighway: false, dir: 'v' },
    { id: 'kalaga_peak_conn', x: 3446, y: 1298, w: 74, h: 1252, isHighway: false, dir: 'v' },
    // 6. Vice Beach Ocean Drive (N-S, x: 5580, y: 3260..5400, w: 84)
    { id: 'vice_beach_ocean_dr', x: 5580, y: 3260, w: 84, h: 2140, isHighway: false, dir: 'v' },
    // 7. Vice City Urban Grid (x: 4060..4940, y: 3650..5050)
    //    N-S Avenues: x: 4140, 4520 (I-97), 4880
    { id: 'west_vice_ave', x: 4140, y: 3650, w: 76, h: 1472, isHighway: false, dir: 'v' },
    { id: 'east_vice_ave', x: 4880, y: 3650, w: 72, h: 1472, isHighway: false, dir: 'v' },
    //    E-W Streets: y: 3650, 3970, 4300 (I-404), 4660, 5050
    { id: 'vice_north_st', x: 4060, y: 3650, w: 1520, h: 72, isHighway: false, dir: 'h' },
    { id: 'vice_midtown_st', x: 4060, y: 3970, w: 892, h: 56, isHighway: false, dir: 'h' },
    { id: 'vice_south_st', x: 4060, y: 4660, w: 892, h: 70, isHighway: false, dir: 'h' },
    { id: 'vice_port_st', x: 4060, y: 5050, w: 1520, h: 72, isHighway: false, dir: 'h' },
    // 8. Hamlet & Overseas Highway Mainland Connector (I-97 south to Hamlet -> Bahia Honda Bridge)
    { id: 'hamlet_spur', x: 4330, y: 5880, w: 310, h: 70, isHighway: false, dir: 'h' },
    { id: 'hamlet_south_rd', x: 4330, y: 5880, w: 68, h: 360, isHighway: false, dir: 'v' },
    // 9. Southern Leonida Keys Island Roads linking the Keys Bridges
    { id: 'bahia_honda_rd', x: 4190, y: 6440, w: 208, h: 64, isHighway: false, dir: 'h' },
    { id: 'bahia_honda_west', x: 4190, y: 6440, w: 64, h: 286, isHighway: false, dir: 'v' },
    { id: 'catalan_key_rd', x: 3350, y: 6990, w: 476, h: 66, isHighway: false, dir: 'h' },
    { id: 'catalan_key_east', x: 3760, y: 6660, w: 66, h: 396, isHighway: false, dir: 'v' },
    { id: 'gator_key_rd', x: 2480, y: 6990, w: 560, h: 66, isHighway: false, dir: 'h' },
    { id: 'gator_key_west', x: 2480, y: 6990, w: 66, h: 136, isHighway: false, dir: 'v' },
    { id: 'key_lento_rd', x: 1620, y: 7060, w: 590, h: 66, isHighway: false, dir: 'h' },
    // 10. V16 Settlement Road Grids (Yorktown, Capri, Port Gellhorn, Ambrosia, Belville, Waning Sands)
    { id: 'yorktown_main_st', x: 1700, y: 1680, w: 460, h: 58, isHighway: false, dir: 'h' },
    { id: 'gellhorn_north_st', x: 1560, y: 2240, w: 840, h: 54, isHighway: false, dir: 'h' },
    { id: 'gellhorn_south_st', x: 1560, y: 2860, w: 840, h: 54, isHighway: false, dir: 'h' },
    { id: 'capri_blvd', x: 1850, y: 3860, w: 680, h: 62, isHighway: false, dir: 'h' },
    { id: 'capri_south_ave', x: 2240, y: 3660, w: 58, h: 640, isHighway: false, dir: 'v' },
    { id: 'ambrosia_south_rd', x: 3040, y: 3080, w: 1500, h: 58, isHighway: false, dir: 'h' },
    { id: 'belville_rd', x: 4520, y: 2120, w: 280, h: 56, isHighway: false, dir: 'h' },
    { id: 'waning_sands_rd', x: 4520, y: 2860, w: 300, h: 56, isHighway: false, dir: 'h' }
  ];

  // Divided Highway Medians along I-97 & I-404 (cleanly broken at all intersections)
  const highwayMedians = [
    // I-97 N-S medians (x: 4570, w: 20)
    { x: 4570, y: 1320, w: 20, h: 1210 },
    { x: 4570, y: 2660, w: 20, h: 970 },
    { x: 4570, y: 3740, w: 20, h: 210 },
    { x: 4570, y: 4046, w: 20, h: 234 },
    { x: 4570, y: 4440, w: 20, h: 200 },
    { x: 4570, y: 4750, w: 20, h: 280 },
    { x: 4570, y: 5142, w: 20, h: 720 },
    // I-404 E-W medians (y: 4350, h: 20)
    { x: 1962, y: 4350, w: 2158, h: 20 },
    { x: 4236, y: 4350, w: 264, h: 20 },
    { x: 4660, y: 4350, w: 200, h: 20 },
    { x: 5400, y: 4350, w: 160, h: 20 }
  ];

  // Airport & Airstrip Runways (VCIA 2 runways + Key Lento + Ambrosia)
  const runways = [
    { x: 3860, y: 4700, w: 68, h: 520, dir: 'v', label: '18L' },
    { x: 3680, y: 4720, w: 68, h: 500, dir: 'v', label: '18R' },
    { x: 1620, y: 6940, w: 500, h: 68, dir: 'h', label: '07' },
    { x: 3120, y: 2120, w: 440, h: 64, dir: 'h', label: '09' }
  ];

  // Gellhorn International Raceway oval (Port Gellhorn: x: 2050, y: 3150)
  const racetracks = [
    { x: 2050, y: 3150, w: 620, h: 340, trackW: 68 }
  ];

  // Vice Harbor Pier extending east into Vice Bay (seaplane water clear east of x: 5080, y: 4660)
  const pier = { x: 4920, y: 4620, w: 140, h: 86 };

  // Softly curved intersection fillets where orthogonal roads meet
  function buildIntersectionFillets() {
    const fillets = [];
    const hRoads = roads.filter((r) => r.dir === 'h');
    const vRoads = roads.filter((r) => r.dir === 'v');
    for (let i = 0; i < hRoads.length; i++) {
      const hr = hRoads[i];
      for (let j = 0; j < vRoads.length; j++) {
        const vr = vRoads[j];
        if (vr.x + vr.w < hr.x || vr.x > hr.x + hr.w) continue;
        if (hr.y + hr.h < vr.y || hr.y > vr.y + vr.h) continue;
        const rad = hr.isHighway || vr.isHighway ? 30 : 22;
        const corners = [
          { tag: 'nw', cx: vr.x, cy: hr.y, sx: -1, sy: -1 },
          { tag: 'ne', cx: vr.x + vr.w, cy: hr.y, sx: 1, sy: -1 },
          { tag: 'sw', cx: vr.x, cy: hr.y + hr.h, sx: -1, sy: 1 },
          { tag: 'se', cx: vr.x + vr.w, cy: hr.y + hr.h, sx: 1, sy: 1 }
        ];
        for (let k = 0; k < corners.length; k++) {
          const c = corners[k];
          const p0 = { x: c.cx + c.sx * rad, y: c.cy };
          const p1 = { x: c.cx, y: c.cy };
          const p2 = { x: c.cx, y: c.cy + c.sy * rad };
          const pts = [];
          const segs = 4;
          for (let s = 0; s <= segs; s++) {
            const t = s / segs;
            const u = 1 - t;
            pts.push({
              x: Math.round((u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x) * 10) / 10,
              y: Math.round((u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y) * 10) / 10
            });
          }
          fillets.push({
            id: `fillet_${hr.id}_${vr.id}_${c.tag}`,
            roadA: hr.id,
            roadB: vr.id,
            corner: c.tag,
            x: c.cx,
            y: c.cy,
            radius: rad,
            points: pts
          });
        }
      }
    }
    return fillets;
  }
  const intersectionFillets = buildIntersectionFillets();

  // Scenic Curved Drives (Draper Island Loop, Lake Leonida Loop, Capri Coastal Drive, Kalaga Ridge Trail)
  const curvedRoads = [
    {
      id: 'draper_island_drive',
      name: 'Draper Island Coastal Loop',
      width: 42,
      isHighway: false,
      hasMedian: false,
      hasSidewalk: true,
      points: catmullRomSubdivide([
        { x: 1140, y: 2595 },
        { x: 1080, y: 2420 },
        { x: 960, y: 2330 },
        { x: 880, y: 2520 },
        { x: 930, y: 2740 },
        { x: 1090, y: 2720 }
      ], 4, false)
    },
    {
      id: 'lake_leonida_loop',
      name: 'Lake Leonida Scenic Loop',
      width: 40,
      isHighway: false,
      hasMedian: false,
      hasSidewalk: false,
      points: catmullRomSubdivide([
        { x: 3670, y: 2550 },
        { x: 3685, y: 2220 },
        { x: 3890, y: 1995 },
        { x: 4240, y: 1975 },
        { x: 4520, y: 2145 }
      ], 4, false)
    },
    {
      id: 'capri_coastal_drive',
      name: 'Capri Gulf Coastal Drive',
      width: 38,
      isHighway: false,
      hasMedian: false,
      hasSidewalk: false,
      points: catmullRomSubdivide([
        { x: 1850, y: 3620 },
        { x: 1730, y: 3920 },
        { x: 1745, y: 4280 },
        { x: 1785, y: 4680 },
        { x: 1865, y: 5040 }
      ], 4, false)
    },
    {
      id: 'kalaga_ridge_trail',
      name: 'Mount Kalaga Ridge Trail',
      width: 36,
      isHighway: false,
      hasMedian: false,
      hasSidewalk: false,
      points: catmullRomSubdivide([
        { x: 2620, y: 1220 },
        { x: 2740, y: 920 },
        { x: 3120, y: 740 },
        { x: 3660, y: 720 },
        { x: 4160, y: 820 },
        { x: 4460, y: 1080 },
        { x: 4540, y: 1220 }
      ], 4, false)
    }
  ];
  for (let i = 0; i < curvedRoads.length; i++) {
    const cr = curvedRoads[i];
    const b = computePolyBBox(cr.points);
    const pad = (cr.width || 38) * 0.5 + 8;
    cr.bbox = { minX: b.minX - pad, maxX: b.maxX + pad, minY: b.minY - pad, maxY: b.maxY + pad };
  }

  // =========================================================================
  // GROUND FREIGHT TRAIN TRACK (Ambrosia Yard -> x: 3960 -> VCIA -> Port Vice)
  // Zero Metro infrastructure (empty stubs retained for backward compatibility)
  // =========================================================================

  function buildArcPoints(cx, cy, r, startAngle, endAngle, steps, z) {
    const pts = [];
    const n = Math.max(2, steps || 6);
    for (let i = 0; i <= n; i++) {
      const a = startAngle + ((endAngle - startAngle) * i) / n;
      const pt = {
        x: Math.round((cx + Math.cos(a) * r) * 10) / 10,
        y: Math.round((cy + Math.sin(a) * r) * 10) / 10
      };
      if (typeof z === 'number') pt.z = z;
      pts.push(pt);
    }
    return pts;
  }

  function attachTrackMetrics(pts, zElevation) {
    const segLengths = [];
    const cumLengths = [0];
    let total = 0;
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      segLengths.push(len);
      total += len;
      cumLengths.push(total);
    }
    pts.segLengths = segLengths;
    pts.cumLengths = cumLengths;
    pts.totalLength = total;
    pts.closed = true;
    if (typeof zElevation === 'number') {
      pts.z = zElevation;
      pts.elevation = zElevation;
    }
    pts.sampleAt = function (dist) {
      if (!n || total <= 0) return { x: 0, y: 0, z: zElevation || 0, angle: 0 };
      let d = dist % total;
      if (d < 0) d += total;
      let lo = 0;
      let hi = n - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (cumLengths[mid + 1] <= d) lo = mid + 1;
        else hi = mid;
      }
      const a = pts[lo];
      const b = pts[(lo + 1) % n];
      const segLen = segLengths[lo] || 1;
      const t = (d - cumLengths[lo]) / segLen;
      return {
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        z: typeof zElevation === 'number' ? zElevation : 0,
        angle: Math.atan2(b.y - a.y, b.x - a.x)
      };
    };
    pts.projectDist = function (px, py) {
      let bestDistSq = Infinity;
      let bestTrackDist = 0;
      for (let i = 0; i < n; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % n];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const lenSq = dx * dx + dy * dy;
        let t = lenSq > 0.0001 ? ((px - a.x) * dx + (py - a.y) * dy) / lenSq : 0;
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
        const cx = a.x + t * dx;
        const cy = a.y + t * dy;
        const dSq = (px - cx) * (px - cx) + (py - cy) * (py - cy);
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestTrackDist = cumLengths[i] + t * segLengths[i];
        }
      }
      return bestTrackDist;
    };
    return pts;
  }

  // Closed-loop Freight Rail Corridor:
  // Ambrosia Industrial Yard (x: 3560..3960, y: 2980) -> Southbound along x: 3960 (jogging east to 4065 past VCIA)
  // -> Vice City Southside & Port Vice Rail Spur (y: 5360, x: 4780) -> Northbound back along x: 4100 / 4000
  const trainTrackRaw = []
    .concat([
      { x: 3580, y: 2980 },
      { x: 3920, y: 2980 }
    ])
    .concat(buildArcPoints(3920, 3020, 40, -Math.PI / 2, 0, 5).slice(1))
    .concat([
      { x: 3960, y: 3650 },
      { x: 3960, y: 4300 },
      { x: 3960, y: 4580 },
      { x: 4060, y: 4660 },
      { x: 4060, y: 5050 },
      { x: 4060, y: 5320 }
    ])
    .concat(buildArcPoints(4100, 5320, 40, Math.PI, Math.PI / 2, 5).slice(1))
    .concat([
      { x: 4580, y: 5360 },
      { x: 4780, y: 5360 }
    ])
    .concat(buildArcPoints(4780, 5380, 20, -Math.PI / 2, Math.PI / 2, 6).slice(1))
    .concat([
      { x: 4580, y: 5400 },
      { x: 4140, y: 5400 }
    ])
    .concat(buildArcPoints(4140, 5360, 40, Math.PI / 2, Math.PI, 5).slice(1))
    .concat([
      { x: 4100, y: 5050 },
      { x: 4100, y: 4660 },
      { x: 4000, y: 4580 },
      { x: 4000, y: 4300 },
      { x: 4000, y: 3650 },
      { x: 4000, y: 3060 }
    ])
    .concat(buildArcPoints(3960, 3060, 40, 0, -Math.PI / 2, 5).slice(1))
    .concat([
      { x: 3580, y: 3020 }
    ])
    .concat(buildArcPoints(3580, 3000, 20, Math.PI / 2, (3 * Math.PI) / 2, 6).slice(1, -1));

  const trainTrack = attachTrackMetrics(trainTrackRaw, 0);

  const trainCrossings = [
    { x: 3960, y: 4360, dir: 'v', roadId: 'i404_expressway' },
    { x: 4000, y: 4360, dir: 'v', roadId: 'i404_expressway' },
    { x: 4060, y: 5086, dir: 'v', roadId: 'vice_port_st' },
    { x: 4100, y: 5086, dir: 'v', roadId: 'vice_port_st' },
    { x: 4580, y: 5360, dir: 'h', roadId: 'i97_turnpike' },
    { x: 4580, y: 5400, dir: 'h', roadId: 'i97_turnpike' }
  ];

  // Zero Metro infrastructure — empty stubs retained for backward compatibility
  const metroTrack = [];
  const metroStations = [];
  function getNearestMetroStation() {
    return null;
  }

  // =========================================================================
  // REAL WORLD ELEVATION (MOUNT KALAGA HIGHLANDS, TERRACES, PLAZA, BOARDWALK)
  // Ordered highest-to-lowest for nested mountain terraces
  // =========================================================================
  const elevations = [
    // a. Mount Kalaga National Park Highlands (z = 0 -> 20 -> 36 -> 48)
    // Audited: strictly clear of kalaga_scenic_hwy (y: 1220..1298), kalaga_ridge_trail, KALAGA LOOKOUT, and GRAYSON RANGER HQ
    // Summit Peak Terrace (z = 48)
    {
      id: 'elev_kalaga_peak',
      name: 'Mount Kalaga Peak Summit',
      kind: 'terrace',
      x: 3790,
      y: 940,
      w: 180,
      h: 100,
      z: 48,
      z0: 48,
      z1: 48,
      dir: null,
      style: 'stone',
      railings: false
    },
    // Upper-to-Summit Ramp (z = 36 -> 48)
    {
      id: 'elev_kalaga_peak_ramp_e',
      name: 'Mount Kalaga Summit East Ramp',
      kind: 'ramp',
      x: 3970,
      y: 958,
      w: 72,
      h: 64,
      z: 48,
      z0: 36,
      z1: 48,
      dir: 'w',
      style: 'stone',
      railings: false
    },
    // Upper Highlands Terrace (z = 36) — extended east to x=4095 for >=45u approach ledge to summit ramp
    {
      id: 'elev_kalaga_upper',
      name: 'Mount Kalaga Upper Highlands',
      kind: 'terrace',
      x: 3730,
      y: 910,
      w: 365,
      h: 170,
      z: 36,
      z0: 36,
      z1: 36,
      dir: null,
      style: 'stone',
      railings: false
    },
    // Foothills-to-Upper Ramp (z = 20 -> 36, aligned directly with South Approach Ramp)
    {
      id: 'elev_kalaga_upper_ramp_s',
      name: 'Mount Kalaga South Ridge Ramp',
      kind: 'ramp',
      x: 3840,
      y: 1080,
      w: 88,
      h: 60,
      z: 36,
      z0: 20,
      z1: 36,
      dir: 'n',
      style: 'stone',
      railings: false
    },
    // Lower Foothills Terrace (z = 20)
    {
      id: 'elev_kalaga_foothills',
      name: 'Mount Kalaga Foothills',
      kind: 'terrace',
      x: 3670,
      y: 880,
      w: 440,
      h: 260,
      z: 20,
      z0: 20,
      z1: 20,
      dir: null,
      style: 'stone',
      railings: false
    },
    // Ground-to-Foothills Approach Ramps (z = 0 -> 20)
    {
      id: 'elev_kalaga_base_ramp_s',
      name: 'Mount Kalaga South Approach Ramp',
      kind: 'ramp',
      x: 3840,
      y: 1140,
      w: 88,
      h: 72,
      z: 20,
      z0: 0,
      z1: 20,
      dir: 'n',
      style: 'stone',
      railings: false
    },
    {
      id: 'elev_kalaga_base_ramp_e',
      name: 'Mount Kalaga East Approach Ramp',
      kind: 'ramp',
      x: 4110,
      y: 1010,
      w: 72,
      h: 76,
      z: 20,
      z0: 0,
      z1: 20,
      dir: 'w',
      style: 'stone',
      railings: false
    },

    // b. Ambrosia Sugar Ridge Terrace (z = 16 near x: 3200, y: 2800)
    {
      id: 'elev_ambrosia_ridge',
      name: 'Ambrosia Sugar Ridge Terrace',
      kind: 'terrace',
      x: 3110,
      y: 2740,
      w: 220,
      h: 130,
      z: 16,
      z0: 16,
      z1: 16,
      dir: null,
      style: 'stone',
      railings: true
    },
    {
      id: 'elev_ambrosia_ridge_ramp_w',
      name: 'Ambrosia Ridge West Ramp',
      kind: 'ramp',
      x: 3040,
      y: 2775,
      w: 70,
      h: 60,
      z: 16,
      z0: 0,
      z1: 16,
      dir: 'e',
      style: 'concrete',
      railings: true
    },
    {
      id: 'elev_ambrosia_ridge_ramp_n',
      name: 'Ambrosia Ridge North Ramp',
      kind: 'ramp',
      x: 3190,
      y: 2670,
      w: 60,
      h: 70,
      z: 16,
      z0: 0,
      z1: 16,
      dir: 's',
      style: 'concrete',
      railings: true
    },

    // c. Downtown Vice City Elevated Plaza (z = 18 near x: 4680, y: 4060)
    {
      id: 'elev_downtown_plaza',
      name: 'Downtown Vice City Elevated Plaza',
      kind: 'plaza',
      x: 4665,
      y: 4050,
      w: 185,
      h: 115,
      z: 18,
      z0: 18,
      z1: 18,
      dir: null,
      style: 'concrete',
      railings: true
    },
    {
      id: 'elev_downtown_plaza_ramp_s',
      name: 'Downtown Plaza South Ramp',
      kind: 'ramp',
      x: 4725,
      y: 4165,
      w: 64,
      h: 65,
      z: 18,
      z0: 0,
      z1: 18,
      dir: 'n',
      style: 'concrete',
      railings: true
    },

    // d. Vice Beach Boardwalk Promenade (z = 10 along Atlantic sand at x: 5800..5844, clear of all east-side hotels)
    {
      id: 'elev_vice_beach_boardwalk',
      name: 'Vice Beach Boardwalk Promenade',
      kind: 'boardwalk',
      x: 5800,
      y: 3550,
      w: 44,
      h: 1500,
      z: 10,
      z0: 10,
      z1: 10,
      dir: null,
      style: 'wood',
      railings: true
    },
    {
      id: 'elev_boardwalk_ramp_n',
      name: 'Vice Beach Boardwalk North Ramp',
      kind: 'ramp',
      x: 5800,
      y: 3500,
      w: 44,
      h: 50,
      z: 10,
      z0: 0,
      z1: 10,
      dir: 's',
      style: 'wood',
      railings: true
    },
    {
      id: 'elev_boardwalk_ramp_c',
      name: 'Vice Beach Boardwalk Center Ramp',
      kind: 'ramp',
      x: 5760,
      y: 4278,
      w: 40,
      h: 48,
      z: 10,
      z0: 0,
      z1: 10,
      dir: 'e',
      style: 'wood',
      railings: true
    },
    {
      id: 'elev_boardwalk_ramp_s',
      name: 'Vice Beach Boardwalk South Ramp',
      kind: 'ramp',
      x: 5800,
      y: 5050,
      w: 44,
      h: 50,
      z: 10,
      z0: 0,
      z1: 10,
      dir: 'n',
      style: 'wood',
      railings: true
    }
  ];
  // =========================================================================
  // 5 WALKABLE SHOP INTERIORS (World.interiors — zero overlap with roads)
  // =========================================================================
  const interiors = [
    // 1. Leonida Galleria Mall (268 x 220, Downtown Vice City block x: 4216..4520, y: 3722..3970)
    //    Includes 2 escalator ramps + 2F Mezzanine (z = 28) + central fountain + 5 shop counters
    {
      id: 'int_galleria_mall',
      name: 'Leonida Galleria Mall',
      kind: 'mall',
      x: 4234,
      y: 3742,
      w: 268,
      h: 214,
      roofH: 134,
      color: '#f2eadc',
      trimColor: '#ff4fa3',
      roofColor: '#253549',
      floorStyle: 'marble',
      doors: [
        { side: 's', offset: 102, width: 64, isOpen: true, label: 'MAIN ENTRANCE' },
        { side: 'e', offset: 78, width: 58, isOpen: true, label: 'EAST ENTRANCE' }
      ],
      rooms: [
        { id: 'main_atrium', name: 'MAIN ATRIUM', x: 4284, y: 3752, w: 168, h: 194 },
        { id: 'mall_restrooms', name: 'RESTROOMS & STORAGE', x: 4244, y: 3752, w: 40, h: 66 },
        { id: 'mall_security_office', name: 'SECURITY OFFICE', x: 4452, y: 3752, w: 40, h: 62 }
      ],
      partitionWalls: [
        { x1: 4284, y1: 3752, x2: 4284, y2: 3818, door: { offset: 22, width: 28, isOpen: false, label: 'RESTROOM DOOR' } },
        { x1: 4244, y1: 3818, x2: 4284, y2: 3818 },
        { x1: 4452, y1: 3752, x2: 4452, y2: 3814, door: { offset: 20, width: 28, isOpen: false, label: 'SECURITY OFFICE DOOR' } },
        { x1: 4452, y1: 3814, x2: 4492, y2: 3814 }
      ],
      counters: [
        {
          id: 'mall_food_court',
          x: 4256,
          y: 3908,
          w: 66,
          h: 20,
          z: 0,
          action: 'diner',
          label: 'SUNSET FOOD COURT',
          price: 40,
          prompt: 'Sunset Food Court +100 HP $40 (E)'
        },
        {
          id: 'mall_vice_apparel',
          x: 4252,
          y: 3826,
          w: 22,
          h: 56,
          z: 0,
          action: 'boutique',
          label: 'VICE APPAREL',
          price: 100,
          prompt: 'Vice Apparel Outfit $100 (E)'
        },
        {
          id: 'mall_express_mart',
          x: 4414,
          y: 3908,
          w: 66,
          h: 20,
          z: 0,
          action: 'mart',
          label: 'LEONIDA EXPRESS MART',
          price: 150,
          prompt: 'Express Mart Supplies $150 (E)'
        },
        {
          id: 'mall_atrium_espresso',
          x: 4338,
          y: 3808,
          w: 60,
          h: 18,
          z: 0,
          action: 'coffee',
          label: 'ATRIUM ESPRESSO',
          price: 25,
          prompt: 'Atrium Espresso +35 HP $25 (E)'
        },
        {
          id: 'mall_skyline_lounge',
          x: 4334,
          y: 3758,
          w: 68,
          h: 20,
          z: 28,
          action: 'coffee',
          label: 'SKYLINE LOUNGE',
          price: 25,
          prompt: 'Skyline Lounge Espresso $25 (E)'
        }
      ],
      furniture: [
        { kind: 'fountain', x: 4338, y: 3846, w: 60, h: 42, z: 0, color: '#38bdf8', label: 'ATRIUM FOUNTAIN' },
        { kind: 'bench', x: 4306, y: 3898, w: 28, h: 10, z: 0, color: '#c08457', label: '' },
        { kind: 'bench', x: 4398, y: 3898, w: 28, h: 10, z: 0, color: '#c08457', label: '' },
        { kind: 'potted_palm', x: 4312, y: 3832, w: 14, h: 14, z: 0, color: '#22c55e', label: '' },
        { kind: 'potted_palm', x: 4408, y: 3832, w: 14, h: 14, z: 0, color: '#22c55e', label: '' },
        { kind: 'potted_palm', x: 4254, y: 3760, w: 14, h: 14, z: 28, color: '#22c55e', label: '' },
        { kind: 'potted_palm', x: 4466, y: 3760, w: 14, h: 14, z: 28, color: '#22c55e', label: '' },
        { kind: 'glass_railing', x: 4308, y: 3798, w: 120, h: 4, z: 28, color: '#7dd3fc', label: '' },
        { kind: 'glass_railing', x: 4282, y: 3802, w: 4, h: 98, z: 28, color: '#7dd3fc', label: '' },
        { kind: 'glass_railing', x: 4450, y: 3802, w: 4, h: 98, z: 28, color: '#7dd3fc', label: '' }
      ],
      ramps: [
        { x: 4288, y: 3802, w: 26, h: 68, z0: 0, z1: 28, dir: 'n' },
        { x: 4422, y: 3802, w: 26, h: 68, z0: 0, z1: 28, dir: 'n' }
      ],
      mezzanine: [
        { x: 4246, y: 3754, w: 244, h: 48, z: 28 },
        { x: 4246, y: 3802, w: 42, h: 98, z: 28 },
        { x: 4448, y: 3802, w: 42, h: 98, z: 28 }
      ],
      npcs: [
        { x: 4288, y: 3932, z: 0, role: 'chef', color: '#f97316', facing: -Math.PI / 2 },
        { x: 4248, y: 3854, z: 0, role: 'stylist', color: '#ec4899', facing: 0 },
        { x: 4446, y: 3932, z: 0, role: 'clerk', color: '#38bdf8', facing: -Math.PI / 2 },
        { x: 4368, y: 3804, z: 0, role: 'barista', color: '#a16207', facing: Math.PI / 2 },
        { x: 4368, y: 3756, z: 28, role: 'barista', color: '#8b5cf6', facing: Math.PI / 2 }
      ],
      roofAlpha: 1
    },

    // 2. Ammu-Nation Flagship (150 x 120, Downtown Vice City near spawn, door facing south toward y: 4220)
    {
      id: 'int_ammunation',
      name: 'Ammu-Nation Flagship',
      kind: 'ammunation',
      x: 4250,
      y: 4040,
      w: 150,
      h: 120,
      roofH: 62,
      color: '#d8cbb5',
      trimColor: '#dc2626',
      roofColor: '#3a322c',
      floorStyle: 'concrete',
      doors: [
        { side: 's', offset: 51, width: 48, isOpen: true, label: 'MAIN ENTRANCE' }
      ],
      rooms: [
        { id: 'showroom', name: 'SHOWROOM', x: 4260, y: 4050, w: 92, h: 100 },
        { id: 'armory_storage', name: 'ARMORY STORAGE', x: 4352, y: 4102, w: 38, h: 48 }
      ],
      partitionWalls: [
        { x1: 4352, y1: 4102, x2: 4352, y2: 4150, door: { offset: 10, width: 28, isOpen: false, label: 'ARMORY DOOR' } },
        { x1: 4352, y1: 4102, x2: 4390, y2: 4102 }
      ],
      counters: [
        {
          id: 'ammu_counter',
          x: 4284,
          y: 4074,
          w: 82,
          h: 20,
          z: 0,
          action: 'ammunation',
          label: 'AMMU-NATION COUNTER',
          price: 0,
          prompt: 'Browse Weapons (E)'
        }
      ],
      furniture: [
        { kind: 'weapon_rack', x: 4268, y: 4050, w: 50, h: 12, z: 0, color: '#475569', label: 'RIFLES' },
        { kind: 'weapon_rack', x: 4332, y: 4050, w: 50, h: 12, z: 0, color: '#475569', label: 'SIDEARMS' },
        { kind: 'ammo_crate', x: 4264, y: 4112, w: 22, h: 18, z: 0, color: '#4d7c0f', label: 'AMMO' },
        { kind: 'ammo_crate', x: 4364, y: 4112, w: 22, h: 18, z: 0, color: '#4d7c0f', label: 'AMMO' }
      ],
      ramps: [],
      mezzanine: [],
      npcs: [
        { x: 4325, y: 4066, z: 0, role: 'gunsmith', color: '#dc2626', facing: Math.PI / 2 }
      ],
      roofAlpha: 1
    },

    // 3. Vice Kicks & Threads (140 x 115, Vice Beach Ocean Drive)
    {
      id: 'int_vice_kicks',
      name: 'Vice Kicks & Threads',
      kind: 'boutique',
      x: 5400,
      y: 4080,
      w: 140,
      h: 115,
      roofH: 59,
      color: '#fce7f3',
      trimColor: '#ec4899',
      roofColor: '#312e81',
      floorStyle: 'terrazzo',
      doors: [
        { side: 'e', offset: 36, width: 44, isOpen: true, label: 'MAIN ENTRANCE' }
      ],
      rooms: [
        { id: 'boutique_floor', name: 'SHOWROOM', x: 5442, y: 4090, w: 88, h: 95 },
        { id: 'fitting_stockroom', name: 'FITTING & STOCKROOM', x: 5410, y: 4132, w: 32, h: 53 }
      ],
      partitionWalls: [
        { x1: 5442, y1: 4132, x2: 5442, y2: 4185, door: { offset: 12, width: 28, isOpen: false, label: 'STOCKROOM DOOR' } },
        { x1: 5410, y1: 4132, x2: 5442, y2: 4132 }
      ],
      counters: [
        {
          id: 'boutique_counter',
          x: 5432,
          y: 4104,
          w: 76,
          h: 20,
          z: 0,
          action: 'boutique',
          label: 'CHANGE OUTFIT',
          price: 100,
          prompt: 'Change Outfit $100 (E)'
        }
      ],
      furniture: [
        { kind: 'rack', x: 5414, y: 4134, w: 16, h: 42, z: 0, color: '#f43f5e', label: 'THREADS' },
        { kind: 'rack', x: 5510, y: 4134, w: 16, h: 42, z: 0, color: '#06b6d4', label: 'KICKS' },
        { kind: 'display_table', x: 5452, y: 4142, w: 36, h: 18, z: 0, color: '#f8fafc', label: 'SNEAKERS' },
        { kind: 'mirror', x: 5414, y: 4092, w: 12, h: 30, z: 0, color: '#bae6fd', label: '' }
      ],
      ramps: [],
      mezzanine: [],
      npcs: [
        { x: 5470, y: 4096, z: 0, role: 'stylist', color: '#ec4899', facing: Math.PI / 2 }
      ],
      roofAlpha: 1
    },

    // 4. Café Sol & Burger Shot (145 x 115, Little Cuba / Midtown Vice City)
    {
      id: 'int_cafe_sol',
      name: 'Café Sol & Burger Shot',
      kind: 'diner',
      x: 4250,
      y: 4440,
      w: 145,
      h: 115,
      roofH: 59,
      color: '#fef3c7',
      trimColor: '#f97316',
      roofColor: '#7c2d12',
      floorStyle: 'checker',
      doors: [
        { side: 's', offset: 50, width: 45, isOpen: true, label: 'MAIN ENTRANCE' }
      ],
      rooms: [
        { id: 'dining_hall', name: 'DINING HALL', x: 4260, y: 4450, w: 88, h: 95 },
        { id: 'diner_back_room', name: 'BACK OFFICE & RESTROOM', x: 4348, y: 4504, w: 37, h: 41 }
      ],
      partitionWalls: [
        { x1: 4348, y1: 4504, x2: 4348, y2: 4545, door: { offset: 7, width: 26, isOpen: false, label: 'BACK ROOM DOOR' } },
        { x1: 4348, y1: 4504, x2: 4385, y2: 4504 }
      ],
      counters: [
        {
          id: 'diner_counter',
          x: 4280,
          y: 4469,
          w: 86,
          h: 20,
          z: 0,
          action: 'diner',
          label: 'ORDER MEAL',
          price: 40,
          prompt: 'Eat Meal +100 HP $40 (E)'
        }
      ],
      furniture: [
        { kind: 'neon_menu', x: 4292, y: 4450, w: 62, h: 8, z: 0, color: '#fb923c', label: 'BURGER SHOT' },
        { kind: 'stool', x: 4290, y: 4493, w: 10, h: 10, z: 0, color: '#ef4444', label: '' },
        { kind: 'stool', x: 4318, y: 4493, w: 10, h: 10, z: 0, color: '#ef4444', label: '' },
        { kind: 'stool', x: 4346, y: 4493, w: 10, h: 10, z: 0, color: '#ef4444', label: '' },
        { kind: 'booth', x: 4262, y: 4509, w: 30, h: 28, z: 0, color: '#dc2626', label: '' },
        { kind: 'booth', x: 4352, y: 4509, w: 30, h: 28, z: 0, color: '#dc2626', label: '' }
      ],
      ramps: [],
      mezzanine: [],
      npcs: [
        { x: 4323, y: 4461, z: 0, role: 'cook', color: '#f97316', facing: Math.PI / 2 }
      ],
      roofAlpha: 1
    },

    // 5. 24/7 Leonida Mart (140 x 115, Vice City Eastside)
    {
      id: 'int_leonida_mart',
      name: '24/7 Leonida Mart',
      kind: 'mart',
      x: 4660,
      y: 4440,
      w: 140,
      h: 115,
      roofH: 56,
      color: '#e0f2fe',
      trimColor: '#16a34a',
      roofColor: '#1e3a5f',
      floorStyle: 'tile',
      doors: [
        { side: 's', offset: 48, width: 44, isOpen: true, label: 'MAIN ENTRANCE' }
      ],
      rooms: [
        { id: 'mart_aisles', name: 'MAIN FLOOR', x: 4670, y: 4450, w: 100, h: 95 },
        { id: 'mart_cold_storage', name: 'COLD STORAGE', x: 4770, y: 4450, w: 20, h: 50 }
      ],
      partitionWalls: [
        { x1: 4770, y1: 4450, x2: 4770, y2: 4500, door: { offset: 12, width: 26, isOpen: false, label: 'STORAGE DOOR' } },
        { x1: 4770, y1: 4500, x2: 4790, y2: 4500 }
      ],
      counters: [
        {
          id: 'mart_counter',
          x: 4688,
          y: 4464,
          w: 78,
          h: 20,
          z: 0,
          action: 'mart',
          label: 'BUY SUPPLIES',
          price: 150,
          prompt: 'Medkit & Armor $150 (E)'
        }
      ],
      furniture: [
        { kind: 'cooler', x: 4672, y: 4452, w: 14, h: 48, z: 0, color: '#38bdf8', label: 'DRINKS' },
        { kind: 'cooler', x: 4774, y: 4452, w: 14, h: 48, z: 0, color: '#38bdf8', label: 'DRINKS' },
        { kind: 'aisle', x: 4688, y: 4502, w: 28, h: 32, z: 0, color: '#22c55e', label: 'SNACKS' },
        { kind: 'aisle', x: 4742, y: 4502, w: 28, h: 32, z: 0, color: '#eab308', label: 'GEAR' }
      ],
      ramps: [],
      mezzanine: [],
      npcs: [
        { x: 4727, y: 4456, z: 0, role: 'clerk', color: '#16a34a', facing: Math.PI / 2 }
      ],
      roofAlpha: 1
    },

    // 6. Rusty Anchor Bar (145 x 110, Key Lento — warm wood floor, bar counter, pool table, booths, bartender NPC)
    {
      id: 'int_rusty_anchor',
      name: 'Rusty Anchor Bar',
      kind: 'bar',
      x: 1855,
      y: 7145,
      w: 145,
      h: 110,
      roofH: 56,
      color: '#fef3c7',
      trimColor: '#0284c7',
      roofColor: '#78350f',
      floorStyle: 'wood',
      doors: [
        { side: 'n', offset: 48, width: 48, isOpen: true, label: 'MAIN ENTRANCE' }
      ],
      counters: [
        {
          id: 'rusty_anchor_bar',
          x: 1882,
          y: 7214,
          w: 88,
          h: 20,
          z: 0,
          action: 'diner',
          label: 'RUSTY ANCHOR BAR',
          price: 35,
          prompt: 'Grab Drink & Food +100 HP $35 (E)'
        }
      ],
      furniture: [
        { kind: 'table', x: 1872, y: 7172, w: 38, h: 24, z: 0, color: '#15803d', label: 'POOL TABLE' },
        { kind: 'booth', x: 1954, y: 7168, w: 30, h: 28, z: 0, color: '#b45309', label: '' },
        { kind: 'stool', x: 1894, y: 7200, w: 10, h: 10, z: 0, color: '#0284c7', label: '' },
        { kind: 'stool', x: 1922, y: 7200, w: 10, h: 10, z: 0, color: '#0284c7', label: '' },
        { kind: 'stool', x: 1950, y: 7200, w: 10, h: 10, z: 0, color: '#0284c7', label: '' },
        { kind: 'neon_menu', x: 1894, y: 7242, w: 64, h: 6, z: 0, color: '#38bdf8', label: 'RUSTY ANCHOR' }
      ],
      ramps: [],
      mezzanine: [],
      npcs: [
        { x: 1926, y: 7240, z: 0, role: 'bartender', color: '#0284c7', facing: -Math.PI / 2 }
      ],
      roofAlpha: 1
    },

    // 7. Port Gellhorn Pawn & Diner (145 x 115, Port Gellhorn — checkered floor, pawn/supply counter, booths, shelves, clerk NPC)
    {
      id: 'int_pgh_diner',
      name: 'Port Gellhorn Pawn & Diner',
      kind: 'diner',
      x: 2355,
      y: 2415,
      w: 145,
      h: 115,
      roofH: 59,
      color: '#fef3c7',
      trimColor: '#f59e0b',
      roofColor: '#7c2d12',
      floorStyle: 'checker',
      doors: [
        { side: 's', offset: 48, width: 48, isOpen: true, label: 'MAIN ENTRANCE' }
      ],
      rooms: [
        { id: 'pgh_diner_hall', name: 'DINER & COUNTER', x: 2365, y: 2425, w: 89, h: 95 },
        { id: 'pgh_pawn_vault', name: 'PAWN STORAGE', x: 2454, y: 2470, w: 36, h: 50 }
      ],
      partitionWalls: [
        { x1: 2454, y1: 2470, x2: 2454, y2: 2520, door: { offset: 12, width: 26, isOpen: false, label: 'PAWN STORAGE DOOR' } },
        { x1: 2454, y1: 2470, x2: 2490, y2: 2470 }
      ],
      counters: [
        {
          id: 'pgh_pawn_counter',
          x: 2384,
          y: 2444,
          w: 86,
          h: 20,
          z: 0,
          action: 'mart',
          label: 'PAWN & SUPPLIES',
          price: 150,
          prompt: 'Pawn Supplies & Armor $150 (E)'
        }
      ],
      furniture: [
        { kind: 'neon_menu', x: 2394, y: 2424, w: 66, h: 8, z: 0, color: '#facc15', label: 'PAWN & DINER' },
        { kind: 'booth', x: 2368, y: 2482, w: 28, h: 28, z: 0, color: '#dc2626', label: '' },
        { kind: 'aisle', x: 2458, y: 2474, w: 26, h: 36, z: 0, color: '#64748b', label: 'PAWN SHELVES' }
      ],
      ramps: [],
      mezzanine: [],
      npcs: [
        { x: 2427, y: 2436, z: 0, role: 'clerk', color: '#f59e0b', facing: Math.PI / 2 }
      ],
      roofAlpha: 1
    },

    // 8. Ambrosia Country General (140 x 110, Ambrosia / Lake Leonida — rustic wood floor, general counter, aisles, coolers, clerk NPC)
    {
      id: 'int_ambrosia_store',
      name: 'Ambrosia Country General',
      kind: 'mart',
      x: 3360,
      y: 2668,
      w: 140,
      h: 110,
      roofH: 56,
      color: '#f5efe6',
      trimColor: '#16a34a',
      roofColor: '#78350f',
      floorStyle: 'wood',
      doors: [
        { side: 'n', offset: 46, width: 48, isOpen: true, label: 'MAIN ENTRANCE' }
      ],
      counters: [
        {
          id: 'ambrosia_general_counter',
          x: 3392,
          y: 2736,
          w: 78,
          h: 20,
          z: 0,
          action: 'boutique',
          label: 'COUNTRY GENERAL',
          price: 100,
          prompt: 'Change Outfit $100 (E)'
        }
      ],
      furniture: [
        { kind: 'cooler', x: 3372, y: 2690, w: 14, h: 48, z: 0, color: '#38bdf8', label: 'COLD DRINKS' },
        { kind: 'cooler', x: 3474, y: 2690, w: 14, h: 48, z: 0, color: '#38bdf8', label: 'ICE' },
        { kind: 'aisle', x: 3396, y: 2698, w: 22, h: 28, z: 0, color: '#22c55e', label: 'FEED & GEAR' },
        { kind: 'aisle', x: 3442, y: 2698, w: 22, h: 28, z: 0, color: '#eab308', label: 'APPAREL' }
      ],
      ramps: [],
      mezzanine: [],
      npcs: [
        { x: 3431, y: 2762, z: 0, role: 'clerk', color: '#16a34a', facing: -Math.PI / 2 }
      ],
      roofAlpha: 1
    },

    // 9. Starlet Motel (150 x 115, Port Gellhorn — safehouse bed/healing counter, front desk, clear south doorway)
    {
      id: 'int_starlet_motel',
      name: 'Starlet Motel',
      kind: 'motel',
      x: 1990,
      y: 2355,
      w: 150,
      h: 115,
      roofH: 62,
      color: '#fef3c7',
      trimColor: '#ec4899',
      roofColor: '#b4533c',
      floorStyle: 'wood',
      doors: [
        { side: 's', offset: 51, width: 48, isOpen: true, label: 'MAIN ENTRANCE' }
      ],
      rooms: [
        { id: 'motel_lobby', name: 'LOBBY & SUITE', x: 2000, y: 2365, w: 92, h: 95 },
        { id: 'motel_office', name: 'MANAGER OFFICE', x: 2092, y: 2408, w: 38, h: 52 }
      ],
      partitionWalls: [
        { x1: 2092, y1: 2408, x2: 2092, y2: 2460, door: { offset: 12, width: 28, isOpen: false, label: 'OFFICE DOOR' } },
        { x1: 2092, y1: 2408, x2: 2130, y2: 2408 }
      ],
      counters: [
        {
          id: 'starlet_motel_desk',
          x: 2018,
          y: 2382,
          w: 88,
          h: 20,
          z: 0,
          action: 'diner',
          type: 'heal',
          label: 'FRONT DESK & SAFEHOUSE BED',
          price: 0,
          prompt: 'Rest & Heal at Starlet Motel +Full HP (E)'
        }
      ],
      furniture: [
        { kind: 'neon_menu', x: 2032, y: 2364, w: 66, h: 8, z: 0, color: '#ff4fa3', label: 'STARLET MOTEL' },
        { kind: 'bed', x: 2004, y: 2414, w: 36, h: 24, z: 0, color: '#ec4899', label: 'SAFEHOUSE BED' },
        { kind: 'table', x: 2044, y: 2418, w: 16, h: 16, z: 0, color: '#92400e', label: '' },
        { kind: 'bench', x: 2098, y: 2422, w: 28, h: 14, z: 0, color: '#c08457', label: 'LOBBY' }
      ],
      ramps: [],
      mezzanine: [],
      npcs: [
        { x: 2062, y: 2374, z: 0, role: 'clerk', color: '#ec4899', facing: Math.PI / 2 }
      ],
      roofAlpha: 1
    },

    // 10. Jack of Hearts Club (155 x 120, Crosstown / Downtown Vice City — neon dance floor, VIP bar, stage)
    {
      id: 'int_jack_of_hearts',
      name: 'Jack of Hearts Club',
      kind: 'club',
      theme: 'club',
      x: 4660,
      y: 4135,
      w: 155,
      h: 120,
      roofH: 67,
      color: '#1e1b4b',
      trimColor: '#ff4fa3',
      roofColor: '#0f172a',
      floorStyle: 'club',
      doors: [
        { side: 's', offset: 53, width: 48, isOpen: true, label: 'MAIN ENTRANCE' }
      ],
      counters: [
        {
          id: 'jack_of_hearts_bar',
          x: 4690,
          y: 4166,
          w: 94,
          h: 20,
          z: 0,
          action: 'bar',
          label: 'VIP BAR COUNTER',
          price: 35,
          prompt: 'VIP Drink at Jack of Hearts +Full HP $35 (E)'
        }
      ],
      furniture: [
        { kind: 'stage', x: 4674, y: 4145, w: 126, h: 14, z: 0, color: '#ff4fa3', label: 'JACK OF HEARTS STAGE' },
        { kind: 'dance_floor', x: 4696, y: 4196, w: 82, h: 36, z: 0, color: '#a855f7', label: 'NEON DANCE FLOOR' },
        { kind: 'booth', x: 4670, y: 4200, w: 20, h: 32, z: 0, color: '#ec4899', label: 'VIP' },
        { kind: 'booth', x: 4784, y: 4200, w: 20, h: 32, z: 0, color: '#2ee6d6', label: 'VIP' },
        { kind: 'stool', x: 4702, y: 4188, w: 10, h: 10, z: 0, color: '#ff4fa3', label: '' },
        { kind: 'stool', x: 4732, y: 4188, w: 10, h: 10, z: 0, color: '#2ee6d6', label: '' },
        { kind: 'stool', x: 4762, y: 4188, w: 10, h: 10, z: 0, color: '#ff4fa3', label: '' }
      ],
      ramps: [],
      mezzanine: [],
      npcs: [
        { x: 4737, y: 4158, z: 0, role: 'bartender', color: '#ff4fa3', facing: Math.PI / 2 }
      ],
      roofAlpha: 1
    },

    // 11. Bayside Apartments (140 x 105, Vice City Ch. 3 Safehouse facing vice_port_st — couch, planning desk, free safehouse healing bed)
    {
      id: 'int_bayside_apt',
      name: 'Bayside Apartments',
      kind: 'safehouse',
      x: 4060,
      y: 5140,
      w: 140,
      h: 105,
      roofH: 64,
      color: '#f1f5f9',
      trimColor: '#0ea5e9',
      roofColor: '#334155',
      floorStyle: 'wood',
      doors: [
        { side: 'n', offset: 46, width: 48, isOpen: true, label: 'MAIN ENTRANCE' }
      ],
      rooms: [
        { id: 'bayside_living', name: 'LIVING & PLANNING ROOM', x: 4070, y: 5150, w: 120, h: 44 },
        { id: 'bayside_bedroom', name: 'SAFEHOUSE BEDROOM', x: 4070, y: 5194, w: 120, h: 41 }
      ],
      partitionWalls: [
        { x1: 4070, y1: 5194, x2: 4190, y2: 5194, door: { offset: 44, width: 32, isOpen: false, label: 'BEDROOM DOOR' } }
      ],
      counters: [
        {
          id: 'bayside_apt_bed',
          x: 4088,
          y: 5208,
          w: 84,
          h: 20,
          z: 0,
          action: 'diner',
          type: 'heal',
          label: 'BAYSIDE SAFEHOUSE BED',
          price: 0,
          prompt: 'Rest & Heal at Bayside Apartments +Full HP (E)'
        }
      ],
      furniture: [
        { kind: 'bed', x: 4072, y: 5204, w: 34, h: 24, z: 0, color: '#38bdf8', label: 'SAFEHOUSE BED' },
        { kind: 'bench', x: 4074, y: 5164, w: 40, h: 16, z: 0, color: '#64748b', label: 'COUCH' },
        { kind: 'table', x: 4138, y: 5162, w: 46, h: 22, z: 0, color: '#92400e', label: 'PLANNING DESK' },
        { kind: 'neon_menu', x: 4096, y: 5232, w: 68, h: 8, z: 0, color: '#2ee6d6', label: 'BAYSIDE APT' }
      ],
      ramps: [],
      mezzanine: [],
      npcs: [],
      roofAlpha: 1
    },

    // 12. Ocean Beach Safehouse (150 x 115, Ch. 4 luxury Ocean Beach apartment near Ocean Drive — lounge, balcony accent, free safehouse healing bed)
    {
      id: 'int_ocean_beach_villa',
      name: 'Ocean Beach Safehouse',
      kind: 'safehouse',
      x: 5676,
      y: 5125,
      w: 150,
      h: 115,
      roofH: 67,
      color: '#fffbeb',
      trimColor: '#ff4fa3',
      roofColor: '#0284c7',
      floorStyle: 'tile',
      doors: [
        { side: 'w', offset: 34, width: 48, isOpen: true, label: 'MAIN ENTRANCE' }
      ],
      rooms: [
        { id: 'villa_lounge', name: 'OCEAN LOUNGE', x: 5686, y: 5135, w: 130, h: 41 },
        { id: 'villa_bedroom', name: 'MASTER SUITE', x: 5722, y: 5176, w: 94, h: 54 }
      ],
      partitionWalls: [
        { x1: 5722, y1: 5176, x2: 5816, y2: 5176, door: { offset: 14, width: 30, isOpen: false, label: 'SUITE DOOR' } },
        { x1: 5722, y1: 5176, x2: 5722, y2: 5230 }
      ],
      counters: [
        {
          id: 'ocean_beach_villa_bed',
          x: 5728,
          y: 5196,
          w: 84,
          h: 20,
          z: 0,
          action: 'diner',
          type: 'heal',
          label: 'OCEAN BEACH SAFEHOUSE BED',
          price: 0,
          prompt: 'Rest & Heal at Ocean Beach Safehouse +Full HP (E)'
        }
      ],
      furniture: [
        { kind: 'bed', x: 5772, y: 5190, w: 38, h: 26, z: 0, color: '#ff4fa3', label: 'PENTHOUSE BED' },
        { kind: 'bench', x: 5708, y: 5144, w: 46, h: 18, z: 0, color: '#2ee6d6', label: 'LOUNGE' },
        { kind: 'table', x: 5766, y: 5144, w: 38, h: 18, z: 0, color: '#f59e0b', label: 'BALCONY BAR' },
        { kind: 'neon_menu', x: 5808, y: 5148, w: 10, h: 68, z: 0, color: '#ff4fa3', label: 'OCEAN BALCONY' }
      ],
      ramps: [],
      mezzanine: [],
      npcs: [],
      roofAlpha: 1
    }
  ];

  // Build perimeter & partition wall collider rects for every walkable interior, split around open doors
  const INTERIOR_WALL_THICKNESS = 10;
  const PARTITION_WALL_THICKNESS = 6;
  const interiorWallRects = [];

  function buildInteriorWalls() {
    interiorWallRects.length = 0;
    const T = INTERIOR_WALL_THICKNESS;
    const PT = PARTITION_WALL_THICKNESS;
    const splitSpan = (start, length, openDoors) => {
      const sorted = openDoors
        .map((d) => ({ a: Math.max(0, d.offset), b: Math.min(length, d.offset + d.width) }))
        .filter((g) => g.b > g.a)
        .sort((u, v) => u.a - v.a);
      const segs = [];
      let cursor = 0;
      for (let k = 0; k < sorted.length; k++) {
        if (sorted[k].a > cursor) segs.push([start + cursor, sorted[k].a - cursor]);
        if (sorted[k].b > cursor) cursor = sorted[k].b;
      }
      if (cursor < length) segs.push([start + cursor, length - cursor]);
      return segs;
    };

    for (let i = 0; i < interiors.length; i++) {
      const inter = interiors[i];
      const doors = Array.isArray(inter.doors) ? inter.doors : [];
      const openDoors = doors.filter((d) => d && d.isOpen !== false);

      const nSegs = splitSpan(inter.x, inter.w, openDoors.filter((d) => d.side === 'n'));
      for (let k = 0; k < nSegs.length; k++) {
        interiorWallRects.push({ x: nSegs[k][0], y: inter.y, w: nSegs[k][1], d: T, interiorId: inter.id, isInteriorWall: true });
      }
      const sSegs = splitSpan(inter.x, inter.w, openDoors.filter((d) => d.side === 's'));
      for (let k = 0; k < sSegs.length; k++) {
        interiorWallRects.push({ x: sSegs[k][0], y: inter.y + inter.h - T, w: sSegs[k][1], d: T, interiorId: inter.id, isInteriorWall: true });
      }
      const wSegs = splitSpan(inter.y, inter.h, openDoors.filter((d) => d.side === 'w'));
      for (let k = 0; k < wSegs.length; k++) {
        interiorWallRects.push({ x: inter.x, y: wSegs[k][0], w: T, d: wSegs[k][1], interiorId: inter.id, isInteriorWall: true });
      }
      const eSegs = splitSpan(inter.y, inter.h, openDoors.filter((d) => d.side === 'e'));
      for (let k = 0; k < eSegs.length; k++) {
        interiorWallRects.push({ x: inter.x + inter.w - T, y: eSegs[k][0], w: T, d: eSegs[k][1], interiorId: inter.id, isInteriorWall: true });
      }

      // Emit interior partition wall colliders (leaving a clean walkable gap only when door.isOpen === true)
      const pWalls = Array.isArray(inter.partitionWalls) ? inter.partitionWalls : [];
      for (let p = 0; p < pWalls.length; p++) {
        const pw = pWalls[p];
        if (!pw) continue;
        const dx = Math.abs(pw.x2 - pw.x1);
        const dy = Math.abs(pw.y2 - pw.y1);
        const hasOpenDoor = !!(pw.door && pw.door.isOpen === true);
        if (dx >= dy) {
          const minX = Math.min(pw.x1, pw.x2);
          const len = dx;
          const wy = Math.round((pw.y1 + pw.y2) * 0.5 - PT * 0.5);
          const segs = splitSpan(minX, len, hasOpenDoor ? [pw.door] : []);
          for (let k = 0; k < segs.length; k++) {
            interiorWallRects.push({
              x: segs[k][0],
              y: wy,
              w: segs[k][1],
              d: PT,
              interiorId: inter.id,
              isInteriorWall: true,
              isPartitionWall: true
            });
          }
        } else {
          const minY = Math.min(pw.y1, pw.y2);
          const len = dy;
          const wx = Math.round((pw.x1 + pw.x2) * 0.5 - PT * 0.5);
          const segs = splitSpan(minY, len, hasOpenDoor ? [pw.door] : []);
          for (let k = 0; k < segs.length; k++) {
            interiorWallRects.push({
              x: wx,
              y: segs[k][0],
              w: PT,
              d: segs[k][1],
              interiorId: inter.id,
              isInteriorWall: true,
              isPartitionWall: true
            });
          }
        }
      }
    }
    return interiorWallRects;
  }

  buildInteriorWalls();

  function getInteriorDoorGeometry(inter, d, kind, pw) {
    const T = INTERIOR_WALL_THICKNESS;
    const PT = PARTITION_WALL_THICKNESS;
    if (kind === 'perimeter') {
      if (d.side === 'n') {
        return {
          x: inter.x + d.offset + d.width * 0.5,
          y: inter.y + T * 0.5,
          rect: { x: inter.x + d.offset, y: inter.y, w: d.width, d: T },
          axis: 'h'
        };
      }
      if (d.side === 's') {
        return {
          x: inter.x + d.offset + d.width * 0.5,
          y: inter.y + inter.h - T * 0.5,
          rect: { x: inter.x + d.offset, y: inter.y + inter.h - T, w: d.width, d: T },
          axis: 'h'
        };
      }
      if (d.side === 'w') {
        return {
          x: inter.x + T * 0.5,
          y: inter.y + d.offset + d.width * 0.5,
          rect: { x: inter.x, y: inter.y + d.offset, w: T, d: d.width },
          axis: 'v'
        };
      }
      return {
        x: inter.x + inter.w - T * 0.5,
        y: inter.y + d.offset + d.width * 0.5,
        rect: { x: inter.x + inter.w - T, y: inter.y + d.offset, w: T, d: d.width },
        axis: 'v'
      };
    }
    const dx = Math.abs(pw.x2 - pw.x1);
    const dy = Math.abs(pw.y2 - pw.y1);
    if (dx >= dy) {
      const minX = Math.min(pw.x1, pw.x2);
      const wy = (pw.y1 + pw.y2) * 0.5;
      return {
        x: minX + d.offset + d.width * 0.5,
        y: wy,
        rect: { x: minX + d.offset, y: Math.round(wy - PT * 0.5), w: d.width, d: PT },
        axis: 'h'
      };
    }
    const minY = Math.min(pw.y1, pw.y2);
    const wx = (pw.x1 + pw.x2) * 0.5;
    return {
      x: wx,
      y: minY + d.offset + d.width * 0.5,
      rect: { x: Math.round(wx - PT * 0.5), y: minY + d.offset, w: PT, d: d.width },
      axis: 'v'
    };
  }

  function getNearestInteriorDoor(x, y, maxDist) {
    const limit = typeof maxDist === 'number' && maxDist > 0 ? maxDist : 44;
    const limitSq = limit * limit;
    let best = null;
    let bestDistSq = limitSq;

    const considerDoor = (inter, d, kind, pw) => {
      if (!d) return;
      const geom = getInteriorDoorGeometry(inter, d, kind, pw);
      const r = geom.rect;
      const cx = Math.max(r.x, Math.min(x, r.x + r.w));
      const cy = Math.max(r.y, Math.min(y, r.y + r.d));
      const ddx = x - cx;
      const ddy = y - cy;
      const distSq = ddx * ddx + ddy * ddy;
      if (distSq <= bestDistSq) {
        bestDistSq = distSq;
        const isOpen = d.isOpen !== false;
        best = {
          interior: inter,
          interiorId: inter.id,
          interiorName: inter.name,
          door: d,
          kind,
          partitionWall: pw || null,
          x: geom.x,
          y: geom.y,
          rect: r,
          axis: geom.axis,
          isOpen,
          label: d.label || (kind === 'partition' ? 'DOOR' : 'ENTRANCE'),
          prompt: isOpen ? '[E] CLOSE DOOR' : '[E] OPEN DOOR',
          dist: Math.sqrt(distSq)
        };
      }
    };

    for (let i = 0; i < interiors.length; i++) {
      const inter = interiors[i];
      if (!inter) continue;
      if (x < inter.x - limit - 16 || x > inter.x + inter.w + limit + 16 ||
          y < inter.y - limit - 16 || y > inter.y + inter.h + limit + 16) {
        continue;
      }
      if (Array.isArray(inter.doors)) {
        for (let j = 0; j < inter.doors.length; j++) {
          considerDoor(inter, inter.doors[j], 'perimeter', null);
        }
      }
      if (Array.isArray(inter.partitionWalls)) {
        for (let j = 0; j < inter.partitionWalls.length; j++) {
          const pw = inter.partitionWalls[j];
          if (pw && pw.door) considerDoor(inter, pw.door, 'partition', pw);
        }
      }
    }
    return best;
  }

  function toggleNearestInteriorDoor(x, y, maxDist) {
    const info = getNearestInteriorDoor(x, y, maxDist);
    if (!info || !info.door) return null;
    const wasOpen = info.door.isOpen !== false;

    // Anti-trap guard: never close a door directly on top of a player standing inside the doorway opening
    if (wasOpen) {
      const r = info.rect;
      const padX = info.axis === 'v' ? 9 : 2;
      const padY = info.axis === 'h' ? 9 : 2;
      if (x > r.x - padX && x < r.x + r.w + padX && y > r.y - padY && y < r.y + r.d + padY) {
        return Object.assign({}, info, {
          toggled: false,
          blocked: true,
          reason: 'doorway_occupied',
          isOpen: true,
          prompt: '[E] CLOSE DOOR'
        });
      }
    }

    info.door.isOpen = !wasOpen;
    buildInteriorWalls();
    buildBuildingGrid();

    const isOpen = info.door.isOpen;
    return Object.assign({}, info, {
      toggled: true,
      blocked: false,
      isOpen,
      prompt: isOpen ? '[E] CLOSE DOOR' : '[E] OPEN DOOR'
    });
  }

  function sampleRampZ(r, x, y) {
    let t = 0;
    if (r.dir === 'n') t = r.h > 0 ? (r.y + r.h - y) / r.h : 0;
    else if (r.dir === 's') t = r.h > 0 ? (y - r.y) / r.h : 0;
    else if (r.dir === 'e') t = r.w > 0 ? (x - r.x) / r.w : 0;
    else if (r.dir === 'w') t = r.w > 0 ? (r.x + r.w - x) / r.w : 0;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    return r.z0 + (r.z1 - r.z0) * t;
  }

  function getInteriorAt(x, y) {
    for (let i = 0; i < interiors.length; i++) {
      const inter = interiors[i];
      if (x >= inter.x && x <= inter.x + inter.w && y >= inter.y && y <= inter.y + inter.h) {
        return inter;
      }
    }
    return null;
  }

  function getNearestShopCounter(x, y, z, maxDist) {
    const limit = typeof maxDist === 'number' && maxDist > 0 ? maxDist : 52;
    const limitSq = limit * limit;
    const hasZ = typeof z === 'number' && Number.isFinite(z);
    let best = null;
    let bestDistSq = limitSq;
    for (let i = 0; i < interiors.length; i++) {
      const inter = interiors[i];
      if (!inter || !Array.isArray(inter.counters)) continue;
      for (let j = 0; j < inter.counters.length; j++) {
        const c = inter.counters[j];
        if (!c) continue;
        const cz = typeof c.z === 'number' ? c.z : 0;
        if (hasZ && Math.abs(z - cz) > 14) continue;
        const cx = Math.max(c.x, Math.min(x, c.x + (c.w || 0)));
        const cy = Math.max(c.y, Math.min(y, c.y + (c.h || 0)));
        const dx = x - cx;
        const dy = y - cy;
        const distSq = dx * dx + dy * dy;
        if (distSq <= bestDistSq) {
          bestDistSq = distSq;
          best = Object.assign({}, c, {
            interior: inter,
            interiorId: inter.id,
            interiorName: inter.name,
            dist: Math.sqrt(distSq)
          });
        }
      }
    }
    return best;
  }

  function isPointOnCurvedRoad(x, y, extraPad) {
    const pad = extraPad || 0;
    for (let i = 0; i < curvedRoads.length; i++) {
      const cr = curvedRoads[i];
      const b = cr.bbox;
      if (b && (x < b.minX - pad || x > b.maxX + pad || y < b.minY - pad || y > b.maxY + pad)) continue;
      const pts = cr.points;
      if (!pts || pts.length < 2) continue;
      const r = (cr.width || 38) * 0.5 + pad;
      const rSq = r * r;
      for (let j = 0; j < pts.length - 1; j++) {
        if (pointToSegmentDistSq(x, y, pts[j].x, pts[j].y, pts[j + 1].x, pts[j + 1].y) <= rSq) {
          return true;
        }
      }
    }
    return false;
  }

  function isPointInRiver(x, y, extraPad) {
    const pad = extraPad || 0;
    for (let i = 0; i < rivers.length; i++) {
      const rv = rivers[i];
      const b = rv.bbox;
      if (x < b.minX - pad || x > b.maxX + pad || y < b.minY - pad || y > b.maxY + pad) continue;
      const r = rv.width * 0.5 + pad;
      const rSq = r * r;
      const pts = rv.pts;
      for (let j = 0; j < pts.length - 1; j++) {
        if (pointToSegmentDistSq(x, y, pts[j][0], pts[j][1], pts[j + 1][0], pts[j + 1][1]) <= rSq) {
          return rv;
        }
      }
    }
    return null;
  }

  function isPointOnRoad(x, y, extraPad) {
    const pad = extraPad || 0;
    for (let i = 0; i < roads.length; i++) {
      const r = roads[i];
      if (x >= r.x - pad && x <= r.x + r.w + pad && y >= r.y - pad && y <= r.y + r.h + pad) {
        return true;
      }
    }
    return isPointOnCurvedRoad(x, y, pad);
  }

  function isWater(x, y) {
    // Pier deck is walkable over water
    if (x >= pier.x && x <= pier.x + pier.w && y >= pier.y && y <= pier.y + pier.h) {
      return false;
    }
    // Causeway bridges over ocean, Vice Bay, Gulf & inland lakes are walkable and drivable
    for (let i = 0; i < bridges.length; i++) {
      const br = bridges[i];
      if (x >= br.x && x <= br.x + br.w && y >= br.y && y <= br.y + br.h) {
        return false;
      }
    }
    // Inland lakes (Lake Leonida, Cottonmouth Lake, Kalaga Alpine Lake) — O(1) AABB early-reject
    for (let i = 0; i < inlandLakes.length; i++) {
      const lake = inlandLakes[i];
      if (x < lake.minX || x > lake.maxX || y < lake.minY || y > lake.maxY) continue;
      if (pointInPoly(x, y, lake)) {
        return true;
      }
    }
    // Winding state rivers & Grassrivers braided canals (roads/bridges always override river crossings!)
    if (isPointInRiver(x, y, 0)) {
      if (isPointOnRoad(x, y, 4)) return false;
      return true;
    }
    // Organic mainland & offshore island landmass polygons — O(1) AABB early-reject
    for (let i = 0; i < landPolygons.length; i++) {
      const lp = landPolygons[i];
      if (x < lp.minX || x > lp.maxX || y < lp.minY || y > lp.maxY) continue;
      if (pointInPoly(x, y, lp)) {
        return false;
      }
    }
    return true;
  }

  function getElevation(x, y, currentZ) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return 0;

    // 1. Interior escalator ramps and upper mezzanine balconies
    const inter = getInteriorAt(x, y);
    if (inter) {
      if (Array.isArray(inter.ramps)) {
        for (let i = 0; i < inter.ramps.length; i++) {
          const r = inter.ramps[i];
          if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
            return sampleRampZ(r, x, y);
          }
        }
      }
      if (Array.isArray(inter.mezzanine) && typeof currentZ === 'number' && currentZ > 14) {
        for (let i = 0; i < inter.mezzanine.length; i++) {
          const m = inter.mezzanine[i];
          if (x >= m.x && x <= m.x + m.w && y >= m.y && y <= m.y + m.h) {
            return m.z;
          }
        }
      }
      return 0;
    }

    // 2. Bridge parabolic arches (0 at both ends, peaking at z = 14 in the middle)
    for (let i = 0; i < bridges.length; i++) {
      const br = bridges[i];
      if (x >= br.x && x <= br.x + br.w && y >= br.y && y <= br.y + br.h) {
        let t = br.dir === 'h'
          ? (br.w > 0 ? (x - br.x) / br.w : 0)
          : (br.h > 0 ? (y - br.y) / br.h : 0);
        if (t < 0) t = 0;
        else if (t > 1) t = 1;
        return (br.baseZ || 0) + 4 * t * (1 - t) * (br.archH || 14);
      }
    }

    // Open water (ocean, bay, inland lakes) is always at sea/lake level z = 0
    if (isWater(x, y)) return 0;

    // 3. Outdoor elevation ramps (linear interpolation z0 -> z1 along dir)
    for (let i = 0; i < elevations.length; i++) {
      const el = elevations[i];
      if (el.kind === 'ramp' && x >= el.x && x <= el.x + el.w && y >= el.y && y <= el.y + el.h) {
        return sampleRampZ(el, x, y);
      }
    }

    // 4. Outdoor elevated platforms (highest terrace checked first)
    for (let i = 0; i < elevations.length; i++) {
      const el = elevations[i];
      if (el.kind !== 'ramp' && x >= el.x && x <= el.x + el.w && y >= el.y && y <= el.y + el.h) {
        return el.z;
      }
    }

    return 0;
  }

  function getSlope(x, y, heading, currentZ) {
    const h = typeof heading === 'number' && Number.isFinite(heading) ? heading : 0;
    const fx = Math.cos(h);
    const fy = Math.sin(h);
    const rx = -fy;
    const ry = fx;
    const curZ = typeof currentZ === 'number' && Number.isFinite(currentZ) ? currentZ : getElevation(x, y);
    const dAhead = 14;
    const dSide = 10;
    const zAhead = getElevation(x + fx * dAhead, y + fy * dAhead, curZ);
    const zBehind = getElevation(x - fx * dAhead, y - fy * dAhead, curZ);
    const zRight = getElevation(x + rx * dSide, y + ry * dSide, curZ);
    const zLeft = getElevation(x - rx * dSide, y - ry * dSide, curZ);
    let pitchSlope = (zAhead - zBehind) / (2 * dAhead);
    let rollSlope = (zRight - zLeft) / (2 * dSide);
    if (!Number.isFinite(pitchSlope)) pitchSlope = 0;
    if (!Number.isFinite(rollSlope)) rollSlope = 0;
    pitchSlope = Math.max(-0.22, Math.min(0.22, pitchSlope));
    rollSlope = Math.max(-0.22, Math.min(0.22, rollSlope));
    return { pitchSlope, rollSlope };
  }

  // =========================================================================
  // FAST-TRAVEL POINTS (16 Iconic State of Leonida V16 Locations)
  // =========================================================================
  const fastTravelPoints = [
    { id: 'ft_downtown_mall', name: 'Downtown Vice City (Mall)', region: 'VICE CITY', x: 4460, y: 4220 },
    { id: 'ft_ammunation', name: 'Ammu-Nation Flagship', region: 'VICE CITY', x: 4325, y: 4195 },
    { id: 'ft_vice_beach', name: 'Vice Beach / Ocean Drive', region: 'VICE BEACH', x: 5580, y: 4280 },
    { id: 'ft_starfish_venetian', name: 'Starfish & Venetian Islands', region: 'VICE CITY', x: 5170, y: 4345 },
    { id: 'ft_vcia', name: 'VCIA International Airport', region: 'VICE CITY', x: 3980, y: 4950 },
    { id: 'ft_port_vice', name: 'Port Vice City', region: 'VICE CITY', x: 5120, y: 5086 },
    { id: 'ft_port_gellhorn', name: 'Port Gellhorn', region: 'PORT GELLHORN', x: 1850, y: 2550 },
    { id: 'ft_yorktown', name: 'Yorktown', region: 'PORT GELLHORN', x: 1896, y: 1708 },
    { id: 'ft_draper_island', name: 'Draper Island', region: 'PORT GELLHORN', x: 1090, y: 2595 },
    { id: 'ft_capri', name: 'Capri', region: 'PORT GELLHORN', x: 2268, y: 3890 },
    { id: 'ft_ambrosia', name: 'Ambrosia & Lake Leonida', region: 'AMBROSIA', x: 3520, y: 2550 },
    { id: 'ft_waning_sands', name: 'Waning Sands', region: 'AMBROSIA', x: 4620, y: 2888 },
    { id: 'ft_mount_kalaga', name: 'Mount Kalaga Peak', region: 'MOUNT KALAGA', x: 3450, y: 1220 },
    { id: 'ft_penitentiary', name: 'Leonida Penitentiary', region: 'GRASSRIVERS', x: 2450, y: 4380 },
    { id: 'ft_grassrivers', name: 'Grassrivers & Hamlet', region: 'GRASSRIVERS', x: 3750, y: 5750 },
    { id: 'ft_key_lento', name: 'Key Lento (Rusty Anchor)', region: 'LEONIDA KEYS', x: 1926, y: 7095 },
    { id: 'ft_brians_marina', name: "Brian's Marina", region: 'LEONIDA KEYS', x: 2070, y: 7214 },
    { id: 'ft_starlet_motel', name: 'Starlet Motel', region: 'PORT GELLHORN', x: 2065, y: 2495 },
    { id: 'ft_jack_of_hearts', name: 'Jack of Hearts', region: 'VICE CITY', x: 4738, y: 4278 },
    { id: 'ft_jasons_house', name: "Jason's House", region: 'LEONIDA KEYS', x: 1833, y: 6764 },
    { id: 'ft_mckittrick_farm', name: 'McKittrick Farm', region: 'PORT GELLHORN', x: 2100, y: 1538 },
    { id: 'ft_thrillbilly_mud_club', name: 'Thrillbilly Mud Club', region: 'PORT GELLHORN', x: 2296, y: 1802 },
    { id: 'ft_bayside_apt', name: 'Bayside Apartments', region: 'VICE CITY', x: 4130, y: 5130 },
    { id: 'ft_ocean_beach_villa', name: 'Ocean Beach Safehouse', region: 'VICE BEACH', x: 5666, y: 5182 }
  ];

  // =========================================================================
  // HELIPADS, DRIVEWAYS, CROSSWALKS & GROUND ZONES
  // =========================================================================
  const helipads = [
    { x: 3980, y: 4760, r: 34, label: 'H', name: 'VCIA AIRPORT HELIPAD' },
    { x: 4735, y: 4955, r: 30, label: 'H', name: 'LPD HQ HELIPAD' },
    { x: 1960, y: 6860, r: 30, label: 'H', name: 'KEY LENTO HELIPAD' }
  ];

  const driveways = [
    { x: 4300, y: 4160, w: 50, h: 40, surface: 'concrete' },
    { x: 4680, y: 4730, w: 56, h: 24, surface: 'concrete' },
    { x: 4290, y: 4730, w: 56, h: 24, surface: 'concrete' },
    { x: 2720, y: 7056, w: 56, h: 28, surface: 'concrete' },
    { x: 2236, y: 2662, w: 68, h: 36, surface: 'concrete' }
  ];

  const crosswalks = [
    { x: 4140, y: 3954, w: 76, h: 16, dir: 'h' },
    { x: 4140, y: 4284, w: 76, h: 16, dir: 'h' },
    { x: 4520, y: 3954, w: 120, h: 16, dir: 'h' },
    { x: 4520, y: 4284, w: 120, h: 16, dir: 'h' },
    { x: 4520, y: 4644, w: 120, h: 16, dir: 'h' },
    { x: 4880, y: 4284, w: 72, h: 16, dir: 'h' },
    { x: 5580, y: 4284, w: 84, h: 16, dir: 'h' },
    { x: 1850, y: 2534, w: 92, h: 16, dir: 'h' }
  ];

  // Regional Biome Ground Zones
  const zones = [
    // Mount Kalaga National Park Highlands (North)
    { name: 'MOUNT KALAGA NATIONAL PARK', x: 2520, y: 640, w: 2100, h: 1180, color: '#5b8248', border: '#466936' },
    // Ambrosia Agricultural & Industrial Heartland
    { name: 'AMBROSIA HEARTLAND', x: 2720, y: 1850, w: 1900, h: 1350, color: '#8ab05a', border: '#6e9143' },
    { name: 'AMBROSIA AIRSTRIP APRON', x: 3100, y: 2090, w: 480, h: 120, color: '#94a3b8', border: '#64748b' },
    // Port Gellhorn & Raceway
    { name: 'PORT GELLHORN DISTRICT', x: 1420, y: 2180, w: 1280, h: 1450, color: '#8eb362', border: '#72944b' },
    { name: 'GELLHORN OVAL TRACK', x: 2050, y: 3150, w: 620, h: 340, color: '#334155', border: '#ef4444' },
    { name: 'GELLHORN INFIELD', x: 2118, y: 3218, w: 484, h: 204, color: '#74ad52', border: '#e2e8f0' },
    // Leonida Penitentiary Compound
    { name: 'LEONIDA PENITENTIARY YARD', x: 2330, y: 4440, w: 420, h: 320, color: '#9ca3af', border: '#475569' },
    // VCIA International Airport Tarmac
    { name: 'VCIA AIRPORT TARMAC', x: 3560, y: 4680, w: 480, h: 580, color: '#94a3b8', border: '#64748b' },
    // Downtown Vice City Urban Core
    { name: 'DOWNTOWN VICE CITY', x: 4060, y: 3560, w: 900, h: 1620, color: '#86ae5a', border: '#6c9145' },
    // Vice Beach Island
    { name: 'VICE BEACH PROMENADE', x: 5380, y: 3260, w: 380, h: 2120, color: '#96be6a', border: '#7ca354' },
    // Grassrivers Everglades Wetlands (South-West)
    { name: 'GRASSRIVERS WETLANDS', x: 2080, y: 5260, w: 2220, h: 1080, color: '#6b944c', border: '#54783a' },
    // Gator Keys Trailer Park Dirt
    { name: 'GATOR KEYS TRAILER PARK', x: 2520, y: 6970, w: 460, h: 260, color: '#c4ab7e', border: '#a3895d' },
    // Key Lento Airstrip Apron
    { name: 'KEY LENTO AIRSTRIP APRON', x: 1600, y: 6915, w: 540, h: 118, color: '#94a3b8', border: '#64748b' }
  ];

  // =========================================================================
  // MUTABLE WORLD COLLECTIONS & COLLIDER GRID
  // =========================================================================
  const parkingLots = [];
  const powerLines = [];
  const boats = [];
  const lowWalls = [];
  const buildings = [];
  const waterLandmarks = [];
  const urbanFeatures = [];
  const highwayGantries = [];
  const billboards = [];
  const wildlife = [];
  const stuntRamps = [];
  const tollPlazas = [];
  const parkedAircraft = [];
  const foliage = [];
  const props = [];
  const lights = [];
  const COLLIDER_CELL_SIZE = 160;
  const BUILDING_CELL_SIZE = 256;
  const colliders = [];
  const colliderGrid = new Map();
  const buildingGrid = new Map();
  const serviceBuildings = [];
  const flyingProps = [];
  const shakingProps = [];
  const MAX_FLYING_PROPS = 28;
  let _colliderQueryStamp = 0;
  let _buildingQueryStamp = 0;
  const _nearbyCollidersScratch = [];
  const SERVICE_BUILDING_KINDS = new Set([
    'spray', 'ammu', 'ammunation', 'diner', 'clinic', 'hospital',
    'police_hq', 'police', 'gas_station', 'garage', 'shop', 'mart',
    'bodega', 'bank', 'cafe', 'restaurant', 'mall'
  ]);

  // Protected spawn & fast-travel coordinates (never overlapped by prop colliders)
  const KEY_SPAWN_POINTS = [
    [4460, 4220], // Downtown Vice City (Mall) player spawn
    [4325, 4195], // Ammu-Nation Flagship entrance
    [5580, 4280], // Vice Beach / Ocean Drive
    [5170, 4345], // Starfish & Venetian Islands
    [3980, 4950], // VCIA International Airport
    [5120, 5086], // Port Vice City
    [1850, 2550], // Port Gellhorn
    [1896, 1708], // Yorktown
    [1090, 2595], // Draper Island
    [2268, 3890], // Capri
    [3520, 2550], // Ambrosia & Lake Leonida
    [4620, 2888], // Waning Sands
    [3450, 1220], // Mount Kalaga Peak
    [2450, 4380], // Leonida Penitentiary
    [3750, 5750], // Grassrivers & Hamlet
    [1926, 7095], // Key Lento (Rusty Anchor)
    [2720, 7120], // Gator Keys (Dot's Diner)
    [4680, 4725], // LPD HQ
    [4290, 4725], // Clinic
    [5080, 4660]  // Vice Harbor Seaplane water
  ];

  function getPropColliderSpec(p) {
    if (!p) return null;
    const kind = p.kind || p.type;
    switch (kind) {
      case 'palm':
        return { r: 7, breakable: false, rooted: true, breakSpeed: Infinity, breakMomentum: Infinity, launchTier: null, category: 'tree', kind };
      case 'royal_palm':
      case 'cypress':
        return { r: 8, breakable: false, rooted: true, breakSpeed: Infinity, breakMomentum: Infinity, launchTier: null, category: 'tree', kind };
      case 'tree':
      case 'poinciana':
        return { r: 9, breakable: false, rooted: true, breakSpeed: Infinity, breakMomentum: Infinity, launchTier: null, category: 'tree', kind };
      case 'banyan':
        return { r: 13, breakable: false, rooted: true, breakSpeed: Infinity, breakMomentum: Infinity, launchTier: null, category: 'tree', kind };
      case 'pole':
      case 'lamp':
      case 'traffic_light':
        return { r: 5, breakable: true, breakSpeed: 175, breakMomentum: 175, launchTier: 'heavy', category: 'pole', kind };
      case 'stopsign':
        return { r: 5, breakable: true, breakSpeed: 125, breakMomentum: 125, launchTier: 'medium', category: 'pole', kind };
      case 'bench':
      case 'picnic':
        return { r: 10, breakable: true, breakSpeed: 125, breakMomentum: 125, launchTier: 'medium', category: 'solid', kind };
      case 'poleSign':
        return { r: 5, breakable: false, breakSpeed: Infinity, breakMomentum: Infinity, launchTier: null, category: 'pole', kind };
      case 'billboard':
        return { r: 8, breakable: false, breakSpeed: Infinity, breakMomentum: Infinity, launchTier: null, category: 'pole', kind };
      case 'dumpster':
        return { r: 12, breakable: false, breakSpeed: Infinity, breakMomentum: Infinity, launchTier: null, category: 'solid', kind };
      case 'barrier':
      case 'fence':
        return { r: 9, breakable: false, breakSpeed: Infinity, breakMomentum: Infinity, launchTier: null, category: 'solid', kind };
      case 'wood_fence':
        return { r: 9, breakable: true, breakSpeed: 95, breakMomentum: 95, launchTier: 'medium', category: 'solid', kind };
      case 'ext_crate':
      case 'ext_barrel':
      case 'pallet':
        return { r: 8, breakable: true, breakSpeed: 55, breakMomentum: 55, launchTier: 'light', category: 'breakable', kind };
      case 'wheelbarrow':
        return { r: 7, breakable: true, breakSpeed: 45, breakMomentum: 45, launchTier: 'light', category: 'breakable', kind };
      case 'playground':
        return { r: 16, breakable: false, breakSpeed: Infinity, breakMomentum: Infinity, launchTier: null, category: 'solid', kind };
      case 'gazebo':
      case 'fountain':
        return { r: 16, breakable: false, breakSpeed: Infinity, breakMomentum: Infinity, launchTier: null, category: 'solid', kind };
      case 'planter':
      case 'rock':
      case 'boulder':
        return { r: 13, breakable: false, breakSpeed: Infinity, breakMomentum: Infinity, launchTier: null, category: 'solid', kind };
      case 'hydrant':
      case 'trashcan':
      case 'cone':
      case 'mailbox':
        return { r: 6, breakable: true, breakSpeed: 40, breakMomentum: 42, launchTier: 'light', category: 'breakable', kind };
      case 'umbrella':
        return { r: 7, breakable: true, breakSpeed: 40, breakMomentum: 42, launchTier: 'light', category: 'breakable', kind };
      case 'bush':
      case 'bougainvillea':
      case 'fern_cluster':
      case 'hedge':
      default:
        return null;
    }
  }

  function pointToSegmentDistSq(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    let t = 0;
    if (lenSq > 0.0001) {
      t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
    }
    const cx = x1 + t * dx;
    const cy = y1 + t * dy;
    const ex = px - cx;
    const ey = py - cy;
    return ex * ex + ey * ey;
  }

  function isColliderBlockedByLaneOrSpawn(x, y, clearance) {
    const minDistSq = clearance * clearance;
    for (let i = 0; i < KEY_SPAWN_POINTS.length; i++) {
      const sp = KEY_SPAWN_POINTS[i];
      const dx = x - sp[0];
      const dy = y - sp[1];
      if (dx * dx + dy * dy < minDistSq) return true;
    }
    for (let i = 0; i < trafficLanes.length; i++) {
      const lane = trafficLanes[i];
      if (pointToSegmentDistSq(x, y, lane.x1, lane.y1, lane.x2, lane.y2) < minDistSq) {
        return true;
      }
    }
    return false;
  }

  function indexCollider(c) {
    const minCx = Math.floor((c.x - c.r) / COLLIDER_CELL_SIZE);
    const maxCx = Math.floor((c.x + c.r) / COLLIDER_CELL_SIZE);
    const minCy = Math.floor((c.y - c.r) / COLLIDER_CELL_SIZE);
    const maxCy = Math.floor((c.y + c.r) / COLLIDER_CELL_SIZE);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const key = cx * 4096 + cy;
        let bucket = colliderGrid.get(key);
        if (!bucket) {
          bucket = [];
          colliderGrid.set(key, bucket);
        }
        bucket.push(c);
      }
    }
  }

  function buildColliders() {
    colliders.length = 0;
    colliderGrid.clear();

    const addCollider = (x, y, spec, propRef) => {
      if (!spec || spec.r <= 0) return;
      if (isColliderBlockedByLaneOrSpawn(x, y, 26)) return;
      const c = {
        id: colliders.length,
        x,
        y,
        r: spec.r,
        kind: spec.kind,
        category: spec.category,
        rooted: !!spec.rooted,
        breakable: !!spec.breakable,
        breakSpeed: typeof spec.breakSpeed === 'number' ? spec.breakSpeed : (spec.breakable ? 40 : Infinity),
        breakMomentum: typeof spec.breakMomentum === 'number'
          ? spec.breakMomentum
          : (typeof spec.breakSpeed === 'number' ? spec.breakSpeed : (spec.breakable ? 42 : Infinity)),
        launchTier: spec.launchTier || null,
        broken: !!(propRef && propRef.broken),
        respawnTimer: 0,
        prop: propRef || null,
        _qStamp: 0
      };
      colliders.push(c);
      indexCollider(c);
    };

    for (let i = 0; i < props.length; i++) {
      const p = props[i];
      const spec = getPropColliderSpec(p);
      if (spec) addCollider(p.x, p.y, spec, p);
    }

    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i];
      if (b && b.poleSign && typeof b.poleSign.x === 'number' && typeof b.poleSign.y === 'number') {
        addCollider(b.poleSign.x, b.poleSign.y, { r: 5, breakable: false, category: 'pole', kind: 'poleSign' }, b.poleSign);
      }
    }
  }

  function isPropBroken(propOrCollider) {
    if (!propOrCollider) return false;
    return !!(propOrCollider.broken || (propOrCollider.prop && propOrCollider.prop.broken));
  }

  function breakCollider(c, respawnSeconds) {
    if (!c) return false;
    c.broken = true;
    c.respawnTimer = typeof respawnSeconds === 'number' ? respawnSeconds : 45;
    if (c.prop) c.prop.broken = true;
    return true;
  }

  function getFlyingPropColor(kind, prop) {
    if (prop && prop.color) return prop.color;
    switch (kind) {
      case 'palm': return '#2e7d32';
      case 'royal_palm': return '#15803d';
      case 'banyan': return '#166534';
      case 'cypress': return '#4d7c0f';
      case 'tree': return '#388e3c';
      case 'poinciana': return '#ef4444';
      case 'bougainvillea': return '#ec4899';
      case 'fern_cluster': return '#22c55e';
      case 'hedge': return '#15803d';
      case 'lamp':
      case 'pole': return '#94a3b8';
      case 'stopsign': return '#ef4444';
      case 'traffic_light': return '#facc15';
      case 'bench':
      case 'picnic': return '#92400e';
      case 'hydrant': return '#ef4444';
      case 'trashcan': return '#64748b';
      case 'umbrella': return '#ff4fa3';
      case 'cone': return '#f97316';
      case 'mailbox': return '#2563eb';
      case 'wood_fence': return '#a16207';
      case 'ext_crate': return '#b45309';
      case 'ext_barrel': return '#dc2626';
      case 'pallet': return '#92400e';
      case 'wheelbarrow': return '#16a34a';
      case 'playground': return '#facc15';
      default: return '#cbd5e1';
    }
  }

  const PROP_WEIGHT = {
    cone: 0.55, umbrella: 0.75, mailbox: 0.85, trashcan: 0.90,
    wheelbarrow: 0.95, pallet: 1.00, ext_crate: 1.05, ext_barrel: 1.15,
    hydrant: 1.10, stopsign: 1.15, wood_fence: 1.25, bench: 1.35, picnic: 1.50,
    lamp: 1.75, pole: 1.85, traffic_light: 1.95
  };

  function triggerPropShake(collider, momentum, dirX, dirY) {
    const p = collider && collider.prop ? collider.prop : null;
    if (!p) return false;
    const mom = typeof momentum === 'number' && momentum > 0 ? momentum : 0;
    if (mom <= 0) return false;
    const dLen = Math.hypot(dirX || 0, dirY || 0);
    const sx = dLen > 0.0001 ? dirX / dLen : 1;
    const sy = dLen > 0.0001 ? dirY / dLen : 0;
    p._shake = Math.min(1, mom / 220);
    p._shakePhase = 0;
    p._shakeDirX = sx;
    p._shakeDirY = sy;
    if (shakingProps.indexOf(p) === -1) shakingProps.push(p);
    return true;
  }

  function launchFlyingProp(collider, impactVx, impactVy, speed, mass) {
    if (!collider) return null;
    const kind = collider.kind || (collider.prop && (collider.prop.kind || collider.prop.type)) || 'prop';
    if (
      collider.rooted ||
      kind === 'palm' || kind === 'royal_palm' || kind === 'banyan' ||
      kind === 'cypress' || kind === 'tree' || kind === 'poinciana'
    ) return null;

    const propRef = collider.prop || null;
    const ivx = typeof impactVx === 'number' ? impactVx : 0;
    const ivy = typeof impactVy === 'number' ? impactVy : 0;
    const rawSpd = typeof speed === 'number' && speed > 0 ? speed : Math.hypot(ivx, ivy);
    const vehMass = typeof mass === 'number' && mass > 0 ? mass : 1.0;
    const momentum = rawSpd * vehMass;
    const dirLen = Math.hypot(ivx, ivy);
    const dirX = dirLen > 0.001 ? ivx / dirLen : 1;
    const dirY = dirLen > 0.001 ? ivy / dirLen : 0;
    const perpX = -dirY;
    const perpY = dirX;

    const propWeight = PROP_WEIGHT[kind] || 1.0;
    const weightFactor = 1 / Math.sqrt(propWeight);
    const mNorm = Math.max(0, Math.min(1.35, (momentum - 35) / 215));
    const baseHoriz = (22 + momentum * 0.98) * weightFactor;
    const horizSpd = Math.min(430, Math.max(38, baseHoriz * (0.88 + Math.random() * 0.24)));
    const baseVz = (48 + mNorm * 150) * weightFactor;
    const vz = Math.min(310, Math.max(42, baseVz + Math.random() * (18 + mNorm * 28) * weightFactor));
    const baseSpin = (2.6 + mNorm * 9.5) * weightFactor;
    const angularVel = (Math.random() < 0.5 ? -1 : 1) * (baseSpin * (0.75 + Math.random() * 0.5));
    const sideJitter = (Math.random() - 0.5) * horizSpd * (0.28 + Math.min(0.24, mNorm * 0.2));

    const maxLife = 4.2;
    const entry = {
      kind, prop: propRef, x: collider.x, y: collider.y, z: 6,
      vx: dirX * horizSpd + perpX * sideJitter,
      vy: dirY * horizSpd + perpY * sideJitter,
      vz, angle: (Math.random() - 0.5) * 0.4, angularVel,
      bounces: 0, life: maxLife, maxLife, grounded: false,
      color: getFlyingPropColor(kind, propRef), restitution: 0.36
    };
    flyingProps.push(entry);
    while (flyingProps.length > MAX_FLYING_PROPS) flyingProps.shift();
    return entry;
  }

  function launchCarPart(kind, x, y, color, vx, vy, vz) {
    const partKind = kind || 'car_bumper';
    const isTire = partKind === 'car_tire';
    const maxLife = isTire ? 5.0 : 4.2;
    const entry = {
      kind: partKind, prop: null,
      x: typeof x === 'number' ? x : 0,
      y: typeof y === 'number' ? y : 0,
      z: isTire ? 8 : 10,
      vx: typeof vx === 'number' ? vx : 0,
      vy: typeof vy === 'number' ? vy : 0,
      vz: typeof vz === 'number' ? vz : (isTire ? 210 : 130),
      angle: Math.random() * Math.PI * 2,
      angularVel: (Math.random() < 0.5 ? -1 : 1) * (isTire ? (10 + Math.random() * 8) : (6 + Math.random() * 7)),
      bounces: 0, life: maxLife, maxLife, grounded: false,
      color: color || (isTire ? '#1e293b' : '#94a3b8'),
      restitution: isTire ? 0.58 : 0.36
    };
    flyingProps.push(entry);
    while (flyingProps.length > MAX_FLYING_PROPS) flyingProps.shift();
    return entry;
  }

  function updateFlyingProps(dt) {
    if (!dt || dt <= 0 || (flyingProps.length === 0 && shakingProps.length === 0)) return;
    const step = Math.min(dt, 0.1);

    if (shakingProps.length > 0) {
      for (let i = shakingProps.length - 1; i >= 0; i--) {
        const sp = shakingProps[i];
        if (!sp || !sp._shake || sp._shake <= 0.005) {
          if (sp) { sp._shake = 0; sp._shakePhase = 0; }
          shakingProps.splice(i, 1);
          continue;
        }
        sp._shakePhase = (sp._shakePhase || 0) + step * 28;
        sp._shake *= Math.exp(-4.5 * step);
        if (sp._shake <= 0.005) {
          sp._shake = 0; sp._shakePhase = 0;
          shakingProps.splice(i, 1);
        }
      }
    }

    for (let i = flyingProps.length - 1; i >= 0; i--) {
      const fp = flyingProps[i];
      fp.life -= step;
      if (fp.life <= 0) {
        flyingProps.splice(i, 1);
        continue;
      }
      if (!fp.grounded) {
        fp.vz -= 460 * step;
        fp.x += fp.vx * step;
        fp.y += fp.vy * step;
        fp.z += fp.vz * step;
        fp.angle += fp.angularVel * step;
        if (fp.z <= 0) {
          const bounceRest = typeof fp.restitution === 'number'
            ? fp.restitution
            : (fp.kind === 'car_tire' ? 0.58 : 0.36);
          const horizDamp = fp.kind === 'car_tire' ? 0.78 : 0.62;
          fp.z = 0;
          fp.vz = Math.abs(fp.vz) * bounceRest;
          fp.vx *= horizDamp;
          fp.vy *= horizDamp;
          fp.angularVel *= 0.65;
          fp.bounces++;
          if (fp.vz < 28 && Math.hypot(fp.vx, fp.vy) < 22) {
            fp.vz = 0; fp.vx = 0; fp.vy = 0; fp.angularVel = 0;
            fp.grounded = true;
          }
        }
      }
    }
  }

  function getNearbyColliders(x, y, range, outArr) {
    const r = typeof range === 'number' && range > 0 ? range : 80;
    const minCx = Math.floor((x - r) / COLLIDER_CELL_SIZE);
    const maxCx = Math.floor((x + r) / COLLIDER_CELL_SIZE);
    const minCy = Math.floor((y - r) / COLLIDER_CELL_SIZE);
    const maxCy = Math.floor((y + r) / COLLIDER_CELL_SIZE);
    const out = Array.isArray(outArr) ? outArr : _nearbyCollidersScratch;
    out.length = 0;
    _colliderQueryStamp = (_colliderQueryStamp + 1) & 0x3fffffff;
    const stamp = _colliderQueryStamp;

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const bucket = colliderGrid.get(cx * 4096 + cy);
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const c = bucket[i];
          if (c._qStamp === stamp) continue;
          c._qStamp = stamp;
          if (c.broken || (c.prop && c.prop.broken)) continue;
          const maxD = r + c.r;
          const dx = x - c.x;
          const dy = y - c.y;
          if (dx * dx + dy * dy <= maxD * maxD) out.push(c);
        }
      }
    }
    return out;
  }

  function collidesProp(x, y, radius) {
    const rad = typeof radius === 'number' && radius > 0 ? radius : 0;
    const nearby = getNearbyColliders(x, y, rad + 20);
    for (let i = 0; i < nearby.length; i++) {
      const c = nearby[i];
      const minD = rad + c.r;
      const dx = x - c.x;
      const dy = y - c.y;
      if (dx * dx + dy * dy < minD * minD) return c;
    }
    return null;
  }

  // =========================================================================
  // SAFE PLACEMENT VALIDATORS (0 buildings on roads/interiors, 0 props in water)
  // =========================================================================

  function rectsOverlap(ax, ay, aw, ah, bx, by, bw, bh, pad) {
    const p = pad || 0;
    return ax - p < bx + bw && ax + aw + p > bx && ay - p < by + bh && ay + ah + p > by;
  }

  function isRectClearForBuilding(x, y, w, d, z, allowWater) {
    // Water landmarks (e.g. cruise ship in Port Vice berth) require strictly open water;
    // normal buildings require all 4 corners & center to be strictly dry land.
    if (allowWater) {
      if (
        !isWater(x, y) || !isWater(x + w, y) ||
        !isWater(x, y + d) || !isWater(x + w, y + d) ||
        !isWater(x + w * 0.5, y + d * 0.5)
      ) return false;
      if (pier && rectsOverlap(x, y, w, d, pier.x, pier.y, pier.w, pier.h, 8)) return false;
    } else {
      if (
        isWater(x, y) || isWater(x + w, y) ||
        isWater(x, y + d) || isWater(x + w, y + d) ||
        isWater(x + w * 0.5, y + d * 0.5)
      ) return false;
    }

    for (let i = 0; i < roads.length; i++) {
      const r = roads[i];
      if (rectsOverlap(x, y, w, d, r.x, r.y, r.w, r.h, 8)) return false;
    }
    for (let i = 0; i < bridges.length; i++) {
      const br = bridges[i];
      if (rectsOverlap(x, y, w, d, br.x, br.y, br.w, br.h, 8)) return false;
    }
    for (let i = 0; i < runways.length; i++) {
      const rw = runways[i];
      if (rectsOverlap(x, y, w, d, rw.x, rw.y, rw.w, rw.h, 16)) return false;
    }
    for (let i = 0; i < interiors.length; i++) {
      const inter = interiors[i];
      if (rectsOverlap(x, y, w, d, inter.x, inter.y, inter.w, inter.h, 12)) return false;
    }
    for (let i = 0; i < racetracks.length; i++) {
      const rt = racetracks[i];
      if (rectsOverlap(x, y, w, d, rt.x, rt.y, rt.w, rt.h, 10)) return false;
    }
    for (let i = 0; i < swampPools.length; i++) {
      const sp = swampPools[i];
      if (rectsOverlap(x, y, w, d, sp.x, sp.y, sp.w, sp.h, 8)) return false;
    }
    // Ensure zero overlap with winding rivers, curved scenic roads, or street pickups
    const samplePts = [
      [x, y], [x + w, y], [x, y + d], [x + w, y + d],
      [x + w * 0.5, y], [x + w * 0.5, y + d],
      [x, y + d * 0.5], [x + w, y + d * 0.5],
      [x + w * 0.5, y + d * 0.5]
    ];
    for (let i = 0; i < samplePts.length; i++) {
      const sx = samplePts[i][0];
      const sy = samplePts[i][1];
      if (isPointInRiver(sx, sy, 8)) return false;
      if (isPointOnCurvedRoad(sx, sy, 8)) return false;
    }
    for (let i = 0; i < PICKUP_DEFS.length; i++) {
      const pk = PICKUP_DEFS[i];
      if (pk.x >= x - 14 && pk.x <= x + w + 14 && pk.y >= y - 14 && pk.y <= y + d + 14) return false;
    }
    const bz = typeof z === 'number' && Number.isFinite(z) ? z : 0;
    let supportedOnTerrace = false;
    for (let i = 0; i < elevations.length; i++) {
      const el = elevations[i];
      if (bz > 0) {
        if (el.kind === 'ramp' && rectsOverlap(x, y, w, d, el.x, el.y, el.w, el.h, 8)) return false;
        if (el.kind === 'terrace' && el.z > bz && rectsOverlap(x, y, w, d, el.x, el.y, el.w, el.h, 8)) return false;
        if (
          el.kind === 'terrace' && el.z === bz &&
          x >= el.x + 4 && x + w <= el.x + el.w - 4 &&
          y >= el.y + 4 && y + d <= el.y + el.h - 4
        ) {
          supportedOnTerrace = true;
        }
      } else {
        if (rectsOverlap(x, y, w, d, el.x, el.y, el.w, el.h, 8)) return false;
      }
    }
    if (bz > 0 && !supportedOnTerrace) return false;
    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i];
      if (rectsOverlap(x, y, w, d, b.x, b.y, b.w, b.d, 8)) return false;
    }
    return true;
  }

  function addBuilding(b) {
    if (!isRectClearForBuilding(b.x, b.y, b.w, b.d, b.z, b.allowWater)) return false;
    buildings.push(b);
    if (b.allowWater) waterLandmarks.push(b);
    return true;
  }

  function indexRectInBuildingGrid(rect) {
    if (!rect) return;
    const w = typeof rect.w === 'number' ? rect.w : 0;
    const d = typeof rect.d === 'number' ? rect.d : (typeof rect.h === 'number' ? rect.h : 0);
    const minCx = Math.floor(rect.x / BUILDING_CELL_SIZE);
    const maxCx = Math.floor((rect.x + w) / BUILDING_CELL_SIZE);
    const minCy = Math.floor(rect.y / BUILDING_CELL_SIZE);
    const maxCy = Math.floor((rect.y + d) / BUILDING_CELL_SIZE);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const key = cx * 4096 + cy;
        let bucket = buildingGrid.get(key);
        if (!bucket) {
          bucket = [];
          buildingGrid.set(key, bucket);
        }
        bucket.push(rect);
      }
    }
  }

  function buildBuildingGrid() {
    buildingGrid.clear();
    serviceBuildings.length = 0;
    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i];
      if (!b) continue;
      b._bQStamp = 0;
      indexRectInBuildingGrid(b);
      const kind = b.kind || '';
      const labelUpper = String(b.label || '').toUpperCase();
      if (b.service || SERVICE_BUILDING_KINDS.has(kind) || labelUpper.includes('AMMU')) {
        serviceBuildings.push(b);
      }
    }
    for (let i = 0; i < interiorWallRects.length; i++) {
      const w = interiorWallRects[i];
      if (!w) continue;
      w._bQStamp = 0;
      indexRectInBuildingGrid(w);
    }
    for (let i = 0; i < lowWalls.length; i++) {
      const lw = lowWalls[i];
      if (!lw) continue;
      lw._isLowWall = true;
      lw._bQStamp = 0;
      indexRectInBuildingGrid(lw);
    }
  }

  function isPointClearForProp(x, y, pad) {
    const p = pad || 12;
    if (x < 40 || x > WIDTH - 40 || y < 40 || y > HEIGHT - 40) return false;
    if (isWater(x, y)) return false;
    if (isPointInRiver(x, y, 8)) return false;
    if (isPointOnCurvedRoad(x, y, p)) return false;
    for (let i = 0; i < roads.length; i++) {
      const r = roads[i];
      if (x >= r.x - p && x <= r.x + r.w + p && y >= r.y - p && y <= r.y + r.h + p) return false;
    }
    for (let i = 0; i < bridges.length; i++) {
      const br = bridges[i];
      if (x >= br.x - p && x <= br.x + br.w + p && y >= br.y - p && y <= br.y + br.h + p) return false;
    }
    for (let i = 0; i < runways.length; i++) {
      const rw = runways[i];
      if (x >= rw.x - 24 && x <= rw.x + rw.w + 24 && y >= rw.y - 24 && y <= rw.y + rw.h + 24) return false;
    }
    for (let i = 0; i < racetracks.length; i++) {
      const rt = racetracks[i];
      if (x >= rt.x - 10 && x <= rt.x + rt.w + 10 && y >= rt.y - 10 && y <= rt.y + rt.h + 10) return false;
    }
    for (let i = 0; i < interiors.length; i++) {
      const inter = interiors[i];
      if (x >= inter.x - 14 && x <= inter.x + inter.w + 14 && y >= inter.y - 14 && y <= inter.y + inter.h + 14) return false;
    }
    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i];
      if (x >= b.x - 12 && x <= b.x + b.w + 12 && y >= b.y - 12 && y <= b.y + b.d + 12) return false;
    }
    for (let i = 0; i < elevations.length; i++) {
      const el = elevations[i];
      if (el.kind === 'ramp' && x >= el.x - 10 && x <= el.x + el.w + 10 && y >= el.y - 10 && y <= el.y + el.h + 10) return false;
    }
    for (let i = 0; i < swampPools.length; i++) {
      const sp = swampPools[i];
      if (x >= sp.x - 6 && x <= sp.x + sp.w + 6 && y >= sp.y - 6 && y <= sp.y + sp.h + 6) return false;
    }
    for (let i = 0; i < KEY_SPAWN_POINTS.length; i++) {
      const sp = KEY_SPAWN_POINTS[i];
      if (Math.hypot(x - sp[0], y - sp[1]) < 36) return false;
    }
    for (let i = 0; i < PICKUP_DEFS.length; i++) {
      const pk = PICKUP_DEFS[i];
      if (Math.hypot(x - pk.x, y - pk.y) < 30) return false;
    }
    return true;
  }

  function safeAddProp(propObj, pad) {
    if (!isPointClearForProp(propObj.x, propObj.y, pad)) return false;
    props.push(propObj);
    return true;
  }

  function addPoleChain(points) {
    let prev = null;
    let placedCount = 0;
    for (let i = 0; i < points.length; i++) {
      const x = points[i][0];
      const y = points[i][1];
      if (!isPointClearForProp(x, y, 4)) continue;
      placedCount++;
      const hasTransformer = (placedCount % 4 === 0);
      props.push({ kind: 'pole', x, y, h: 52, hasTransformer });
      if (prev) powerLines.push([[prev[0], prev[1]], [x, y]]);
      prev = [x, y];
    }
  }

  // Deterministic PRNG for rich, repeatable vegetation & city details
  function makeRng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  // =========================================================================
  // BUILD WORLD: LANDMARKS, BUILDINGS, VEGETATION, LIGHTS & BOATS
  // =========================================================================
  function buildWorld() {
    buildings.length = 0;
    waterLandmarks.length = 0;
    urbanFeatures.length = 0;
    highwayGantries.length = 0;
    billboards.length = 0;
    wildlife.length = 0;
    stuntRamps.length = 0;
    tollPlazas.length = 0;
    parkedAircraft.length = 0;
    foliage.length = 0;
    parkingLots.length = 0;
    powerLines.length = 0;
    boats.length = 0;
    lowWalls.length = 0;
    props.length = 0;
    lights.length = 0;
    flyingProps.length = 0;
    shakingProps.length = 0;

    // -----------------------------------------------------------------------
    // 1. DOWNTOWN VICE CITY & VICE BEACH
    // -----------------------------------------------------------------------

    // LPD Headquarters (4660, 4740)
    addBuilding({
      x: 4660, y: 4740, w: 150, d: 100, h: 92,
      kind: 'police_hq', label: 'LPD HQ', hasTower: true,
      roof: '#1e293b', left: '#334155', right: '#475569',
      trim: '#38bdf8', accent: '#ef4444', neon: '#38bdf8', glass: true
    });
    parkingLots.push({ x: 4660, y: 4852, w: 150, h: 64, stallDir: 'v', stalls: 5 });

    // Vice City Clinic (4260, 4740)
    addBuilding({
      x: 4260, y: 4740, w: 146, d: 96, h: 74,
      kind: 'clinic', label: 'CLINIC',
      roof: '#e2e8f0', left: '#f1f5f9', right: '#ffffff',
      trim: '#ef4444', accent: '#38bdf8', neon: '#ef4444', glass: true
    });
    parkingLots.push({ x: 4260, y: 4848, w: 146, h: 64, stallDir: 'v', stalls: 5 });

    // Sinfrontera National Bank (Downtown core, kind: 'bank' for missions.js)
    addBuilding({
      x: 4660, y: 3745, w: 185, d: 110, h: 215,
      kind: 'bank', label: 'Sinfrontera National Bank', name: 'Sinfrontera National Bank',
      tiers: 2, hasSpire: false, hasHelipad: true, archStyle: 'supertall',
      roof: '#1e293b', left: '#cbd5e1', right: '#e2e8f0',
      trim: '#f59e0b', accent: '#38bdf8', neon: '#fbbf24', glass: true
    });

    // New Wave Customs / Pay 'n' Spray (label: 'NEW WAVE', kind: 'spray' for missions.js)
    addBuilding({
      x: 4416, y: 4445, w: 92, d: 95, h: 44,
      kind: 'spray', label: 'NEW WAVE',
      roof: '#334155', left: '#e2e8f0', right: '#f8fafc',
      trim: '#ff4fa3', accent: '#2ee6d6', neon: '#ff4fa3', glass: false
    });

    // Vice City Gas Station
    addBuilding({
      x: 4416, y: 4745, w: 90, d: 78, h: 36,
      kind: 'gas_station', label: 'VICE GAS',
      roof: '#dc2626', left: '#f8fafc', right: '#e2e8f0',
      trim: '#facc15', accent: '#ef4444', neon: '#facc15', glass: false
    });

    // Downtown Vice City Skyscrapers & Iconic Supertalls (h: 145-310)
    const viceTowers = [
      { x: 4660, y: 3130, w: 155, d: 112, h: 310, label: 'MEGAMUNDO TOWERS', tiers: 3, hasSpire: true, hasHelipad: true, archStyle: 'supertall', roof: '#090f1d', left: '#1e293b', right: '#334155', trim: '#2ee6d6', neon: '#2ee6d6' },
      { x: 4660, y: 3870, w: 185, d: 84, h: 265, label: 'VICE TOWER', tiers: 3, hasSpire: true, hasHelipad: true, archStyle: 'supertall', roof: '#0f172a', left: '#334155', right: '#475569', trim: '#2ee6d6', neon: '#2ee6d6' },
      { x: 4660, y: 3440, w: 155, d: 120, h: 240, label: 'LEONIDA FINANCIAL CENTER', tiers: 2, hasSpire: true, hasHelipad: true, archStyle: 'supertall', roof: '#0f172a', left: '#334155', right: '#64748b', trim: '#f43f5e', neon: '#f43f5e' },
      { x: 4240, y: 3440, w: 130, d: 110, h: 198, label: 'LEONIDA PLAZA', tiers: 2, hasSpire: true, hasHelipad: false, archStyle: 'supertall', roof: '#1e293b', left: '#475569', right: '#64748b', trim: '#ff4fa3', neon: '#ff4fa3' },
      { x: 4388, y: 3440, w: 112, d: 110, h: 168, label: 'SUNSET CORP', tiers: 2, hasSpire: false, hasHelipad: true, archStyle: 'supertall', roof: '#1e3a5f', left: '#3b82f6', right: '#60a5fa', trim: '#facc15', neon: '#38bdf8' },
      { x: 4250, y: 5145, w: 140, d: 100, h: 96, label: 'SOUTHSIDE LOFTS', tiers: 2, archStyle: 'mural_warehouse', roof: '#334155', left: '#cbd5e1', right: '#e2e8f0', trim: '#38bdf8', neon: '#38bdf8' },
      { x: 4665, y: 5145, w: 150, d: 100, h: 88, label: 'HARBOR EXCHANGE', tiers: 2, archStyle: 'supertall', roof: '#1e293b', left: '#94a3b8', right: '#cbd5e1', trim: '#fb923c', neon: '#fb923c' }
    ];
    for (let i = 0; i < viceTowers.length; i++) {
      const t = viceTowers[i];
      addBuilding({
        x: t.x, y: t.y, w: t.w, d: t.d, h: t.h,
        kind: 'skyscraper', label: t.label,
        tiers: t.tiers || 1, hasSpire: !!t.hasSpire, hasHelipad: !!t.hasHelipad,
        archStyle: t.archStyle || 'supertall',
        roof: t.roof, left: t.left, right: t.right,
        trim: t.trim, accent: t.trim, neon: t.neon, glass: true
      });
    }

    // Vice Beach Art Deco Hotels along Ocean Drive (diversified h: 58-138, archStyle: 'art_deco')
    const decoHotels = [
      { x: 5405, y: 3360, w: 136, d: 106, h: 74, label: 'OCEAN VIEW', tiers: 1, hasPool: false, left: '#fce7f3', right: '#fdf2f8', trim: '#ff4fa3', neon: '#ff4fa3' },
      { x: 5405, y: 3500, w: 145, d: 110, h: 112, label: 'CLEVELANDER', tiers: 2, hasPool: true, left: '#e0f2fe', right: '#f0f9ff', trim: '#2ee6d6', neon: '#2ee6d6' },
      { x: 5405, y: 3760, w: 142, d: 116, h: 64, label: 'THE COLONY', tiers: 1, hasPool: false, left: '#fef3c7', right: '#fffbeb', trim: '#fb923c', neon: '#facc15' },
      { x: 5405, y: 3910, w: 145, d: 122, h: 96, label: 'STARLIGHT', tiers: 2, hasPool: false, left: '#ede9fe', right: '#f5f3ff', trim: '#a855f7', neon: '#c084fc' },
      { x: 5405, y: 4460, w: 148, d: 120, h: 126, label: 'MALIBU CLUB', tiers: 2, hasPool: true, left: '#ffe4e6', right: '#fff1f2', trim: '#f43f5e', neon: '#ff4fa3' },
      { x: 5405, y: 4620, w: 138, d: 118, h: 82, label: 'PALM ROYALE', tiers: 1, hasPool: true, left: '#dcfce7', right: '#f0fdf4', trim: '#10b981', neon: '#2ee6d6' },
      { x: 5405, y: 4800, w: 150, d: 130, h: 138, label: 'VICE GRAND', tiers: 2, hasPool: true, left: '#e0f2fe', right: '#f8fafc', trim: '#38bdf8', neon: '#38bdf8' },
      { x: 5405, y: 5165, w: 134, d: 112, h: 58, label: 'SOUTH POINT', tiers: 1, hasPool: false, left: '#fef3c7', right: '#fef9c3', trim: '#f59e0b', neon: '#fbbf24' }
    ];
    for (let i = 0; i < decoHotels.length; i++) {
      const h = decoHotels[i];
      addBuilding({
        x: h.x, y: h.y, w: h.w, d: h.d, h: h.h,
        kind: 'hotel', label: h.label,
        tiers: h.tiers || 1, hasPool: !!h.hasPool, archStyle: 'art_deco',
        roof: '#334155', left: h.left, right: h.right,
        trim: h.trim, accent: h.trim, neon: h.neon, glass: true
      });
    }

    // 4 Iconic Ocean Beach Lifeguard Towers along the Atlantic sandy strip
    const lifeguardTowers = [
      { x: 5810, y: 3420, label: 'LIFEGUARD 1', left: '#fce7f3', right: '#fdf2f8', trim: '#ff4fa3', neon: '#ff4fa3' },
      { x: 5865, y: 4000, label: 'LIFEGUARD 2', left: '#e0f2fe', right: '#f0f9ff', trim: '#2ee6d6', neon: '#2ee6d6' },
      { x: 5865, y: 4540, label: 'LIFEGUARD 3', left: '#fef3c7', right: '#fffbeb', trim: '#f59e0b', neon: '#facc15' },
      { x: 5860, y: 5020, label: 'LIFEGUARD 4', left: '#dcfce7', right: '#f0fdf4', trim: '#10b981', neon: '#2ee6d6' }
    ];
    for (let i = 0; i < lifeguardTowers.length; i++) {
      const lg = lifeguardTowers[i];
      addBuilding({
        x: lg.x, y: lg.y, w: 22, d: 22, h: 24,
        kind: 'lifeguard', label: lg.label,
        landmarkType: 'lifeguard', archStyle: 'art_deco',
        roof: '#ef4444', left: lg.left, right: lg.right,
        trim: lg.trim, accent: lg.trim, neon: lg.neon, glass: false
      });
    }

    // Starfish Island Luxury Villa (wide waterfront mansion with pool)
    addBuilding({
      x: 5096, y: 4195, w: 142, d: 76, h: 56,
      kind: 'mansion', label: 'DIAZ VILLA',
      archStyle: 'villa', hasPool: true,
      roof: '#b4533c', left: '#fef3c7', right: '#fffbeb',
      trim: '#f59e0b', accent: '#2ee6d6', neon: '#fbbf24', glass: true
    });

    // Port Vice City Cargo Island Warehouses (x: 4980..5260, y: 4920..5260)
    addBuilding({
      x: 5020, y: 4950, w: 180, d: 76, h: 52,
      kind: 'warehouse', label: 'PORT VICE CARGO',
      archStyle: 'mural_warehouse',
      roof: '#475569', left: '#64748b', right: '#94a3b8',
      trim: '#f97316', accent: '#facc15', neon: '#f97316', glass: false
    });
    addBuilding({
      x: 5020, y: 5145, w: 170, d: 78, h: 48,
      kind: 'warehouse', label: 'CONTAINER DEPOT',
      archStyle: 'mural_warehouse',
      roof: '#334155', left: '#475569', right: '#64748b',
      trim: '#38bdf8', accent: '#facc15', neon: '#38bdf8', glass: false
    });

    // VCIA International Airport Terminal & Hangars
    addBuilding({
      x: 3948, y: 4820, w: 80, d: 110, h: 58,
      kind: 'terminal', label: 'VCIA TERMINAL',
      roof: '#1e293b', left: '#cbd5e1', right: '#e2e8f0',
      trim: '#38bdf8', accent: '#facc15', neon: '#38bdf8', glass: true
    });
    addBuilding({
      x: 3580, y: 4760, w: 78, d: 110, h: 44,
      kind: 'hangar', label: 'HANGAR 1',
      roof: '#475569', left: '#94a3b8', right: '#cbd5e1',
      trim: '#f59e0b', accent: '#38bdf8', neon: null, glass: false
    });
    addBuilding({
      x: 3580, y: 4940, w: 78, d: 110, h: 44,
      kind: 'hangar', label: 'HANGAR 2',
      roof: '#475569', left: '#94a3b8', right: '#cbd5e1',
      trim: '#f59e0b', accent: '#38bdf8', neon: null, glass: false
    });
    addBuilding({
      x: 3948, y: 5168, w: 86, d: 82, h: 50,
      kind: 'hangar', label: 'VCIA CARGO HANGAR', name: 'VCIA Cargo Hangar',
      roof: '#1e293b', left: '#64748b', right: '#94a3b8',
      trim: '#f97316', accent: '#facc15', neon: '#f97316', glass: false
    });

    // -----------------------------------------------------------------------
    // 2. PORT GELLHORN & DRAPER ISLAND
    // -----------------------------------------------------------------------
    const gellhornBuildings = [
      { x: 1620, y: 2340, w: 140, d: 90, h: 46, kind: 'warehouse', label: 'GELLHORN DOCKS', roof: '#475569', left: '#94a3b8', right: '#cbd5e1', trim: '#f97316', neon: '#f97316' },
      { x: 1620, y: 2680, w: 135, d: 86, h: 44, kind: 'warehouse', label: 'GULF FREIGHT', roof: '#334155', left: '#64748b', right: '#94a3b8', trim: '#38bdf8', neon: '#38bdf8' },
      // Starlet Motel at (1990, 2355) is Walkable Interior #9 (int_starlet_motel)
      { x: 2180, y: 2350, w: 130, d: 84, h: 42, kind: 'shop', label: 'PAWN & GUN', roof: '#7c2d12', left: '#e6dfd1', right: '#f2ece0', trim: '#ef4444', neon: '#ef4444' },
      { x: 1990, y: 2700, w: 150, d: 92, h: 52, kind: 'warehouse', label: 'PORT GELLHORN DEPOT', roof: '#334155', left: '#94a3b8', right: '#cbd5e1', trim: '#facc15', neon: '#facc15' },
      { x: 2200, y: 2700, w: 140, d: 88, h: 44, kind: 'spray', label: 'WATKINS AUTO PARTS', name: 'Watkins Auto Parts', roof: '#334155', left: '#cbd5e1', right: '#e2e8f0', trim: '#f97316', neon: '#facc15' },
      // Gellhorn Raceway Grandstands & Pit Garages (around x: 2050..2670, y: 3150..3490)
      { x: 2180, y: 3040, w: 280, d: 74, h: 52, kind: 'grandstand', label: 'GELLHORN RACEWAY', roof: '#1e293b', left: '#ef4444', right: '#f8fafc', trim: '#facc15', neon: '#ef4444' },
      { x: 2180, y: 3520, w: 240, d: 64, h: 36, kind: 'warehouse', label: 'PIT GARAGES', roof: '#334155', left: '#cbd5e1', right: '#e2e8f0', trim: '#38bdf8', neon: '#38bdf8' }
    ];
    for (let i = 0; i < gellhornBuildings.length; i++) {
      const gb = gellhornBuildings[i];
      addBuilding({
        x: gb.x, y: gb.y, w: gb.w, d: gb.d, h: gb.h,
        kind: gb.kind, label: gb.label,
        roof: gb.roof, left: gb.left, right: gb.right,
        trim: gb.trim, accent: gb.trim, neon: gb.neon, glass: gb.kind === 'motel'
      });
    }

    // Draper Island Coastal Resort & Lighthouse
    addBuilding({
      x: 942, y: 2445, w: 128, d: 80, h: 58,
      kind: 'mansion', label: 'DRAPER MANOR',
      archStyle: 'villa', hasPool: true,
      roof: '#b4533c', left: '#fef3c7', right: '#fffbeb',
      trim: '#2a9d8f', accent: '#f59e0b', neon: '#2ee6d6', glass: true
    });
    addBuilding({
      x: 975, y: 2610, w: 66, d: 66, h: 116,
      kind: 'police_hq', label: 'DRAPER LIGHT', hasTower: true,
      roof: '#dc2626', left: '#f8fafc', right: '#e2e8f0',
      trim: '#ef4444', accent: '#facc15', neon: '#facc15', glass: false
    });

    // -----------------------------------------------------------------------
    // 3. AMBROSIA & LAKE LEONIDA
    // -----------------------------------------------------------------------
    const ambrosiaBuildings = [
      { x: 3160, y: 2320, w: 170, d: 110, h: 86, kind: 'warehouse', label: 'ALLIED SUGAR', roof: '#475569', left: '#cbd5e1', right: '#e2e8f0', trim: '#f59e0b', neon: '#f59e0b' },
      { x: 3340, y: 2320, w: 96, d: 96, h: 112, kind: 'warehouse', label: 'SUGAR SILO', roof: '#64748b', left: '#e2e8f0', right: '#f1f5f9', trim: '#ef4444', neon: null },
      { x: 3160, y: 2010, w: 120, d: 76, h: 42, kind: 'hangar', label: 'AMBROSIA AIR', roof: '#334155', left: '#94a3b8', right: '#cbd5e1', trim: '#38bdf8', neon: null },
      { x: 3560, y: 2680, w: 150, d: 96, h: 48, kind: 'warehouse', label: 'AMBROSIA DEPOT', roof: '#475569', left: '#94a3b8', right: '#cbd5e1', trim: '#f97316', neon: '#f97316' },
      { x: 2820, y: 2680, w: 110, d: 78, h: 38, kind: 'house', label: 'RANCH HOUSE', roof: '#92400e', left: '#e6dfd1', right: '#f2ece0', trim: '#16a34a', neon: null },
      { x: 2820, y: 2380, w: 105, d: 74, h: 36, kind: 'house', label: 'FEED STORE', roof: '#7c2d12', left: '#d9ccb4', right: '#e8dcc4', trim: '#f59e0b', neon: null }
    ];
    for (let i = 0; i < ambrosiaBuildings.length; i++) {
      const ab = ambrosiaBuildings[i];
      addBuilding({
        x: ab.x, y: ab.y, w: ab.w, d: ab.d, h: ab.h,
        kind: ab.kind, label: ab.label,
        roof: ab.roof, left: ab.left, right: ab.right,
        trim: ab.trim, accent: ab.trim, neon: ab.neon, glass: false
      });
    }

    // -----------------------------------------------------------------------
    // 4. LEONIDA PENITENTIARY (x: 2450, y: 4520 — fenced compound + watchtowers)
    // -----------------------------------------------------------------------
    addBuilding({
      x: 2420, y: 4520, w: 230, d: 110, h: 64,
      kind: 'police_hq', label: 'LEONIDA PENITENTIARY',
      roof: '#334155', left: '#94a3b8', right: '#cbd5e1',
      trim: '#475569', accent: '#ef4444', neon: '#ef4444', glass: false
    });
    // 4 Prison Corner Watchtowers
    const watchtowers = [
      { x: 2340, y: 4450 }, { x: 2690, y: 4450 },
      { x: 2340, y: 4695 }, { x: 2690, y: 4695 }
    ];
    for (let i = 0; i < watchtowers.length; i++) {
      addBuilding({
        x: watchtowers[i].x, y: watchtowers[i].y, w: 42, d: 42, h: 98,
        kind: 'police_hq', label: 'TOWER', hasTower: true,
        roof: '#1e293b', left: '#64748b', right: '#94a3b8',
        trim: '#facc15', accent: '#ef4444', neon: null, glass: true
      });
    }
    // Prison Yard Release Gate Guardhouse & Parole Checkpoint (south gate lane x: 2488..2585 kept clear)
    addBuilding({
      x: 2585, y: 4655, w: 68, d: 52, h: 36,
      kind: 'police_hq', label: 'RELEASE GATE', name: 'Leonida Penitentiary Release Gate',
      roof: '#1e293b', left: '#64748b', right: '#94a3b8',
      trim: '#facc15', accent: '#ef4444', neon: '#facc15', glass: true
    });
    addBuilding({
      x: 2420, y: 4655, w: 68, d: 52, h: 34,
      kind: 'police_hq', label: 'PAROLE CHECKPOINT', name: 'Leonida Penitentiary Yard',
      roof: '#334155', left: '#94a3b8', right: '#cbd5e1',
      trim: '#ef4444', accent: '#38bdf8', neon: null, glass: true
    });
    // Perimeter Prison Fence Walls (60px gate openings on south & east sides)
    lowWalls.push(
      { x: 2340, y: 4445, w: 392, d: 10, color: '#64748b' },
      { x: 2340, y: 4745, w: 166, d: 10, color: '#64748b' },
      { x: 2566, y: 4745, w: 166, d: 10, color: '#64748b' },
      { x: 2335, y: 4445, w: 10, d: 310, color: '#64748b' },
      { x: 2732, y: 4445, w: 10, d: 125, color: '#64748b' },
      { x: 2732, y: 4630, w: 10, d: 125, color: '#64748b' }
    );

    // -----------------------------------------------------------------------
    // 5. MOUNT KALAGA NATIONAL PARK (Ranger Lookout Cabin & Lodge)
    // -----------------------------------------------------------------------
    addBuilding({
      x: 3550, y: 1050, w: 96, d: 72, h: 46,
      kind: 'house', label: 'KALAGA LOOKOUT', hasTower: true, archStyle: 'cabin',
      roof: '#7c2d12', left: '#92400e', right: '#b45309',
      trim: '#facc15', accent: '#16a34a', neon: '#facc15', glass: true
    });
    addBuilding({
      x: 2740, y: 1070, w: 132, d: 86, h: 42,
      kind: 'house', label: 'KALAGA LODGE', archStyle: 'cabin',
      roof: '#78350f', left: '#a16207', right: '#ca8a04',
      trim: '#15803d', accent: '#f59e0b', neon: null, glass: false
    });
    // Summit Peak Lookout Cabin on Mount Kalaga Summit Terrace (z = 48, clear of east ramp landing at x=3970)
    addBuilding({
      x: 3806, y: 956, w: 68, d: 52, h: 32, z: 48,
      kind: 'house', label: 'KALAGA LOOKOUT', hasTower: true, archStyle: 'cabin',
      roof: '#7c2d12', left: '#92400e', right: '#b45309',
      trim: '#facc15', accent: '#16a34a', neon: '#facc15', glass: true
    });

    // -----------------------------------------------------------------------
    // 6. GRASSRIVERS & HAMLET
    // -----------------------------------------------------------------------
    addBuilding({
      x: 4160, y: 5980, w: 126, d: 74, h: 32,
      kind: 'diner', label: 'HAMLET BAIT & GRILL', archStyle: 'cabin',
      roof: '#7c2d12', left: '#d9ccb4', right: '#e8dcc4',
      trim: '#2a9d8f', accent: '#f59e0b', neon: '#2ee6d6', glass: false
    });
    addBuilding({
      x: 3680, y: 5580, w: 112, d: 72, h: 28,
      kind: 'house', label: 'AIRBOAT TOURS', archStyle: 'cabin',
      roof: '#4d7c0f', left: '#a16207', right: '#b45309',
      trim: '#facc15', accent: '#22c55e', neon: '#facc15', glass: false
    });

    // -----------------------------------------------------------------------
    // 7. GATOR KEY & KEY LENTO (Dot's Diner, Rusty's, Salty's, Trailer Park, Marinas)
    // -----------------------------------------------------------------------
    // Dot's Diner on Gator Key (2720, 7040 — north of gator_key_rd or south at y: 7076;
    // gator_key_rd is y: 6990..7056, so place Dot's Diner just south at y: 7072 -> wait:
    // Fast-travel point #10 is (2720, 7120)! Let's place Dot's Diner at x: 2660, y: 6910 or wait:
    // Gator Key is y: 6940..7280. Let's place Dot's Diner at x: 2645, y: 7150 (south of fast-travel 2720, 7120)
    // OR x: 2810, y: 7080 right beside (2720, 7120)!)
    addBuilding({
      x: 2790, y: 7080, w: 146, d: 68, h: 40,
      kind: 'diner', label: 'EAT',
      poleSign: { x: 2768, y: 7130, topText: "DOT'S", bottomText: 'DINER' },
      roof: '#cbd5e1', left: '#e6dfd1', right: '#f2ece0',
      trim: '#c84b31', accent: '#2a9d8f', neon: '#ff5c5c', glass: false
    });
    // Gator Keys Trailer Park homes
    const trailers = [
      { x: 2560, y: 7080, w: 72, d: 34, left: '#e2e8f0', right: '#f8fafc', trim: '#2ee6d6' },
      { x: 2560, y: 7138, w: 72, d: 34, left: '#fde68a', right: '#fef3c7', trim: '#f97316' },
      { x: 2656, y: 7168, w: 72, d: 34, left: '#fbcfe8', right: '#fce7f3', trim: '#ec4899' },
      { x: 2755, y: 7176, w: 72, d: 34, left: '#bbf7d0', right: '#dcfce7', trim: '#16a34a' }
    ];
    for (let i = 0; i < trailers.length; i++) {
      const tr = trailers[i];
      addBuilding({
        x: tr.x, y: tr.y, w: tr.w, d: tr.d, h: 24,
        kind: 'trailer', label: '',
        roof: '#cbd5e1', left: tr.left, right: tr.right,
        trim: tr.trim, accent: tr.trim, neon: null, glass: false
      });
    }

    // Key Lento: Rusty's, Salty's, Marina & Airstrip Hangar
    addBuilding({
      x: 1680, y: 7150, w: 126, d: 66, h: 40,
      kind: 'restaurant', label: "RUSTY'S", umbrellas: true,
      roof: '#b4533c', left: '#d9ccb4', right: '#e8dcc4',
      trim: '#2a9d8f', accent: '#e76f51', neon: '#2ee6d6', glass: false
    });
    addBuilding({
      x: 2020, y: 7145, w: 108, d: 62, h: 38,
      kind: 'tavern', label: "SALTY'S",
      roof: '#a66a46', left: '#cbb99e', right: '#dfd0b8',
      trim: '#3b6ea5', accent: '#f59e0b', neon: '#60a5fa', glass: false
    });
    addBuilding({
      x: 1740, y: 6805, w: 120, d: 78, h: 42,
      kind: 'hangar', label: 'KEY LENTO AIR',
      roof: '#475569', left: '#94a3b8', right: '#cbd5e1',
      trim: '#f59e0b', accent: '#38bdf8', neon: null, glass: false
    });
    // Brian's Boat Works & Marina (Key Lento waterfront boathouse + moored speedboat)
    addBuilding({
      x: 2020, y: 7220, w: 102, d: 52, h: 36,
      kind: 'boathouse', label: "BRIAN'S BOAT WORKS", name: "Brian's Boat Works & Marina",
      roof: '#0284c7', left: '#e0f2fe', right: '#f0f9ff',
      trim: '#0ea5e9', accent: '#facc15', neon: '#2ee6d6', glass: false
    });
    boats.push({ x: 2225, y: 7270, w: 46, d: 18, angle: -0.25, color: '#0ea5e9', accent: '#f8fafc', label: "BRIAN'S MARINA" });
    // Chuck's Tackle & Shot (Key Lento gun & bait shop)
    addBuilding({
      x: 1685, y: 7228, w: 112, d: 52, h: 36,
      kind: 'shop', label: "CHUCK'S TACKLE & SHOT", name: "Chuck's Tackle & Shot",
      roof: '#7c2d12', left: '#e6dfd1', right: '#f2ece0',
      trim: '#ef4444', accent: '#f59e0b', neon: '#facc15', glass: false
    });

    // Catalan Key & Bahia Honda Key Marinas
    addBuilding({
      x: 3560, y: 6840, w: 120, d: 72, h: 42,
      kind: 'restaurant', label: 'CATALAN MARINA',
      roof: '#0284c7', left: '#e0f2fe', right: '#f0f9ff',
      trim: '#38bdf8', accent: '#facc15', neon: '#2ee6d6', glass: false
    });
    addBuilding({
      x: 4280, y: 6520, w: 126, d: 72, h: 42,
      kind: 'motel', label: 'BAHIA RESORT',
      roof: '#b4533c', left: '#fef3c7', right: '#fffbeb',
      trim: '#ff4fa3', accent: '#2ee6d6', neon: '#ff4fa3', glass: true
    });

    // -----------------------------------------------------------------------
    // 7B. COMPLETE V16 SETTLEMENTS & LANDMARKS EXPANSION (~80+ NEW BUILDINGS)
    // -----------------------------------------------------------------------
    const v16Buildings = [
      // --- YORKTOWN (NW of Port Gellhorn, x: 1680..2180, y: 1560..1860) ---
      { x: 1710, y: 1580, w: 118, d: 76, h: 44, kind: 'warehouse', label: 'YORKTOWN DEPOT', roof: '#475569', left: '#94a3b8', right: '#cbd5e1', trim: '#f59e0b', neon: '#f59e0b' },
      { x: 1965, y: 1580, w: 132, d: 76, h: 46, kind: 'motel', label: 'GULF MOTEL', roof: '#b4533c', left: '#fde68a', right: '#fef3c7', trim: '#2ee6d6', neon: '#2ee6d6', glass: true },
      { x: 1715, y: 1760, w: 110, d: 68, h: 36, kind: 'diner', label: 'YORKTOWN DINER', roof: '#991b1b', left: '#fef3c7', right: '#fffbeb', trim: '#ef4444', neon: '#facc15' },
      { x: 1965, y: 1760, w: 86, d: 64, h: 34, kind: 'house', label: 'YORKTOWN HOUSE', roof: '#7c2d12', left: '#e6dfd1', right: '#f2ece0', trim: '#16a34a', neon: null },
      { x: 2070, y: 1760, w: 86, d: 64, h: 34, kind: 'house', label: '', roof: '#475569', left: '#e2e8f0', right: '#f8fafc', trim: '#38bdf8', neon: null },
      { x: 2115, y: 1580, w: 84, d: 68, h: 34, kind: 'house', label: '', roof: '#92400e', left: '#fde68a', right: '#fef3c7', trim: '#f97316', neon: null },

      // --- BONANZA & GRAYSON (Mount Kalaga Backwoods Settlements) ---
      { x: 2790, y: 1330, w: 122, d: 74, h: 36, kind: 'shop', label: 'BONANZA TRADING POST', archStyle: 'cabin', roof: '#78350f', left: '#d9ccb4', right: '#e8dcc4', trim: '#f59e0b', neon: '#facc15' },
      { x: 2650, y: 1330, w: 112, d: 72, h: 34, kind: 'warehouse', label: 'BONANZA MILL', archStyle: 'cabin', roof: '#57534e', left: '#a8a29e', right: '#d6d3d1', trim: '#b45309', neon: null },
      { x: 2790, y: 1430, w: 84, d: 62, h: 26, kind: 'house', label: 'BONANZA CABIN', archStyle: 'cabin', roof: '#7c2d12', left: '#a16207', right: '#ca8a04', trim: '#15803d', neon: null },
      { x: 2910, y: 1440, w: 78, d: 58, h: 24, kind: 'house', label: '', archStyle: 'cabin', roof: '#7c2d12', left: '#b45309', right: '#d97706', trim: '#15803d', neon: null },
      { x: 4260, y: 1060, w: 128, d: 78, h: 48, kind: 'police_hq', label: 'GRAYSON RANGER HQ', hasTower: true, archStyle: 'cabin', roof: '#1e3a5f', left: '#cbd5e1', right: '#e2e8f0', trim: '#22c55e', neon: '#4ade80', glass: true },
      { x: 4260, y: 1330, w: 116, d: 74, h: 32, kind: 'shop', label: 'GRAYSON OUTFITTERS', archStyle: 'cabin', roof: '#78350f', left: '#d9ccb4', right: '#e8dcc4', trim: '#16a34a', neon: '#facc15' },
      { x: 4396, y: 1330, w: 82, d: 60, h: 28, kind: 'house', label: 'GRAYSON CABIN', archStyle: 'cabin', roof: '#7c2d12', left: '#a16207', right: '#ca8a04', trim: '#f59e0b', neon: null },
      { x: 4260, y: 1435, w: 86, d: 62, h: 26, kind: 'house', label: '', archStyle: 'cabin', roof: '#78350f', left: '#b45309', right: '#d97706', trim: '#22c55e', neon: null },
      { x: 4380, y: 1435, w: 84, d: 60, h: 28, kind: 'house', label: '', archStyle: 'cabin', roof: '#7c2d12', left: '#92400e', right: '#b45309', trim: '#16a34a', neon: null },

      // --- CAPRI (SW town between Port Gellhorn & Grassrivers, x: 2020..2560, y: 3680..4240) ---
      { x: 2040, y: 3720, w: 160, d: 96, h: 52, kind: 'shop', label: 'CAPRI PLAZA', roof: '#334155', left: '#fce7f3', right: '#fdf2f8', trim: '#ff4fa3', neon: '#ff4fa3', glass: true },
      { x: 2040, y: 3955, w: 146, d: 86, h: 44, kind: 'restaurant', label: 'CAPRI MARINA', roof: '#0284c7', left: '#e0f2fe', right: '#f0f9ff', trim: '#2ee6d6', neon: '#2ee6d6', glass: true },
      { x: 2325, y: 3725, w: 148, d: 86, h: 42, kind: 'shop', label: 'CAPRI STRIP SHOPS', roof: '#475569', left: '#fef3c7', right: '#fffbeb', trim: '#f97316', neon: '#facc15' },
      { x: 2325, y: 3955, w: 132, d: 82, h: 40, kind: 'shop', label: 'CAPRI SURF & BAIT', roof: '#15803d', left: '#dcfce7', right: '#f0fdf4', trim: '#22c55e', neon: '#4ade80' },
      { x: 2040, y: 4075, w: 96, d: 68, h: 34, kind: 'house', label: 'CAPRI VILLA', roof: '#b4533c', left: '#fef3c7', right: '#fffbeb', trim: '#f59e0b', neon: null },
      { x: 2150, y: 4075, w: 76, d: 68, h: 34, kind: 'house', label: '', roof: '#b4533c', left: '#fce7f3', right: '#fdf2f8', trim: '#ec4899', neon: null },
      { x: 2325, y: 4075, w: 96, d: 68, h: 34, kind: 'house', label: '', roof: '#0284c7', left: '#e0f2fe', right: '#f0f9ff', trim: '#38bdf8', neon: null },
      { x: 2445, y: 4075, w: 96, d: 68, h: 34, kind: 'house', label: '', roof: '#b4533c', left: '#fde68a', right: '#fef3c7', trim: '#f97316', neon: null },
      { x: 2325, y: 4168, w: 104, d: 68, h: 36, kind: 'house', label: '', roof: '#7c2d12', left: '#e6dfd1', right: '#f2ece0', trim: '#16a34a', neon: null },

      // --- BELVILLE & WANING SANDS (Around Lake Leonida) ---
      { x: 4660, y: 1995, w: 126, d: 82, h: 42, kind: 'shop', label: 'BELVILLE FEED', roof: '#7c2d12', left: '#d9ccb4', right: '#e8dcc4', trim: '#f59e0b', neon: '#facc15' },
      { x: 4660, y: 2205, w: 118, d: 78, h: 38, kind: 'shop', label: 'BELVILLE TACKLE', roof: '#0284c7', left: '#e0f2fe', right: '#f0f9ff', trim: '#38bdf8', neon: '#2ee6d6' },
      { x: 4660, y: 2315, w: 98, d: 68, h: 34, kind: 'house', label: 'BELVILLE COTTAGE', roof: '#92400e', left: '#fef3c7', right: '#fffbeb', trim: '#16a34a', neon: null },
      { x: 4660, y: 2415, w: 98, d: 68, h: 34, kind: 'house', label: '', roof: '#475569', left: '#e2e8f0', right: '#f8fafc', trim: '#38bdf8', neon: null },
      { x: 4660, y: 2725, w: 146, d: 96, h: 64, kind: 'hotel', label: 'WANING SANDS RESORT', roof: '#b4533c', left: '#fef3c7', right: '#fffbeb', trim: '#ff4fa3', neon: '#ff4fa3', glass: true },
      { x: 4660, y: 2940, w: 138, d: 84, h: 46, kind: 'restaurant', label: 'LAKEVIEW MARINA', roof: '#0284c7', left: '#e0f2fe', right: '#f0f9ff', trim: '#2ee6d6', neon: '#2ee6d6', glass: true },
      { x: 4660, y: 3055, w: 112, d: 72, h: 38, kind: 'house', label: 'LAKESIDE CABANA', roof: '#b4533c', left: '#fde68a', right: '#fef3c7', trim: '#f97316', neon: null },
      { x: 4320, y: 2955, w: 136, d: 82, h: 42, kind: 'restaurant', label: 'SOUTH SHORE DOCK', roof: '#334155', left: '#cbd5e1', right: '#e2e8f0', trim: '#38bdf8', neon: '#38bdf8' },
      { x: 4140, y: 2955, w: 120, d: 78, h: 38, kind: 'house', label: 'LAKEVIEW LODGE', roof: '#78350f', left: '#d9ccb4', right: '#e8dcc4', trim: '#22c55e', neon: null },

      // --- AMBROSIA EXPANSION ---
      { x: 2960, y: 2300, w: 175, d: 118, h: 98, kind: 'warehouse', label: 'ALLIED CRYSTAL SUGAR REFINERY', roof: '#334155', left: '#94a3b8', right: '#cbd5e1', trim: '#f59e0b', neon: '#facc15' },
      { x: 3560, y: 3175, w: 180, d: 116, h: 52, kind: 'grandstand', label: 'AMBROSIA BALLPARK', roof: '#15803d', left: '#e2e8f0', right: '#f8fafc', trim: '#ef4444', neon: '#facc15', glass: true },
      { x: 3780, y: 3175, w: 155, d: 96, h: 48, kind: 'warehouse', label: 'AMBROSIA RAIL YARD', roof: '#475569', left: '#64748b', right: '#94a3b8', trim: '#f97316', neon: '#f97316' },
      { x: 3120, y: 3175, w: 145, d: 92, h: 44, kind: 'warehouse', label: 'CITRUS PACKING CO', roof: '#7c2d12', left: '#fde68a', right: '#fef3c7', trim: '#f97316', neon: '#f97316' },
      { x: 3320, y: 3175, w: 128, d: 84, h: 42, kind: 'shop', label: 'AMBROSIA HARDWARE', roof: '#334155', left: '#e6dfd1', right: '#f2ece0', trim: '#16a34a', neon: null },
      { x: 2820, y: 2800, w: 108, d: 74, h: 36, kind: 'house', label: 'FARMHOUSE', roof: '#92400e', left: '#e6dfd1', right: '#f2ece0', trim: '#16a34a', neon: null },
      { x: 2820, y: 2910, w: 108, d: 74, h: 36, kind: 'house', label: '', roof: '#78350f', left: '#fde68a', right: '#fef3c7', trim: '#f59e0b', neon: null },
      { x: 2960, y: 2680, w: 104, d: 74, h: 36, kind: 'house', label: '', roof: '#475569', left: '#e2e8f0', right: '#f8fafc', trim: '#38bdf8', neon: null },
      { x: 3320, y: 1995, w: 112, d: 78, h: 40, kind: 'warehouse', label: 'CROP DUSTER SHED', roof: '#475569', left: '#94a3b8', right: '#cbd5e1', trim: '#38bdf8', neon: null },

      // --- PORT GELLHORN EXPANSION ---
      { x: 1580, y: 2945, w: 156, d: 92, h: 48, kind: 'warehouse', label: 'BROOKS BOATWORKS', roof: '#0f172a', left: '#64748b', right: '#94a3b8', trim: '#38bdf8', neon: '#2ee6d6' },
      { x: 1990, y: 2945, w: 154, d: 88, h: 46, kind: 'shop', label: 'KINGPIN BOWLING', roof: '#312e81', left: '#ede9fe', right: '#f5f3ff', trim: '#ff4fa3', neon: '#ff4fa3', glass: true },
      { x: 2180, y: 2945, w: 148, d: 82, h: 48, kind: 'motel', label: 'LA CASCARA MOTEL', roof: '#b4533c', left: '#fde68a', right: '#fef3c7', trim: '#f97316', neon: '#facc15', glass: true },
      { x: 1580, y: 3080, w: 146, d: 90, h: 44, kind: 'warehouse', label: 'GELLHORN STORAGE', roof: '#334155', left: '#64748b', right: '#94a3b8', trim: '#f59e0b', neon: null },
      { x: 1580, y: 3220, w: 146, d: 90, h: 44, kind: 'warehouse', label: 'GULF CARGO SHED', roof: '#475569', left: '#94a3b8', right: '#cbd5e1', trim: '#ef4444', neon: null },
      { x: 1620, y: 2135, w: 132, d: 78, h: 42, kind: 'warehouse', label: 'BOCAMAR FISHERY', roof: '#1e3a5f', left: '#cbd5e1', right: '#e2e8f0', trim: '#38bdf8', neon: '#38bdf8' },
      { x: 1990, y: 2135, w: 138, d: 78, h: 40, kind: 'shop', label: 'GELLHORN AUTO', roof: '#334155', left: '#e2e8f0', right: '#f8fafc', trim: '#ef4444', neon: '#ef4444' },
      { x: 2170, y: 2135, w: 130, d: 78, h: 40, kind: 'shop', label: 'GULF HARDWARE', roof: '#7c2d12', left: '#d9ccb4', right: '#e8dcc4', trim: '#f59e0b', neon: null },
      { x: 2380, y: 2700, w: 126, d: 84, h: 42, kind: 'house', label: 'GELLHORN APTS', roof: '#475569', left: '#fde68a', right: '#fef3c7', trim: '#f97316', neon: null },
      { x: 2450, y: 3520, w: 138, d: 72, h: 40, kind: 'shop', label: 'RACEWAY GARAGE', roof: '#1e293b', left: '#cbd5e1', right: '#e2e8f0', trim: '#ef4444', neon: '#ef4444' },

      // --- VICE CITY, VICE BEACH, VENETIAN ISLANDS & STILTSVILLE EXPANSION ---
      { x: 4010, y: 4050, w: 108, d: 88, h: 52, kind: 'house', label: 'CROSSTOWN SAFEHOUSE', roof: '#7c2d12', left: '#fef3c7', right: '#fffbeb', trim: '#f59e0b', neon: '#facc15', glass: true },
      { x: 4010, y: 3745, w: 124, d: 96, h: 56, kind: 'shop', label: 'ARTIST VILLAGE', archStyle: 'mural_warehouse', roof: '#4c1d95', left: '#fce7f3', right: '#fdf2f8', trim: '#ec4899', neon: '#ff4fa3', glass: true },
      { x: 4010, y: 4445, w: 112, d: 102, h: 98, kind: 'skyscraper', label: 'ROCKRIDGE PLAZA', tiers: 2, archStyle: 'supertall', roof: '#1e293b', left: '#cbd5e1', right: '#e2e8f0', trim: '#38bdf8', neon: '#2ee6d6', glass: true },
      { x: 5685, y: 3360, w: 104, d: 106, h: 88, kind: 'hotel', label: 'OCEAN VIEW HOTEL', archStyle: 'art_deco', roof: '#334155', left: '#fce7f3', right: '#fdf2f8', trim: '#ff4fa3', neon: '#ff4fa3', glass: true },
      { x: 5685, y: 3760, w: 104, d: 108, h: 68, kind: 'hotel', label: 'CORAL REEF HOTEL', archStyle: 'art_deco', roof: '#1e3a5f', left: '#e0f2fe', right: '#f0f9ff', trim: '#2ee6d6', neon: '#2ee6d6', glass: true },
      { x: 5685, y: 4460, w: 104, d: 110, h: 118, kind: 'hotel', label: 'PALM BEACH SUITES', tiers: 2, hasPool: true, archStyle: 'art_deco', roof: '#334155', left: '#fef3c7', right: '#fffbeb', trim: '#f59e0b', neon: '#fbbf24', glass: true },
      { x: 5685, y: 4800, w: 104, d: 110, h: 104, kind: 'hotel', label: 'ATLANTIC TOWERS', tiers: 2, archStyle: 'art_deco', roof: '#1e293b', left: '#ede9fe', right: '#f5f3ff', trim: '#a855f7', neon: '#c084fc', glass: true },
      { x: 3580, y: 5115, w: 78, d: 104, h: 48, kind: 'hangar', label: 'WYMAN HANGAR', roof: '#334155', left: '#94a3b8', right: '#cbd5e1', trim: '#38bdf8', neon: '#38bdf8' },
      { x: 3948, y: 5055, w: 82, d: 96, h: 52, kind: 'terminal', label: 'VCIA CARGO TERMINAL', roof: '#1e293b', left: '#cbd5e1', right: '#e2e8f0', trim: '#f97316', neon: '#f97316', glass: true },
      { x: 4665, y: 5420, w: 145, d: 94, h: 86, kind: 'skyscraper', label: 'BAYFRONT LOFTS', tiers: 2, archStyle: 'mural_warehouse', roof: '#1e293b', left: '#cbd5e1', right: '#e2e8f0', trim: '#2ee6d6', neon: '#2ee6d6', glass: true },
      { x: 4250, y: 5420, w: 168, d: 92, h: 58, kind: 'warehouse', label: 'STOCKYARD MURALS', archStyle: 'mural_warehouse', roof: '#334155', left: '#94a3b8', right: '#cbd5e1', trim: '#f59e0b', neon: '#ff4fa3' },
      { x: 4660, y: 3260, w: 150, d: 102, h: 174, kind: 'skyscraper', label: 'NORTHSIDE PLAZA', tiers: 2, hasHelipad: true, archStyle: 'supertall', roof: '#0f172a', left: '#475569', right: '#64748b', trim: '#38bdf8', neon: '#38bdf8', glass: true },
      { x: 4240, y: 3260, w: 138, d: 102, h: 152, kind: 'skyscraper', label: 'MIDTOWN CONDOS', tiers: 2, hasSpire: false, archStyle: 'supertall', roof: '#1e3a5f', left: '#94a3b8', right: '#cbd5e1', trim: '#ff4fa3', neon: '#ff4fa3', glass: true },
      // Venetian Islands Luxury Villas (north & south of Venetian Causeway)
      { x: 5056, y: 3574, w: 74, d: 56, h: 46, kind: 'mansion', label: 'VENETIAN VILLA W', archStyle: 'villa', hasPool: true, roof: '#b4533c', left: '#fef3c7', right: '#fffbeb', trim: '#2ee6d6', neon: '#2ee6d6', glass: true },
      { x: 5214, y: 3574, w: 74, d: 56, h: 48, kind: 'mansion', label: 'VENETIAN VILLA E', archStyle: 'villa', hasPool: true, roof: '#b4533c', left: '#fce7f3', right: '#fdf2f8', trim: '#ff4fa3', neon: '#ff4fa3', glass: true },
      { x: 5056, y: 3742, w: 74, d: 56, h: 42, kind: 'mansion', label: 'BAYSIDE MANOR', archStyle: 'villa', hasPool: true, roof: '#0284c7', left: '#e0f2fe', right: '#f0f9ff', trim: '#38bdf8', neon: '#38bdf8', glass: true },
      { x: 5214, y: 3742, w: 74, d: 56, h: 44, kind: 'mansion', label: 'PALM VILLA', archStyle: 'villa', hasPool: true, roof: '#b4533c', left: '#fef3c7', right: '#fffbeb', trim: '#f59e0b', neon: '#fbbf24', glass: true },
      // Stiltsville Stilt-House Cabins over shallow turquoise bay south of Vice Beach
      { x: 5272, y: 5642, w: 74, d: 62, h: 28, kind: 'house', label: 'STILTSVILLE CABINS', archStyle: 'stilt_house', roof: '#0284c7', left: '#e0f2fe', right: '#f0f9ff', trim: '#2ee6d6', neon: '#2ee6d6' },
      { x: 5388, y: 5758, w: 74, d: 64, h: 30, kind: 'house', label: 'STILTSVILLE CLUB', archStyle: 'stilt_house', roof: '#b4533c', left: '#fef3c7', right: '#fffbeb', trim: '#f59e0b', neon: '#facc15' },

      // --- HAMLET & LEONIDA KEYS EXPANSION ---
      { x: 4430, y: 5975, w: 120, d: 76, h: 32, kind: 'shop', label: 'HAMLET GENERAL', archStyle: 'cabin', roof: '#7c2d12', left: '#d9ccb4', right: '#e8dcc4', trim: '#16a34a', neon: '#4ade80' },
      { x: 4160, y: 5765, w: 132, d: 78, h: 42, kind: 'motel', label: 'MANATEE MOTEL', roof: '#0284c7', left: '#e0f2fe', right: '#f0f9ff', trim: '#2ee6d6', neon: '#2ee6d6', glass: true },
      { x: 3960, y: 6120, w: 136, d: 76, h: 36, kind: 'warehouse', label: 'WATSON BAY DOCK', roof: '#475569', left: '#94a3b8', right: '#cbd5e1', trim: '#38bdf8', neon: '#38bdf8' },
      { x: 4430, y: 6085, w: 92, d: 64, h: 26, kind: 'house', label: 'HAMLET COTTAGE', archStyle: 'cabin', roof: '#92400e', left: '#fde68a', right: '#fef3c7', trim: '#f97316', neon: null },
      { x: 3680, y: 5830, w: 102, d: 66, h: 28, kind: 'house', label: 'SWAMP OUTPOST', archStyle: 'cabin', roof: '#4d7c0f', left: '#a16207', right: '#ca8a04', trim: '#22c55e', neon: null },
      // Key Lento: Jason's House, Key Lento Fire Station, cottages
      { x: 1625, y: 6820, w: 86, d: 60, h: 28, kind: 'house', label: "JASON'S HOUSE", archStyle: 'stilt_house', roof: '#b4533c', left: '#fef3c7', right: '#fffbeb', trim: '#2a9d8f', neon: '#2ee6d6' },
      { x: 1882, y: 6812, w: 108, d: 68, h: 42, kind: 'police_hq', label: 'KEY LENTO FIRE STATION', roof: '#991b1b', left: '#f8fafc', right: '#e2e8f0', trim: '#ef4444', neon: '#ef4444' },
      { x: 1555, y: 7150, w: 86, d: 56, h: 24, kind: 'house', label: 'KEY LENTO COTTAGE', archStyle: 'stilt_house', roof: '#0284c7', left: '#e0f2fe', right: '#f0f9ff', trim: '#38bdf8', neon: null },
      // Bahia Honda Key & Catalan Key & Gator Key
      { x: 4430, y: 6520, w: 106, d: 68, h: 32, kind: 'warehouse', label: 'BAHIA HONDA PARK SHED', archStyle: 'stilt_house', roof: '#4d7c0f', left: '#d9ccb4', right: '#e8dcc4', trim: '#22c55e', neon: null },
      { x: 4280, y: 6618, w: 102, d: 64, h: 30, kind: 'shop', label: 'BAHIA TACKLE', archStyle: 'stilt_house', roof: '#0284c7', left: '#e0f2fe', right: '#f0f9ff', trim: '#38bdf8', neon: null },
      { x: 3420, y: 6850, w: 94, d: 62, h: 26, kind: 'house', label: 'CATALAN BUNGALOW', archStyle: 'stilt_house', roof: '#b4533c', left: '#fde68a', right: '#fef3c7', trim: '#f97316', neon: null },
      { x: 3845, y: 6760, w: 72, d: 64, h: 30, kind: 'shop', label: 'CATALAN DIVE SHOP', archStyle: 'stilt_house', roof: '#0284c7', left: '#e0f2fe', right: '#f0f9ff', trim: '#2ee6d6', neon: '#2ee6d6' },
      { x: 2945, y: 7080, w: 86, d: 64, h: 28, kind: 'shop', label: 'GATOR BAIT SHOP', archStyle: 'stilt_house', roof: '#7c2d12', left: '#d9ccb4', right: '#e8dcc4', trim: '#f59e0b', neon: null }
    ];
    for (let i = 0; i < v16Buildings.length; i++) {
      const vb = v16Buildings[i];
      addBuilding({
        x: vb.x, y: vb.y, w: vb.w, d: vb.d, h: vb.h,
        kind: vb.kind, label: vb.label, hasTower: !!vb.hasTower,
        tiers: vb.tiers || 1, hasSpire: !!vb.hasSpire, hasHelipad: !!vb.hasHelipad,
        hasPool: !!vb.hasPool, archStyle: vb.archStyle || null, landmarkType: vb.landmarkType || null,
        roof: vb.roof, left: vb.left, right: vb.right,
        trim: vb.trim, accent: vb.trim, neon: vb.neon || null, glass: !!vb.glass
      });
    }

    // -----------------------------------------------------------------------
    // 7B-2. ICONIC GTA VI 1-TO-1 LEONIDA LANDMARKS & STOCKYARD MURAL WAREHOUSES
    // Strictly collision-free with roads, existing buildings, interiors & storyLandmarks
    // -----------------------------------------------------------------------
    const iconicLandmarks = [
      // Sahara Arena (large stadium dome near Downtown Vice City)
      { x: 3990, y: 3150, w: 190, d: 130, h: 78, kind: 'arena', label: 'SAHARA ARENA', landmarkType: 'arena', archStyle: 'modern', roof: '#1e293b', left: '#e2e8f0', right: '#f8fafc', trim: '#2ee6d6', neon: '#ff4fa3', glass: true },
      // Bayside Ferris Wheel (Downtown/Bayside waterfront)
      { x: 4882, y: 3500, w: 44, d: 44, h: 118, kind: 'ferris_wheel', label: 'VICE WHEEL', landmarkType: 'ferris_wheel', archStyle: 'modern', roof: '#0f172a', left: '#38bdf8', right: '#f8fafc', trim: '#ff4fa3', neon: '#2ee6d6', glass: true },
      // Port Vice Cruise Liner (sits in verified open water in Port Vice Harbor berth!)
      { x: 5040, y: 4820, w: 240, d: 62, h: 84, kind: 'cruise_ship', label: 'LEONIDA PRINCESS', landmarkType: 'cruise_ship', allowWater: true, roof: '#f8fafc', left: '#e2e8f0', right: '#ffffff', trim: '#0284c7', neon: '#2ee6d6', glass: true },
      // 2x Port Vice Gantry Cranes on Port Vice piers
      { x: 5212, y: 4976, w: 36, d: 48, h: 115, kind: 'gantry_crane', label: 'PORT VICE CRANE N', landmarkType: 'gantry_crane', roof: '#f97316', left: '#ea580c', right: '#fb923c', trim: '#facc15', neon: '#facc15', glass: false },
      { x: 5204, y: 5140, w: 36, d: 48, h: 115, kind: 'gantry_crane', label: 'PORT VICE CRANE S', landmarkType: 'gantry_crane', roof: '#f97316', left: '#ea580c', right: '#fb923c', trim: '#facc15', neon: '#facc15', glass: false },
      // 2x Allied Crystal Sugar Refinery Silos in Ambrosia
      { x: 2940, y: 2100, w: 130, d: 88, h: 128, kind: 'refinery', label: 'ALLIED CRYSTAL', landmarkType: 'refinery', roof: '#475569', left: '#cbd5e1', right: '#e2e8f0', trim: '#f59e0b', neon: '#facc15', glass: false },
      { x: 3570, y: 2810, w: 130, d: 88, h: 128, kind: 'refinery', label: 'ALLIED CRYSTAL', landmarkType: 'refinery', roof: '#475569', left: '#cbd5e1', right: '#e2e8f0', trim: '#f59e0b', neon: '#facc15', glass: false },
      // Key Lento Lighthouse on the southern Keys coast
      { x: 1564, y: 7222, w: 32, d: 32, h: 132, kind: 'lighthouse', label: 'KEYS LIGHTHOUSE', landmarkType: 'lighthouse', roof: '#dc2626', left: '#f8fafc', right: '#ffffff', trim: '#ef4444', neon: '#facc15', glass: true },
      // Port Gellhorn & Ambrosia Water Towers
      { x: 2435, y: 2200, w: 34, d: 34, h: 112, kind: 'water_tower', label: 'GELLHORN WATER TOWER', landmarkType: 'water_tower', roof: '#64748b', left: '#cbd5e1', right: '#e2e8f0', trim: '#38bdf8', neon: null, glass: false },
      { x: 2815, y: 2100, w: 34, d: 34, h: 112, kind: 'water_tower', label: 'AMBROSIA WATER TOWER', landmarkType: 'water_tower', roof: '#64748b', left: '#cbd5e1', right: '#e2e8f0', trim: '#f59e0b', neon: null, glass: false },
      // Mount Kalaga & Grassrivers Fire/Ranger Watchtowers
      { x: 2820, y: 760, w: 32, d: 32, h: 98, kind: 'fire_tower', label: 'KALAGA FIRE TOWER', landmarkType: 'fire_tower', archStyle: 'cabin', roof: '#7c2d12', left: '#92400e', right: '#b45309', trim: '#facc15', neon: '#facc15', glass: true },
      { x: 2460, y: 5300, w: 32, d: 32, h: 98, kind: 'fire_tower', label: 'GRASSRIVERS WATCHTOWER', landmarkType: 'fire_tower', archStyle: 'cabin', roof: '#4d7c0f', left: '#78350f', right: '#92400e', trim: '#facc15', neon: '#4ade80', glass: true },
      // Stockyard (Wynwood) Wide Mural Warehouses (w: 110-195, h: 34-64)
      { x: 4000, y: 5268, w: 188, d: 86, h: 54, kind: 'warehouse', label: 'WYNWOOD WALLS DEPOT', archStyle: 'mural_warehouse', roof: '#334155', left: '#f472b6', right: '#38bdf8', trim: '#facc15', neon: '#ff4fa3', glass: false },
      { x: 4000, y: 5420, w: 152, d: 84, h: 42, kind: 'warehouse', label: 'STOCKYARD ARTS STUDIO', archStyle: 'mural_warehouse', roof: '#1e293b', left: '#fb923c', right: '#a855f7', trim: '#2ee6d6', neon: '#2ee6d6', glass: false }
    ];
    for (let i = 0; i < iconicLandmarks.length; i++) {
      const lm = iconicLandmarks[i];
      addBuilding({
        x: lm.x, y: lm.y, w: lm.w, d: lm.d, h: lm.h,
        kind: lm.kind, label: lm.label,
        landmarkType: lm.landmarkType || null,
        archStyle: lm.archStyle || null,
        allowWater: !!lm.allowWater,
        roof: lm.roof, left: lm.left, right: lm.right,
        trim: lm.trim, accent: lm.trim, neon: lm.neon || null, glass: !!lm.glass
      });
    }

    // -----------------------------------------------------------------------
    // 7C. DENSE LIVING CITY BLOCKS (~125+ PROPORTIONAL NEIGHBORHOOD BUILDINGS)
    // Packs Downtown Vice City, Little Cuba, Southside, Vice Beach, Port Gellhorn,
    // Ambrosia, Hamlet, Capri, and Key Lento with ZERO overlaps on roads, runways,
    // rivers, interiors, elevation ramps, pickups, fast-travel points, or water.
    // -----------------------------------------------------------------------
    function isNeighborhoodLotClear(x, y, w, d) {
      if (!isRectClearForBuilding(x, y, w, d)) return false;
      for (let i = 0; i < parkingLots.length; i++) {
        const pl = parkingLots[i];
        if (rectsOverlap(x, y, w, d, pl.x, pl.y, pl.w, pl.h, 6)) return false;
      }
      for (let i = 0; i < driveways.length; i++) {
        const dw = driveways[i];
        if (rectsOverlap(x, y, w, d, dw.x, dw.y, dw.w, dw.h, 8)) return false;
      }
      for (let i = 0; i < lowWalls.length; i++) {
        const lw = lowWalls[i];
        if (rectsOverlap(x, y, w, d, lw.x, lw.y, lw.w, lw.d, 10)) return false;
      }
      for (let i = 0; i < fastTravelPoints.length; i++) {
        const ft = fastTravelPoints[i];
        if (ft.x >= x - 30 && ft.x <= x + w + 30 && ft.y >= y - 30 && ft.y <= y + d + 30) return false;
      }
      for (let i = 0; i < helipads.length; i++) {
        const hp = helipads[i];
        const cx = Math.max(x, Math.min(hp.x, x + w));
        const cy = Math.max(y, Math.min(hp.y, y + d));
        if (Math.hypot(hp.x - cx, hp.y - cy) < hp.r + 14) return false;
      }
      // Keep freight train corridor completely clear
      const railPts = [
        [x, y], [x + w, y], [x, y + d], [x + w, y + d], [x + w * 0.5, y + d * 0.5]
      ];
      for (let p = 0; p < railPts.length; p++) {
        const px = railPts[p][0];
        const py = railPts[p][1];
        for (let i = 0; i < trainTrack.length; i++) {
          const a = trainTrack[i];
          const b = trainTrack[(i + 1) % trainTrack.length];
          if (pointToSegmentDistSq(px, py, a.x, a.y, b.x, b.y) <= 24 * 24) return false;
        }
      }
      return true;
    }

    const districtBlockSpecs = [
      {
        name: 'Downtown Vice City',
        limit: 20,
        boxes: [
          [4232, 3566, 4506, 3640], [4654, 3572, 4872, 3640],
          [4654, 3260, 4875, 3428], [4232, 3260, 4506, 3428],
          [4412, 4038, 4506, 4286], [4232, 4172, 4408, 4286],
          [4654, 4178, 4716, 4286], [4798, 4178, 4872, 4286],
          [4022, 3458, 4130, 3732], [4022, 3856, 4130, 4036],
          [4022, 4152, 4130, 4286], [4822, 3438, 4876, 3640],
          [4232, 3080, 4506, 3245], [4654, 3080, 4875, 3245]
        ],
        templates: [
          { w: 76, d: 56, h: 148, tiers: 2, archStyle: 'supertall', kind: 'skyscraper', label: 'DECO HIGH-RISE', roof: '#1e293b', left: '#cbd5e1', right: '#e2e8f0', trim: '#2ee6d6', neon: '#2ee6d6', glass: true },
          { w: 68, d: 52, h: 112, tiers: 2, archStyle: 'art_deco', kind: 'hotel', label: 'PLAZA SUITES', roof: '#334155', left: '#fce7f3', right: '#fdf2f8', trim: '#ff4fa3', neon: '#ff4fa3', glass: true },
          { w: 62, d: 48, h: 54, kind: 'cafe', label: 'CORNER CAFE', roof: '#475569', left: '#fef3c7', right: '#fffbeb', trim: '#f59e0b', neon: '#facc15', glass: true },
          { w: 80, d: 58, h: 184, tiers: 2, hasHelipad: true, archStyle: 'supertall', kind: 'skyscraper', label: 'BAYVIEW TOWER', roof: '#0f172a', left: '#475569', right: '#64748b', trim: '#38bdf8', neon: '#38bdf8', glass: true },
          { w: 58, d: 46, h: 68, kind: 'shop', label: 'VICE BOUTIQUE', roof: '#312e81', left: '#ede9fe', right: '#f5f3ff', trim: '#a855f7', neon: '#c084fc', glass: true }
        ]
      },
      {
        name: 'Little Cuba',
        limit: 16,
        boxes: [
          [4232, 4566, 4506, 4648], [4654, 4566, 4872, 4648],
          [4812, 4438, 4872, 4648], [4416, 4836, 4506, 5036],
          [4232, 4922, 4506, 5036], [4654, 4926, 4872, 5036],
          [4820, 4738, 4872, 5036], [4022, 4562, 4130, 4648],
          [4120, 4742, 4246, 5036], [4022, 4742, 4128, 5036],
          [4516, 4438, 4645, 4560]
        ],
        templates: [
          { w: 66, d: 50, h: 44, archStyle: 'bodega', kind: 'bodega', label: 'BODEGA SOL', roof: '#7c2d12', left: '#fde68a', right: '#fef3c7', trim: '#f97316', neon: '#facc15', glass: false },
          { w: 60, d: 48, h: 40, archStyle: 'bodega', kind: 'house', label: 'PANADERIA', roof: '#b4533c', left: '#fce7f3', right: '#fdf2f8', trim: '#ec4899', neon: '#ff4fa3', glass: false },
          { w: 72, d: 52, h: 54, archStyle: 'bodega', kind: 'mercado', label: 'MERCADO HABANA', roof: '#991b1b', left: '#fef3c7', right: '#fffbeb', trim: '#ef4444', neon: '#facc15', glass: false },
          { w: 58, d: 46, h: 36, archStyle: 'bodega', kind: 'cafe', label: 'CAFECITO', roof: '#92400e', left: '#dcfce7', right: '#f0fdf4', trim: '#16a34a', neon: '#4ade80', glass: true },
          { w: 64, d: 48, h: 48, archStyle: 'bodega', kind: 'strip_mall', label: 'LITTLE CUBA PLAZA', roof: '#475569', left: '#e0f2fe', right: '#f0f9ff', trim: '#38bdf8', neon: '#2ee6d6', glass: true }
        ]
      },
      {
        name: 'Southside',
        limit: 16,
        boxes: [
          [4402, 5136, 4506, 5338], [4232, 5256, 4506, 5342],
          [4654, 5256, 4942, 5342], [4826, 5136, 4946, 5342],
          [4408, 5418, 4506, 5630], [4232, 5522, 4506, 5665],
          [4654, 5526, 4865, 5665], [4822, 5418, 4932, 5605]
        ],
        templates: [
          { w: 112, d: 56, h: 54, archStyle: 'mural_warehouse', kind: 'warehouse', label: 'STOCKYARD DEPOT', roof: '#334155', left: '#64748b', right: '#94a3b8', trim: '#f97316', neon: '#ff4fa3', glass: false },
          { w: 88, d: 52, h: 64, archStyle: 'mural_warehouse', kind: 'shop', label: 'WYNWOOD GALLERY', roof: '#1e293b', left: '#cbd5e1', right: '#e2e8f0', trim: '#38bdf8', neon: '#38bdf8', glass: true },
          { w: 64, d: 48, h: 34, kind: 'gas_station', label: 'GAS CANOPY', roof: '#dc2626', left: '#f8fafc', right: '#e2e8f0', trim: '#facc15', neon: '#facc15', glass: false },
          { w: 118, d: 54, h: 42, archStyle: 'mural_warehouse', kind: 'warehouse', label: 'MURAL LOFT', roof: '#4c1d95', left: '#fbcfe8', right: '#e0f2fe', trim: '#2ee6d6', neon: '#2ee6d6', glass: false },
          { w: 74, d: 52, h: 38, archStyle: 'mural_warehouse', kind: 'garage', label: 'AUTO WORKS', roof: '#475569', left: '#94a3b8', right: '#cbd5e1', trim: '#ef4444', neon: '#ef4444', glass: false }
        ]
      },
      {
        name: 'Vice Beach',
        limit: 16,
        boxes: [
          [5394, 3622, 5566, 3748], [5394, 4208, 5566, 4286],
          [5394, 4942, 5566, 5152], [5394, 5298, 5566, 5402],
          [5676, 3482, 5786, 3748], [5676, 3882, 5786, 4266],
          [5676, 4582, 5786, 4788], [5676, 4922, 5786, 5322]
        ],
        templates: [
          { w: 82, d: 60, h: 116, tiers: 2, hasPool: true, archStyle: 'art_deco', kind: 'hotel', label: 'DECO SUITES', roof: '#334155', left: '#fce7f3', right: '#fdf2f8', trim: '#ff4fa3', neon: '#ff4fa3', glass: true },
          { w: 70, d: 54, h: 58, archStyle: 'art_deco', kind: 'cafe', label: 'BEACH CABANA', roof: '#0284c7', left: '#e0f2fe', right: '#f0f9ff', trim: '#2ee6d6', neon: '#2ee6d6', glass: true },
          { w: 76, d: 56, h: 88, archStyle: 'art_deco', kind: 'hotel', label: 'CORAL PALMS', roof: '#1e3a5f', left: '#fef3c7', right: '#fffbeb', trim: '#f59e0b', neon: '#fbbf24', glass: true },
          { w: 66, d: 52, h: 66, archStyle: 'art_deco', kind: 'club', label: 'OCEAN LOUNGE', roof: '#312e81', left: '#ede9fe', right: '#f5f3ff', trim: '#a855f7', neon: '#c084fc', glass: true },
          { w: 68, d: 50, h: 40, archStyle: 'art_deco', kind: 'shop', label: 'SURF & SAND', roof: '#15803d', left: '#dcfce7', right: '#f0fdf4', trim: '#22c55e', neon: '#4ade80', glass: true }
        ]
      },
      {
        name: 'Port Gellhorn',
        limit: 18,
        boxes: [
          [1538, 2442, 1836, 2538], [1538, 2778, 1836, 2848],
          [1538, 3322, 1836, 3622], [1958, 2448, 2342, 2538],
          [2354, 2308, 2542, 2402], [1958, 2802, 2522, 2848],
          [2342, 2932, 2602, 3032], [2018, 3598, 2602, 3662],
          [2522, 2658, 2662, 2846]
        ],
        templates: [
          { w: 80, d: 56, h: 44, kind: 'warehouse', label: 'CARGO CONTAINERS', roof: '#475569', left: '#64748b', right: '#94a3b8', trim: '#f97316', neon: null, glass: false },
          { w: 72, d: 52, h: 36, kind: 'house', label: 'GULF BUNGALOW', roof: '#92400e', left: '#e6dfd1', right: '#f2ece0', trim: '#f59e0b', neon: null, glass: false },
          { w: 68, d: 48, h: 38, kind: 'bodega', label: 'CORNER BODEGA', roof: '#7c2d12', left: '#fde68a', right: '#fef3c7', trim: '#ef4444', neon: '#facc15', glass: false },
          { w: 78, d: 54, h: 44, kind: 'motel', label: 'BAYSIDE MOTEL', roof: '#b4533c', left: '#fef3c7', right: '#fffbeb', trim: '#2ee6d6', neon: '#2ee6d6', glass: true },
          { w: 66, d: 48, h: 34, kind: 'gas_station', label: 'GULF GAS', roof: '#dc2626', left: '#f8fafc', right: '#e2e8f0', trim: '#facc15', neon: '#facc15', glass: false }
        ]
      },
      {
        name: 'Ambrosia',
        limit: 14,
        boxes: [
          [2778, 2468, 3142, 2538], [2942, 2768, 3030, 3066],
          [3342, 2798, 3546, 3066], [3552, 2792, 3862, 2948],
          [2778, 3152, 3106, 3322], [3462, 3152, 3546, 3322],
          [3598, 2318, 3722, 2536], [2778, 2238, 3142, 2366]
        ],
        templates: [
          { w: 78, d: 54, h: 36, kind: 'house', label: 'SUBURBAN HOME', roof: '#92400e', left: '#e6dfd1', right: '#f2ece0', trim: '#16a34a', neon: null, glass: false },
          { w: 82, d: 56, h: 46, kind: 'warehouse', label: 'SUGAR SHED', roof: '#475569', left: '#94a3b8', right: '#cbd5e1', trim: '#f59e0b', neon: null, glass: false },
          { w: 68, d: 50, h: 38, kind: 'diner', label: 'COUNTY DINER', roof: '#7c2d12', left: '#fef3c7', right: '#fffbeb', trim: '#f97316', neon: '#facc15', glass: false },
          { w: 66, d: 48, h: 34, kind: 'gas_station', label: 'ROUTE 4 FUEL', roof: '#dc2626', left: '#f8fafc', right: '#e2e8f0', trim: '#facc15', neon: '#facc15', glass: false }
        ]
      },
      {
        name: 'Hamlet',
        limit: 10,
        boxes: [
          [3998, 5738, 4146, 6082], [4144, 5858, 4316, 5966],
          [4144, 6068, 4316, 6262], [4412, 5738, 4642, 5866],
          [4412, 6168, 4602, 6276], [4562, 5962, 4692, 6156]
        ],
        templates: [
          { w: 72, d: 50, h: 28, archStyle: 'cabin', kind: 'house', label: 'HAMLET CABIN', roof: '#78350f', left: '#d9ccb4', right: '#e8dcc4', trim: '#2a9d8f', neon: null, glass: false },
          { w: 68, d: 48, h: 30, archStyle: 'cabin', kind: 'boathouse', label: 'BOAT SHED', roof: '#0284c7', left: '#e0f2fe', right: '#f0f9ff', trim: '#38bdf8', neon: null, glass: false },
          { w: 64, d: 46, h: 26, archStyle: 'cabin', kind: 'shop', label: 'BAIT & FUEL', roof: '#4d7c0f', left: '#fef3c7', right: '#fffbeb', trim: '#22c55e', neon: '#4ade80', glass: false }
        ]
      },
      {
        name: 'Capri',
        limit: 10,
        boxes: [
          [1952, 3678, 2030, 3846], [2486, 3708, 2612, 3846],
          [2470, 3938, 2612, 4064], [2018, 4158, 2226, 4272],
          [2442, 4158, 2592, 4272], [1952, 3938, 2030, 4142]
        ],
        templates: [
          { w: 68, d: 50, h: 36, kind: 'house', label: 'CAPRI HOME', roof: '#b4533c', left: '#fef3c7', right: '#fffbeb', trim: '#f59e0b', neon: null, glass: false },
          { w: 64, d: 48, h: 40, kind: 'shop', label: 'CAPRI MARKET', roof: '#0284c7', left: '#e0f2fe', right: '#f0f9ff', trim: '#2ee6d6', neon: '#2ee6d6', glass: true },
          { w: 62, d: 46, h: 34, kind: 'cafe', label: 'PALM CAFE', roof: '#b4533c', left: '#fce7f3', right: '#fdf2f8', trim: '#ec4899', neon: '#ff4fa3', glass: true }
        ]
      },
      {
        name: 'Key Lento',
        limit: 8,
        boxes: [
          [1518, 6892, 1606, 7136], [1612, 6748, 1732, 6812],
          [1992, 6808, 2182, 6922], [1678, 7222, 1842, 7292],
          [2012, 7216, 2172, 7286], [2132, 7138, 2226, 7216],
          [1542, 7218, 1672, 7286]
        ],
        templates: [
          { w: 60, d: 44, h: 24, archStyle: 'stilt_house', kind: 'house', label: 'KEY STILT COTTAGE', roof: '#0284c7', left: '#e0f2fe', right: '#f0f9ff', trim: '#2ee6d6', neon: null, glass: false },
          { w: 58, d: 44, h: 28, archStyle: 'stilt_house', kind: 'boathouse', label: 'MARINA CABANA', roof: '#b4533c', left: '#fef3c7', right: '#fffbeb', trim: '#f59e0b', neon: '#facc15', glass: false },
          { w: 56, d: 42, h: 26, archStyle: 'stilt_house', kind: 'tavern', label: 'TIKI SHACK', roof: '#92400e', left: '#dcfce7', right: '#f0fdf4', trim: '#22c55e', neon: '#4ade80', glass: false }
        ]
      }
    ];

    for (let dIdx = 0; dIdx < districtBlockSpecs.length; dIdx++) {
      const ds = districtBlockSpecs[dIdx];
      let placedInDistrict = 0;
      for (let bIdx = 0; bIdx < ds.boxes.length && placedInDistrict < ds.limit; bIdx++) {
        const box = ds.boxes[bIdx];
        const x0 = box[0], y0 = box[1], x1 = box[2], y1 = box[3];
        for (let y = y0; y + 42 <= y1 && placedInDistrict < ds.limit; y += 16) {
          for (let x = x0; x + 54 <= x1 && placedInDistrict < ds.limit; x += 16) {
            const tpl = ds.templates[(placedInDistrict + bIdx) % ds.templates.length];
            if (x + tpl.w > x1 || y + tpl.d > y1) continue;
            if (!isNeighborhoodLotClear(x, y, tpl.w, tpl.d)) continue;
            addBuilding({
              x, y, w: tpl.w, d: tpl.d, h: tpl.h,
              kind: tpl.kind, label: tpl.label,
              tiers: tpl.tiers || 1, hasSpire: !!tpl.hasSpire, hasHelipad: !!tpl.hasHelipad,
              hasPool: !!tpl.hasPool, archStyle: tpl.archStyle || null, landmarkType: tpl.landmarkType || null,
              roof: tpl.roof, left: tpl.left, right: tpl.right,
              trim: tpl.trim, accent: tpl.trim, neon: tpl.neon || null, glass: !!tpl.glass
            });
            placedInDistrict++;
          }
        }
      }
    }

    // -----------------------------------------------------------------------
    // 8. STREET LAMPS, POWER POLES, LIGHTS & MOORED BOATS
    // -----------------------------------------------------------------------
    for (let y = 3700; y <= 5020; y += 180) {
      safeAddProp({ kind: 'lamp', x: 4226, y }, 6);
      safeAddProp({ kind: 'lamp', x: 4652, y }, 6);
      safeAddProp({ kind: 'lamp', x: 5568, y }, 6);
      lights.push({ x: 4226, y, r: 95, color: '#fde68a' });
      lights.push({ x: 5568, y, r: 105, color: '#ff4fa3' });
    }
    // Utility pole chains along Route 27 (west verge, split around Bocamar Bay & Route 4)
    addPoleChain([
      [1824, 1580], [1824, 1715], [1824, 1850]
    ]);
    addPoleChain([
      [1824, 2220], [1824, 2360], [1824, 2500]
    ]);
    addPoleChain([
      [1820, 2680], [1820, 2940], [1820, 3200], [1820, 3460], [1820, 3720],
      [1820, 3980], [1820, 4240], [1820, 4500], [1820, 4760], [1820, 5020], [1820, 5280]
    ]);
    // Utility pole chain along Route 4 (north verge, Port Gellhorn -> Ambrosia -> Lake Leonida)
    addPoleChain([
      [1540, 2528], [1780, 2528], [2040, 2528], [2300, 2528],
      [2560, 2528], [2820, 2528], [3080, 2528], [3340, 2528], [3600, 2528]
    ]);
    // Utility pole chain along Ambrosia South Rd (south verge)
    addPoleChain([
      [3080, 3158], [3300, 3158], [3520, 3158], [3740, 3158],
      [3960, 3158], [4180, 3158], [4400, 3158]
    ]);
    // Utility pole chains along Kalaga Scenic Hwy (north verge, split around Kalaga Alpine Lake)
    addPoleChain([
      [2580, 1196], [2820, 1196], [3060, 1196]
    ]);
    addPoleChain([
      [3480, 1196], [3720, 1196], [3960, 1196], [4200, 1196], [4440, 1196], [4620, 1196]
    ]);
    // Utility pole chain along I-97 / East Heartland corridor
    addPoleChain([
      [4496, 1600], [4496, 2000], [4496, 2400], [4496, 2800], [4496, 3200]
    ]);

    // Moored boats in Vice Bay, Port Gellhorn & Leonida Keys (strictly in open water)
    const boatCandidates = [
      { x: 5140, y: 4540, angle: 0.2, kind: 'yacht', color: '#f8fafc' },
      { x: 5220, y: 4740, angle: -0.3, kind: 'speedboat', color: '#ff4fa3' },
      { x: 5180, y: 3980, angle: 1.2, kind: 'sailboat', color: '#38bdf8' },
      { x: 1350, y: 2780, angle: 0.5, kind: 'fishing', color: '#fbbf24' },
      { x: 1320, y: 2340, angle: -0.4, kind: 'speedboat', color: '#2ee6d6' },
      { x: 2040, y: 7390, angle: 0.1, kind: 'yacht', color: '#f8fafc' },
      { x: 2820, y: 7350, angle: -0.2, kind: 'fishing', color: '#f97316' },
      { x: 4180, y: 2360, angle: 0.8, kind: 'speedboat', color: '#38bdf8' }
    ];
    for (let i = 0; i < boatCandidates.length; i++) {
      if (isWater(boatCandidates[i].x, boatCandidates[i].y)) {
        boats.push(boatCandidates[i]);
      }
    }

    // -----------------------------------------------------------------------
    // 9. RICH MULTI-SPECIES VEGETATION (100% dry land, clear of roads/buildings)
    // Species: palm, royal_palm, banyan, cypress, poinciana, bougainvillea, fern_cluster, hedge
    // -----------------------------------------------------------------------
    const rng = makeRng(20261601);

    function scatterBiome(minX, maxX, minY, maxY, count, speciesList) {
      let placed = 0;
      let attempts = 0;
      const maxAttempts = count * 8;
      while (placed < count && attempts < maxAttempts) {
        attempts++;
        const x = Math.round(minX + rng() * (maxX - minX));
        const y = Math.round(minY + rng() * (maxY - minY));
        if (getElevation(x, y) > 0) continue;
        const kind = speciesList[Math.floor(rng() * speciesList.length)];
        const scale = Math.round((0.85 + rng() * 0.35) * 100) / 100;
        if (safeAddProp({ kind, x, y, scale }, 14)) {
          placed++;
        }
      }
    }

    // Mount Kalaga Highlands: dense cypress & alpine ferns
    scatterBiome(2520, 4640, 620, 1820, 140, ['cypress', 'cypress', 'cypress', 'fern_cluster', 'banyan']);
    // Ambrosia & Lake Leonida Shores: banyan, poinciana, palm, cypress, hedge
    scatterBiome(2620, 4760, 1840, 3450, 110, ['banyan', 'poinciana', 'palm', 'cypress', 'bougainvillea', 'hedge']);
    // Port Gellhorn & Draper Island: palm, banyan, bougainvillea, poinciana
    scatterBiome(820, 2700, 1600, 4250, 115, ['palm', 'royal_palm', 'banyan', 'bougainvillea', 'poinciana', 'fern_cluster']);
    // Downtown Vice City & Vice Beach: royal_palm, palm, poinciana, bougainvillea, hedge
    scatterBiome(4060, 5880, 3220, 5500, 120, ['royal_palm', 'palm', 'poinciana', 'bougainvillea', 'hedge']);
    // Grassrivers & Hamlet Wetlands: cypress, fern_cluster, banyan, palm
    scatterBiome(1850, 4620, 4750, 6320, 130, ['cypress', 'cypress', 'fern_cluster', 'fern_cluster', 'banyan', 'palm']);
    // Southern Leonida Keys Archipelago: palm, royal_palm, bougainvillea, poinciana, banyan
    scatterBiome(1480, 4600, 6400, 7300, 95, ['palm', 'royal_palm', 'bougainvillea', 'poinciana', 'banyan']);

    // Storytelling exterior props around farms, trailer parks, docks & campgrounds
    // (strictly clear of roads, interiors, doorways & other props)
    function isPointClearOfDoorways(x, y, pad) {
      const dPad = pad || 28;
      for (let i = 0; i < interiors.length; i++) {
        const inter = interiors[i];
        if (!inter || !Array.isArray(inter.doors)) continue;
        for (let j = 0; j < inter.doors.length; j++) {
          const geom = getInteriorDoorGeometry(inter, inter.doors[j], 'perimeter', null);
          if (Math.hypot(x - geom.x, y - geom.y) < dPad) return false;
        }
      }
      return true;
    }

    function scatterStoryProps(minX, maxX, minY, maxY, count, propKinds, minSpacing) {
      const spacing = minSpacing || 24;
      const spacingSq = spacing * spacing;
      let placed = 0;
      let attempts = 0;
      const maxAttempts = count * 14;
      while (placed < count && attempts < maxAttempts) {
        attempts++;
        const x = Math.round(minX + rng() * (maxX - minX));
        const y = Math.round(minY + rng() * (maxY - minY));
        if (getElevation(x, y) > 0) continue;
        if (!isPointClearForProp(x, y, 16)) continue;
        if (!isPointClearOfDoorways(x, y, 32)) continue;
        let tooClose = false;
        for (let i = props.length - 1; i >= 0; i--) {
          const p = props[i];
          const dx = x - p.x;
          const dy = y - p.y;
          if (dx * dx + dy * dy < spacingSq) {
            tooClose = true;
            break;
          }
        }
        if (tooClose) continue;
        const kind = propKinds[Math.floor(rng() * propKinds.length)];
        const scale = Math.round((0.9 + rng() * 0.22) * 100) / 100;
        const rot = Math.round((rng() * 0.6 - 0.3) * 100) / 100;
        props.push({ kind, x, y, scale, rot });
        placed++;
      }
    }

    // Farms: McKittrick Strawberry Farm (North Kelly County) & Ambrosia Agricultural Heartland
    scatterStoryProps(1960, 2260, 1410, 1660, 16, ['wood_fence', 'ext_crate', 'ext_barrel', 'pallet', 'wheelbarrow', 'mailbox'], 22);
    scatterStoryProps(2740, 3680, 1980, 3260, 32, ['wood_fence', 'ext_crate', 'ext_barrel', 'pallet', 'wheelbarrow', 'mailbox'], 28);
    // Trailer Parks & Rural Residential Yards: Gator Keys Trailer Park & Yorktown
    scatterStoryProps(2500, 3020, 6960, 7250, 20, ['wood_fence', 'mailbox', 'ext_barrel', 'ext_crate', 'wheelbarrow', 'playground'], 24);
    scatterStoryProps(1680, 2180, 1580, 1860, 12, ['wood_fence', 'mailbox', 'wheelbarrow', 'ext_barrel', 'playground'], 26);
    // Docks & Marinas: Port Gellhorn Docks, Port Vice Cargo Island, Vice Harbor & Key Lento Marina
    scatterStoryProps(1480, 1820, 2240, 2520, 16, ['ext_crate', 'ext_barrel', 'pallet', 'wood_fence'], 22);
    scatterStoryProps(5000, 5240, 4940, 5240, 18, ['ext_crate', 'ext_barrel', 'pallet'], 22);
    scatterStoryProps(1980, 2230, 7060, 7280, 12, ['ext_crate', 'ext_barrel', 'pallet', 'wood_fence'], 22);
    // Campgrounds & Park Clearings: Mount Kalaga National Park, Grassrivers & Vice City Community Parks
    scatterStoryProps(2620, 4460, 740, 1760, 24, ['wood_fence', 'ext_crate', 'ext_barrel', 'wheelbarrow', 'playground'], 32);
    scatterStoryProps(2150, 3680, 5150, 6160, 16, ['wood_fence', 'ext_barrel', 'ext_crate', 'pallet'], 32);
    scatterStoryProps(4080, 4880, 4280, 5080, 10, ['playground', 'mailbox', 'wood_fence'], 36);

    // Mount Kalaga Elevated Terraces (z = 20, 36, 48): curated cypress trees & rocky boulders clear of all ramps/corridors
    const kalagaTerraceProps = [
      // Summit Terrace (z = 48)
      { kind: 'cypress', x: 3892, y: 952, z: 48, scale: 0.92 },
      { kind: 'boulder', x: 3812, y: 1024, z: 48, scale: 0.95 },
      { kind: 'cypress', x: 3882, y: 1026, z: 48, scale: 0.88 },
      // Upper Highlands Terrace (z = 36)
      { kind: 'cypress', x: 3756, y: 936, z: 36, scale: 1.05 },
      { kind: 'boulder', x: 3754, y: 992, z: 36, scale: 1.00 },
      { kind: 'cypress', x: 3758, y: 1052, z: 36, scale: 0.98 },
      { kind: 'cypress', x: 3930, y: 924, z: 36, scale: 0.95 },
      { kind: 'boulder', x: 4066, y: 926, z: 36, scale: 0.92 },
      // Lower Foothills Terrace (z = 20)
      { kind: 'cypress', x: 3696, y: 910, z: 20, scale: 1.12 },
      { kind: 'boulder', x: 3694, y: 980, z: 20, scale: 1.05 },
      { kind: 'cypress', x: 3698, y: 1055, z: 20, scale: 1.08 },
      { kind: 'cypress', x: 3745, y: 1112, z: 20, scale: 1.02 },
      { kind: 'boulder', x: 3972, y: 1112, z: 20, scale: 0.98 },
      { kind: 'cypress', x: 4045, y: 1110, z: 20, scale: 1.06 },
      { kind: 'cypress', x: 3860, y: 894, z: 20, scale: 1.04 }
    ];
    for (let i = 0; i < kalagaTerraceProps.length; i++) {
      safeAddProp(kalagaTerraceProps[i], 10);
    }

    // -----------------------------------------------------------------------
    // 7C. PHASE 2 GTA 6 STORY & SIDE-MISSION LANDMARK STRUCTURES
    // -----------------------------------------------------------------------
    const phase2Landmarks = [
      // Key Lento: Jason's House, Shirley's House, Kenton's Dive Shop
      { x: 1795, y: 6700, w: 76, d: 54, h: 28, kind: 'house', label: "JASON'S HOUSE", name: "Jason's Keys House", archStyle: 'stilt_house', roof: '#0284c7', left: '#fef3c7', right: '#fffbeb', trim: '#2ee6d6', accent: '#f59e0b', neon: null, glass: false },
      { x: 1915, y: 6745, w: 74, d: 52, h: 26, kind: 'house', label: "SHIRLEY'S HOUSE", name: "Shirley's House", archStyle: 'stilt_house', roof: '#b4533c', left: '#fde68a', right: '#fef3c7', trim: '#f97316', accent: '#22c55e', neon: null, glass: false },
      { x: 2140, y: 7135, w: 76, d: 54, h: 32, kind: 'boathouse', label: "KENTON'S DIVE SHOP", name: "Kenton's Dive Shop", archStyle: 'stilt_house', roof: '#0369a1', left: '#e0f2fe', right: '#f0f9ff', trim: '#06b6d4', accent: '#facc15', neon: '#2ee6d6', glass: false },
      // North Kelly County: McKittrick Strawberry Farm & Thrillbilly Mud Club
      { x: 2040, y: 1450, w: 120, d: 74, h: 40, kind: 'warehouse', label: 'MCKITTRICK FARM', name: 'McKittrick Strawberry Farm', roof: '#991b1b', left: '#dc2626', right: '#ef4444', trim: '#f8fafc', accent: '#facc15', neon: null, glass: false },
      { x: 2240, y: 1720, w: 112, d: 70, h: 38, kind: 'tavern', label: 'THRILLBILLY MUD CLUB', name: 'Thrillbilly Mud Club', roof: '#78350f', left: '#b45309', right: '#d97706', trim: '#facc15', accent: '#ef4444', neon: '#f97316', glass: false },
      // West Vice City & Crosstown Vice City: Randy's Garage, Nine1Nine Club, VYB Venue
      { x: 3920, y: 3600, w: 110, d: 70, h: 42, kind: 'spray', label: "RANDY'S GARAGE", name: "Randy's Exotic Car Garage", roof: '#1e293b', left: '#cbd5e1', right: '#e2e8f0', trim: '#a855f7', accent: '#2ee6d6', neon: '#a855f7', glass: true },
      { x: 4650, y: 4860, w: 112, d: 70, h: 44, kind: 'club', label: 'NINE1NINE CLUB', name: 'Nine1Nine Strip Club', roof: '#1e1b4b', left: '#312e81', right: '#4338ca', trim: '#ec4899', accent: '#ff4fa3', neon: '#ff4fa3', glass: true },
      { x: 4830, y: 3420, w: 112, d: 70, h: 52, kind: 'club', label: 'VYB CONCERT VENUE', name: 'VYB Concert Venue', roof: '#0f172a', left: '#1e293b', right: '#334155', trim: '#2ee6d6', accent: '#ff4fa3', neon: '#2ee6d6', glass: true },
      // Lake Leonida NW Shore: Freddie's Bunker
      { x: 3560, y: 1920, w: 108, d: 72, h: 34, kind: 'warehouse', label: "FREDDIE'S BUNKER", name: "Freddie's Survivalist Bunker", roof: '#3f6212', left: '#475569', right: '#64748b', trim: '#f97316', accent: '#84cc16', neon: null, glass: false },
      // Mount Kalaga / Lummox County: Bret Vogel's Killtelligence Hunting HQ
      { x: 4200, y: 720, w: 104, d: 66, h: 30, kind: 'house', label: 'KILLTELLIGENCE HQ', name: "Bret's Killtelligence Hunting HQ", archStyle: 'cabin', roof: '#365314', left: '#78350f', right: '#92400e', trim: '#4ade80', accent: '#facc15', neon: null, glass: false },
      // Bellville / Leonard County: Andy's Cellerica House
      { x: 4390, y: 1900, w: 94, d: 62, h: 34, kind: 'house', label: 'CELLERICA HOUSE', name: "Andy's Cellerica House", roof: '#0f766e', left: '#f1f5f9', right: '#ffffff', trim: '#14b8a6', accent: '#facc15', neon: '#2ee6d6', glass: true },
      // South VCIA Highway: Dodos Rising Protest Spot
      { x: 3720, y: 5285, w: 88, d: 56, h: 28, kind: 'shop', label: 'DODOS RISING', name: 'South VCIA Protest Spot', roof: '#166534', left: '#fef3c7', right: '#fffbeb', trim: '#22c55e', accent: '#facc15', neon: '#4ade80', glass: false },
      // Ocean Beach: Y Hotel & Pool Bar
      { x: 5380, y: 3800, w: 130, d: 84, h: 86, kind: 'motel', label: 'Y HOTEL & POOL BAR', name: 'Y Hotel & Pool Bar', archStyle: 'art_deco', hasPool: true, roof: '#0ea5e9', left: '#fdf2f8', right: '#ffffff', trim: '#ff4fa3', accent: '#2ee6d6', neon: '#ff4fa3', glass: true }
    ];
    for (let i = 0; i < phase2Landmarks.length; i++) {
      addBuilding(phase2Landmarks[i]);
    }
    // Moored jetski off Kenton's Dive Shop waterfront
    boats.push({ x: 2285, y: 7175, w: 28, d: 12, angle: -0.2, color: '#06b6d4', accent: '#facc15', label: "KENTON'S SEASHARK" });
    // Clear grass airstrip strip south of McKittrick Farm & dirt/mud loop at Thrillbilly Mud Club
    zones.push({ name: 'MCKITTRICK AIRSTRIP', x: 2040, y: 1545, w: 280, h: 52, color: '#65a30d', border: '#84cc16' });
    zones.push({ name: 'THRILLBILLY MUD LOOP', x: 2220, y: 1810, w: 220, h: 130, color: '#78350f', border: '#a16207' });
    // Fenced perimeter around Freddie's Bunker compound
    lowWalls.push(
      { x: 3546, y: 1906, w: 136, d: 6, h: 18, color: '#475569' },
      { x: 3546, y: 1906, w: 6, d: 96, h: 18, color: '#475569' },
      { x: 3676, y: 1906, w: 6, d: 96, h: 18, color: '#475569' }
    );


    // -----------------------------------------------------------------------
    // 8. WAVE 1 ENHANCEMENTS: GRASSRIVERS SETTLEMENTS, SUPERYACHTS,
    //    URBAN FEATURES, HIGHWAY GANTRIES, BILLBOARDS & LIVING WILDLIFE
    // -----------------------------------------------------------------------

    // 8A. Grassrivers Regional Density (stilt fish camps, airboat docks, gator outposts, shanties)
    const grassriversBuildings = [
      // Grassrivers Airboat Tours Lodge & Docks
      { x: 3450, y: 5180, w: 86, d: 62, h: 38, kind: 'boathouse', label: 'GRASSRIVERS AIRBOAT LODGE', archStyle: 'cabin', style: 'airboat_lodge', roof: '#4d7c0f', left: '#854d0e', right: '#a16207', trim: '#facc15', accent: '#22c55e', neon: '#facc15', glass: false },
      { x: 3250, y: 5180, w: 68, d: 48, h: 28, kind: 'boathouse', label: 'SWAMP AIRBOAT DOCK', archStyle: 'stilt_house', style: 'airboat_dock', roof: '#64748b', left: '#78350f', right: '#92400e', trim: '#22c55e', accent: '#f59e0b', neon: null, glass: false },
      { x: 3650, y: 5480, w: 64, d: 46, h: 30, kind: 'boathouse', label: 'CYPRESS AIRBOAT SHACK', archStyle: 'stilt_house', style: 'airboat_dock', roof: '#57534e', left: '#92400e', right: '#b45309', trim: '#84cc16', accent: '#facc15', neon: null, glass: false },
      // Gator Sanctuary Outposts
      { x: 2850, y: 5180, w: 80, d: 58, h: 36, kind: 'house', label: 'GATOR SANCTUARY OUTPOST', archStyle: 'cabin', style: 'gator_outpost', roof: '#3f6212', left: '#713f12', right: '#854d0e', trim: '#4ade80', accent: '#facc15', neon: '#4ade80', glass: false },
      { x: 3050, y: 5500, w: 72, d: 52, h: 34, kind: 'house', label: 'GATOR RANGER STATION', archStyle: 'cabin', style: 'gator_outpost', roof: '#365314', left: '#78350f', right: '#92400e', trim: '#84cc16', accent: '#f59e0b', neon: null, glass: false },
      { x: 2250, y: 5500, w: 66, d: 48, h: 32, kind: 'house', label: 'WEST MARSH SANCTUARY', archStyle: 'cabin', style: 'gator_outpost', roof: '#4d7c0f', left: '#6b4c35', right: '#8c6239', trim: '#22c55e', accent: '#facc15', neon: null, glass: false },
      // Stilt Fish Camps
      { x: 2050, y: 5020, w: 58, d: 44, h: 28, kind: 'house', label: 'CYPRESS FISH CAMP', archStyle: 'stilt_house', style: 'stilt_camp', roof: '#6b7280', left: '#a16207', right: '#b45309', trim: '#d6c7a9', accent: '#2a9d8f', neon: null, glass: false },
      { x: 2250, y: 5020, w: 52, d: 40, h: 26, kind: 'house', label: 'BAYOU STILT CAMP', archStyle: 'stilt_house', style: 'stilt_camp', roof: '#57534e', left: '#854d0e', right: '#a16207', trim: '#f59e0b', accent: '#22c55e', neon: null, glass: false },
      { x: 2450, y: 5020, w: 62, d: 46, h: 30, kind: 'house', label: 'CATFISH COVE STILTS', archStyle: 'stilt_house', style: 'stilt_camp', roof: '#4b5563', left: '#92400e', right: '#b45309', trim: '#2ee6d6', accent: '#f59e0b', neon: null, glass: false },
      { x: 2850, y: 5020, w: 56, d: 42, h: 28, kind: 'house', label: 'SAWGRASS FISH CAMP', archStyle: 'stilt_house', style: 'stilt_camp', roof: '#64748b', left: '#78350f', right: '#92400e', trim: '#84cc16', accent: '#facc15', neon: null, glass: false },
      { x: 3050, y: 5020, w: 64, d: 46, h: 32, kind: 'house', label: 'MANGROVE STILT LODGE', archStyle: 'stilt_house', style: 'stilt_camp', roof: '#3f6212', left: '#a16207', right: '#ca8a04', trim: '#d6c7a9', accent: '#22c55e', neon: null, glass: false },
      { x: 3250, y: 5020, w: 50, d: 38, h: 26, kind: 'house', label: 'TIDEWATER STILT SHACK', archStyle: 'stilt_house', style: 'stilt_camp', roof: '#6b7280', left: '#8c6239', right: '#a67c52', trim: '#2a9d8f', accent: '#f59e0b', neon: null, glass: false },
      // Bait-and-Tackle Shanties
      { x: 2050, y: 5180, w: 54, d: 42, h: 26, kind: 'shop', label: 'BUBBA BAIT & TACKLE', archStyle: 'cabin', style: 'bait_shanty', roof: '#7c2d12', left: '#c2b280', right: '#d6c7a9', trim: '#f59e0b', accent: '#2a9d8f', neon: '#facc15', glass: false },
      { x: 2250, y: 5180, w: 46, d: 36, h: 24, kind: 'shop', label: 'SWAMP SHINER BAIT', archStyle: 'cabin', style: 'bait_shanty', roof: '#57534e', left: '#b5a27a', right: '#cbb994', trim: '#22c55e', accent: '#facc15', neon: null, glass: false },
      { x: 3050, y: 5180, w: 60, d: 44, h: 28, kind: 'shop', label: 'GLADES TACKLE SHANTY', archStyle: 'cabin', style: 'bait_shanty', roof: '#64748b', left: '#a68a64', right: '#bfa580', trim: '#38bdf8', accent: '#f59e0b', neon: null, glass: false },
      { x: 3450, y: 5340, w: 52, d: 40, h: 26, kind: 'shop', label: 'WATSON BAY BAIT SHOP', archStyle: 'cabin', style: 'bait_shanty', roof: '#7c2d12', left: '#d6c7a9', right: '#e7dcc4', trim: '#2a9d8f', accent: '#f59e0b', neon: '#2ee6d6', glass: false },
      // Hamlet & Watson Bay Riverside Shacks
      { x: 2050, y: 5340, w: 48, d: 38, h: 26, kind: 'house', label: 'DELTA RIVERSIDE SHACK', archStyle: 'stilt_house', style: 'riverside_shack', roof: '#6b7280', left: '#78350f', right: '#92400e', trim: '#a3e635', accent: '#f59e0b', neon: null, glass: false },
      { x: 2050, y: 5500, w: 44, d: 36, h: 24, kind: 'house', label: 'CYPRESS BEND SHACK', archStyle: 'stilt_house', style: 'riverside_shack', roof: '#57534e', left: '#854d0e', right: '#a16207', trim: '#d6c7a9', accent: '#22c55e', neon: null, glass: false },
      { x: 2050, y: 5660, w: 50, d: 40, h: 26, kind: 'house', label: 'GULF MARSH CABIN', archStyle: 'stilt_house', style: 'riverside_shack', roof: '#4b5563', left: '#6b4c35', right: '#8c6239', trim: '#2a9d8f', accent: '#facc15', neon: null, glass: false },
      { x: 2250, y: 5820, w: 56, d: 42, h: 28, kind: 'house', label: 'HAMLET CREEK SHACK', archStyle: 'stilt_house', style: 'riverside_shack', roof: '#4d7c0f', left: '#78350f', right: '#92400e', trim: '#f59e0b', accent: '#22c55e', neon: null, glass: false },
      { x: 2450, y: 5820, w: 62, d: 44, h: 30, kind: 'house', label: 'WATSON CREEK CABIN', archStyle: 'cabin', style: 'riverside_shack', roof: '#3f6212', left: '#854d0e', right: '#a16207', trim: '#84cc16', accent: '#f59e0b', neon: null, glass: false },
      { x: 3050, y: 5820, w: 68, d: 48, h: 32, kind: 'house', label: 'GRASSRIVERS BOATSHED', archStyle: 'stilt_house', style: 'riverside_shack', roof: '#64748b', left: '#92400e', right: '#b45309', trim: '#2ee6d6', accent: '#facc15', neon: null, glass: false },
      { x: 2250, y: 5980, w: 54, d: 40, h: 26, kind: 'house', label: 'SOUTH DELTA FISH SHACK', archStyle: 'stilt_house', style: 'stilt_camp', roof: '#57534e', left: '#713f12', right: '#854d0e', trim: '#d6c7a9', accent: '#2a9d8f', neon: null, glass: false }
    ];
    for (let i = 0; i < grassriversBuildings.length; i++) {
      addBuilding(grassriversBuildings[i]);
    }

    // 8B. Moored Superyachts (World.waterLandmarks expansion — keeps LEONIDA PRINCESS intact)
    const superyachts = [
      { x: 5110, y: 4050, w: 86, d: 24, h: 26, kind: 'yacht', landmarkType: 'yacht', allowWater: true, name: 'SS Vice Mirage', label: 'SS VICE MIRAGE', accentColor: '#ff4fa3', roof: '#f8fafc', left: '#e2e8f0', right: '#ffffff', trim: '#ff4fa3', accent: '#ff4fa3', neon: '#ff4fa3', glass: true },
      { x: 5110, y: 4520, w: 92, d: 26, h: 28, kind: 'yacht', landmarkType: 'yacht', allowWater: true, name: 'Leonida Royale', label: 'LEONIDA ROYALE', accentColor: '#2ee6d6', roof: '#f8fafc', left: '#dbeafe', right: '#ffffff', trim: '#2ee6d6', accent: '#2ee6d6', neon: '#2ee6d6', glass: true },
      { x: 5980, y: 4280, w: 88, d: 26, h: 26, kind: 'yacht', landmarkType: 'yacht', allowWater: true, name: 'Ocean Drifter', label: 'OCEAN DRIFTER', accentColor: '#38bdf8', roof: '#f8fafc', left: '#e2e8f0', right: '#ffffff', trim: '#38bdf8', accent: '#38bdf8', neon: '#38bdf8', glass: true },
      { x: 2300, y: 6880, w: 74, d: 22, h: 22, kind: 'yacht', landmarkType: 'yacht', allowWater: true, name: 'Key Lento Marlin', label: 'KEY LENTO MARLIN', accentColor: '#f59e0b', roof: '#fefce8', left: '#e2e8f0', right: '#ffffff', trim: '#f59e0b', accent: '#f59e0b', neon: '#facc15', glass: true },
      { x: 5060, y: 3390, w: 82, d: 24, h: 24, kind: 'yacht', landmarkType: 'yacht', allowWater: true, name: 'Bayside Eclipse', label: 'BAYSIDE ECLIPSE', accentColor: '#a855f7', roof: '#f8fafc', left: '#e2e8f0', right: '#ffffff', trim: '#a855f7', accent: '#a855f7', neon: '#a855f7', glass: true }
    ];
    for (let i = 0; i < superyachts.length; i++) {
      addBuilding(superyachts[i]);
    }

    // 8C. Curated Urban Features (24 regional set-pieces across all 6 regions)
    const curatedUrbanFeatures = [
      // 3 Streetball Courts (Vice City Downtown / Little Cuba / Port Gellhorn)
      { id: 'uf_bball_downtown', type: 'basketball_court', x: 4410, y: 4110, w: 74, d: 46, accentColor: '#ff4fa3', label: 'DOWNTOWN STREETBALL COURT' },
      { id: 'uf_bball_little_cuba', type: 'basketball_court', x: 4240, y: 4860, w: 74, d: 46, accentColor: '#2ee6d6', label: 'LITTLE CUBA COURTS' },
      { id: 'uf_bball_port_gellhorn', type: 'basketball_court', x: 1960, y: 2800, w: 74, d: 46, accentColor: '#f97316', label: 'PORT GELLHORN REC COURT' },
      // 2 Beachfront Sand Volleyball Courts (Ocean Beach)
      { id: 'uf_vball_ocean_north', type: 'volleyball_court', x: 5855, y: 3750, w: 56, d: 36, label: 'OCEAN BEACH VOLLEYBALL NORTH' },
      { id: 'uf_vball_ocean_south', type: 'volleyball_court', x: 5855, y: 4480, w: 56, d: 36, label: 'OCEAN BEACH VOLLEYBALL SOUTH' },
      // 2 Civic Fountain Plazas (Downtown Bayside Promenade & Starfish Island Plaza)
      { id: 'uf_plaza_bayside', type: 'fountain_plaza', x: 4830, y: 3550, w: 76, d: 76, r: 22, label: 'BAYSIDE PROMENADE PLAZA' },
      { id: 'uf_plaza_starfish', type: 'fountain_plaza', x: 5240, y: 4230, w: 32, d: 32, r: 11, label: 'STARFISH ISLAND PLAZA' },
      // 4 Striped Beach Cabana / Lounger Clusters (Ocean Beach & Leonida Keys)
      { id: 'uf_cabanas_ocean_north', type: 'beach_cabanas', x: 5850, y: 3540, w: 54, d: 96, count: 6, stripeColor: '#ff4fa3', label: 'OCEAN BEACH NORTH CABANAS' },
      { id: 'uf_cabanas_ocean_south', type: 'beach_cabanas', x: 5850, y: 4900, w: 54, d: 96, count: 6, stripeColor: '#2ee6d6', label: 'OCEAN BEACH SOUTH CABANAS' },
      { id: 'uf_cabanas_bahia_honda', type: 'beach_cabanas', x: 4410, y: 6460, w: 86, d: 46, count: 5, stripeColor: '#f59e0b', label: 'BAHIA HONDA KEY CABANAS' },
      { id: 'uf_cabanas_catalan_key', type: 'beach_cabanas', x: 3510, y: 6740, w: 86, d: 46, count: 5, stripeColor: '#38bdf8', label: 'CATALAN KEY BEACH CABANAS' },
      // 1 Tisha-Wocka / Port Gellhorn Flea Market
      { id: 'uf_flea_market_gellhorn', type: 'flea_market', x: 2320, y: 2310, w: 128, d: 92, cols: 4, rows: 3, label: 'TISHA-WOCKA FLEA MARKET' },
      // 3 Wilderness Campgrounds (2 Mount Kalaga National Park, 1 Grassrivers)
      { id: 'uf_camp_kalaga_west', type: 'campground', x: 2680, y: 860, w: 110, d: 84, label: 'KALAGA WEST RIDGE CAMPGROUND' },
      { id: 'uf_camp_kalaga_east', type: 'campground', x: 4120, y: 860, w: 110, d: 84, label: 'KALAGA PINE CREEK CAMPGROUND' },
      { id: 'uf_camp_grassrivers', type: 'campground', x: 2640, y: 5150, w: 104, d: 78, label: 'GRASSRIVERS CYPRESS CAMP' },
      // 5 Waterfront Piers & Marina Finger-Docks
      { id: 'uf_pier_ocean_beach', type: 'wooden_pier', x: 5880, y: 4220, w: 96, d: 28, dir: 'east', label: 'OCEAN BEACH PIER' },
      { id: 'uf_pier_vice_harbor', type: 'wooden_pier', x: 4940, y: 4520, w: 92, d: 32, dir: 'east', label: 'VICE HARBOR MARINA' },
      { id: 'uf_pier_bayside_marina', type: 'wooden_pier', x: 4950, y: 3840, w: 88, d: 30, dir: 'east', label: 'BAYSIDE MARINA' },
      { id: 'uf_pier_port_gellhorn', type: 'wooden_pier', x: 1360, y: 2746, w: 110, d: 28, dir: 'west', label: 'PORT GELLHORN PIER' },
      { id: 'uf_pier_key_lento', type: 'wooden_pier', x: 1886, y: 7275, w: 28, d: 94, dir: 'south', label: 'KEY LENTO DOCK' },
      // 4 Raised Cypress Swamp Boardwalks (Grassrivers)
      { id: 'uf_boardwalk_gr_west', type: 'boardwalk', x: 2100, y: 5740, w: 120, d: 26, label: 'CYPRESS MARSH BOARDWALK' },
      { id: 'uf_boardwalk_gr_gator', type: 'boardwalk', x: 2800, y: 5500, w: 26, d: 115, label: 'GATOR TRAIL BOARDWALK' },
      { id: 'uf_boardwalk_gr_airboat', type: 'boardwalk', x: 3290, y: 5350, w: 118, d: 26, label: 'AIRBOAT LANDING BOARDWALK' },
      { id: 'uf_boardwalk_gr_overlook', type: 'boardwalk', x: 3340, y: 5840, w: 112, d: 26, label: 'GRASSRIVERS OVERLOOK WALK' },
      // Wave 2: 4 Container Yards (Port Vice & Port Gellhorn docks)
      { id: 'uf_cy_port_vice_south', type: 'container_yard', x: 5030, y: 5226, w: 120, d: 28, rows: 2, cols: 4, label: 'PORT VICE SOUTH QUAY YARD' },
      { id: 'uf_cy_port_vice_harbor', type: 'container_yard', x: 4830, y: 5200, w: 86, d: 48, rows: 3, cols: 3, label: 'PORT VICE HARBOR STACKS' },
      { id: 'uf_cy_gellhorn_north', type: 'container_yard', x: 1530, y: 2340, w: 78, d: 86, rows: 4, cols: 3, label: 'PORT GELLHORN NORTH DOCKS' },
      { id: 'uf_cy_gellhorn_south', type: 'container_yard', x: 1760, y: 2945, w: 84, d: 78, rows: 3, cols: 3, label: 'PORT GELLHORN FREIGHT YARD' },
      // Wave 2: 6 Sidewalk Cafes (Ocean Beach / Ocean Drive, Downtown Bayside, Little Cuba, Port Gellhorn)
      { id: 'uf_cafe_ocean_dr_mid', type: 'sidewalk_cafe', x: 5536, y: 4120, w: 36, d: 56, awningColor: '#ff4fa3', label: 'OCEAN DRIVE ART DECO CAFE' },
      { id: 'uf_cafe_ocean_dr_south', type: 'sidewalk_cafe', x: 5536, y: 4820, w: 36, d: 56, awningColor: '#2ee6d6', label: 'SOUTH BEACH BISTRO' },
      { id: 'uf_cafe_ocean_dr_east', type: 'sidewalk_cafe', x: 5672, y: 5020, w: 36, d: 56, awningColor: '#f59e0b', label: 'PALM TERRACE CAFE' },
      { id: 'uf_cafe_bayside', type: 'sidewalk_cafe', x: 4830, y: 4050, w: 42, d: 54, awningColor: '#38bdf8', label: 'BAYSIDE ESPRESSO PATIO' },
      { id: 'uf_cafe_little_cuba', type: 'sidewalk_cafe', x: 4332, y: 4844, w: 48, d: 34, awningColor: '#ef4444', label: 'CAFE HABANA VENTANITA' },
      { id: 'uf_cafe_port_gellhorn', type: 'sidewalk_cafe', x: 1955, y: 2655, w: 54, d: 38, awningColor: '#f97316', label: 'GELLHORN STRIP DINER PATIO' },
      // Wave 2: 4 Iconic District Welcome Neon Arches
      { id: 'uf_arch_ocean_beach', type: 'neon_arch', x: 5622, y: 3560, span: 96, axis: 'x', h: 42, title: 'OCEAN BEACH', subtitle: 'VICE CITY', neonColor: '#ff4fa3', accentColor: '#2ee6d6' },
      { id: 'uf_arch_little_cuba', type: 'neon_arch', x: 4420, y: 4695, span: 82, axis: 'y', h: 42, title: 'LITTLE CUBA', subtitle: 'CALLE OCHO', neonColor: '#f59e0b', accentColor: '#ef4444' },
      { id: 'uf_arch_port_gellhorn', type: 'neon_arch', x: 1800, y: 2596, span: 104, axis: 'y', h: 42, title: 'PORT GELLHORN', subtitle: 'WEST COAST', neonColor: '#f97316', accentColor: '#facc15' },
      { id: 'uf_arch_leonida_keys', type: 'neon_arch', x: 4364, y: 6165, span: 80, axis: 'x', h: 42, title: 'LEONIDA KEYS', subtitle: 'US-1 SOUTH', neonColor: '#2ee6d6', accentColor: '#38bdf8' }
    ];
    for (let i = 0; i < curatedUrbanFeatures.length; i++) {
      urbanFeatures.push(curatedUrbanFeatures[i]);
    }

    // 8D. Overhead Interstate Sign Gantries (12 gantries straddling real highways)
    const curatedGantries = [
      { id: 'gantry_i97_kalaga', x: 4580, y: 1760, span: 132, axis: 'x', h: 52, signs: [{ title: 'MOUNT KALAGA', subtitle: 'NATIONAL PARK', route: 'I-97 N', arrow: 'straight' }, { title: 'BELLVILLE', subtitle: 'EXIT 42', route: 'RT-14', arrow: 'right' }] },
      { id: 'gantry_i97_ambrosia', x: 4580, y: 2920, span: 132, axis: 'x', h: 52, signs: [{ title: 'AMBROSIA', subtitle: 'LAKE LEONIDA', route: 'RT-4 W', arrow: 'left' }, { title: 'VICE CITY', subtitle: 'DOWNTOWN', route: 'I-97 S', arrow: 'straight' }] },
      { id: 'gantry_i97_downtown', x: 4580, y: 3540, span: 132, axis: 'x', h: 52, signs: [{ title: 'DOWNTOWN VICE', subtitle: 'BAYSIDE', route: 'I-97 S', arrow: 'straight' }, { title: 'VICE BEACH', subtitle: 'VENETIAN CSWY', route: 'EXIT 18', arrow: 'left' }] },
      { id: 'gantry_i97_south', x: 4580, y: 5340, span: 132, axis: 'x', h: 52, signs: [{ title: 'HAMLET / KEYS', subtitle: 'OVERSEAS HWY', route: 'US-1 S', arrow: 'straight' }, { title: 'STOCKYARD', subtitle: 'PORT VICE', route: 'EXIT 6', arrow: 'right' }] },
      { id: 'gantry_i404_vcia', x: 3820, y: 4360, span: 132, axis: 'y', h: 52, signs: [{ title: 'VCIA AIRPORT', subtitle: 'TERMINALS A-C', route: 'EXIT 11', arrow: 'right' }, { title: 'PORT GELLHORN', subtitle: 'GRASSRIVERS', route: 'I-404 W', arrow: 'straight' }] },
      { id: 'gantry_i404_grassrivers', x: 2880, y: 4360, span: 132, axis: 'y', h: 52, signs: [{ title: 'GRASSRIVERS', subtitle: 'AIRBOAT TOURS', route: 'I-404 W', arrow: 'left' }, { title: 'VICE CITY', subtitle: 'OCEAN BEACH', route: 'I-404 E', arrow: 'straight' }] },
      { id: 'gantry_i404_starfish', x: 4840, y: 4360, span: 132, axis: 'y', h: 52, signs: [{ title: 'STARFISH ISLAND', subtitle: 'OCEAN BEACH', route: 'I-404 E', arrow: 'straight' }, { title: 'VICE HARBOR', subtitle: 'CRUISE PORT', route: 'EXIT 2', arrow: 'right' }] },
      { id: 'gantry_venetian_cswy', x: 4840, y: 3686, span: 84, axis: 'y', h: 52, signs: [{ title: 'VENETIAN ISLES', subtitle: 'NORTH BEACH', route: 'CSWY E', arrow: 'straight' }] },
      { id: 'gantry_us1_hamlet', x: 4364, y: 6080, span: 80, axis: 'x', h: 52, signs: [{ title: 'LEONIDA KEYS', subtitle: 'BAHIA HONDA', route: 'US-1 S', arrow: 'straight' }] },
      { id: 'gantry_us1_keys', x: 2760, y: 7023, span: 78, axis: 'y', h: 52, signs: [{ title: 'KEY LENTO', subtitle: 'MARINA & STRIP', route: 'US-1 W', arrow: 'straight' }] },
      { id: 'gantry_route4_gellhorn', x: 2200, y: 2596, span: 104, axis: 'y', h: 52, signs: [{ title: 'PORT GELLHORN', subtitle: 'DRAPER ISLAND', route: 'RT-4 W', arrow: 'straight' }, { title: 'AMBROSIA', subtitle: 'LAKE LEONIDA', route: 'RT-4 E', arrow: 'right' }] },
      { id: 'gantry_kalaga_corridor', x: 3860, y: 1259, span: 90, axis: 'y', h: 52, signs: [{ title: 'MOUNT KALAGA', subtitle: 'SCENIC BYWAY', route: 'HWY 9', arrow: 'straight' }] }
    ];
    for (let i = 0; i < curatedGantries.length; i++) {
      highwayGantries.push(curatedGantries[i]);
    }

    // 8E. Iconic Vice City & Leonida Roadside Neon Billboards (14 billboards)
    const curatedBillboards = [
      { id: 'bb_visit_leonida', x: 5545, y: 3620, w: 66, h: 46, boardH: 22, angle: 'ns', title: 'VISIT LEONIDA', subtitle: 'SUN, SIN & SWAMPS', bgColor: '#0f172a', accentColor: '#ff4fa3', textColor: '#f8fafc' },
      { id: 'bb_jack_of_hearts', x: 5685, y: 4220, w: 66, h: 46, boardH: 22, angle: 'ns', title: 'JACK OF HEARTS', subtitle: 'OPEN LATE ON OCEAN DR', bgColor: '#1e1b4b', accentColor: '#ec4899', textColor: '#fdf2f8' },
      { id: 'bb_vice_city_lights', x: 5685, y: 4730, w: 66, h: 46, boardH: 22, angle: 'ns', title: 'VICE CITY LIGHTS', subtitle: 'NEON NIGHTS SINCE 86', bgColor: '#170d2e', accentColor: '#2ee6d6', textColor: '#f0fdfa' },
      { id: 'bb_real_dimez', x: 4830, y: 3600, w: 66, h: 46, boardH: 22, angle: 'ew', title: 'REAL DIMEZ LIVE', subtitle: 'TONIGHT AT VYB ARENA', bgColor: '#2e1065', accentColor: '#f472b6', textColor: '#fef08a' },
      { id: 'bb_boobie_ike', x: 4830, y: 4250, w: 66, h: 46, boardH: 22, angle: 'ew', title: 'BOOBIE IKE REALTY', subtitle: 'OWN VICE CITY TODAY', bgColor: '#0c4a6e', accentColor: '#facc15', textColor: '#ffffff' },
      { id: 'bb_sprunk_xtreme', x: 4240, y: 4255, w: 66, h: 46, boardH: 22, angle: 'ew', title: 'SPRUNK XTREME', subtitle: 'THE ESSENCE OF LIFE', bgColor: '#052e16', accentColor: '#22c55e', textColor: '#dcfce7' },
      { id: 'bb_pisswasser', x: 4720, y: 5000, w: 66, h: 46, boardH: 22, angle: 'ew', title: 'PIßWASSER', subtitle: 'CHEAP GERMAN EXPORT', bgColor: '#451a03', accentColor: '#f59e0b', textColor: '#fef3c7' },
      { id: 'bb_buckme', x: 4490, y: 3200, w: 66, h: 46, boardH: 22, angle: 'ns', title: 'BUCKME', subtitle: 'FAST CASH • NO QUESTIONS', bgColor: '#14532d', accentColor: '#4ade80', textColor: '#f8fafc' },
      { id: 'bb_ammu_nation', x: 4650, y: 5320, w: 66, h: 46, boardH: 22, angle: 'ns', title: 'AMMU-NATION 24/7', subtitle: 'PROTECTING YOUR RIGHTS', bgColor: '#450a0a', accentColor: '#ef4444', textColor: '#fef2f2' },
      { id: 'bb_leonida_man', x: 3600, y: 4240, w: 66, h: 46, boardH: 22, angle: 'ew', title: 'LEONIDA MAN', subtitle: 'ONLY IN THE SUNSHINE STATE', bgColor: '#1e293b', accentColor: '#38bdf8', textColor: '#facc15' },
      { id: 'bb_gellhorn_strip', x: 1960, y: 2400, w: 66, h: 46, boardH: 22, angle: 'ns', title: 'PAWN & GUN', subtitle: 'PORT GELLHORN STRIP', bgColor: '#27272a', accentColor: '#f97316', textColor: '#fafafa' },
      { id: 'bb_motel_gellhorn', x: 1960, y: 2660, w: 66, h: 46, boardH: 22, angle: 'ns', title: 'ONLY IN LEONIDA', subtitle: 'STREAMING ON SOCIAL', bgColor: '#3b0764', accentColor: '#e879f9', textColor: '#fdf4ff' },
      { id: 'bb_allied_crystal', x: 3130, y: 2500, w: 66, h: 46, boardH: 22, angle: 'ew', title: 'ALLIED CRYSTAL', subtitle: 'SWEETENING AMBROSIA', bgColor: '#1e3a5f', accentColor: '#38bdf8', textColor: '#f8fafc' },
      { id: 'bb_key_lento_charters', x: 4410, y: 6160, w: 66, h: 46, boardH: 22, angle: 'ns', title: 'KEY LENTO CHARTERS', subtitle: 'DEEP SEA FISHING & DIVES', bgColor: '#083344', accentColor: '#2ee6d6', textColor: '#ecfeff' }
    ];
    for (let i = 0; i < curatedBillboards.length; i++) {
      billboards.push(curatedBillboards[i]);
    }

    // 8F. Living Regional Wildlife (44 creatures across swamps, beaches, highlands & harbors)
    const curatedWildlife = [
      // 15 Alligators in Grassrivers swamps & rivers (#3d5a35)
      { id: 'wl_gator_01', type: 'alligator', x: 2320, y: 5420, radius: 42, speed: 0.24, phase: 0.2, color: '#3d5a35' },
      { id: 'wl_gator_02', type: 'alligator', x: 2580, y: 5540, radius: 48, speed: 0.21, phase: 1.1, color: '#3d5a35' },
      { id: 'wl_gator_03', type: 'alligator', x: 2740, y: 5720, radius: 44, speed: 0.26, phase: 2.0, color: '#3d5a35' },
      { id: 'wl_gator_04', type: 'alligator', x: 2980, y: 5640, radius: 52, speed: 0.20, phase: 2.8, color: '#3d5a35' },
      { id: 'wl_gator_05', type: 'alligator', x: 3180, y: 5480, radius: 40, speed: 0.25, phase: 3.5, color: '#3d5a35' },
      { id: 'wl_gator_06', type: 'alligator', x: 3420, y: 5680, radius: 46, speed: 0.22, phase: 4.1, color: '#3d5a35' },
      { id: 'wl_gator_07', type: 'alligator', x: 3620, y: 5940, radius: 44, speed: 0.23, phase: 4.9, color: '#3d5a35' },
      { id: 'wl_gator_08', type: 'alligator', x: 2420, y: 6040, radius: 50, speed: 0.19, phase: 5.4, color: '#3d5a35' },
      { id: 'wl_gator_09', type: 'alligator', x: 2680, y: 5960, radius: 46, speed: 0.24, phase: 0.7, color: '#3d5a35' },
      { id: 'wl_gator_10', type: 'alligator', x: 2920, y: 6120, radius: 48, speed: 0.21, phase: 1.6, color: '#3d5a35' },
      { id: 'wl_gator_11', type: 'alligator', x: 3260, y: 6080, radius: 44, speed: 0.25, phase: 2.4, color: '#3d5a35' },
      { id: 'wl_gator_12', type: 'alligator', x: 3520, y: 6140, radius: 42, speed: 0.22, phase: 3.2, color: '#3d5a35' },
      { id: 'wl_gator_13', type: 'alligator', x: 2180, y: 5620, radius: 38, speed: 0.26, phase: 3.9, color: '#3d5a35' },
      { id: 'wl_gator_14', type: 'alligator', x: 2840, y: 5360, radius: 45, speed: 0.20, phase: 4.7, color: '#3d5a35' },
      { id: 'wl_gator_15', type: 'alligator', x: 3360, y: 5520, radius: 46, speed: 0.23, phase: 5.8, color: '#3d5a35' },
      // 13 Pink Flamingos on Ocean Beach shallows & Leonida Keys sandbars (#ff77aa)
      { id: 'wl_flam_01', type: 'flamingo', x: 5905, y: 3640, radius: 22, speed: 0.34, phase: 0.3, color: '#ff77aa' },
      { id: 'wl_flam_02', type: 'flamingo', x: 5920, y: 3920, radius: 24, speed: 0.31, phase: 1.2, color: '#ff77aa' },
      { id: 'wl_flam_03', type: 'flamingo', x: 5915, y: 4420, radius: 26, speed: 0.36, phase: 2.1, color: '#ff77aa' },
      { id: 'wl_flam_04', type: 'flamingo', x: 5900, y: 4760, radius: 22, speed: 0.33, phase: 3.0, color: '#ff77aa' },
      { id: 'wl_flam_05', type: 'flamingo', x: 5840, y: 5220, radius: 24, speed: 0.30, phase: 3.8, color: '#ff77aa' },
      { id: 'wl_flam_06', type: 'flamingo', x: 4040, y: 6560, radius: 28, speed: 0.35, phase: 4.5, color: '#ff77aa' },
      { id: 'wl_flam_07', type: 'flamingo', x: 4540, y: 6580, radius: 24, speed: 0.32, phase: 5.2, color: '#ff77aa' },
      { id: 'wl_flam_08', type: 'flamingo', x: 3180, y: 6880, radius: 26, speed: 0.34, phase: 0.8, color: '#ff77aa' },
      { id: 'wl_flam_09', type: 'flamingo', x: 3680, y: 6720, radius: 22, speed: 0.31, phase: 1.7, color: '#ff77aa' },
      { id: 'wl_flam_10', type: 'flamingo', x: 2620, y: 6960, radius: 24, speed: 0.35, phase: 2.6, color: '#ff77aa' },
      { id: 'wl_flam_11', type: 'flamingo', x: 2940, y: 7240, radius: 26, speed: 0.33, phase: 3.4, color: '#ff77aa' },
      { id: 'wl_flam_12', type: 'flamingo', x: 1640, y: 6840, radius: 24, speed: 0.30, phase: 4.3, color: '#ff77aa' },
      { id: 'wl_flam_13', type: 'flamingo', x: 2140, y: 7260, radius: 22, speed: 0.36, phase: 5.5, color: '#ff77aa' },
      // 9 Deer grazing in Mount Kalaga forests & meadows (#a6754b)
      { id: 'wl_deer_01', type: 'deer', x: 2780, y: 980, radius: 52, speed: 0.38, phase: 0.4, color: '#a6754b' },
      { id: 'wl_deer_02', type: 'deer', x: 3040, y: 840, radius: 58, speed: 0.34, phase: 1.3, color: '#a6754b' },
      { id: 'wl_deer_03', type: 'deer', x: 3380, y: 760, radius: 54, speed: 0.40, phase: 2.2, color: '#a6754b' },
      { id: 'wl_deer_04', type: 'deer', x: 3720, y: 820, radius: 56, speed: 0.36, phase: 3.1, color: '#a6754b' },
      { id: 'wl_deer_05', type: 'deer', x: 3980, y: 980, radius: 50, speed: 0.39, phase: 4.0, color: '#a6754b' },
      { id: 'wl_deer_06', type: 'deer', x: 4320, y: 1040, radius: 48, speed: 0.35, phase: 4.8, color: '#a6754b' },
      { id: 'wl_deer_07', type: 'deer', x: 2920, y: 1460, radius: 52, speed: 0.37, phase: 5.6, color: '#a6754b' },
      { id: 'wl_deer_08', type: 'deer', x: 3680, y: 1520, radius: 54, speed: 0.33, phase: 0.9, color: '#a6754b' },
      { id: 'wl_deer_09', type: 'deer', x: 4180, y: 1440, radius: 50, speed: 0.41, phase: 1.9, color: '#a6754b' },
      // 7 Pelicans perched & gliding near piers and Vice Harbor (#ece8df)
      { id: 'wl_pelican_01', type: 'pelican', x: 5010, y: 4535, radius: 64, speed: 0.55, phase: 0.5, color: '#ece8df' },
      { id: 'wl_pelican_02', type: 'pelican', x: 5040, y: 4660, radius: 70, speed: 0.52, phase: 1.4, color: '#ece8df' },
      { id: 'wl_pelican_03', type: 'pelican', x: 5015, y: 3855, radius: 66, speed: 0.58, phase: 2.3, color: '#ece8df' },
      { id: 'wl_pelican_04', type: 'pelican', x: 5955, y: 4235, radius: 74, speed: 0.54, phase: 3.2, color: '#ece8df' },
      { id: 'wl_pelican_05', type: 'pelican', x: 1390, y: 2760, radius: 68, speed: 0.56, phase: 4.1, color: '#ece8df' },
      { id: 'wl_pelican_06', type: 'pelican', x: 1900, y: 7345, radius: 62, speed: 0.50, phase: 5.0, color: '#ece8df' },
      { id: 'wl_pelican_07', type: 'pelican', x: 5180, y: 4860, radius: 72, speed: 0.57, phase: 5.9, color: '#ece8df' }
    ];
    for (let i = 0; i < curatedWildlife.length; i++) {
      wildlife.push(curatedWildlife[i]);
    }

    // 8G. Wave 2: Iconic GTA-Style Stunt Jump Ramps (12 ramps across Leonida)
    const curatedStuntRamps = [
      { id: 'ramp_vcia_tarmac', x: 3788, y: 5150, w: 28, d: 48, dir: 'north', peakH: 18, label: 'VCIA TARMAC LAUNCH' },
      { id: 'ramp_ocean_beach_pier', x: 5806, y: 4222, w: 48, d: 24, dir: 'east', peakH: 18, label: 'OCEAN BEACH PIER JUMP' },
      { id: 'ramp_port_vice_docks', x: 5080, y: 4920, w: 46, d: 22, dir: 'east', peakH: 18, label: 'PORT VICE DOCKS JUMP' },
      { id: 'ramp_gellhorn_oval', x: 2320, y: 3305, w: 50, d: 24, dir: 'east', peakH: 18, label: 'GELLHORN OVAL INFIELD' },
      { id: 'ramp_ambrosia_industrial', x: 3160, y: 2280, w: 50, d: 24, dir: 'east', peakH: 18, label: 'AMBROSIA SUGAR LOT JUMP' },
      { id: 'ramp_thrillbilly_mud', x: 2375, y: 1830, w: 48, d: 24, dir: 'south', peakH: 18, label: 'THRILLBILLY MUD JUMP' },
      { id: 'ramp_key_lento_strip', x: 1840, y: 7020, w: 48, d: 22, dir: 'west', peakH: 18, label: 'KEY LENTO STRIP LAUNCH' },
      { id: 'ramp_port_gellhorn_waterfront', x: 1510, y: 2650, w: 46, d: 22, dir: 'west', peakH: 18, label: 'PORT GELLHORN WHARF JUMP' },
      { id: 'ramp_downtown_bayside', x: 4796, y: 4132, w: 46, d: 22, dir: 'east', peakH: 18, label: 'BAYSIDE PROMENADE JUMP' },
      { id: 'ramp_starfish_causeway', x: 5080, y: 4276, w: 44, d: 20, dir: 'east', peakH: 18, label: 'STARFISH CAUSEWAY LAUNCH' },
      { id: 'ramp_grassrivers_airboat', x: 3320, y: 5640, w: 48, d: 24, dir: 'south', peakH: 18, label: 'GRASSRIVERS AIRBOAT JUMP' },
      { id: 'ramp_kalaga_overlook', x: 3340, y: 1020, w: 48, d: 24, dir: 'south', peakH: 18, label: 'MOUNT KALAGA OVERLOOK' }
    ];
    for (let i = 0; i < curatedStuntRamps.length; i++) {
      stuntRamps.push(curatedStuntRamps[i]);
    }

    // 8H. Wave 2: Iconic Leonida SunPass Highway Toll Plazas (4 plazas)
    const curatedTollPlazas = [
      { id: 'toll_starfish_causeway', x: 5450, y: 4360, span: 132, axis: 'y', h: 36, lanes: 3, label: 'STARFISH CAUSEWAY TOLL PLAZA', brand: 'SUNPASS' },
      { id: 'toll_port_vice_causeway', x: 4810, y: 5086, span: 84, axis: 'y', h: 36, lanes: 3, label: 'PORT VICE CAUSEWAY TOLL PLAZA', brand: 'SUNPASS' },
      { id: 'toll_lake_leonida_turnpike', x: 3670, y: 2596, span: 104, axis: 'y', h: 36, lanes: 3, label: 'LAKE LEONIDA TURNPIKE PLAZA', brand: 'SUNPASS' },
      { id: 'toll_i97_port_gellhorn', x: 4580, y: 2320, span: 132, axis: 'x', h: 36, lanes: 3, label: 'I-97 PORT GELLHORN TURNPIKE PLAZA', brand: 'SUNPASS' }
    ];
    for (let i = 0; i < curatedTollPlazas.length; i++) {
      tollPlazas.push(curatedTollPlazas[i]);
    }

    // 8I. Wave 2: Parked Aircraft Across Leonida's 4 Airfields (8 aircraft)
    const curatedParkedAircraft = [
      // 3 commercial airliners at VCIA Airport gates
      { id: 'ac_vcia_flyus', kind: 'airliner', x: 3804, y: 4780, angle: Math.PI / 2, livery: 'FLYUS', wingSpan: 70, fuselageLen: 78, label: 'VCIA GATE A1 — FLYUS' },
      { id: 'ac_vcia_adios', kind: 'airliner', x: 3804, y: 4940, angle: Math.PI / 2, livery: 'ADIOS AIR', wingSpan: 72, fuselageLen: 80, label: 'VCIA GATE A2 — ADIOS AIR' },
      { id: 'ac_vcia_leonida', kind: 'airliner', x: 4082, y: 4875, angle: -Math.PI / 2, livery: 'LEONIDA AIR', wingSpan: 68, fuselageLen: 76, label: 'VCIA GATE B1 — LEONIDA AIR' },
      // 2 private bizjets (VCIA executive ramp & Key Lento Airstrip apron)
      { id: 'ac_vcia_bizjet', kind: 'bizjet', x: 3804, y: 5085, angle: 0, livery: 'VICE EXEC JET', wingSpan: 36, fuselageLen: 44, label: 'VCIA EXECUTIVE RAMP' },
      { id: 'ac_keylento_bizjet', kind: 'bizjet', x: 1890, y: 6908, angle: 0, livery: 'KEYS CHARTER', wingSpan: 36, fuselageLen: 44, label: 'KEY LENTO APRON JET' },
      // 3 prop aircraft (Ambrosia cropduster apron, McKittrick Airstrip, Key Lento GA pad)
      { id: 'ac_ambrosia_prop', kind: 'prop', x: 3260, y: 2218, angle: 0, livery: 'ALLIED DUSTER', wingSpan: 28, fuselageLen: 30, label: 'AMBROSIA CROPDUSTER' },
      { id: 'ac_mckittrick_prop', kind: 'prop', x: 2235, y: 1510, angle: 0, livery: 'MCKITTRICK CESSNA', wingSpan: 28, fuselageLen: 30, label: 'MCKITTRICK AIRSTRIP' },
      { id: 'ac_keylento_prop', kind: 'prop', x: 1690, y: 6908, angle: 0, livery: 'DODO SEAPLANE', wingSpan: 28, fuselageLen: 30, label: 'KEY LENTO GA PAD' }
    ];
    for (let i = 0; i < curatedParkedAircraft.length; i++) {
      parkedAircraft.push(curatedParkedAircraft[i]);
    }

    // -----------------------------------------------------------------------
    // 8J. Unified Real-World Isometric Building Height Calibration (1.35x, min 38)
    //     Preserves x/y/w/d footprints (0 overlaps) & leaves waterLandmarks untouched
    // -----------------------------------------------------------------------
    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i];
      if (!b || b.allowWater || b.kind === 'cruise_ship' || b.kind === 'yacht') continue;
      if (typeof b.h === 'number' && b.h > 0) {
        b.h = Math.max(38, Math.round(b.h * 1.35));
      }
    }

    // -----------------------------------------------------------------------
    // 8K. Wave 3: Dense Biome-Themed Grass Bushes, Hedges & Shrubs (World.foliage)
    //     420-550 collision-free decorative plants across all dry Leonida biomes
    // -----------------------------------------------------------------------
    const foliageRng = makeRng(20260303);

    function isPointClearForFoliage(x, y, r, type) {
      if (x < 50 || x > WIDTH - 50 || y < 50 || y > HEIGHT - 50) return false;
      if (getElevation(x, y) > 0) return false;
      const waterPad = r + 4;
      if (
        isWater(x, y) ||
        isWater(x - waterPad, y) ||
        isWater(x + waterPad, y) ||
        isWater(x, y - waterPad) ||
        isWater(x, y + waterPad)
      ) return false;
      if (isPointInRiver(x, y, r + 8)) return false;
      const roadPad = r + 6;
      if (isPointOnCurvedRoad(x, y, roadPad)) return false;
      for (let i = 0; i < roads.length; i++) {
        const rd = roads[i];
        if (x >= rd.x - roadPad && x <= rd.x + rd.w + roadPad && y >= rd.y - roadPad && y <= rd.y + rd.h + roadPad) return false;
      }
      for (let i = 0; i < bridges.length; i++) {
        const br = bridges[i];
        if (x >= br.x - roadPad && x <= br.x + br.w + roadPad && y >= br.y - roadPad && y <= br.y + br.h + roadPad) return false;
      }
      const rwPad = r + 24;
      for (let i = 0; i < runways.length; i++) {
        const rw = runways[i];
        if (x >= rw.x - rwPad && x <= rw.x + rw.w + rwPad && y >= rw.y - rwPad && y <= rw.y + rw.h + rwPad) return false;
      }
      const rtPad = r + 10;
      for (let i = 0; i < racetracks.length; i++) {
        const rt = racetracks[i];
        if (x >= rt.x - rtPad && x <= rt.x + rt.w + rtPad && y >= rt.y - rtPad && y <= rt.y + rt.h + rtPad) return false;
      }
      const bPad = r + 6;
      for (let i = 0; i < buildings.length; i++) {
        const b = buildings[i];
        if (x >= b.x - bPad && x <= b.x + b.w + bPad && y >= b.y - bPad && y <= b.y + b.d + bPad) return false;
      }
      const intPad = r + 12;
      for (let i = 0; i < interiors.length; i++) {
        const inter = interiors[i];
        if (x >= inter.x - intPad && x <= inter.x + inter.w + intPad && y >= inter.y - intPad && y <= inter.y + inter.h + intPad) return false;
      }
      for (let i = 0; i < lowWalls.length; i++) {
        const lw = lowWalls[i];
        if (x >= lw.x - bPad && x <= lw.x + lw.w + bPad && y >= lw.y - bPad && y <= lw.y + lw.d + bPad) return false;
      }
      for (let i = 0; i < elevations.length; i++) {
        const el = elevations[i];
        if (el.kind === 'ramp' && x >= el.x - (r + 8) && x <= el.x + el.w + (r + 8) && y >= el.y - (r + 8) && y <= el.y + el.h + (r + 8)) return false;
      }
      for (let i = 0; i < swampPools.length; i++) {
        const sp = swampPools[i];
        if (x >= sp.x - bPad && x <= sp.x + sp.w + bPad && y >= sp.y - bPad && y <= sp.y + sp.h + bPad) return false;
      }
      for (let i = 0; i < KEY_SPAWN_POINTS.length; i++) {
        const sp = KEY_SPAWN_POINTS[i];
        if (Math.hypot(x - sp[0], y - sp[1]) < 32) return false;
      }
      for (let i = 0; i < PICKUP_DEFS.length; i++) {
        const pk = PICKUP_DEFS[i];
        if (Math.hypot(x - pk.x, y - pk.y) < 24) return false;
      }
      const isClusterable =
        type === 'grass_bush' ||
        type === 'forest_fern' ||
        type === 'marsh_reeds' ||
        type === 'tall_grass' ||
        type === 'wildflower_patch';
      for (let i = 0; i < foliage.length; i++) {
        const f = foliage[i];
        const minD = isClusterable
          ? Math.max(4, (r + f.r) * 0.42)
          : (r + f.r + 4);
        const dx = x - f.x;
        const dy = y - f.y;
        if (dx * dx + dy * dy < minD * minD) return false;
      }
      return true;
    }

    const FOLIAGE_SPECS = {
      grass_bush: {
        rMin: 8, rMax: 14, hMin: 9, hMax: 15,
        colors: ['#3d8b37', '#4ca644', '#2f732b'],
        flowers: null
      },
      hibiscus_bush: {
        rMin: 9, rMax: 13, hMin: 10, hMax: 14,
        colors: ['#2f7d32', '#388e3c', '#3d8b37'],
        flowers: ['#ff4fa3', '#ff6b4a', '#facc15', '#ff85c0']
      },
      palmetto_shrub: {
        rMin: 10, rMax: 15, hMin: 10, hMax: 14,
        colors: ['#3e7d42', '#52964e'],
        flowers: null
      },
      hedge: {
        rMin: 9, rMax: 13, hMin: 11, hMax: 15,
        colors: ['#2c6e38'],
        flowers: null
      },
      marsh_reeds: {
        rMin: 10, rMax: 16, hMin: 12, hMax: 18,
        colors: ['#5a7d3a', '#6d8a42'],
        flowers: null
      },
      forest_fern: {
        rMin: 9, rMax: 14, hMin: 8, hMax: 13,
        colors: ['#2d6a3e', '#3f8249'],
        flowers: null
      },
      tall_grass: {
        rMin: 9, rMax: 15, hMin: 13, hMax: 20,
        colors: ['#4d9438', '#5fa843', '#3e7f2f', '#6eb34f'],
        flowers: null
      },
      wildflower_patch: {
        rMin: 8, rMax: 13, hMin: 8, hMax: 13,
        colors: ['#3f8f3a', '#4ea345', '#347a30'],
        flowers: ['#facc15', '#fb7185', '#c084fc', '#f97316', '#f8fafc', '#38bdf8']
      }
    };

    function scatterFoliage(minX, maxX, minY, maxY, count, type) {
      const spec = FOLIAGE_SPECS[type];
      let placed = 0;
      let attempts = 0;
      const maxAttempts = count * 18;
      while (placed < count && attempts < maxAttempts) {
        attempts++;
        const x = Math.round(minX + foliageRng() * (maxX - minX));
        const y = Math.round(minY + foliageRng() * (maxY - minY));
        const r = Math.round(spec.rMin + foliageRng() * (spec.rMax - spec.rMin));
        const h = Math.round(spec.hMin + foliageRng() * (spec.hMax - spec.hMin));
        if (!isPointClearForFoliage(x, y, r, type)) continue;
        const color = spec.colors[Math.floor(foliageRng() * spec.colors.length)];
        const flowerColor = spec.flowers ? spec.flowers[Math.floor(foliageRng() * spec.flowers.length)] : null;
        const seed = Math.floor(foliageRng() * 100000);
        const id = 'fol_' + String(foliage.length + 1).padStart(3, '0');
        foliage.push({ id, type, x, y, r, h, color, flowerColor, seed });
        placed++;
      }
    }

    // Mount Kalaga National Park (y <= 1900): heavy forest_fern + grass_bush
    scatterFoliage(2500, 4680, 620, 1900, 60, 'forest_fern');
    scatterFoliage(2500, 4680, 620, 1900, 20, 'grass_bush');

    // Ambrosia & Lake Leonida Heartland: forest_fern, palmetto_shrub, grass_bush
    scatterFoliage(2600, 4780, 1900, 3450, 20, 'forest_fern');
    scatterFoliage(2600, 4780, 1900, 3450, 20, 'palmetto_shrub');
    scatterFoliage(2600, 4780, 1900, 3450, 30, 'grass_bush');

    // Port Gellhorn, Yorktown, Capri & Draper Island: grass_bush, palmetto_shrub, hibiscus_bush
    scatterFoliage(800, 2680, 1520, 4400, 32, 'grass_bush');
    scatterFoliage(800, 2680, 1520, 4400, 22, 'palmetto_shrub');
    scatterFoliage(800, 2680, 1520, 4400, 10, 'hibiscus_bush');

    // Downtown Vice City, Bayside, Little Cuba & Stockyard: hedge, hibiscus_bush, grass_bush
    scatterFoliage(4040, 4950, 3300, 5550, 36, 'hedge');
    scatterFoliage(4040, 4950, 3300, 5550, 28, 'hibiscus_bush');
    scatterFoliage(4040, 4950, 3300, 5550, 24, 'grass_bush');

    // Ocean Beach / Vice Beach, Starfish Island & Venetian Islands: hibiscus_bush, palmetto_shrub, hedge
    scatterFoliage(5030, 5900, 3200, 5460, 28, 'hibiscus_bush');
    scatterFoliage(5030, 5900, 3200, 5460, 24, 'palmetto_shrub');
    scatterFoliage(5030, 5900, 3200, 5460, 20, 'hedge');

    // Grassrivers Wetlands (x < 3800, 4800 < y <= 6200) & Hamlet: heavy marsh_reeds + grass_bush
    scatterFoliage(1800, 3790, 4810, 6200, 76, 'marsh_reeds');
    scatterFoliage(3800, 4650, 5400, 6300, 12, 'grass_bush');

    // Southern Leonida Keys Archipelago: hibiscus_bush, palmetto_shrub, grass_bush
    scatterFoliage(1480, 4600, 6390, 7300, 20, 'hibiscus_bush');
    scatterFoliage(1480, 4600, 6390, 7300, 18, 'palmetto_shrub');
    scatterFoliage(1480, 4600, 6390, 7300, 10, 'grass_bush');

    // Multi-layer overlapping foliage clusters (4-8 plants per cluster) along rural road verges, park edges & clearings
    function spawnFoliageCluster(cx, cy, types, spreadRadius) {
      const targetCount = 4 + Math.floor(foliageRng() * 5); // 4..8 plants
      const spread = spreadRadius || 24;
      let spawned = 0;
      let attempts = 0;
      while (spawned < targetCount && attempts < targetCount * 10) {
        attempts++;
        const angle = foliageRng() * Math.PI * 2;
        const dist = Math.sqrt(foliageRng()) * spread;
        const px = Math.round(cx + Math.cos(angle) * dist);
        const py = Math.round(cy + Math.sin(angle) * dist);
        const plantType = Array.isArray(types) ? types[Math.floor(foliageRng() * types.length)] : types;
        const spec = FOLIAGE_SPECS[plantType];
        if (!spec) continue;
        const r = Math.round(spec.rMin + foliageRng() * (spec.rMax - spec.rMin));
        const h = Math.round(spec.hMin + foliageRng() * (spec.hMax - spec.hMin));
        if (!isPointClearForFoliage(px, py, r, plantType)) continue;
        const color = spec.colors[Math.floor(foliageRng() * spec.colors.length)];
        const flowerColor = spec.flowers ? spec.flowers[Math.floor(foliageRng() * spec.flowers.length)] : null;
        const seed = Math.floor(foliageRng() * 100000);
        const id = 'fol_' + String(foliage.length + 1).padStart(3, '0');
        foliage.push({ id, type: plantType, x: px, y: py, r, h, color, flowerColor, seed });
        spawned++;
      }
    }

    // Rural road verges: Route 27, Route 4, Ambrosia South Rd, Kalaga Scenic Hwy
    for (let y = 1620; y <= 5260; y += 260) {
      spawnFoliageCluster(1824, y, ['tall_grass', 'wildflower_patch', 'grass_bush'], 22);
      spawnFoliageCluster(1966, y + 110, ['tall_grass', 'grass_bush', 'wildflower_patch'], 22);
    }
    for (let x = 2580; x <= 3680; x += 220) {
      spawnFoliageCluster(x, 2524, ['tall_grass', 'wildflower_patch', 'grass_bush'], 22);
      spawnFoliageCluster(x + 90, 2668, ['tall_grass', 'grass_bush', 'wildflower_patch'], 22);
    }
    for (let x = 3100; x <= 4420; x += 240) {
      spawnFoliageCluster(x, 3056, ['tall_grass', 'wildflower_patch', 'grass_bush'], 22);
      spawnFoliageCluster(x + 110, 3164, ['tall_grass', 'grass_bush'], 22);
    }
    for (let x = 2620; x <= 4540; x += 240) {
      spawnFoliageCluster(x, 1194, ['forest_fern', 'tall_grass', 'wildflower_patch'], 24);
      spawnFoliageCluster(x + 120, 1322, ['forest_fern', 'tall_grass', 'grass_bush'], 24);
    }

    // Park edges & clearings: Mount Kalaga, Ambrosia Heartland, Grassrivers & Vice City parks
    const clearingClusterSeeds = [
      [2840, 960, ['forest_fern', 'wildflower_patch', 'tall_grass']],
      [3180, 860, ['forest_fern', 'tall_grass', 'grass_bush']],
      [3640, 1480, ['forest_fern', 'wildflower_patch', 'tall_grass']],
      [4140, 1080, ['forest_fern', 'wildflower_patch', 'grass_bush']],
      [4380, 1520, ['tall_grass', 'wildflower_patch', 'forest_fern']],
      [2940, 2240, ['tall_grass', 'wildflower_patch', 'grass_bush']],
      [3380, 2320, ['tall_grass', 'wildflower_patch', 'grass_bush']],
      [3620, 2860, ['tall_grass', 'wildflower_patch', 'grass_bush']],
      [2340, 5240, ['marsh_reeds', 'tall_grass', 'grass_bush']],
      [2880, 5580, ['marsh_reeds', 'tall_grass', 'wildflower_patch']],
      [3420, 5820, ['marsh_reeds', 'tall_grass', 'grass_bush']],
      [4180, 4640, ['wildflower_patch', 'grass_bush', 'tall_grass']],
      [4520, 4980, ['wildflower_patch', 'grass_bush', 'tall_grass']],
      [5480, 3680, ['wildflower_patch', 'tall_grass', 'grass_bush']]
    ];
    for (let i = 0; i < clearingClusterSeeds.length; i++) {
      const c = clearingClusterSeeds[i];
      spawnFoliageCluster(c[0], c[1], c[2], 28);
    }

    // Rebuild interior walls & 256-unit spatial hash grid for buildings, interior walls, low walls & cached serviceBuildings
    buildInteriorWalls();
    buildBuildingGrid();
  }

  // =========================================================================
  // DISTRICT LOOKUP (6 Iconic Regions + Islands + Lakes)
  // =========================================================================
  function getDistrict(x, y) {
    for (let i = 0; i < inlandLakes.length; i++) {
      if (pointInPoly(x, y, inlandLakes[i])) return inlandLakes[i].name;
    }
    for (let i = 1; i < landPolygons.length; i++) {
      if (pointInPoly(x, y, landPolygons[i])) return landPolygons[i].name;
    }
    const rv = isPointInRiver(x, y, 0);
    if (rv && !isPointOnRoad(x, y, 4)) return rv.name;

    if (isWater(x, y)) {
      if (x > 4950 && x < 5360 && y > 3150 && y < 5550) return 'VICE BAY';
      if (y > 6200) return 'LEONIDA STRAITS';
      if (x < 1700) return 'GULF OF LEONIDA';
      return 'ATLANTIC OCEAN';
    }

    if (x >= 1660 && x <= 2220 && y >= 1520 && y <= 1880) return 'YORKTOWN';
    if (x >= 2000 && x <= 2580 && y >= 3640 && y <= 4260) return 'CAPRI';
    if (x >= 4600 && x <= 4880 && y >= 1940 && y <= 2520) return 'BELVILLE';
    if (x >= 4600 && x <= 4880 && y >= 2660 && y <= 3180) return 'WANING SANDS';
    if (y < 1820) return 'MOUNT KALAGA NATIONAL PARK';
    if (x >= 3550 && x <= 4060 && y >= 4660 && y <= 5280) return 'VCIA INTERNATIONAL AIRPORT';
    if (x >= 4040 && y >= 3380 && y <= 5580) {
      if (y < 4300) return 'DOWNTOWN VICE CITY';
      return 'LITTLE CUBA / VICE CITY';
    }
    if (x >= 2280 && x <= 2780 && y >= 4360 && y <= 4800) return 'LEONIDA PENITENTIARY';
    if (x >= 2000 && x <= 2720 && y >= 3020 && y <= 3580) return 'GELLHORN RACEWAY';
    if (x < 2680 && y < 4400) return 'PORT GELLHORN';
    if (y >= 5220) {
      if (x >= 4080) return 'HAMLET';
      return 'GRASSRIVERS';
    }
    if (y < 3350 && x >= 2680) return 'AMBROSIA';
    return 'STATE OF LEONIDA';
  }

  // =========================================================================
  // COLLISION & MOVEMENT RESOLUTION (Mainland, Islands, Inland Lakes, Elevation)
  // =========================================================================
  function collidesBuilding(x, y, radius) {
    const r = typeof radius === 'number' && radius > 0 ? radius : 0;
    const minCx = Math.floor((x - r) / BUILDING_CELL_SIZE);
    const maxCx = Math.floor((x + r) / BUILDING_CELL_SIZE);
    const minCy = Math.floor((y - r) / BUILDING_CELL_SIZE);
    const maxCy = Math.floor((y + r) / BUILDING_CELL_SIZE);
    _buildingQueryStamp = (_buildingQueryStamp + 1) & 0x3fffffff;
    const stamp = _buildingQueryStamp;

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const bucket = buildingGrid.get(cx * 4096 + cy);
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const b = bucket[i];
          if (b._bQStamp === stamp) continue;
          b._bQStamp = stamp;
          if (b._isLowWall) continue;
          if (x + r > b.x && x - r < b.x + b.w && y + r > b.y && y - r < b.y + b.d) {
            return b;
          }
        }
      }
    }
    return null;
  }

  function resolveMovement(x, y, radius, allowWater, opts) {
    if (allowWater && typeof allowWater === 'object') {
      opts = allowWater;
      allowWater = !!opts.allowWater;
    } else if (opts && typeof opts === 'object' && typeof opts.allowWater === 'boolean') {
      allowWater = opts.allowWater;
    }
    let nx = Math.max(radius + 10, Math.min(WIDTH - radius - 10, x));
    let ny = Math.max(radius + 10, Math.min(HEIGHT - radius - 10, y));
    let hit = false;
    let hitBuilding = false;
    let hitLowWall = false;
    let hitSolid = false;
    let hitObject = null;
    let hitNormalX = 0;
    let hitNormalY = 0;
    let brokenProp = null;
    let brokenProps = null;

    if (!allowWater && isWater(nx, ny)) {
      let clamped = false;
      // 1. Check pier deck
      if (x >= pier.x - 16 && x <= pier.x + pier.w + 16 && y >= pier.y - 16 && y <= pier.y + pier.h + 16) {
        nx = Math.max(pier.x + radius + 2, Math.min(pier.x + pier.w - radius - 2, nx));
        ny = Math.max(pier.y + radius + 2, Math.min(pier.y + pier.h - radius - 2, ny));
        clamped = true;
      }
      // 2. Check causeway bridges
      if (!clamped) {
        for (let i = 0; i < bridges.length; i++) {
          const br = bridges[i];
          if (x >= br.x - 16 && x <= br.x + br.w + 16 && y >= br.y - 16 && y <= br.y + br.h + 16) {
            nx = Math.max(br.x + radius + 2, Math.min(br.x + br.w - radius - 2, nx));
            ny = Math.max(br.y + radius + 2, Math.min(br.y + br.h - radius - 2, ny));
            clamped = true;
            break;
          }
        }
      }
      // 3. Check inland lakes (push OUTWARD across closest lake shoreline)
      if (!clamped) {
        for (let i = 0; i < inlandLakes.length; i++) {
          const lake = inlandLakes[i];
          if (pointInPoly(nx, ny, lake)) {
            const edge = closestPointOnPolyEdge(nx, ny, lake);
            const push = radius + 3;
            const odx = edge.x - lake.cx;
            const ody = edge.y - lake.cy;
            const olen = Math.hypot(odx, ody) || 1;
            nx = edge.x + (odx / olen) * push;
            ny = edge.y + (ody / olen) * push;
            clamped = true;
            break;
          }
        }
      }
      // 3b. Check winding state rivers (push perpendicular to nearest river centerline onto dry bank)
      if (!clamped) {
        const rv = isPointInRiver(nx, ny, 0);
        if (rv) {
          let bestDistSq = Infinity;
          let bestCx = nx, bestCy = ny;
          let bestNx = 0, bestNy = -1;
          for (let j = 0; j < rv.pts.length - 1; j++) {
            const ax = rv.pts[j][0], ay = rv.pts[j][1];
            const bx = rv.pts[j + 1][0], by = rv.pts[j + 1][1];
            const dx = bx - ax, dy = by - ay;
            const lenSq = dx * dx + dy * dy;
            let t = lenSq > 0.0001 ? ((nx - ax) * dx + (ny - ay) * dy) / lenSq : 0;
            if (t < 0) t = 0;
            else if (t > 1) t = 1;
            const cx = ax + t * dx;
            const cy = ay + t * dy;
            const ex = nx - cx, ey = ny - cy;
            const dSq = ex * ex + ey * ey;
            if (dSq < bestDistSq) {
              bestDistSq = dSq;
              bestCx = cx; bestCy = cy;
              const len = Math.sqrt(lenSq) || 1;
              bestNx = -dy / len;
              bestNy = dx / len;
            }
          }
          const push = rv.width * 0.5 + radius + 3;
          const ex = nx - bestCx, ey = ny - bestCy;
          const eLen = Math.hypot(ex, ey);
          if (eLen > 0.01) {
            nx = bestCx + (ex / eLen) * push;
            ny = bestCy + (ey / eLen) * push;
          } else {
            nx = bestCx + bestNx * push;
            ny = bestCy + bestNy * push;
          }
          clamped = true;
        }
      }
      // 4. Project back inside nearest ocean/bay landPolygon shoreline
      if (!clamped) {
        let bestPoly = landPolygons[0];
        let bestEdge = closestPointOnPolyEdge(nx, ny, bestPoly);
        for (let i = 1; i < landPolygons.length; i++) {
          const edge = closestPointOnPolyEdge(nx, ny, landPolygons[i]);
          if (edge.distSq < bestEdge.distSq) {
            bestEdge = edge;
            bestPoly = landPolygons[i];
          }
        }
        const push = radius + 2;
        const candA_x = bestEdge.x + bestEdge.nx * push;
        const candA_y = bestEdge.y + bestEdge.ny * push;
        if (pointInPoly(candA_x, candA_y, bestPoly)) {
          nx = candA_x;
          ny = candA_y;
        } else {
          const cdx = bestPoly.centroid.x - bestEdge.x;
          const cdy = bestPoly.centroid.y - bestEdge.y;
          const clen = Math.hypot(cdx, cdy) || 1;
          nx = bestEdge.x + (cdx / clen) * push;
          ny = bestEdge.y + (cdy / clen) * push;
        }
        clamped = true;
      }
      hit = true;
    }

    let accNormX = 0;
    let accNormY = 0;
    const pushOutRect = (b) => {
      const cx = Math.max(b.x, Math.min(nx, b.x + b.w));
      const cy = Math.max(b.y, Math.min(ny, b.y + b.d));
      const dx = nx - cx;
      const dy = ny - cy;
      const distSq = dx * dx + dy * dy;
      if (distSq < radius * radius) {
        hit = true;
        hitBuilding = true;
        hitSolid = true;
        if (b._isLowWall) hitLowWall = true;
        let pnx = 0;
        let pny = 0;
        if (distSq === 0) {
          const left = nx - b.x;
          const right = b.x + b.w - nx;
          const top = ny - b.y;
          const bottom = b.y + b.d - ny;
          const m = Math.min(left, right, top, bottom);
          if (m === left) { nx = b.x - radius; pnx = -1; }
          else if (m === right) { nx = b.x + b.w + radius; pnx = 1; }
          else if (m === top) { ny = b.y - radius; pny = -1; }
          else { ny = b.y + b.d + radius; pny = 1; }
        } else {
          const dist = Math.sqrt(distSq);
          pnx = dx / dist;
          pny = dy / dist;
          const overlap = radius - dist;
          nx += pnx * overlap;
          ny += pny * overlap;
        }
        accNormX += pnx;
        accNormY += pny;
        return true;
      }
      return false;
    };

    // Iterative depenetration (up to 4 passes) so corners & narrow alleys never wedge entities
    const bQueryR = radius + 4;
    for (let depenIter = 0; depenIter < 4; depenIter++) {
      let iterHit = false;
      const bMinCx = Math.floor((nx - bQueryR) / BUILDING_CELL_SIZE);
      const bMaxCx = Math.floor((nx + bQueryR) / BUILDING_CELL_SIZE);
      const bMinCy = Math.floor((ny - bQueryR) / BUILDING_CELL_SIZE);
      const bMaxCy = Math.floor((ny + bQueryR) / BUILDING_CELL_SIZE);
      _buildingQueryStamp = (_buildingQueryStamp + 1) & 0x3fffffff;
      const bStamp = _buildingQueryStamp;
      for (let cx = bMinCx; cx <= bMaxCx; cx++) {
        for (let cy = bMinCy; cy <= bMaxCy; cy++) {
          const bucket = buildingGrid.get(cx * 4096 + cy);
          if (!bucket) continue;
          for (let i = 0; i < bucket.length; i++) {
            const rect = bucket[i];
            if (rect._bQStamp === bStamp) continue;
            rect._bQStamp = bStamp;
            if (pushOutRect(rect)) iterHit = true;
          }
        }
      }
      if (!iterHit) break;
    }
    if (accNormX !== 0 || accNormY !== 0) {
      const nLen = Math.hypot(accNormX, accNormY) || 1;
      hitNormalX = accNormX / nLen;
      hitNormalY = accNormY / nLen;
    }

    // Strict vertical retaining-wall blocking for BOTH players AND vehicles (|targetZ - curZ| > 6.5)
    // Smooth ramps (kind === 'ramp') and bridge decks change elevation gradually (<= 6.5 per step) and pass cleanly.
    const MAX_STEP_Z = 6.5;
    const airborneElev = !!(opts && opts.airborne);
    if (!airborneElev) {
      const hasCurZ = opts && (typeof opts.currentZ === 'number' || typeof opts.z === 'number');
      const hasPrev = opts && typeof opts.prevX === 'number' && typeof opts.prevY === 'number';
      let curZ = null;
      if (hasCurZ) curZ = typeof opts.currentZ === 'number' ? opts.currentZ : opts.z;
      else if (hasPrev) curZ = getElevation(opts.prevX, opts.prevY);
      if (curZ !== null && Number.isFinite(curZ)) {
        const targetZ = getElevation(nx, ny, curZ);
        if (Math.abs(targetZ - curZ) > MAX_STEP_Z) {
          if (hasPrev) {
            const zSlideX = getElevation(nx, opts.prevY, curZ);
            const zSlideY = getElevation(opts.prevX, ny, curZ);
            const canSlideX = Math.abs(zSlideX - curZ) <= MAX_STEP_Z;
            const canSlideY = Math.abs(zSlideY - curZ) <= MAX_STEP_Z;
            if (canSlideX && !canSlideY) {
              if (!hitNormalX && !hitNormalY) {
                hitNormalX = 0;
                hitNormalY = ny > opts.prevY ? -1 : 1;
              }
              ny = opts.prevY;
            } else if (canSlideY && !canSlideX) {
              if (!hitNormalX && !hitNormalY) {
                hitNormalX = nx > opts.prevX ? -1 : 1;
                hitNormalY = 0;
              }
              nx = opts.prevX;
            } else if (canSlideX && canSlideY) {
              if (Math.abs(nx - opts.prevX) >= Math.abs(ny - opts.prevY)) {
                if (!hitNormalX && !hitNormalY) {
                  hitNormalX = 0;
                  hitNormalY = ny > opts.prevY ? -1 : 1;
                }
                ny = opts.prevY;
              } else {
                if (!hitNormalX && !hitNormalY) {
                  hitNormalX = nx > opts.prevX ? -1 : 1;
                  hitNormalY = 0;
                }
                nx = opts.prevX;
              }
            } else {
              if (!hitNormalX && !hitNormalY) {
                const rdx = opts.prevX - nx;
                const rdy = opts.prevY - ny;
                const rLen = Math.hypot(rdx, rdy) || 1;
                hitNormalX = rdx / rLen;
                hitNormalY = rdy / rLen;
              }
              nx = opts.prevX;
              ny = opts.prevY;
            }
            hit = true;
            hitSolid = true;
          } else {
            let pushedOut = false;
            for (let i = 0; i < elevations.length; i++) {
              const el = elevations[i];
              if (el.kind === 'ramp') {
                // Only block if entering a tall side wall of a ramp, never its smooth low entry
                if (nx >= el.x && nx <= el.x + el.w && ny >= el.y && ny <= el.y + el.h) {
                  const rz = sampleRampZ(el, nx, ny);
                  if (Math.abs(rz - curZ) <= MAX_STEP_Z) continue;
                } else {
                  continue;
                }
              } else if (Math.abs(el.z - curZ) <= MAX_STEP_Z) {
                continue;
              }
              const cx = Math.max(el.x, Math.min(nx, el.x + el.w));
              const cy = Math.max(el.y, Math.min(ny, el.y + el.h));
              const dx = nx - cx;
              const dy = ny - cy;
              const distSq = dx * dx + dy * dy;
              if (distSq < radius * radius) {
                hit = true;
                hitSolid = true;
                pushedOut = true;
                const dist = Math.sqrt(distSq) || 0.001;
                if (distSq === 0) {
                  const left = nx - el.x;
                  const right = el.x + el.w - nx;
                  const top = ny - el.y;
                  const bottom = el.y + el.h - ny;
                  const m = Math.min(left, right, top, bottom);
                  if (m === left) nx = el.x - radius;
                  else if (m === right) nx = el.x + el.w + radius;
                  else if (m === top) ny = el.y - radius;
                  else ny = el.y + el.h + radius;
                } else {
                  const overlap = radius - dist;
                  nx += (dx / dist) * overlap;
                  ny += (dy / dist) * overlap;
                }
              }
            }
            if (!pushedOut && curZ > targetZ + MAX_STEP_Z) {
              hit = true;
              hitSolid = true;
            }
          }
        }
      }
    }

    // Circle-vs-circle pushout against tree trunks & outdoor prop colliders
    const airborne = !!(opts && opts.airborne);
    if (!airborne && colliders.length > 0) {
      const isVehicle = !!(opts && opts.isVehicle);
      const speed = opts && typeof opts.speed === 'number' ? opts.speed : 0;
      const mass = opts && typeof opts.mass === 'number' && opts.mass > 0 ? opts.mass : 1.0;
      const momentum = speed * mass;
      const nearby = getNearbyColliders(nx, ny, radius + 24);
      for (let i = 0; i < nearby.length; i++) {
        const c = nearby[i];
        if (c.broken || (c.prop && c.prop.broken)) continue;
        const dx = nx - c.x;
        const dy = ny - c.y;
        const minDist = radius + c.r;
        const distSq = dx * dx + dy * dy;
        if (distSq < minDist * minDist) {
          const reqMomentum = typeof c.breakMomentum === 'number'
            ? c.breakMomentum
            : (typeof c.breakSpeed === 'number' ? c.breakSpeed : (c.breakable ? 42 : Infinity));
          const reqSpeed = typeof c.breakSpeed === 'number' ? c.breakSpeed : (c.breakable ? 40 : Infinity);
          const isLightBreak = c.launchTier === 'light' && (momentum >= reqMomentum || speed >= reqSpeed);
          if (c.breakable && isVehicle && (isLightBreak || momentum >= reqMomentum)) {
            breakCollider(c);
            brokenProp = c;
            if (!brokenProps) brokenProps = [];
            brokenProps.push(c);
            continue;
          }
          const dist = Math.sqrt(distSq);
          const ux = dist > 0.0001 ? dx / dist : 1;
          const uy = dist > 0.0001 ? dy / dist : 0;
          const overlap = minDist - dist;
          nx += ux * overlap;
          ny += uy * overlap;
          hit = true;
          hitSolid = true;

          if (isVehicle && c.prop && momentum > 0 &&
              (c.rooted || c.category === 'tree' || c.kind === 'palm' || c.kind === 'royal_palm' ||
               c.kind === 'banyan' || c.kind === 'cypress' || c.kind === 'tree' || c.kind === 'poinciana')) {
            const hasVel = opts && typeof opts.vx === 'number' && typeof opts.vy === 'number' &&
              (opts.vx !== 0 || opts.vy !== 0);
            const impX = hasVel ? opts.vx : -ux;
            const impY = hasVel ? opts.vy : -uy;
            triggerPropShake(c, momentum, impX, impY);
          }

          if (!hitObject) {
            hitObject = c;
            hitNormalX = ux;
            hitNormalY = uy;
          }
        }
      }
      nx = Math.max(radius + 10, Math.min(WIDTH - radius - 10, nx));
      ny = Math.max(radius + 10, Math.min(HEIGHT - radius - 10, ny));
    }

    nx = Math.max(radius + 10, Math.min(WIDTH - radius - 10, nx));
    ny = Math.max(radius + 10, Math.min(HEIGHT - radius - 10, ny));
    return {
      x: nx, y: ny, hit, hitBuilding, hitLowWall, hitSolid, hitObject,
      hitNormalX, hitNormalY, brokenProp, brokenProps
    };
  }

  // =========================================================================
  // TRAFFIC LANES ACROSS STATE HIGHWAYS, VICE CITY GRID & BRIDGES
  // =========================================================================
  const trafficLanes = [
    // I-97 Leonida East Turnpike (N-S, x: 4520..4640)
    {
      id: 'i97_sb', roadId: 'i97_turnpike',
      x1: 4548, y1: 1240, x2: 4548, y2: 5910, vx: 0, vy: 1, speed: 145,
      connections: [
        { x: 4548, y: 2616, to: 'route_4_wb' },
        { x: 4548, y: 4388, to: 'i404_eb' },
        { x: 4548, y: 5910, to: 'i97_nb' }
      ]
    },
    {
      id: 'i97_nb', roadId: 'i97_turnpike',
      x1: 4612, y1: 5910, x2: 4612, y2: 1240, vx: 0, vy: -1, speed: 145,
      connections: [
        { x: 4612, y: 4332, to: 'i404_wb' },
        { x: 4612, y: 2574, to: 'route_4_wb' },
        { x: 4612, y: 1240, to: 'kalaga_wb' }
      ]
    },
    // I-404 Vice City Expressway (E-W, y: 4300..4420)
    {
      id: 'i404_eb', roadId: 'i404_expressway',
      x1: 1896, y1: 4388, x2: 5620, y2: 4388, vx: 1, vy: 0, speed: 140,
      connections: [
        { x: 4548, y: 4388, to: 'i97_sb' },
        { x: 5620, y: 4388, to: 'ocean_dr_nb' }
      ]
    },
    {
      id: 'i404_wb', roadId: 'i404_expressway',
      x1: 5620, y1: 4332, x2: 1896, y2: 4332, vx: -1, vy: 0, speed: 140,
      connections: [
        { x: 4612, y: 4332, to: 'i97_nb' },
        { x: 1896, y: 4332, to: 'route_27_nb' }
      ]
    },
    // Route 27 Gulf Coast Highway (N-S, x: 1850..1942)
    {
      id: 'route_27_sb', roadId: 'route_27',
      x1: 1874, y1: 1580, x2: 1874, y2: 5400, vx: 0, vy: 1, speed: 120,
      connections: [
        { x: 1874, y: 2616, to: 'route_4_eb' },
        { x: 1874, y: 4388, to: 'i404_eb' },
        { x: 1874, y: 5400, to: 'route_27_nb' }
      ]
    },
    {
      id: 'route_27_nb', roadId: 'route_27',
      x1: 1918, y1: 5400, x2: 1918, y2: 1580, vx: 0, vy: -1, speed: 120,
      connections: [
        { x: 1918, y: 2574, to: 'route_4_eb' },
        { x: 1918, y: 1580, to: 'route_27_sb' }
      ]
    },
    // Route 4 Cross-State Highway (E-W, y: 2550..2642)
    {
      id: 'route_4_eb', roadId: 'route_4',
      x1: 1090, y1: 2616, x2: 4580, y2: 2616, vx: 1, vy: 0, speed: 125,
      connections: [
        { x: 1874, y: 2616, to: 'route_27_sb' },
        { x: 4548, y: 2616, to: 'i97_sb' },
        { x: 4580, y: 2616, to: 'i97_nb' }
      ]
    },
    {
      id: 'route_4_wb', roadId: 'route_4',
      x1: 4580, y1: 2574, x2: 1090, y2: 2574, vx: -1, vy: 0, speed: 125,
      connections: [
        { x: 1918, y: 2574, to: 'route_27_nb' },
        { x: 1090, y: 2574, to: 'route_4_eb' }
      ]
    },
    // Mount Kalaga Scenic Highway (E-W, y: 1220..1298)
    {
      id: 'kalaga_eb', roadId: 'kalaga_scenic_hwy',
      x1: 2580, y1: 1258, x2: 4560, y2: 1258, vx: 1, vy: 0, speed: 105,
      connections: [{ x: 4548, y: 1258, to: 'i97_sb' }]
    },
    {
      id: 'kalaga_wb', roadId: 'kalaga_scenic_hwy',
      x1: 4560, y1: 1234, x2: 2580, y2: 1234, vx: -1, vy: 0, speed: 105,
      connections: [{ x: 2580, y: 1234, to: 'kalaga_eb' }]
    },
    // Vice Beach Ocean Drive (N-S, x: 5580..5664)
    {
      id: 'ocean_dr_sb', roadId: 'vice_beach_ocean_dr',
      x1: 5602, y1: 3300, x2: 5602, y2: 5360, vx: 0, vy: 1, speed: 95,
      connections: [
        { x: 5602, y: 4332, to: 'i404_wb' },
        { x: 5602, y: 5360, to: 'ocean_dr_nb' }
      ]
    },
    {
      id: 'ocean_dr_nb', roadId: 'vice_beach_ocean_dr',
      x1: 5642, y1: 5360, x2: 5642, y2: 3300, vx: 0, vy: -1, speed: 95,
      connections: [
        { x: 5642, y: 4332, to: 'i404_wb' },
        { x: 5642, y: 3300, to: 'ocean_dr_sb' }
      ]
    },
    // Vice City Urban Grid Avenues
    {
      id: 'west_vice_sb', roadId: 'west_vice_ave',
      x1: 4160, y1: 3680, x2: 4160, y2: 5090, vx: 0, vy: 1, speed: 90,
      connections: [
        { x: 4160, y: 4388, to: 'i404_eb' },
        { x: 4160, y: 5090, to: 'west_vice_nb' }
      ]
    },
    {
      id: 'west_vice_nb', roadId: 'west_vice_ave',
      x1: 4196, y1: 5090, x2: 4196, y2: 3680, vx: 0, vy: -1, speed: 90,
      connections: [
        { x: 4196, y: 4332, to: 'i404_wb' },
        { x: 4196, y: 3680, to: 'west_vice_sb' }
      ]
    },
    // Southern Leonida Keys Bidirectional Corridor (Key Lento <-> Gator Key <-> Catalan Key <-> Bahia Honda Key)
    {
      id: 'key_lento_eb', roadId: 'key_lento_rd',
      x1: 1650, y1: 7108, x2: 2528, y2: 7108, vx: 1, vy: 0, speed: 92,
      connections: [{ x: 2528, y: 7108, to: 'gator_key_west_nb' }]
    },
    {
      id: 'key_lento_wb', roadId: 'key_lento_rd',
      x1: 2498, y1: 7078, x2: 1650, y2: 7078, vx: -1, vy: 0, speed: 92,
      connections: [{ x: 1650, y: 7078, to: 'key_lento_eb' }]
    },
    {
      id: 'gator_key_west_nb', roadId: 'gator_key_west',
      x1: 2528, y1: 7108, x2: 2528, y2: 7038, vx: 0, vy: -1, speed: 85,
      connections: [{ x: 2528, y: 7038, to: 'gator_catalan_eb' }]
    },
    {
      id: 'gator_key_west_sb', roadId: 'gator_key_west',
      x1: 2498, y1: 7008, x2: 2498, y2: 7078, vx: 0, vy: 1, speed: 85,
      connections: [{ x: 2498, y: 7078, to: 'key_lento_wb' }]
    },
    {
      id: 'gator_catalan_eb', roadId: 'gator_key_rd',
      x1: 2528, y1: 7038, x2: 3808, y2: 7038, vx: 1, vy: 0, speed: 95,
      connections: [{ x: 3808, y: 7038, to: 'catalan_east_nb' }]
    },
    {
      id: 'gator_catalan_wb', roadId: 'catalan_key_rd',
      x1: 3778, y1: 7008, x2: 2498, y2: 7008, vx: -1, vy: 0, speed: 95,
      connections: [{ x: 2498, y: 7008, to: 'gator_key_west_sb' }]
    },
    {
      id: 'catalan_east_nb', roadId: 'catalan_key_east',
      x1: 3808, y1: 7038, x2: 3808, y2: 6708, vx: 0, vy: -1, speed: 88,
      connections: [{ x: 3808, y: 6708, to: 'seven_mile_eb' }]
    },
    {
      id: 'catalan_east_sb', roadId: 'catalan_key_east',
      x1: 3778, y1: 6678, x2: 3778, y2: 7008, vx: 0, vy: 1, speed: 88,
      connections: [{ x: 3778, y: 7008, to: 'gator_catalan_wb' }]
    },
    {
      id: 'seven_mile_eb', roadId: 'bahia_honda_west',
      x1: 3808, y1: 6708, x2: 4238, y2: 6708, vx: 1, vy: 0, speed: 98,
      connections: [{ x: 4238, y: 6708, to: 'bahia_honda_nb' }]
    },
    {
      id: 'seven_mile_wb', roadId: 'bahia_honda_west',
      x1: 4208, y1: 6678, x2: 3778, y2: 6678, vx: -1, vy: 0, speed: 98,
      connections: [{ x: 3778, y: 6678, to: 'catalan_east_sb' }]
    },
    {
      id: 'bahia_honda_nb', roadId: 'bahia_honda_west',
      x1: 4238, y1: 6708, x2: 4238, y2: 6488, vx: 0, vy: -1, speed: 88,
      connections: [{ x: 4238, y: 6488, to: 'bahia_honda_rd_eb' }]
    },
    {
      id: 'bahia_honda_sb', roadId: 'bahia_honda_west',
      x1: 4208, y1: 6458, x2: 4208, y2: 6678, vx: 0, vy: 1, speed: 88,
      connections: [{ x: 4208, y: 6678, to: 'seven_mile_wb' }]
    },
    {
      id: 'bahia_honda_rd_eb', roadId: 'bahia_honda_rd',
      x1: 4238, y1: 6488, x2: 4380, y2: 6488, vx: 1, vy: 0, speed: 85,
      connections: [{ x: 4380, y: 6488, to: 'bahia_honda_rd_wb' }]
    },
    {
      id: 'bahia_honda_rd_wb', roadId: 'bahia_honda_rd',
      x1: 4380, y1: 6458, x2: 4208, y2: 6458, vx: -1, vy: 0, speed: 85,
      connections: [{ x: 4208, y: 6458, to: 'bahia_honda_sb' }]
    },
    // Yorktown Bidirectional Corridor
    {
      id: 'yorktown_eb', roadId: 'yorktown_main_st',
      x1: 1720, y1: 1722, x2: 2140, y2: 1722, vx: 1, vy: 0, speed: 78,
      connections: [
        { x: 1874, y: 1722, to: 'route_27_sb' },
        { x: 2140, y: 1722, to: 'yorktown_wb' }
      ]
    },
    {
      id: 'yorktown_wb', roadId: 'yorktown_main_st',
      x1: 2140, y1: 1696, x2: 1720, y2: 1696, vx: -1, vy: 0, speed: 78,
      connections: [
        { x: 1918, y: 1696, to: 'route_27_nb' },
        { x: 1720, y: 1696, to: 'yorktown_eb' }
      ]
    },
    // Capri Bidirectional Boulevards
    {
      id: 'capri_eb', roadId: 'capri_blvd',
      x1: 1874, y1: 3904, x2: 2510, y2: 3904, vx: 1, vy: 0, speed: 84,
      connections: [
        { x: 2256, y: 3904, to: 'capri_south_sb' },
        { x: 2510, y: 3904, to: 'capri_wb' }
      ]
    },
    {
      id: 'capri_wb', roadId: 'capri_blvd',
      x1: 2510, y1: 3876, x2: 1874, y2: 3876, vx: -1, vy: 0, speed: 84,
      connections: [
        { x: 2282, y: 3876, to: 'capri_south_nb' },
        { x: 1874, y: 3876, to: 'route_27_sb' }
      ]
    },
    {
      id: 'capri_south_sb', roadId: 'capri_south_ave',
      x1: 2256, y1: 3680, x2: 2256, y2: 4388, vx: 0, vy: 1, speed: 84,
      connections: [
        { x: 2256, y: 4388, to: 'i404_eb' }
      ]
    },
    {
      id: 'capri_south_nb', roadId: 'capri_south_ave',
      x1: 2282, y1: 4332, x2: 2282, y2: 3680, vx: 0, vy: -1, speed: 84,
      connections: [
        { x: 2282, y: 3876, to: 'capri_wb' },
        { x: 2282, y: 3680, to: 'capri_south_sb' }
      ]
    },
    // Ambrosia South Bidirectional Corridor
    {
      id: 'ambrosia_south_eb', roadId: 'ambrosia_south_rd',
      x1: 3060, y1: 3122, x2: 4548, y2: 3122, vx: 1, vy: 0, speed: 95,
      connections: [
        { x: 4548, y: 3122, to: 'i97_sb' }
      ]
    },
    {
      id: 'ambrosia_south_wb', roadId: 'ambrosia_south_rd',
      x1: 4548, y1: 3096, x2: 3060, y2: 3096, vx: -1, vy: 0, speed: 95,
      connections: [
        { x: 3060, y: 3096, to: 'ambrosia_south_eb' }
      ]
    }
  ];

  // =========================================================================
  // ARCADE STREET PICKUPS ACROSS ALL 6 REGIONS & LEONIDA KEYS
  // =========================================================================
  const PICKUP_RESPAWN_TIME = 45;
  const PICKUP_DEFS = [
    // Downtown Vice City & Mall (5)
    { id: 'pk_dt_medkit', kind: 'medkit', x: 4445, y: 4205 },
    { id: 'pk_dt_armor', kind: 'armor', x: 4480, y: 4140 },
    { id: 'pk_dt_loco', kind: 'loco_token', x: 4740, y: 4100 },
    { id: 'pk_dt_cash', kind: 'cash_stash', x: 4720, y: 4035 },
    { id: 'pk_dt_rewind', kind: 'rewind_token', x: 4360, y: 4610 },
    // Vice Beach & Starfish Island (4)
    { id: 'pk_vb_rewind', kind: 'rewind_token', x: 5745, y: 4260 },
    { id: 'pk_vb_armor', kind: 'armor', x: 5560, y: 3820 },
    { id: 'pk_vb_cash', kind: 'cash_stash', x: 5560, y: 4860 },
    { id: 'pk_sf_cash', kind: 'cash_stash', x: 5165, y: 4290 },
    // VCIA Airport (2)
    { id: 'pk_vcia_armor', kind: 'armor', x: 3970, y: 4990 },
    { id: 'pk_vcia_medkit', kind: 'medkit', x: 3800, y: 4950 },
    // Port Gellhorn & Draper Island (4)
    { id: 'pk_pg_medkit', kind: 'medkit', x: 2050, y: 2490 },
    { id: 'pk_pg_loco', kind: 'loco_token', x: 2360, y: 3320 },
    { id: 'pk_pg_rewind', kind: 'rewind_token', x: 2280, y: 3320 },
    { id: 'pk_draper_cash', kind: 'cash_stash', x: 1020, y: 2560 },
    // Ambrosia & Lake Leonida (3)
    { id: 'pk_amb_armor', kind: 'armor', x: 3220, y: 2800 },
    { id: 'pk_amb_cash', kind: 'cash_stash', x: 3500, y: 2510 },
    { id: 'pk_amb_medkit', kind: 'medkit', x: 3340, y: 2240 },
    // Mount Kalaga Peak (2)
    { id: 'pk_kalaga_loco', kind: 'loco_token', x: 3500, y: 1160 },
    { id: 'pk_kalaga_armor', kind: 'armor', x: 3480, y: 1230 },
    // Leonida Penitentiary (2)
    { id: 'pk_pen_armor', kind: 'armor', x: 2520, y: 4410 },
    { id: 'pk_pen_loco', kind: 'loco_token', x: 2420, y: 4410 },
    // Grassrivers & Hamlet (2)
    { id: 'pk_gr_medkit', kind: 'medkit', x: 3740, y: 5720 },
    { id: 'pk_hamlet_cash', kind: 'cash_stash', x: 4300, y: 6040 },
    // Southern Leonida Keys (3)
    { id: 'pk_gk_rewind', kind: 'rewind_token', x: 2740, y: 7110 },
    { id: 'pk_kl_loco', kind: 'loco_token', x: 1840, y: 7110 },
    { id: 'pk_bh_medkit', kind: 'medkit', x: 4360, y: 6500 }
  ];

  const pickups = PICKUP_DEFS.map((d) => ({
    id: d.id, kind: d.kind, x: d.x, y: d.y, active: true, respawnTimer: 0
  }));

  function updatePickups(dt, player, combat) {
    const step = typeof dt === 'number' && dt > 0 ? dt : 0;
    const canCollect = !!(player && player.alive !== false);
    const inCar = !!(canCollect && player.vehicle);
    const px = canCollect ? (inCar ? player.vehicle.x : player.x) : 0;
    const py = canCollect ? (inCar ? player.vehicle.y : player.y) : 0;
    const pz = canCollect ? (inCar ? (player.vehicle.z || 0) : (player.z || 0)) : 0;
    const airborneSeaplane = !!(inCar && player.vehicle.isSeaplane && pz > 20);
    const collectRadius = inCar ? 36 : 26;
    const collectRadiusSq = collectRadius * collectRadius;
    const Audio = window.Leonida && window.Leonida.Audio;
    let collected = null;

    for (let i = 0; i < pickups.length; i++) {
      const p = pickups[i];
      if (!p.active) {
        if (step > 0) {
          p.respawnTimer = Math.max(0, p.respawnTimer - step);
          if (p.respawnTimer <= 0) {
            p.active = true;
            p.respawnTimer = 0;
          }
        }
        continue;
      }

      if (!canCollect || airborneSeaplane) continue;

      const dx = px - p.x;
      const dy = py - p.y;
      if (dx * dx + dy * dy > collectRadiusSq) continue;

      p.active = false;
      p.respawnTimer = PICKUP_RESPAWN_TIME;
      collected = p;

      let popupText = '';
      let popupColor = '#facc15';

      if (p.kind === 'medkit') {
        const maxHp = typeof player.maxHp === 'number' ? player.maxHp : 100;
        player.hp = Math.min(maxHp, (player.hp || 0) + 55);
        popupText = '+55 HP';
        popupColor = '#4ade80';
      } else if (p.kind === 'armor') {
        const maxArmor = typeof player.maxArmor === 'number' ? player.maxArmor : 100;
        player.armor = Math.min(maxArmor, (player.armor || 0) + 50);
        popupText = '+50 ARMOR';
        popupColor = '#38bdf8';
      } else if (p.kind === 'loco_token') {
        if (combat && typeof combat.addLocoCharge === 'function') combat.addLocoCharge(40);
        popupText = '+40 LOCO!';
        popupColor = '#f43f5e';
      } else if (p.kind === 'cash_stash') {
        let credited = false;
        if (typeof player.cash === 'number') { player.cash += 500; credited = true; }
        if (window.Leonida && window.Leonida.Main && window.Leonida.Main.game && typeof window.Leonida.Main.game.cash === 'number') {
          window.Leonida.Main.game.cash += 500;
          credited = true;
        }
        if (!credited) player.cash = 500;
        popupText = '+$500';
        popupColor = '#facc15';
      } else if (p.kind === 'rewind_token') {
        if (combat && typeof combat.addRewindToken === 'function') combat.addRewindToken(1);
        popupText = '+1 REWIND!';
        popupColor = '#c084fc';
      }

      if (Audio && typeof Audio.playPickup === 'function') Audio.playPickup(p.kind);
      if (combat && typeof combat.spawnPopup === 'function' && popupText) {
        combat.spawnPopup(p.x, p.y, 28, popupText, popupColor, 1.3);
      }
      if (combat && typeof combat.spawnParticles === 'function') {
        combat.spawnParticles(p.x, p.y, 12, popupColor, 8, 75);
      }
    }

    return collected;
  }

  // =========================================================================
  // GTA 6 STORY CAMPAIGN LANDMARKS (verified dry-land & open-water coords)
  // =========================================================================
  const storyLandmarks = {
    penitentiary: { x: 2536, y: 4768, gateX: 2536, gateY: 4768, yardX: 2536, yardY: 4655, name: 'Leonida Penitentiary' },
    brians_marina: { x: 2070, y: 7214, dockWaterX: 2225, dockWaterY: 7270, name: "Brian's Boat Works & Marina" },
    chucks_tackle: { x: 1741, y: 7220, name: "Chuck's Tackle & Shot" },
    rusty_anchor: { x: 1926, y: 7135, interiorId: 'int_rusty_anchor', name: 'Rusty Anchor Bar' },
    grassrivers_swamp: { x: 3750, y: 5750, waterX: 3460, waterY: 5720, name: 'Grassrivers Wetlands' },
    hospital: { x: 4333, y: 4860, name: 'Vice City Clinic' },
    starlet_motel: { x: 2065, y: 2495, interiorId: 'int_starlet_motel', name: 'Starlet Motel' },
    watkins_auto: { x: 2270, y: 2678, name: 'Watkins Auto Parts' },
    pgh_docks: { x: 1690, y: 2655, name: 'Port Gellhorn Docks' },
    vice_causeway: { x: 5170, y: 4345, name: 'Vice City Causeway' },
    jack_of_hearts: { x: 4738, y: 4278, interiorId: 'int_jack_of_hearts', name: 'Jack of Hearts Club' },
    galleria_mall: { x: 4368, y: 3985, interiorId: 'int_galleria_mall', name: 'Leonida Galleria Mall' },
    sinfrontera_bank: { x: 4752, y: 3862, name: 'Sinfrontera National Bank' },
    new_wave_customs: { x: 4462, y: 4555, name: 'New Wave Customs' },
    vice_harbor: { x: 4990, y: 4663, name: 'Vice Harbor Pier' },
    ocean_beach: { x: 5580, y: 4280, name: 'Ocean Beach' },
    vcia_hangar: { x: 3938, y: 5208, name: 'VCIA Cargo Hangar' },
    mt_kalaga: { x: 3450, y: 1220, name: 'Mount Kalaga Lookout' },
    gellhorn_raceway: { x: 2360, y: 3185, name: 'Gellhorn International Raceway' },
    bayside_apt: { x: 4130, y: 5130, interiorId: 'int_bayside_apt', name: 'Bayside Apartments' },
    ocean_beach_villa: { x: 5666, y: 5182, interiorId: 'int_ocean_beach_villa', name: 'Ocean Beach Safehouse' },
    jasons_house: {
      x: 1833,
      y: 6764,
      name: "Jason's Keys House",
      repairSpots: [
        { id: 'fix_steps', label: 'Fix Steps', dx: 0, dy: -6 },
        { id: 'fix_roof', label: 'Fix Leaky Roof', dx: -18, dy: -26 },
        { id: 'fix_railing', label: 'Fix Railing', dx: 26, dy: -6 },
        { id: 'fix_wall', label: 'Fix Wall', dx: -32, dy: -16 },
        { id: 'paint_wall', label: 'Paint Wall', dx: 32, dy: -22 }
      ]
    },
    shirleys_house: { x: 1952, y: 6807, name: "Shirley's House" },
    kentons_dive_shop: { x: 2178, y: 7200, waterX: 2285, waterY: 7175, name: "Kenton's Dive Shop" },
    mckittrick_farm: { x: 2100, y: 1538, airstripX: 2180, airstripY: 1570, name: 'McKittrick Strawberry Farm' },
    thrillbilly_mud_club: { x: 2296, y: 1802, trackX: 2330, trackY: 1875, name: 'Thrillbilly Mud Club' },
    randys_garage: { x: 3975, y: 3682, name: "Randy's Exotic Car Garage" },
    nine1nine_club: { x: 4706, y: 4942, name: 'Nine1Nine Strip Club' },
    freddies_bunker: { x: 3614, y: 2004, name: "Freddie's Survivalist Bunker" },
    brets_hunting_hq: { x: 4252, y: 798, name: "Bret's Killtelligence Hunting HQ" },
    andys_house: { x: 4437, y: 1974, name: "Andy's Cellerica House" },
    vyb_venue: { x: 4886, y: 3502, name: 'VYB Concert Venue' },
    dodo_protest: { x: 3764, y: 5354, name: 'South VCIA Protest Spot' },
    y_hotel: { x: 5445, y: 3896, name: 'Y Hotel & Pool Bar' }
  };

  // =========================================================================
  // KENTON'S TREASURE DIVES — 7 SUNKEN SHIPWRECK SITES (VERIFIED OPEN WATER)
  // =========================================================================
  const diveSites = [
    { id: 'dive_key_lento_reef', name: 'Key Lento Reef Wreck', x: 1860, y: 7460, reward: 2500, dived: false },
    { id: 'dive_gator_shoals', name: "Gator Key Smuggler's Schooner", x: 2780, y: 7420, reward: 2500, dived: false },
    { id: 'dive_catalan_galleon', name: 'Catalan Key Spanish Galleon', x: 3640, y: 7260, reward: 2500, dived: false },
    { id: 'dive_bahia_trawler', name: 'Bahia Honda Sunken Trawler', x: 4720, y: 6680, reward: 2500, dived: false },
    { id: 'dive_stiltsville_barge', name: 'Stiltsville Cargo Barge', x: 5140, y: 5720, reward: 2500, dived: false },
    { id: 'dive_vice_bay_yacht', name: 'Vice Bay Cartel Yacht', x: 5180, y: 4020, reward: 2500, dived: false },
    { id: 'dive_leonida_bay_plane', name: 'Leonida Bay Sunken DC-3', x: 1320, y: 3560, reward: 2500, dived: false }
  ];

  // =========================================================================
  // ILLEGAL OPERATIONS — 8 RAIDABLE GANG HIDEOUTS (CH. 1–4, VERIFIED DRY LAND)
  // =========================================================================
  const gangHideouts = [
    { id: 'hideout_fishing_shacks', name: 'Gator Key Fishing Shacks', chapter: 1, x: 2670, y: 7120, gang: 'Kingfishers', cleared: false },
    { id: 'hideout_exotic_front', name: 'Grassrivers Exotic Animals Front', chapter: 1, x: 3120, y: 5620, gang: 'Kingfishers', cleared: false },
    { id: 'hideout_nova_junkyard', name: 'Nova Auto Junkyard', chapter: 2, x: 1480, y: 2940, gang: 'Kolts', cleared: false },
    { id: 'hideout_kingpin_bowling', name: 'Kingpin Bowling Backroom', chapter: 2, x: 2420, y: 3620, gang: 'Kolts', cleared: false },
    { id: 'hideout_sunrise_rv', name: 'Sunrise RV Park Stash', chapter: 2, x: 3100, y: 3180, gang: 'Kolts', cleared: false },
    { id: 'hideout_watson_bay', name: 'Watson Bay Safehouse', chapter: 3, x: 4860, y: 5420, gang: 'M7 Crew', cleared: false },
    { id: 'hideout_cigar_front', name: 'Little Cuba Cigar Import Front', chapter: 3, x: 4320, y: 5340, gang: 'Balsero Cartel', cleared: false },
    { id: 'hideout_ocean_beach_lab', name: 'Ocean Beach Contraband Lab', chapter: 4, x: 5400, y: 3320, gang: 'ORCA Syndicate', cleared: false }
  ];

  // =========================================================================
  // AUTHENTIC 1-TO-1 GTA VI STATE OF LEONIDA MAP REGIONS & SUB-DISTRICTS
  // =========================================================================
  const mapRegions = [
    // 6 Canonical GTA VI Regions
    { name: 'VICE CITY', sub: 'METRO', x: 4550, y: 4250, size: 'lg' },
    { name: 'LEONIDA KEYS', sub: 'ARCHIPELAGO', x: 3000, y: 7020, size: 'lg' },
    { name: 'GRASSRIVERS', sub: 'WETLANDS', x: 3150, y: 5820, size: 'lg' },
    { name: 'PORT GELLHORN', sub: 'GULF COAST', x: 2020, y: 2780, size: 'lg' },
    { name: 'AMBROSIA', sub: 'HEARTLAND', x: 3320, y: 2680, size: 'lg' },
    { name: 'MOUNT KALAGA NATIONAL PARK', sub: 'HIGHLANDS', x: 3560, y: 1120, size: 'lg' },
    // Iconic Sub-Districts
    { name: 'OCEAN BEACH', sub: 'VICE BEACH', x: 5620, y: 4260, size: 'md' },
    { name: 'DOWNTOWN', sub: 'VICE CITY', x: 4560, y: 3680, size: 'md' },
    { name: 'LITTLE CUBA', sub: 'VICE CITY', x: 4440, y: 4720, size: 'md' },
    { name: 'CROSSTOWN', sub: 'WEST VICE', x: 4060, y: 4080, size: 'sm' },
    { name: 'STOCKYARD', sub: 'ARTS & CARGO', x: 4460, y: 5380, size: 'md' },
    { name: 'PORT VICE', sub: 'HARBOR', x: 5120, y: 5080, size: 'md' },
    { name: 'VCIA', sub: 'INTL AIRPORT', x: 3820, y: 4980, size: 'md' },
    { name: 'KEY LENTO', sub: 'LEONIDA KEYS', x: 1860, y: 7020, size: 'md' },
    { name: 'WATSON BAY', sub: 'HAMLET COAST', x: 4260, y: 6080, size: 'sm' },
    { name: 'LAKE LEONIDA', sub: 'INLAND SEA', x: 4150, y: 2480, size: 'md' },
    { name: 'KELLY COUNTY', sub: 'NW FRONTIER', x: 2140, y: 1680, size: 'sm' },
    { name: 'STARFISH ISLAND', sub: 'VICE BAY', x: 5170, y: 4300, size: 'sm' }
  ];

  function init() {
    buildWorld();
    buildColliders();
    return window.Leonida.World;
  }

  buildWorld();
  buildColliders();

  return {
    SIZE,
    WIDTH,
    HEIGHT,
    WATER_Y,
    COLLIDER_CELL_SIZE,
    BUILDING_CELL_SIZE,
    roads,
    highwayMedians,
    bridges,
    islands,
    runways,
    swampPools,
    racetracks,
    pier,
    coastline,
    landPolygons,
    inlandLakes,
    rivers,
    counties,
    beachPolygons,
    curvedRoads,
    trainTrack,
    trainCrossings,
    metroTrack,
    metroStations,
    getNearestMetroStation,
    elevations,
    interiors,
    fastTravelPoints,
    storyLandmarks,
    diveSites,
    gangHideouts,
    init,
    getElevation,
    getSlope,
    getInteriorAt,
    getNearestShopCounter,
    getNearestInteriorDoor,
    toggleNearestInteriorDoor,
    intersectionFillets,
    pointInPoly,
    sandbars,
    helipads,
    driveways,
    crosswalks,
    zones,
    parkingLots,
    powerLines,
    boats,
    lowWalls,
    buildings,
    waterLandmarks,
    urbanFeatures,
    highwayGantries,
    billboards,
    wildlife,
    stuntRamps,
    tollPlazas,
    parkedAircraft,
    foliage,
    mapRegions,
    serviceBuildings,
    props,
    lights,
    colliders,
    flyingProps,
    shakingProps,
    trafficLanes,
    pickups,
    updatePickups,
    isWater,
    getDistrict,
    collidesBuilding,
    collidesProp,
    getNearbyColliders,
    isPropBroken,
    breakCollider,
    triggerPropShake,
    launchFlyingProp,
    launchCarPart,
    updateFlyingProps,
    resolveMovement
  };
})();
