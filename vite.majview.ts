import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';

// 皮肤目录唯一来源：vendor/majview/skin（子模块，不复制第二份到 public）。
const SKIN_ROOT = path.resolve(import.meta.dirname, 'vendor/majview/skin');
const SKIN_URL_PREFIX = '/majview/skin/';

const CONTENT_TYPES: Record<string, string> = {
  '.json': 'application/json; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.mp3': 'audio/mpeg',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

function listSkinFiles(dir: string, prefix = ''): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const name = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...listSkinFiles(path.join(dir, entry.name), name));
    else if (entry.isFile()) files.push(name);
  }
  return files;
}

// 将 /majview/skin/* 安全解析到皮肤目录内的真实文件，拒绝越界、空字节与目录。
function resolveSkinFile(url: string): string | null {
  const pathname = url.split(/[?#]/, 1)[0] ?? '';
  if (!pathname.startsWith(SKIN_URL_PREFIX)) return null;
  let relative: string;
  try {
    relative = decodeURIComponent(pathname.slice(SKIN_URL_PREFIX.length));
  } catch {
    return null;
  }
  if (!relative || relative.includes('\0')) return null;
  const target = path.resolve(SKIN_ROOT, relative.replace(/\\/g, '/'));
  const rootWithSep = SKIN_ROOT.endsWith(path.sep) ? SKIN_ROOT : SKIN_ROOT + path.sep;
  if (!target.startsWith(rootWithSep)) return null;
  try {
    if (!statSync(target).isFile()) return null;
  } catch {
    return null;
  }
  return target;
}

export function majViewSkin(): Plugin {
  return {
    name: 'majview-skin',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url?.startsWith(SKIN_URL_PREFIX)) return next();
        const file = resolveSkinFile(req.url);
        if (!file) {
          res.statusCode = 404;
          res.end('Not Found');
          return;
        }
        const type = CONTENT_TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
        res.statusCode = 200;
        res.setHeader('Content-Type', type);
        res.setHeader('Content-Length', String(statSync(file).size));
        res.setHeader('Cache-Control', 'no-cache');
        res.end(readFileSync(file));
      });
    },
    generateBundle() {
      for (const name of listSkinFiles(SKIN_ROOT)) {
        this.emitFile({
          type: 'asset',
          fileName: 'majview/skin/' + name,
          source: readFileSync(path.join(SKIN_ROOT, name)),
        });
      }
    },
  };
}
