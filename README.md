# MicReserve

[Open MicReserve](https://loaff123.github.io/micreserve/) · [简体中文](#简体中文)

Seven microphones fit the stage example. One maximum-size lineup leaves a microphone with no substitute. Change just one primary frequency from 552.975 to 553.325 MHz and all seven have at least one alternative.

MicReserve helps a sound crew compare small lists of pre-screened frequencies. Choose how many individual alternatives each mic needs. The planner finds the largest compatible lineup under that requirement and explains each blocked swap. It runs locally in your browser or with Node 24.

**One change at a time.** The old carrier must be completely off before the replacement starts. All other carriers stay put. An idle frequency can cover several possible outages separately. The count does not promise simultaneous backups.

## Try the example

Run `node cli.mjs demo` offline with no packages. For the interactive workspace, run `python3 -m http.server 3000 --bind 127.0.0.1` from this folder and visit http://127.0.0.1:3000/ in a modern browser.

| Synthetic stage, 16 candidates | Active | Fewest alternatives on any row | Valid individual swaps |
|---|---:|---:|---:|
| Primary first | 7 | 0 | 7 |
| At least one per mic | 7 | 1 | 12 |
| At least two per mic | 6 | 5 | 37 |

1. Select **Primary first**. The highlighted row has no fallback. This baseline breaks ties by ascending frequency alone.
2. Return to the reserve plan. Turn off 550.425 MHz in the model and try 552.975 MHz. This passes both checks. Move one cell right for a blocked trial and its third-order product.
3. Set the target to 2. Six channels fit and the best such plan gives each at least five choices. The requested number is a lower bound.
4. Choose **Edit frequencies** to paste your own list. Use MHz with a decimal point, separated by spaces, commas or new lines. Both limits are whole kHz. Save before refreshing. Inputs stay in the browser.

Table rows are active carriers with their replacement counts. Columns are idle carriers. Click a cell or use arrow keys. Scroll sideways on small screens. **S** marks insufficient spacing. **2** and **3** mark a third-order product from two or three transmitters. A blocked cell shows one reason. The plot shows positions only. Close marks can overlap.

## Command line

Use sorted, unique integer **kHz** in the JSON file, including the frequencies. A minimal example is below.

```json
{"freq":[500000,500500,501000],"spacing":100,"guard":40}
```

```sh
node cli.mjs plan examples/stage.json 1 > ../plan.json
node cli.mjs verify examples/stage.json ../plan.json
node cli.mjs csv examples/stage.json 1 > ../swaps.csv
```

The final argument to plan or csv defaults to 1. Supply 0 through candidate count minus one or `primary`. A zero target still prefers better backups at equal capacity. Use 2–22 candidates between 100000 and 999999 kHz and 1 ≤ guard ≤ spacing ≤ 10000 kHz. Inputs are UTF-8 JSON up to 1 MiB with unique keys and plain integer tokens. Keep generated reports compact. Verification recomputes the plan.

Reports include plans indexed by target, the primary baseline, the selected plan, idle list and matrix. A null cell means available. CSV lists every off/trial pair, one blocking witness when relevant, its absolute residual and both limits in kHz. If all frequencies are active the CLI writes a header only and the browser disables CSV.

### Limits

This is a frequency arithmetic check for interchangeable radios sharing a profile. The synthetic frequencies and guards are illustrative. Use only locally permitted frequencies your equipment supports. Check real site occupancy, interference sources, equipment guidance and local rules. Confirm with a scan and soundcheck. The model ignores signal power, bandwidth beyond the chosen limits, external transmitters, higher orders, receiver behaviour and hardware switching time. A new interfering signal on a lost channel violates the silent-carrier assumption.

## Reproduce

```sh
node --test test.mjs
python3 -I -B reference.py
node benchmark.mjs > ../benchmark.json
python3 -I -B release.py ../source.zip
python3 -I -B release.py --site ../site.zip
```

Use fresh output paths. Optional browser checks require Chromium as `chromium` on PATH, Python 3.12 and npm.

```sh
python3 -m venv ../env
../env/bin/python -m pip install -r requirements.txt
npm ci --prefix qa --ignore-scripts
../env/bin/python -I -B browser.py ../shots
../env/bin/python -I -B a11y.py
```

[Technical report](REPORT.md) · [Measurements](evidence/) · [Runtime versions](runtime.lock) · [MIT licence](LICENSE)

## 简体中文

同样是 7 路话筒，舞台样例中按频率从低到高打破平局的最大方案有一路没有替补。把 552.975 MHz 改为 553.325 MHz 后，7 路各自都有至少一个备选，共 12 种单路替换。

**先关后换，每次只换一路。** 原发射机须完全静默，其他频道不动。一个闲置频率可分别用于多种故障，不能据此推断同时替换多路仍然兼容。

用 Node 24 运行 `node cli.mjs demo` 即可离线查看结果。也可按上文命令启动网页，切换简体中文，比较「主频优先」和备选方案。目标设为 2 时可保留 6 路，每路实际至少有 5 个备选。表格的行表示停用的主频，行尾数字是可用备选数，列表示试换频率。点选或用方向键检查。S 表示载频过近，2 和 3 表示由对应数量的发射机产生三阶互调。每格只列一个阻碍原因。

网页输入 2 至 22 个不同频率，单位 MHz，小数点用英文句点。间距与保护间隔使用整数 kHz。JSON 文件中的所有频率均使用整数 kHz，须严格递增。支持 100000 至 999999 kHz，且 1 ≤ 保护间隔 ≤ 间距 ≤ 10000 kHz。目标为 0 至候选数减一，或用 primary 只按主频数量和频率排序。报告可用上文命令复核。CSV 每行列出一个停用和试换组合。全部频率均在用时命令行只输出表头，网页禁用 CSV。刷新前请保存。

样例和基准均为合成数据。只考虑设备均可使用的候选清单、统一间距和三阶互调规则。未验证实际场强、外部发射源、设备行为和高阶互调。若原频率出现新干扰源，则不能直接沿用本模型的静默假设。请核对当地许可与设备要求，现场扫描并试音。详见[技术报告](REPORT.md)与 [MIT 许可](LICENSE)。
