import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ExternalLink, Heart, Scale } from 'lucide-react';
import { AppDialog } from '@/components/shared/AppDialog';
import { cn } from '@/lib/utils';

const UPSTREAM_REPOS = [
  { label: 'TeamMajdata / MajdataNet', url: 'https://github.com/TeamMajdata/MajdataNet' },
  { label: 'TeamMajdata / MajdataView-js', url: 'https://github.com/TeamMajdata/MajdataView-js' },
] as const;

const FORK_REPOS = [
  { label: 'XaviorShen / MajdataNet', url: 'https://github.com/XaviorShen/MajdataNet' },
  { label: 'XaviorShen / MajdataView-js', url: 'https://github.com/XaviorShen/MajdataView-js' },
] as const;

type Repo = { readonly label: string; readonly url: string };

function isSafeHttpUrl(value: string | undefined): value is string {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function RepoLink({ repo }: { repo: Repo }) {
  return (
    <a
      className="mpp-credits-link"
      href={repo.url}
      target="_blank"
      rel="noopener noreferrer"
      title={repo.url}
    >
      <span>{repo.label}</span>
      <ExternalLink className="mpp-credits-link-icon" aria-hidden="true" />
    </a>
  );
}

export interface MajdataAttributionFooterProps {
  majdataSongUrl?: string;
  className?: string;
}

/**
 * 播放器下方的常驻紧凑致谢条；点击按钮打开 GNU 协议、上游 Fork 与原作者署名详情弹窗。
 * 所有文案优先读取 majdataPreview:Attribution.*，并携带中英 defaultValue 回退。
 */
export function MajdataAttributionFooter({ majdataSongUrl, className }: MajdataAttributionFooterProps) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const isZh = (i18n.resolvedLanguage ?? i18n.language ?? '').toLowerCase().startsWith('zh');

  const credit = (key: string, zh: string, en: string): string => {
    const fallback = isZh ? zh : en;
    const value = t('majdataPreview:Attribution.' + key, { defaultValue: fallback });
    return typeof value === 'string' && value.length > 0 ? value : fallback;
  };

  const songUrl = isSafeHttpUrl(majdataSongUrl) ? majdataSongUrl : undefined;
  const buttonLabel = credit('Button', '开源协议与致谢', 'Credits & License');
  const dialogTitle = credit('DialogTitle', '开源协议与致谢', 'Credits & License');

  return (
    <>
      <footer className={cn('mpp-attribution', className)}>
        <p className="mpp-attribution-text">
          {credit(
            'Compact',
            '预览引擎 MajView（MajdataView-js / MajdataNet）· GNU 开源 · 致谢 TeamMajdata 与原作者',
            'Preview engine MajView (MajdataView-js / MajdataNet) · GNU open source · Thanks to TeamMajdata and the original authors',
          )}
        </p>
        <div className="mpp-attribution-actions">
          {songUrl ? (
            <a
              className="mpp-attribution-button"
              href={songUrl}
              target="_blank"
              rel="noopener noreferrer"
              title={songUrl}
            >
              <ExternalLink className="mpp-attribution-icon" aria-hidden="true" />
              <span>{credit('SongLink', '查看 Majdata.Net 原帖', 'View original Majdata.Net post')}</span>
            </a>
          ) : null}
          <button
            type="button"
            className="mpp-attribution-button"
            aria-haspopup="dialog"
            onClick={() => setOpen(true)}
          >
            <Scale className="mpp-attribution-icon" aria-hidden="true" />
            <span>{buttonLabel}</span>
          </button>
        </div>
      </footer>

      <AppDialog open={open} onClose={() => setOpen(false)} title={dialogTitle} scrollable>
        <div className="mpp-credits">
          <section className="mpp-credits-section">
            <h3 className="mpp-credits-heading">
              {credit('EngineHeading', '预览引擎', 'Preview engine')}
            </h3>
            <p className="mpp-credits-text">
              <strong>@majdata/majview</strong> (<strong>MajdataView-js</strong>) &amp; <strong>MajdataNet</strong>
            </p>
            <p className="mpp-credits-text mpp-credits-muted">
              {credit(
                'EngineDesc',
                '本播放器使用 MajView 网页谱面预览引擎负责 Simai 谱面解析、PixiJS 渲染与 Web Audio 播放；引擎以上游 @majdata/majview 与 MajdataNet 项目为基础集成。',
                'This player embeds the MajView web chart preview engine for Simai parsing, PixiJS rendering and Web Audio playback, integrated from the upstream @majdata/majview and MajdataNet projects.',
              )}
            </p>
          </section>

          <section className="mpp-credits-section">
            <h3 className="mpp-credits-heading">
              {credit('AuthorsHeading', '作者与贡献者', 'Authors & contributors')}
            </h3>
            <p className="mpp-credits-text">
              <strong>LeZi9916</strong> · <strong>LingFeng-bbben</strong> · <strong>TeamMajdata</strong>
              <Heart className="mpp-credits-heart" aria-hidden="true" />
            </p>
            <p className="mpp-credits-text mpp-credits-muted">
              {credit(
                'AuthorsDesc',
                '感谢 LeZi9916、LingFeng-bbben 以及 TeamMajdata 全体贡献者（含 MajSimai / MajdataPlay）。谱面解析、渲染与音频播放的实现成果归上游作者所有。',
                'Thanks to LeZi9916, LingFeng-bbben and all TeamMajdata contributors (including MajSimai / MajdataPlay). All chart parsing, rendering and audio playback work belongs to the upstream authors.',
              )}
            </p>
          </section>

          <section className="mpp-credits-section">
            <h3 className="mpp-credits-heading">
              {credit('ReposHeading', '相关仓库', 'Repositories')}
            </h3>
            <div className="mpp-credits-repo-group">
              <span className="mpp-credits-repo-label">{credit('UpstreamLabel', '上游原仓', 'Upstream')}</span>
              <div className="mpp-credits-links">
                {UPSTREAM_REPOS.map((repo) => <RepoLink key={repo.url} repo={repo} />)}
              </div>
            </div>
            <div className="mpp-credits-repo-group">
              <span className="mpp-credits-repo-label">{credit('ForkLabel', 'LCDX Fork 仓', 'LCDX Fork')}</span>
              <div className="mpp-credits-links">
                {FORK_REPOS.map((repo) => <RepoLink key={repo.url} repo={repo} />)}
              </div>
            </div>
          </section>

          <section className="mpp-credits-section">
            <h3 className="mpp-credits-heading">
              {credit('LicenseHeading', '开源协议', 'License')}
            </h3>
            <p className="mpp-credits-text">
              <strong>GNU</strong> (<code className="mpp-credits-code">LGPL-2.1</code>
              {' / '}
              <code className="mpp-credits-code">GPL-3.0</code>
              {' / '}
              <code className="mpp-credits-code">AGPL-3.0-or-later</code>)
            </p>
            <p className="mpp-credits-text mpp-credits-muted">
              {credit(
                'LicenseDesc',
                '上游组件以 GNU 系列开源协议发布；各组件具体适用的协议以对应上游仓库的声明为准。',
                'Upstream components are released under GNU licenses; the exact license for each component follows the corresponding upstream repository.',
              )}
            </p>
          </section>
        </div>
      </AppDialog>
    </>
  );
}
