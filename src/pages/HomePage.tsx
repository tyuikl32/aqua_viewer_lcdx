import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { accountStore } from '@/lib/auth/account';
import { useStore } from '@/lib/store';
import { useTheme } from '@/lib/theme';
import baLogo from '@/assets/ba/lcdxnet-title.png';
import baDarkLogo from '@/assets/ba/lcdxnet-title-dark.png';

/**
 * 等价旧版 home.component（LCDX：laochan 品牌首屏 + maimai DX 服务说明 + ICP 备案页脚）。
 * 上游的多游戏支持列表与 turtle 彩蛋（aqua.naominet.live DNS、ongeki/chuni 支持声明）在本部署
 * 已不成立，LCDX 自家版本已整体替换为当前内容，故按 LCDX 意图重放；上游 i18n 键保留未删。
 */
export function HomePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const account = useStore(accountStore);
  const theme = useTheme();
  const isBa = theme.family === 'ba';
  const brandLogo = theme.resolvedColorTheme === 'dark' ? baDarkLogo : baLogo;

  // 等价旧版 ngOnInit：已登录直接进仪表板
  useEffect(() => {
    if (account) void navigate('/dashboard');
  }, [account, navigate]);

  return (
    <div className="home-page page-width px-4 py-6 md:py-12">
      <div className="home-hero flow-row items-center justify-center gap-6 md:py-6">
        <div className="logo-container w-full md:w-auto text-center">
          <img src="/assets/laochan.svg" width="144" height="144" alt="NET" className="max-w-full h-auto inline-block" />
        </div>
        <div className="home-intro w-full md:w-7/12 lg:w-6/12 text-center md:text-start">
          <h1 className="text-[calc(1.525rem+3.3vw)] xl:text-[4rem] font-semibold mb-2">
            {isBa ? <img className="ba-home-logo" src={brandLogo} alt="LCDXNET" width="538" height="201" /> : 'NET'}
          </h1>
          <p className="intro-copy text-muted-foreground mb-6">{t('HomePage.LcdxDescription')}</p>
          <button type="button" className="home-action action action-primary px-6" onClick={() => navigate('/sign-in')}>
            {t('HomePage.SignIn')}
          </button>
        </div>
      </div>

      <hr className="my-6 md:my-12" />

      <div className="flow-row justify-center">
        <div className="w-full lg:w-9/12">
          <h2 className="text-2xl font-semibold mb-4">{t('HomePage.MaimaiService')}</h2>
          <p className="text-muted-foreground mb-0">{t('HomePage.MaimaiServiceDescription')}</p>
        </div>
      </div>

      <footer className="pt-12 text-center">
        <a className="text-muted-foreground fine-print" href="https://beian.miit.gov.cn/" target="_blank" rel="noopener">
          粤ICP备2026126841号-1
        </a>
      </footer>
    </div>
  );
}
