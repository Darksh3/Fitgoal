// Two-phase simplex for small, bounded linear programs:
// maximize c*x subject to A*x <= b and x >= 0.
// Phase I finds a feasible point even when some right-hand sides are negative.
// Deterministic tie-breaking and an iteration limit make this safe for a request.
// Returns null on infeasibility, unboundedness, or numerical failure.
export function solveLinearProgram(a: number[][], b: number[], c: number[]): number[] | null {
  const m = b.length, n = c.length
  if (!m || !n || a.length !== m || a.some(row => row.length !== n) ||
      ![...a.flat(), ...b, ...c].every(Number.isFinite)) return null
  const EPS = 1e-8
  const d = Array.from({ length: m + 2 }, () => Array(n + 2).fill(0) as number[])
  const basic = Array.from({ length: m }, (_, i) => n + i)
  const nonbasic = Array.from({ length: n + 1 }, (_, j) => j === n ? -1 : j)
  for (let i = 0; i < m; i++) {
    for (let j = 0; j < n; j++) d[i][j] = a[i][j]
    d[i][n] = -1
    d[i][n + 1] = b[i]
  }
  for (let j = 0; j < n; j++) d[m][j] = -c[j]
  d[m + 1][n] = 1
  function pivot(r: number, s: number) {
    const inv = 1 / d[r][s]
    for (let i = 0; i < m + 2; i++) {
      if (i === r) continue
      for (let j = 0; j < n + 2; j++) {
        if (j !== s) d[i][j] -= d[r][j] * d[i][s] * inv
      }
    }
    for (let j = 0; j < n + 2; j++) if (j !== s) d[r][j] *= inv
    for (let i = 0; i < m + 2; i++) if (i !== r) d[i][s] *= -inv
    d[r][s] = inv
    ;[basic[r], nonbasic[s]] = [nonbasic[s], basic[r]]
  }
  let iterations = 0
  function simplex(phase: 1 | 2): boolean {
    const obj = phase === 1 ? m + 1 : m
    while (++iterations < 5000) {
      let s = -1
      for (let j = 0; j <= n; j++) {
        if (phase === 2 && nonbasic[j] === -1) continue
        if (d[obj][j] < -EPS && (s === -1 || nonbasic[j] < nonbasic[s])) s = j
      }
      if (s === -1) return true
      let r = -1
      for (let i = 0; i < m; i++) {
        if (d[i][s] <= EPS) continue
        const ratio = d[i][n + 1] / d[i][s]
        const best = r === -1 ? Infinity : d[r][n + 1] / d[r][s]
        if (ratio < best - EPS || (Math.abs(ratio - best) <= EPS && basic[i] < basic[r])) r = i
      }
      if (r === -1) return false
      pivot(r, s)
    }
    return false
  }
  let r = 0
  for (let i = 1; i < m; i++) if (d[i][n + 1] < d[r][n + 1]) r = i
  if (d[r][n + 1] < -EPS) {
    pivot(r, n)
    if (!simplex(1) || Math.abs(d[m + 1][n + 1]) > EPS) return null
    r = basic.indexOf(-1)
    if (r !== -1) {
      let s = -1
      for (let j = 0; j <= n; j++) {
        if (Math.abs(d[r][j]) > EPS && (s === -1 || nonbasic[j] < nonbasic[s])) s = j
      }
      if (s !== -1) pivot(r, s)
    }
  }
  if (!simplex(2)) return null
  const result = Array(n).fill(0) as number[]
  for (let i = 0; i < m; i++) if (basic[i] >= 0 && basic[i] < n) result[basic[i]] = Math.max(0, d[i][n + 1])
  // Independently verify numerical feasibility.
  if (!result.every(Number.isFinite) || a.some((row, i) =>
      row.reduce((sum, v, j) => sum + v * result[j], 0) > b[i] + 1e-5)) return null
  return result
}
