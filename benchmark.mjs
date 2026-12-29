// Synthetic, paired experiments. Run with Node 24: node benchmark.mjs
import assert from 'node:assert/strict'
import { performance } from 'node:perf_hooks'
import { solve, primary, evaluate, conflict } from './core.mjs'

const seed = 0x41c0ffee
let state = seed
function draw(lo, hi) {
  state ^= state << 13
  state ^= state >>> 17
  state ^= state << 5
  return lo + Math.floor((state >>> 0) * (hi - lo + 1) / 2 ** 32)
}

const groups = ['regular', 'jittered', 'packed', 'wide', 'split', 'pairedControl']
const sizes = [7, 10, 13, 16]
function generate(group, n) {
  const freq = []
  let spacing = 25 * draw(10, 18), guard = 25 * draw(2, 8)
  const base = 500000 + 25 * draw(0, 1800)
  if (group === 'pairedControl') {
    // A positive control. Widely separated pair sums, two choices per
    // cluster (three for the final cluster if n is odd). Every maximal
    // lineup already has a replacement for each active carrier.
    guard = 25 * draw(1, 3)
    for (let i = 0; i < Math.floor(n / 2); i++) {
      const f = base + 200 * (22 * i + i * i % 11)
      freq.push(f, f + 25)
      if (freq.length === n - 1) freq.push(f + 50)
    }
  } else if (group === 'regular' || group === 'jittered') {
    const step = 25 * draw(12, 24)
    for (let i = 0; i < n; i++) {
      freq.push(base + i * step + (group === 'jittered' ? 25 * draw(-4, 4) : 0))
    }
  } else {
    const bins = group === 'packed' ? 9 : group === 'wide' ? 80 : 18
    while (freq.length < n) {
      const block = group === 'split' && freq.length >= n / 2 ? 12000 : 0
      const f = base + block + 25 * draw(0, bins * n)
      if (!freq.includes(f)) freq.push(f)
    }
    freq.sort((a, b) => a - b)
  }
  return { freq, spacing, guard }
}

function better(a, b) {
  if (!b) return true
  if (a.active.length !== b.active.length) return a.active.length > b.active.length
  if (a.min !== b.min) return a.min > b.min
  if (a.total !== b.total) return a.total > b.total
  for (let i = 0; i < a.active.length; i++) {
    if (a.active[i] !== b.active[i]) return a.active[i] < b.active[i]
  }
  return false
}

function greedy(job) {
  const active = []
  for (const f of job.freq) if (!conflict(job, [...active, f])) active.push(f)
  return evaluate(job, active)
}

// Stronger primary-first baseline. Try every single deletion at each
// step. A single deletion always suffices for k=1, since the removed
// carrier is compatible with all remaining channels.
function repair(job, plan) {
  while (plan.min === 0) {
    let winner
    for (const f of plan.active) {
      const r = evaluate(job, plan.active.filter(g => g !== f))
      if (better(r, winner)) winner = r
    }
    plan = winner
  }
  return plan
}

// Same k=1 objective, omitting all IM tests. A spare blocked by exactly
// one active works for that active. A spare blocked by none works for all.
function spacingOnly({ freq, spacing }) {
  const picked = []
  let best
  function visit(i) {
    if (best && picked.length + freq.length - i < best.active.length) return
    if (i < freq.length) {
      if (!picked.length || freq[i] - picked.at(-1) >= spacing) {
        picked.push(freq[i])
        visit(i + 1)
        picked.pop()
      }
      visit(i + 1)
      return
    }
    if (!picked.length || picked.length === freq.length) return
    const options = Array(picked.length).fill(0)
    let shared = 0
    for (const f of freq) {
      if (picked.includes(f)) continue
      let index = -1
      for (let j = 0; j < picked.length; j++) {
        if (Math.abs(picked[j] - f) >= spacing) continue
        if (index >= 0) { index = -2; break }
        index = j
      }
      if (index === -1) shared++
      if (index >= 0) options[index]++
    }
    const min = shared + Math.min(...options)
    if (!min) return
    const total = shared * picked.length + options.reduce((s, x) => s + x, 0)
    const candidate = { active: picked.slice(), min, total }
    if (better(candidate, best)) best = candidate
  }
  visit(0)
  return best
}

function orders(keys) {
  if (!keys.length) return [[]]
  return keys.flatMap(k => orders(keys.filter(v => v !== k)).map(tail => [k, ...tail]))
}
const methods = { robust: solve, greedy, primary, spacingOnly }
const permutations = orders(Object.keys(methods))
const times = Object.fromEntries([...Object.keys(methods), 'primaryWithRepair'].map(k => [k, []]))
function run(job, order, timed) {
  const results = {}
  for (const key of order) {
    const start = performance.now()
    results[key] = methods[key](job)
    const end = performance.now()
    if (timed) times[key].push(end - start)
    if (key === 'primary') {
      results.repaired = repair(job, results.primary)
      if (timed) times.primaryWithRepair.push(performance.now() - start)
    }
  }
  const { robust, greedy, primary, repaired, spacingOnly } = results
  assert.equal(robust[0].active.length, primary.active.length)
  assert.ok(robust[0].active.length >= greedy.active.length)
  assert.ok(repaired.min >= 1 && !better(repaired, robust[1]))
  assert.equal(repaired.active.length, primary.active.length - Number(primary.min === 0))
  assert.ok(spacingOnly.active.length >= robust[1].active.length)
  for (const k of [0, 1, 2]) {
    assert.ok(robust[k].min >= k)
    assert.deepEqual(robust[k], evaluate(job, robust[k].active))
    for (const rival of [primary, greedy]) if (rival.min >= k) assert.ok(!better(rival, robust[k]))
  }
  const blocked = conflict(job, spacingOnly.active)
  const rescored = blocked ? null : evaluate(job, spacingOnly.active)
  if (rescored?.min >= 1) assert.ok(!better(rescored, robust[1]))
  return { job, robust: robust.slice(0, 3), greedy, primary, repaired, spacingOnly, blocked, rescored }
}

const cases = []
for (const order of permutations) for (const n of sizes) for (const group of groups)
  cases.push({ group, job: generate(group, n), order })
for (const [i, order] of permutations.entries())
  run(generate(groups[i % groups.length], sizes[i % sizes.length]), order, false)
const rows = cases.map(({group, job, order}) => {
  const row = run(job, order, true)
  if (group === 'pairedControl') {
    assert.equal(row.primary.active.length, Math.floor(job.freq.length / 2))
    assert.equal(row.primary.min, 1)
    assert.deepEqual(row.primary, row.robust[1])
  }
  return { group, ...row }
})

function summary(data) {
  const count = fn => data.filter(fn).length
  const sum = fn => data.reduce((s, r) => s + fn(r), 0)
  const thresholds = [0, 1, 2].map(k => {
    const stats = { k, activeSum: sum(r => r.robust[k].active.length),
      capacityKept: count(r => r.robust[k].active.length === r.robust[0].active.length) }
    for (const key of ['greedy', 'primary']) {
      stats[key] = {
        meetsReserve: count(r => r[key].min >= k),
        meetsReserveAtCapacity: count(r => r[key].min >= k && r[key].active.length === r.robust[k].active.length)
      }
    }
    return stats
  })
  return {
    jobs: data.length, thresholds,
    k1vsRepair: {
      moreActive: count(r => r.robust[1].active.length > r.repaired.active.length),
      equalActive: count(r => r.robust[1].active.length === r.repaired.active.length),
      extraActiveSum: sum(r => r.robust[1].active.length - r.repaired.active.length)
    },
    k1SpacingOnly: {
      invalidActive: count(r => r.blocked),
      validButNoReserve: count(r => r.rescored?.min === 0),
      meetsReserve: count(r => r.rescored?.min >= 1)
    }
  }
}

function timing(values) {
  values.sort((a, b) => a - b)
  const at = p => +values[Math.ceil(p * values.length) - 1].toFixed(5)
  return { p50: at(.5), p95: at(.95), max: at(1) }
}
const maximum = fn => rows.reduce((a, b) => fn(a) >= fn(b) ? a : b)
const stress = {}, ms = Object.fromEntries(Object.entries(times).map(([k, values]) => [k, timing(values)]))
for (const key of ['sparse', 'dense']) {
  // Distinct pair sums via a quadratic modulo 23, versus a crowded grid.
  const freq = Array.from({ length: 22 }, (_, i) =>
    500000 + (key === 'sparse' ? 100 * (46 * i + i * i % 23) : 125 * i))
  const job = { freq, spacing: 300, guard: 100 }
  const start = performance.now()
  const result = solve(job)
  ms[key] = +(performance.now() - start).toFixed(5)
  for (const [k, plan] of result.entries()) {
    assert.ok(plan.min >= k)
    assert.deepEqual(plan, evaluate(job, plan.active))
    if (key === 'sparse') assert.equal(plan.active.length, 22 - k)
  }
  stress[key] = { job, k0: result[0], k1: result[1] }
}
const rssKiB = process.resourceUsage().maxRSS
console.log(JSON.stringify({
  seed, groups, sizes, warmups: permutations.length,
  design: 'Synthetic. Each group and size uses all 24 method orders. Single thread, one run to completion per input and method.',
  timing: 'Robust returns all thresholds. Primary and greedy choose without a target. Repair adds greedy deletions to primary for k=1. Spacing-only optimises k=1. Audits and full-model rescoring of the ablation are outside timing.',
  all: summary(rows),
  byGroup: Object.fromEntries(groups.map(g => [g, summary(rows.filter(r => r.group === g))])),
  examples: {
    biggestRepairGap: maximum(r => r.robust[1].active.length - r.repaired.active.length),
    biggestReserveCost: maximum(r => r.robust[0].active.length - r.robust[1].active.length),
    invalidSpacingPlan: rows.find(r => r.blocked),
    lostReserve: rows.find(r => r.rescored?.min === 0),
    noChange: rows.find(r => r.group === 'pairedControl')
  }, stress, ms, rssKiB
}, null, 2))
if (Math.max(ms.sparse, ms.dense) >= 5000 || rssKiB >= 384 * 1024) process.exitCode = 1
