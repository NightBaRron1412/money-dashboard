/**
 * Smooth only the drawn coordinates. Keep the endpoints and range extremes
 * fixed, and limit the adjustment at sharp steps to a few screen pixels.
 * The caller retains the original samples for inspection and axis labels.
 */
export function softenTrend(y: number[], maxShift: number) {
  const top = Math.min(...y);
  const bottom = Math.max(...y);
  return y.map((v, i) => {
    if (i === 0 || i === y.length - 1 || v === top || v === bottom) return v;
    const delta = (y[i - 1] + y[i + 1] - 2 * v) / 4;
    return v + Math.max(-maxShift, Math.min(maxShift, delta));
  });
}

// Equal time steps. Monotone cubic tangents avoid artificial peaks and dips.
export function trendPath(points: { x: number; y: number }[], maxShift = 0) {
  if (!points.length) return "";
  const y = softenTrend(points.map(point => point.y), maxShift);
  const slopes = y.map((v, i) => {
    if (i === 0) return (y[1] ?? v) - v;
    if (i === y.length - 1) return v - y[i - 1];
    const before = v - y[i - 1];
    const after = y[i + 1] - v;
    return before * after > 0 ? 2 * before * after / (before + after) : 0;
  });
  let path = `M${points[0].x},${y[0]}`;
  for (let i = 1; i < points.length; i++) {
    const left = points[i - 1].x;
    const right = points[i].x;
    const third = (right - left) / 3;
    path += ` C${left + third},${y[i - 1] + slopes[i - 1] / 3} ${right - third},${y[i] - slopes[i] / 3} ${right},${y[i]}`;
  }
  return path;
}
