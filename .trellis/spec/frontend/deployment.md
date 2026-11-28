# 部署：真实的 CI 与服务器目录（2026-11-29 实测）

> 这份文档替代"看 workflow 猜部署"的做法。所有结论都来自仓库文件 + 服务器实测。

---

## 1. CI 只做构建，不做部署

\`.github/workflows/deploy-test-server.yml\`（push 到 \`master\` 或手动触发）：

```
checkout → node 22 → npm ci → npm run build → tar dist.tar.gz
        → 删除失败的旧 run → upload artifact（保留 3 份）→ prune 旧 artifact
```

**没有部署步骤，也没有 self-hosted runner。**

服务器侧实测（\`CLL.Net\` = 110.42.61.140）：

| 检查 | 结果 |
|---|---|
| \`/home/*/actions-runner\`、\`/opt/actions-runner\` | 不存在 |
| \`systemctl | grep runner\` | 无 |
| 站点目录 \`.git\` | 无 |
| \`crontab -l\` 里的部署任务 | 无（全是宝塔的日志切割 / 备份） |

⇒ **上线是人工的**：把 \`dist/\` 上传（覆盖）到 \`/www/wwwroot/<站点>/\`。
所以 CI 红只会导致"产物不归档"，**不影响站点**；"CI 绿灯 = 可以部署"靠人守。

---

## 2. 服务器目录结构

| 站点 | 路径 |
|---|---|
| 生产 | \`/www/wwwroot/lcdxnet.am-allnet.com\` |
| 测试 | \`/www/wwwroot/test-lcdxnet.am-allnet.com\` |

宝塔面板管理，nginx 1.30.8，vhost 在 \`/www/server/panel/vhost/nginx/*.conf\`，站点的 \`root\` 直指上述目录。

### 生产目录实测（体积与来源）

| 条目 | 体积 | 来源 |
|---|---|---|
| \`announcement/\` | **37 MB** | 运行时上传的公告图（2024-12 起），**不在 dist 里** |
| \`SEGA_Humming v2-B*.ttf\` ×2 | 8.4 MB | 2024-10 遗留字体，**不在 dist 里** |
| \`assets/\` | 5.9 MB | dist |
| \`index.html\` / \`sw.js\` / \`manifest.webmanifest\` / \`workbox-*.js\` / \`favicon.ico\` | 小 | dist |
| \`web_config/\`、\`web.config\`、\`.htaccess\`、\`404.html\` | 20 KB | IIS/Apache 时代的遗留 |
| \`assets/i18n/{zh,en}.json\` | 120 KB | 来自 \`public/\`，**全站无人引用**（见第 4 节） |

**结论：生产目录 = dist 内容 + 运行时数据 + 历史垃圾，混在一起，人工覆盖部署从不清理。**

由此产生两个方向的风险：
1. 遗留文件长期累积（已 45 MB+ 与本项目无关）；
2. 将来若在源码里**删掉**某个文件，覆盖式部署**不会**把它从线上删掉。

---

## 3. 安全部署配方（如果要做自动化）

\`\`\`bash
# 关键：--delete 会清掉 exclude 之外的所有东西，announcement/ 与 media/ 必须先排除
rsync -av --delete \
  --exclude 'announcement/' \
  --exclude 'media/' \
  --exclude 'web_config/' \
  --exclude 'web.config' \
  --exclude '.htaccess' \
  --exclude '.user.ini' \
  /local/dist/ /www/wwwroot/lcdxnet.am-allnet.com/
\`\`\`

- **不要**图省事直接 \`rm -rf\` 站点目录：\`announcement/\` 是用户上传的公告图，删了不可恢复。
- 首次使用前先在 \`test-lcdxnet\` 上跑一遍，并核对 \`announcement/\` 数量不变。

---

## 4. 死文件：\`assets/i18n\`

线上实测：

\`\`\`
curl -H 'Host: lcdxnet.am-allnet.com' http://127.0.0.1/assets/i18n/zh.json
→ 200 (60965 bytes)        # 文件确实部署了、能被访问
\`\`\`

但：

| 检查 | 结果 |
|---|---|
| 站点 \`assets/*.js\` 里是否出现 \`assets/i18n\` | **0 处** |
| \`sw.js\` 预缓存清单里是否有它 | **0 条** |
| 仓库源码里是否引用 | **0 处**（只有 README 与审计脚本提到） |

⇒ 它"存在、可访问、但没有任何消费者"。这是随脚手架（\`5e7056b\`）带进来的副本，从来没人接线。
**不要为它设 CI 门禁**——那会用一份死文件去拦构建。真要守，守的是 \`missing-source-key\` 与
\`interpolation-drift\`（代码用了但字典缺 key / 中英插值变量不一致）。
