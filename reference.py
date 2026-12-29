"""Exhaustive small-instance reference for MicReserve. Run python3 -I -B reference.py."""

from itertools import combinations, combinations_with_replacement
import json
from pathlib import Path
import random
import subprocess


def _block(job, active):
    """Try each physical product against each separate destination frequency."""
    for a, b in combinations(active, 2):
        if abs(a - b) < job['spacing']:
            return [a, b]
    for a, b in combinations_with_replacement(active, 2):
        for c in active:
            if c in (a, b):
                continue
            product = a + b - c
            for d in active:
                if d not in (a, b, c) and abs(product - d) < job['guard']:
                    return [a, b, c, d]
    return None


def _swaps(job, active):
    idle = [f for f in job['freq'] if f not in active]
    for lost in active:
        left = [f for f in active if f != lost]
        yield [tuple(sorted(left + [spare])) for spare in idle]


def matrix(job, active):
    """The witness order may differ from the app. Null means a legal substitution."""
    return [[_block(job, swap) for swap in row] for row in _swaps(job, active)]


def oracle(job):
    """Enumerate complete lineups and compare every threshold. Exponential in n."""
    freq = job['freq']
    scored = []
    for size in range(1, len(freq) + 1):
        valid = {s for s in combinations(freq, size) if _block(job, s) is None}
        if not valid:
            break
        for s in valid:
            counts = [sum(swap in valid for swap in row) for row in _swaps(job, s)]
            scored.append(dict(active=list(s), min=min(counts), total=sum(counts)))

    def key(r):
        return -len(r['active']), -r['min'], -r['total'], r['active']

    return [min((r for r in scored if r['min'] >= k), key=key) for k in range(len(freq))]


def _check(condition, cause):
    if not condition:
        raise AssertionError(cause)


def _check_witness(job, swap, w):
    _check(isinstance(w, list) and len(w) in (2, 4), ('witness shape', w))
    _check(all(type(f) is int and f in swap for f in w), ('inactive frequency', w))
    if len(w) == 2:
        a, b = w
        _check(0 < abs(a-b) < job['spacing'], ('spacing', w))
    else:
        a, b, c, d = w
        _check(c != d and {a, b}.isdisjoint({c, d}), ('IM roles', w))
        _check(abs((a+b-c)-d) < job['guard'], ('IM distance', w))


def _compare(job, answers, grids, expected):
    _check(json.dumps(answers, sort_keys=True) == json.dumps(expected, sort_keys=True),
           ('threshold choices', answers, expected))
    _check(len(grids) == len(expected), 'matrix count')
    tested = 0
    for result, grid in zip(expected, grids, strict=True):
        active = result['active']
        _check(len(active) == len(grid), 'matrix height')
        for row, actual in zip(_swaps(job, active), grid, strict=True):
            _check(len(row) == len(actual), 'matrix width')
            for swap, witness in zip(row, actual, strict=True):
                permitted = _block(job, swap) is None
                _check(permitted == (witness is None), ('swap status', swap, witness))
                if not permitted:
                    _check_witness(job, swap, witness)
                tested += 1
    return tested


def _job(offsets, spacing, guard):
    return dict(freq=[500000+i for i in offsets], spacing=spacing, guard=guard)


# Each fixture states the expected winning set and both scores at k=0.
FIXTURES = [
    (_job([0, 99], 100, 1), [0], 1, 1),
    (_job([0, 100], 100, 1), [0, 100], 0, 0),
    (_job([0, 100, 200], 100, 1), [0, 100], 1, 2),
    (_job([0, 100, 209], 100, 10), [0, 100], 1, 2),
    (_job([0, 100, 210], 100, 10), [0, 100, 210], 0, 0),
    (_job([0, 200, 500, 709], 200, 10), [0, 200, 500], 1, 3),
    (_job([0, 200, 500, 710], 200, 10), [0, 200, 500, 710], 0, 0),
    (_job([0, 1, 2, 3, 4, 5, 10], 2, 1), [0, 2, 10], 1, 5),
    (_job([0, 1, 2, 5, 6, 9, 13], 2, 1), [0, 6, 9, 13], 1, 4),
    (_job([-400000, 499999], 10000, 10000), [-400000, 499999], 0, 0),
]


def _seeded():
    rng = random.Random(20261229)
    for i in range(432):
        n = 2 + i % 8
        # Vary collision density independently of the number of candidates.
        step = (1, 25, 100, 250, 500, 1)[(i // 8) % 6]
        offsets = sorted(step * f for f in rng.sample(range(n, n * 5), n))
        spacing = rng.choice([step, 2 * step, 3 * step, 1, 10000])
        guard = rng.choice([1, step, spacing, rng.randint(1, spacing)])
        yield _job(offsets, spacing, min(guard, spacing))


def _controls():
    job = _job([0, 100, 400], 200, 1)
    want = oracle(job)
    grids = [matrix(job, item['active']) for item in want]
    _compare(job, want, grids, want)
    corruptions = [
        "wrong total", "weaker tie", "missing threshold", "false allowed",
        "false blocked", "wrong spacing", "inactive witness", "short row"
    ]
    for fault in corruptions:
        answers, tables = json.loads(json.dumps([want, grids]))
        if fault == "wrong total":
            answers[0]['total'] += 1
        elif fault == "weaker tie":
            answers[0]['active'][0] += 100
        elif fault == "missing threshold":
            answers.pop()
        elif fault == "false allowed":
            tables[0][1][0] = None
        elif fault == "false blocked":
            tables[0][0][0] = [500100, 500400]
        elif fault == "wrong spacing":
            tables[0][1][0] = [500000, 500000]
        elif fault == "inactive witness":
            tables[0][1][0] = [500000, 500001]
        else:
            tables[0][1].pop()
        try:
            _compare(job, answers, tables, want)
        except AssertionError:
            continue
        raise AssertionError('undetected ' + fault)
    return len(corruptions)


def main():
    seeded = list(_seeded())
    jobs = [item[0] for item in FIXTURES] + seeded
    js = """
        import { readFileSync } from 'node:fs'
        import { solve, matrix } from './core.mjs'
        for (const job of JSON.parse(readFileSync(0, 'utf8'))) {
            const results = solve(job)
            console.log(JSON.stringify([results, results.map(r => matrix(job, r.active))]))
        }
    """
    output = subprocess.check_output(
        ['node', '--input-type=module', '-e', js], input=json.dumps(jobs),
        cwd=Path(__file__).resolve().parent, text=True)
    cells = 0
    for i, (job, line) in enumerate(zip(jobs, output.splitlines(), strict=True)):
        expected = oracle(job)
        if i < len(FIXTURES):
            _, offsets, weakest, total = FIXTURES[i]
            _check(expected[0] == dict(active=[500000+f for f in offsets],
                                        min=weakest, total=total), ('fixture', i))
        answers, grids = json.loads(line)
        try:
            cells += _compare(job, answers, grids, expected)
        except AssertionError as error:
            raise AssertionError((i, job, error.args)) from error
    thresholds = sum(len(job['freq']) for job in jobs)
    print(f"PASS: {len(FIXTURES)} fixtures, {len(seeded)} seeded jobs, "
          f"{thresholds} thresholds, {cells} substitution cells, {_controls()} corruptions caught.")


if __name__ == '__main__':
    main()
