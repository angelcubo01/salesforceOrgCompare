// Keep Salesforce's ordering and relative positions while reserving enough
// room for our labels and icons, which are wider than Builder's node markers.
export function savedFlowPositions(nodes, width = 216, height = 88) {
  const points = nodes.map(({ key, value }) => ({ key, x: value.locationX, y: value.locationY }));
  if (!points.length || points.some(({ x, y }) => !Number.isFinite(x) || !Number.isFinite(y))) return null;

  for (const scale of [1, 1.25, 1.5, 2, 2.5, 3]) {
    const buckets = new Map();
    const positions = new Map();
    for (const { key, x, y } of points) {
      const point = { x: x * scale, y: y * scale };
      const col = Math.floor(point.x / width), row = Math.floor(point.y / height);
      let overlaps = false;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const nearby = buckets.get(`${col + dx}:${row + dy}`);
          if (nearby && Math.abs(nearby.x - point.x) < width && Math.abs(nearby.y - point.y) < height) overlaps = true;
        }
      }
      if (overlaps) break;
      buckets.set(`${col}:${row}`, point);
      positions.set(key, point);
    }
    if (positions.size === points.length) return positions;
  }
  return null;
}
