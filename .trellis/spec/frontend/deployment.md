# 部署：真实链路（2026-11-29 复核）

> 前两版本文档写错过两次（一次说"没有部署步骤"、一次说"人工覆盖部署"），根因都是**只读了 workflow 的前
> 3500 字符**——文件共 214 行，\`deploy\` job 从第 151 行才开始。读 CI 配置请读完整文件。

---

## 1. 前端是自动部署

\`.github/workflows/deploy-test-server.yml\`（trigger: push master / 手动）三个 job：

```
build   : npm ci → npm run build → tar -czf dist.tar.gz dist/ → upload-artifact
prune   : 只保留最近 3 次构建的 artifact
deploy  : needs: build
          ├─ actions/download-artifact (dist)
          ├─ appleboy/scp-action  → 把 dist.tar.gz 传到 服务器:/tmp/lcdx-portal
          └─ appleboy/ssh-action  → 解包 + rsync 到站点目录
```

deploy 的实际脚本（第 182-213 行）：

\`\`\`bash
STAGE=/tmp/lcdx-portal
DOC=/www/wwwroot/lcdxnet.am-allnet.com

cd "$STAGE" && rm -rf dist && tar -xzf dist.tar.gz

rsync -a --delete \
  --exclude=announcement --exclude=media --exclude=web_config \
  --exclude='*.ttf' --exclude=404.html --exclude=web.config \
  --exclude=.user.ini --exclude=.htaccess \
  "$STAGE/dist/" "$DOC/"

chown -R www:www "$DOC" || true
find "$DOC" -type d -exec chmod 755 {} +
find "$DOC" -type f -exec chmod 644 {} +
\`\`\`

**注意 \`HAS_DEPLOY_SECRETS\` 开关**：deploy 两步都带
\`if: env.HAS_DEPLOY_SECRETS == 'true'\`，条件来自 \`REMOTE_HOST\` / \`REMOTE_USER\` / \`SSH_PRIVATE_KEY\`。
secrets 缺失时**表现为"只构建不部署"**——这也是最容易误判成"人工部署"的现象。

---

## 2. 三个直接推论（写代码前必须知道）

1. **CI 红 = 不上线。** deploy \`needs: build\`，build job 里任何一步失败（含 \`npm run lint\`）都会让 deploy
   不执行。所以"往 build job 加检查"就是"往自动上线加门槛"——只加真正该拦的东西。
2. **\`rsync --delete\` 会自动清理线上残留。** 从 \`dist\` 消失的文件，线上也会被删（除非命中 exclude）。
   所以删掉 \`public/assets/i18n/\` 是**安全且自净**的，不需要人工上服务器删。
3. **exclude 列表就是"线上保留但不在仓库里"的清单。** 目前是：
   \`announcement\`（用户上传的公告图，37 MB）、\`media\`、\`web_config\`、\`*.ttf\`（2024 遗留字体 8.4 MB）、
   \`404.html\`、\`web.config\`、\`.user.ini\`、\`.htaccess\`。
   **改 exclude 之前先想清楚**：删掉某个 exclude，下次部署就会把那个文件从线上删掉。

---

## 3. 服务器现状（SSH 实测，主机别名 `CLL.Net`）

| 项 | 值 |
|---|---|
| 面板 | 宝塔，nginx 1.30.8，vhost 在 \`/www/server/panel/vhost/nginx/\` |
| 生产 root | \`/www/wwwroot/lcdxnet.am-allnet.com\` |
| 测试站 | \`/www/wwwroot/test-lcdxnet.am-allnet.com\`（**workflow 不部署它**，名字里的 test 是历史命名） |
| 目录体积 | \`announcement/\` 37 MB（exclude，用户数据）· \`*.ttf\` 8.4 MB（exclude）· \`assets/\` 5.9 MB |
| \`.user.ini\` | 宝塔设了 \`chattr +i\`，deploy 里已用 \`|| true\` 容错 |

---

## 4. 死文件：\`assets/i18n\`

| 检查 | 结果 |
|---|---|
| 线上 \`curl /assets/i18n/zh.json\` | 200（60965 bytes）——**部署了、可访问** |
| 站点 \`assets/*.js\` 引用 \`assets/i18n\` | 0 处 |
| \`sw.js\` 预缓存条目 | 0 条 |
| 仓库源码引用 | 0 处（仅 README 与审计脚本提到） |

结论不变：**存在、可访问、无消费者**。另外 `scripts/audit-i18n.mjs` 自 bootstrap 起从未接入 CI 或任何 npm script，
它的「红」不代表回归——不要因为跑它报错就去改业务文件。它来自 \`public/\`（脚手架 \`5e7056b\` 带入），
配合推论 2，删掉后下次自动部署会把它从线上清掉。

---

## 5. 读 CI 的正确姿势

- 直接看行数：\`wc -l .github/workflows/*.yml\`，本文件 **214 行**。
- 搜关键动作：\`rg -n 'deploy|rsync|scp|ssh-action|appleboy' .github/workflows/\`。
- 不要假设"没看到就是没有"——workflow 的 job 顺序里，部署往往在最后。
