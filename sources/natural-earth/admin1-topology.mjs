// SPDX-License-Identifier: Apache-2.0
// Which Natural Earth admin-1 polygons touch, and which have a coast. Natural Earth draws neighbouring polygons from
// one topology, but not always with the same vertices (the short Distrito Federal–Minas Gerais border has none in
// common), so a vertex counts as shared when it lies within `tolerance` degrees of another polygon's edge.
// A polygon's coast is its outline that lies near no other polygon: the sea, and large lakes that Natural Earth
// leaves out of every admin-1 polygon (the Caspian Sea).

const rings = (geometry) => (geometry.type === "Polygon" ? [geometry.coordinates] : geometry.type === "MultiPolygon" ? geometry.coordinates : []).flat();

function pointSegmentDistance(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const length = dx * dx + dy * dy;
  const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length));
  const x = ax + t * dx - px, y = ay + t * dy - py;
  return Math.sqrt(x * x + y * y);
}

// Great-circle length in km of a segment between two lon/lat points (equirectangular is enough at this scale).
function segmentKm(ax, ay, bx, by) {
  const rad = Math.PI / 180;
  const x = (bx - ax) * Math.cos(((ay + by) / 2) * rad), y = by - ay;
  return Math.sqrt(x * x + y * y) * rad * 6371;
}

/**
 * For each feature: the indexes of the features it touches (at least `minShared` of its vertices near their edges),
 * the length in km of its outline near no other feature, and how much of that lies in the `inland` boxes
 * (`[minLon, minLat, maxLon, maxLat]`, for inland seas such as the Caspian).
 * @param {{ geometry: object }[]} features GeoJSON features (Polygon or MultiPolygon).
 * @returns {{ neighbours: number[], unsharedKm: number, inlandKm: number }[]}
 */
export function admin1Topology(features, { tolerance = 0.001, minShared = 2, inland = [] } = {}) {
  const cell = tolerance * 20;
  const grid = new Map();
  const key = (x, y) => `${Math.floor(x / cell)},${Math.floor(y / cell)}`;
  // Every edge goes into each grid cell its bounding box (widened by the tolerance) covers.
  features.forEach((feature, index) => {
    for (const ring of rings(feature.geometry)) {
      for (let i = 1; i < ring.length; i += 1) {
        const [ax, ay] = ring[i - 1], [bx, by] = ring[i];
        const x0 = Math.floor((Math.min(ax, bx) - tolerance) / cell), x1 = Math.floor((Math.max(ax, bx) + tolerance) / cell);
        const y0 = Math.floor((Math.min(ay, by) - tolerance) / cell), y1 = Math.floor((Math.max(ay, by) + tolerance) / cell);
        for (let x = x0; x <= x1; x += 1) for (let y = y0; y <= y1; y += 1) {
          const k = `${x},${y}`;
          let list = grid.get(k);
          if (!list) grid.set(k, (list = []));
          list.push(index, ax, ay, bx, by);
        }
      }
    }
  });
  const near = features.map((feature, index) => {
    const shared = new Map();
    let unsharedKm = 0, inlandKm = 0;
    // The polygons within `tolerance` of a point, other than this one.
    const nearby = (px, py) => {
      const found = new Set();
      const list = grid.get(key(px, py)) ?? [];
      for (let i = 0; i < list.length; i += 5) {
        if (list[i] === index || found.has(list[i])) continue;
        if (pointSegmentDistance(px, py, list[i + 1], list[i + 2], list[i + 3], list[i + 4]) <= tolerance) found.add(list[i]);
      }
      return found;
    };
    for (const ring of rings(feature.geometry)) {
      for (let i = 0; i < ring.length - 1; i += 1) for (const other of nearby(...ring[i])) shared.set(other, (shared.get(other) ?? 0) + 1);
      // An edge is coast when its midpoint lies near no other polygon (a straight coast can be one edge between two shared corners).
      for (let i = 1; i < ring.length; i += 1) {
        const [ax, ay] = ring[i - 1], [bx, by] = ring[i];
        const mx = (ax + bx) / 2, my = (ay + by) / 2;
        if (nearby(mx, my).size) continue;
        const km = segmentKm(ax, ay, bx, by);
        unsharedKm += km;
        if (inland.some(([x0, y0, x1, y1]) => mx >= x0 && mx <= x1 && my >= y0 && my <= y1)) inlandKm += km;
      }
    }
    return { shared, unsharedKm, inlandKm };
  });
  // Both sides count: polygons that meet at one vertex (Distrito Federal and Minas Gerais in Natural Earth 1:10m) touch.
  return near.map(({ shared, unsharedKm, inlandKm }, index) => ({
    neighbours: [...new Set([...shared.keys(), ...near.flatMap(({ shared: other }, j) => (other.has(index) ? [j] : []))])]
      .filter((other) => (shared.get(other) ?? 0) + (near[other].shared.get(index) ?? 0) >= minShared).sort((a, b) => a - b),
    unsharedKm,
    inlandKm,
  }));
}
