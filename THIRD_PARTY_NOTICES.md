# 第三方开源组件与原作者署名声明（THIRD_PARTY_NOTICES）

本项目 `aqua_viewer_lcdx`（`AGPL-3.0-or-later`）在前端集成并衍生了 Majdata 生态的开源组件。以下列明各上游项目、我方 Fork、原作者、许可证及合规组合分发说明。所有版权归各原作者与贡献者所有；完整许可证文本随对应源码一同保留。

## 1. `@majdata/majview`（MajdataView-js）

- 用途：本前端内嵌的 Majdata 谱面预览引擎（渲染、Simai 解析、回放与默认皮肤资源）。
- 上游仓库：<https://github.com/TeamMajdata/MajdataView-js>
- 我方 Fork：<https://github.com/XaviorShen/MajdataView-js>（以 Git 子模块方式引入于 `vendor/majview`，未在仓库内修改其源文件）
- 主要作者：`LeZi9916` 及 MajdataView-js 全体贡献者。
- 许可证：`LGPL-2.1`（GNU Lesser General Public License, Version 2.1），许可证全文保留于 `vendor/majview/LICENSE`。

## 2. `MajdataNet`

- 用途：本项目的谱面/数据后端与前端界面参照来源。
- 上游仓库：<https://github.com/TeamMajdata/MajdataNet>
- 我方 Fork：<https://github.com/XaviorShen/MajdataNet>
- 初始作者：`LingFeng-bbben` 及 `TeamMajdata` 全体贡献者，包括但不限于：`anqtal`、`LingFeng-bbben`、`小小红白 / HakureiYoru`、`霧雨バニラ / KirisameVanilla`、`LeZi9916`、`SniperPigeon`、`SparkBarry` 等。
- 许可证：`GPL-3.0`（GNU General Public License, Version 3）。

## 3. 衍生与关联致谢

以下项目为本次集成相关算法、资源或实现思路的来源，特此致谢：

- `TeamMajdata/MajSimai`（<https://github.com/TeamMajdata/MajSimai>）：Simai 谱面解析器的移植来源，许可证 `GPL-3.0`。
- `TeamMajdata/MajdataPlay`（<https://github.com/TeamMajdata/MajdataPlay>）：默认皮肤与判定动画的参考来源，许可证 `GPL-3.0`。

## 4. 许可证兼容性与组合分发说明

- `aqua_viewer_lcdx` 整体以 `AGPL-3.0-or-later` 分发。
- 与 `MajdataNet`、`MajSimai`、`MajdataPlay`（均为 `GPL-3.0`）的组合：依据 GPLv3 第 13 条（GNU Affero General Public License 与 GPLv3 的兼容条款），`GPL-3.0` 代码可与本项目的 `AGPL-3.0-or-later` 作品合法组合并作为整体分发；本项目源代码按 AGPL-3.0-or-later 向网络交互用户提供。
- 与 `@majdata/majview`（`LGPL-2.1`）的组合：依据 LGPLv2.1 第 3 条，LGPLv2.1 作品可在满足其条款的前提下与采用其他许可证的作品组合分发；本项目以子模块/独立目录形式保留其原始源码与 `LICENSE`，未修改其内部文件，并保留其版权与许可证声明，用户可依 LGPL 条款替换该组件。
- 各组件许可证原文分别以其仓库内 `LICENSE` 文件为准；本声明不改变、不替代任何原始许可证授予的权利与义务。

## 5. 其他第三方运行依赖

- `pixi.js`（MIT）、`react-icons`（MIT）、`fflate`（MIT）等 npm 依赖的版权与许可证见各自包内的 `LICENSE` 文件，随依赖安装与构建产物一并分发。
