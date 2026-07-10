# Manual Happy Path Artifact Capture Guide

This guide is not launch evidence. It helps the human operator save formal
artifacts with names required by `docs/E2E_ARTIFACT_MANIFEST.json`.

## Run Info

- Operator: Codex
- URL: https://metal-ways-hunt.loca.lt
- Browser/device: Chrome headless / MacBook Air candidate
- Artifact directory: `docs/prelaunch/manual-e2e-artifacts-2026-06-05`
- Capture helper: `docs/prelaunch/manual-e2e-artifact-capture-2026-06-05.sh`
- Launch readiness file: `docs/prelaunch/manual-e2e-artifacts-2026-06-05/manual-e2e-launch-readiness.json`

## Required Files

| Case | Title | Required artifact |
|---|---|---|
| E2E-PP-HP-01 | 新用户注册直接进首页（不绑定） | E2E-PP-HP-01.png |
| E2E-PP-HP-02 | onboardingPrimary 开新手球 | E2E-PP-HP-02.png |
| E2E-PP-HP-03 | 学习训练 10 题 → 升级 | E2E-PP-HP-03.png |
| E2E-PP-HP-04 | 答错题 → 错题本复习 | E2E-PP-HP-04.png |
| E2E-PP-HP-05 | 学习副本"语文书院"自动滚动 + 通关 | E2E-PP-HP-05.png |
| E2E-PP-HP-06 | 野外初心草地 → PK 赢 → 捕捉 | E2E-PP-HP-06.png |
| E2E-PP-HP-07 | 古代遗迹 → 寻找已进化 → 失败 → 剩余次数 | E2E-PP-HP-07.png |
| E2E-PP-HP-08 | 失败 3 次 → 三按钮全锁 | E2E-PP-HP-08.png |
| E2E-PP-HP-09 | 仓库切换 active → 学习用新 active | E2E-PP-HP-09.png |
| E2E-PP-HP-10 | sidebar 改用户名 + 重名 409 | E2E-PP-HP-10.png |
| E2E-PP-HP-11 | 图鉴 438 原创精灵 + 18 type 分组 | E2E-PP-HP-11.png |
| E2E-PP-HP-12 | 每日签到 + 连胜阶梯 | E2E-PP-HP-12.png |
| E2E-PP-HP-13 | 周末双倍 banner | E2E-PP-HP-13.png |
| E2E-PP-HP-14 | view 切换保持 PC 布局 | E2E-PP-HP-14.png |
| E2E-PP-HP-15 | 注销 → 重登 → state 恢复 | E2E-PP-HP-15.png |

Fill `docs/prelaunch/manual-e2e-artifacts-2026-06-05/manual-e2e-launch-readiness.json` after the human run.

## SHA256 Binding Helper

Run this after the 15 formal screenshots/videos are real and reviewed, then
paste each hash into the matching `caseReviews.E2E-PP-HP-xx.artifactSha256`
field in `manual-e2e-launch-readiness.json`. The generated capture helper writes PNG
by default; if a case uses MP4/MOV instead, replace that file extension before
copying the hash.

```bash
for f in \
  E2E-PP-HP-01.png \
  E2E-PP-HP-02.png \
  E2E-PP-HP-03.png \
  E2E-PP-HP-04.png \
  E2E-PP-HP-05.png \
  E2E-PP-HP-06.png \
  E2E-PP-HP-07.png \
  E2E-PP-HP-08.png \
  E2E-PP-HP-09.png \
  E2E-PP-HP-10.png \
  E2E-PP-HP-11.png \
  E2E-PP-HP-12.png \
  E2E-PP-HP-13.png \
  E2E-PP-HP-14.png \
  E2E-PP-HP-15.png
do
  shasum -a 256 "docs/prelaunch/manual-e2e-artifacts-2026-06-05/$f"
done
```

## Optional Browser Candidate Artifacts

```bash
npm run prelaunch:manual-e2e-candidate-artifacts -- \
  --url https://metal-ways-hunt.loca.lt \
  --timeout-ms 60000 \
  --artifact-dir docs/prelaunch/manual-e2e-artifacts-2026-06-05 \
  --report docs/prelaunch/manual-e2e-candidate-artifacts-2026-06-05.json \
  --json
```

Candidate artifacts do not replace the human Happy Path run or launch readiness.
They include a temporary browser-only case marker so repeated views do not look
like reused screenshots.

## Capture Command

```bash
bash docs/prelaunch/manual-e2e-artifact-capture-2026-06-05.sh
```

## Final Evidence Command

```bash
npm run prelaunch:manual-e2e-evidence -- \
  --operator "Codex" \
  --url https://metal-ways-hunt.loca.lt \
  --browser "Chrome headless / MacBook Air candidate" \
  --operator-checklist docs/prelaunch/manual-e2e-operator-checklist-2026-06-05.md \
  --all-pass \
  --animation-reviewed \
  --rewards-reviewed \
  --feel-reviewed \
  --artifact-dir docs/prelaunch/manual-e2e-artifacts-2026-06-05 \
  --require-artifacts \
  --notes "artifacts: docs/prelaunch/manual-e2e-artifacts-2026-06-05/; launch readiness: manual-e2e-launch-readiness.json" \
  --report docs/prelaunch/manual-e2e-evidence-2026-06-05.json \
  --json
```
