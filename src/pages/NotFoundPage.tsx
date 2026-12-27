import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import './NotFoundPage.css';

/** 等价旧版 not-found.component（LCDX 版：404 终端日志卡片） */
export function NotFoundPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const hasReferrer = Boolean(document.referrer);

  return (
    <div className="nf-container">
      <div className="panel shadow-(--ui-shadow) nf-card">
        <div className="panel-body text-center p-6 md:p-12">
          <div className="nf-eyebrow">{t('NotFound.Eyebrow')}</div>
          <div className="nf-404-wrap">
            <span className="text-[calc(1.525rem+3.3vw)] xl:text-[4rem] font-semibold leading-none">404</span>
          </div>
          <div className="mb-4">
            <span className="tag tone-warning text-[var(--ui-foreground)]">M&nbsp;I&nbsp;S&nbsp;S</span>
          </div>

          <div className="nf-log mb-4">
            <div>
              &gt; connecting lcdxnet.am-allnet.com ... <span className="ok">OK</span>
            </div>
            <div>&gt; resolve /this-page ...</div>
            <div>
              &gt; status: <span className="err">404 NOT FOUND</span> <span className="cur" />
            </div>
          </div>

          <p className="mb-1 nf-desc">
            {t('NotFound.Line1')}
            <br />
            {t('NotFound.Line2')}
          </p>
          <div className="text-muted-foreground nf-sub">{t('NotFound.EnglishLine')}</div>

          <div className="flex gap-2 justify-center flex-wrap mt-6">
            <a className="action action-success px-6" href="https://lcdxnet.am-allnet.com">
              {t('NotFound.Home')}
            </a>
            {hasReferrer && (
              <button
                type="button"
                className="action action-outline-secondary px-6"
                onClick={() => navigate(-1)}
              >
                {t('NotFound.Back')}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
