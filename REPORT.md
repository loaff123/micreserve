# Keeping a replacement for each microphone

A spare that clashes with the full lineup may become useful when one transmitter stops. In the three-frequency README example, 500.000, 500.500 and 501.000 MHz together produce an exact third-order collision. Any two pass. One silent spare can replace either active channel in separate incidents. Requiring it to work alongside both primaries would discard that option.

## Use case and scope

[Shure's backup guide](https://content-files.shure.com/Pubs/wireless-workbench-7/en-US/en-US/c_2825938f-9228-4e68-8bcb-d3953b3f68c5.html) describes finding primary frequencies first and then backups. [Compatibility profiles](https://content-files.shure.com/Pubs/wireless-workbench-7/en-US/en-US/c_0a630b32-b650-4198-a7b5-945401ed615f.html) illustrate trade-offs between spacing and channel count. [Selection and Operation of Wireless Microphone Systems, Appendix A](https://content-files.shure.com/Pubs/selection-and-operation-of-wireless-microphone-systems/selection_and_operation_of_wireless_microphone_systems_english.pdf#page=59) explains intermodulation products. These motivate the problem. No commercial software was benchmarked.

Assume an operator already has a short list screened for the site, compatible hardware and one spacing profile. The question is how many microphones can run if every one needs at least k possible individual replacements. There is no measured RF data here. An available cell only passes the stated mathematical rules.

## Exact search

Use integer kHz. Reject pairs closer than spacing. For each mix a+b−c and victim d, reject absolute distance |a+b−c−d| below guard. The two groups {a,b} and {c,d} are disjoint, c differs from d, and a=b models a two-transmitter product. Equality passes. Excluding the sources as victims is consistent with these tests. Landing near a or b reduces to a direct spacing test. Landing near c for distinct a and b corresponds to 2c−a near b. The guard never exceeds spacing. Other mixing orders and product strengths are outside the model.

Represent each conflicting set E by a bit mask. For each member f, mark f in B[E without f]. A subset OR transform propagates those bits to supersets. After processing each bit position the table accounts for dropping that bit or keeping it, so B[S] contains exactly the frequencies which complete some conflict using members of S. A lineup S is valid precisely when it has no member in B[S]. For each active f, the allowed idle options are the complement within the candidate pool of

    S ∪ B[S without f]

The original f stays excluded. Count bits, take the minimum across f and sum the counts. Among sets of the same minimum keep the largest, then the greatest sum, then the lexicographically smallest ascending frequency list. A descending suffix scan yields the largest lineup meeting every requested threshold, preferring a larger minimum at equal size. At least one active channel always works, even for k = n−1. The primary-first baseline uses the same constraints and maximum size, resolving ties only by ascending list.

If maximum capacity is M, removing k members leaves at least M−k active when k < M. Each removed member can replace any remaining one because every subset of a compatible lineup is compatible. Thus requiring one option can cost at most one channel. A one-channel gain over a deletion repair is the largest possible at k=1.

[core.mjs](core.mjs) takes O(n⁴ + n·2ⁿ) time and O(2ⁿ) working space. The main table at 22 candidates uses 16 MiB. The browser computes both searches on the main thread, so large edits can pause briefly. It recomputes only the selected matrix with direct product checks when changing target. [formats.mjs](formats.mjs) checks the selected counts again. Reports are recomputed for consistency, without authentication.

## Evidence

| Acceptance check | Recorded result |
|---|---|
| Independent enumeration, ≥400 seeded small jobs, no disagreement | [Python](reference.py) directly forms each product and tests substitutions. 432 seeded cases plus 10 fixtures, 2413 thresholds, 20933 cells, all matched. Eight corruptions caught. |
| Independent medium check and negative controls | [13 Node tests](test.mjs), including 100 candidate pools of size 10–15, seed 87299332. An [invented available cell](evidence/damaged.json) fails CLI verification. |
| Same-input baseline study, ≥500 jobs | 576, no verified baseline exceeded the selected objective. [Group results and failure samples](evidence/benchmark.json). |
| Two 22-candidate searches under 5 s each, peak below 384 MiB | 256.14 ms sparse, 94.84 ms dense. Whole benchmark peak 66260 KiB. |
| Browser workflow and downloads | [Four widths](evidence/browser.txt), 320–1366 px. Keyboard navigation, simulated touch, EN/ZH, invalid edits, refresh, maximum pool, same-origin requests and console checks. CLI CSV parity and independent Python matrix check. [12 axe scans](evidence/axe.txt) with zero violations. Inconclusive contrast nodes checked against computed colours, minimum 6.86 to 1. |

The medium test enumerates increasing sets with distinct positive pair differences separated by at least guard. Two close differences imply a near equality of pair sums, including a repeated term for adjacent differences. If they share the high or low endpoint the other endpoints would violate spacing. Conversely a forbidden pair-sum relation can be rearranged as two close differences. Opposite signs cannot be within guard because every pair already passes spacing.

### Paired experiment

[benchmark.mjs](benchmark.mjs) uses seed 0x41c0ffee. Each combination of 7, 10, 13 or 16 candidates and six families runs all 24 method orders on generated inputs. The families cover regular, jittered, packed, wide, split and paired-control lists. After 24 warm-ups, every method runs to completion on the same jobs, one JS thread, Linux x86-64 AMD EPYC 9V74, Node 24.22.3. Repair extends the primary run with the best single deletion if needed. Rescoring the spacing-only method under full rules is outside its timing.

| Strategy | Result with at least one alternative required | Median ms |
|---|---|---:|
| Joint search, all targets | Retained unconstrained capacity in 211 cases | 0.116 |
| Ascending first fit | Met target in 246, reached constrained capacity in 237 | 0.037 |
| Primary first | Met target in 169 | 0.129 |
| Primary with deletion repair | Same channel count in 534, one fewer in 42 | 0.244 |
| Exact spacing only | 378 invalid lineups and 23 more lost their reserve under full checks | 0.014 |

All 96 paired controls tied the primary baseline. At k=2 only 73 cases retained unconstrained capacity. Greedy was quicker. Timings vary with load. These deliberately balanced synthetic lists give no estimate of field reliability or likely benefit at a venue. The 16-candidate example was selected to demonstrate a difference at equal capacity.

### Review and rights

Review clarified the full-capacity comparison state, decimal point requirement and empty CSV case. Staging caught a missing static marker and an inappropriate ARIA attribute. Both were corrected before release. No physical radios, phones or screen readers were tested.

Original code, illustrative data and vector mark use the [MIT licence](LICENSE). No third-party assets or packages are included in the static site. Test-only dependencies are Playwright (Apache-2.0), greenlet (MIT and PSF), pyee (MIT), typing_extensions (PSF) and axe-core (MPL-2.0). See [archive allowlists](release.py).
