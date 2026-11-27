# Tooling：build / typecheck / lint / tests

> 本文件记录**为什么这样配**，不是命令列表（命令见 README「常用命令」）。
> 最后核对：2026-11-28。

---

## 1. 四层各管什么

| 层 | 命令 | 管什么 | 典型能抓到的 |
|---|---|---|---|
| 类型 | `npm run typecheck`（或 `build` 里的 `tsc -b`） | 类型契约 | 字段不存在、参数不匹配、返回值对不上 |
| **静态可疑写法** | `npm run lint`（oxlint） | **TypeScript 表达不出来的东西** | 渲染期读写 ref、渲染期调 `Date.now()`、重复枚举值、未使用变量、hooks 依赖漏 |
| 行为 | `npm run test:lcdx-regression`（Playwright） | 真实点击/渲染结果 | 按钮点了没反应、文案不对、状态没刷新 |
| 格式 | 无（本仓没有 prettier） | — | — |

关键点：**lint 不是 typecheck 的替代品，也不是它的超集**。两者交集很小。

---

## 2. 为什么是 oxlint，而不是 ESLint

本仓 `typescript@7.0.2`。`typescript-eslint`（含 `@typescript-eslint/parser`）当前最新 `8.74.0`
在启动时就硬校验编译器版本：

```
typescript-eslint does not support TS 7.0.
Please see https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/#running-side-by-side-with-typescript-6.0
```

可用出路只有"侧装一份 TS 6 专供 lint"，代价是 lint 与 build 使用两套编译器语义，收益不划算。

`oxlint`（Oxc 项目，Rust 实现）不调用 TS 编译器 API，直接解析 TS/TSX，规则名与 ESLint 兼容：

| 指标 | 值 |
|---|---|
| 扫描范围 | `src` + `tests`，192 个文件 |
| 耗时 | ~127 ms（28 线程） |
| 安装体积 | node_modules 里 16.1 MB（本体 2.3 MB + Win 平台二进制 13.7 MB） |
| 是否进产物 | **否**。devDependency；`dist/assets/*.js` 里搜 `oxlint` 为 0 命中 |
| 配置文件 | `.oxlintrc.json`（扁平 JSON，无 JS 配置） |

---

## 3. 当前配置的取舍（重要）

2026-11-28 首次接入时的全量基线是 **4380 warnings / 159 errors**，直接阻塞会让 `lint` 永远红。
因此按下表处理，目标是"**跑得起来 + 报的是真问题**"，并把开回来的工作拆成 ratchet 任务。

| 规则 | 状态 | 理由 |
|---|---|---|
| `react/react-in-jsx-scope` | off | React 17+ 自动 JSX runtime，不需要 `React` 在作用域 |
| `no-unused-vars` | **error**（`argsIgnorePattern/varsIgnorePattern: ^_`、`caughtErrors: none`） | 实测 54 处里 **53 处是未使用的 catch 参数**（`catch (error) {}`），豁免后只剩 1 处真未使用变量，已修；规则因此可以真正开启 |
| `react-hooks/exhaustive-deps` | off（**实测 43 处 / 34 文件**） | 需逐个判断依赖是否真缺，改动面 34 个文件，不适合发布前批量动 |
| `react/set-state-in-effect` | off（**实测 52 处 / 31 文件**） | React Compiler 建议项，涉渲染期副作用，需逐个结合业务判断 |
| `typescript/no-duplicate-enum-values` | off | 别名枚举是刻意写法（如 `LOGIN_FAILED` / `AUTH_INVALID_CREDENTIALS` 同为 34011） |
| `react/no-children-prop` | off | 仅 UI-parity 测试里刻意构造 |
| `no-useless-escape` | off | 正则字符类误报 |
| `react/refs` / `react/purity` / `react/preserve-manual-memoization` | **warn**（7 条） | React Compiler 建议项，需逐组件判断，先留痕不拦 |

当前结果：**0 error / 7 warning**。

> `no-unused-vars` 已于 2026-11-28 真正开启（不是"off 了事"）：先量化到 54 处、识别出其中 53 处只是 catch 参数，
> 用 `caughtErrors: none` 豁免，再修掉唯一的真问题。这类"看起来很多、实际只差一条配置"的规则，先测再决定，
> 不要直接 off。

> ratchet 计划：`.trellis/tasks/11-28-lint-baseline-ratchet/`（顺序：no-unused-vars → exhaustive-deps → set-state-in-effect）。

---

## 4. 怎么用

```bash
npm run lint        # src + tests
npm run typecheck   # src + tests（tsconfig.app.json + tsconfig.tests.json）
npm run build       # tsc -b + vite build
npm run test:lcdx-regression
```

- `tsconfig.tests.json` 是**独立**配置：`tsc -b` 只覆盖 `src`，`tests/` 不在其中，没有它 spec 里的类型错误没人发现。
- 加新规则：改 `.oxlintrc.json` 的 `rules`，并在本文件第 3 节登记理由。
- **CI 会跑** `npm run lint`（`.github/workflows/deploy-test-server.yml` 的 "Lint" 步骤，位于 build 之前）。
- `node scripts/audit-i18n.mjs` **不进 CI**：它目前还会校验 `public/assets/i18n` 这份**没有运行时引用**的副本，
  为一个死文件设关卡不合理。详见 `11-28-i18n-catalog-sync` 的「副本是否还在用」一节。
- **不要**为了消警告加 `// oxlint-disable`：先把规则降级为 `warn` 并在此登记，再排期修。

---

## 5. 何时该信谁

| 症状 | 先看 |
|---|---|
| 编译报错 / 字段对不上 | `typecheck` |
| 页面白屏、点了没反应 | `test:lcdx-regression`（或手动跑 dev） |
| 代码看着对但行为诡异（读旧值、重复渲染） | `lint` 的 `react/refs`、`purity` 两类 |
| 依赖未使用、死代码 | `lint` 的 `no-unused-vars`（ratchet 开启后） |
