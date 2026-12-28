import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AppDialog } from '@/components/shared/AppDialog';
import { ActionButton } from '@/components/shared/Actions';
import { Pagination } from '@/components/shared/Pagination';
import { api, lcdx } from '@/lib/api/client';
import { notice } from '@/lib/message';
import { StatusCode } from '@/lib/models';
import { getCurrentLang, langStore } from '@/lib/i18n';
import { getCurrentUser } from '@/lib/user';
import { useStore } from '@/lib/store';
import { Announcement, AnnouncementType } from '@/features/announcements/announcement';
import { AnnouncementContent } from '@/features/announcements/AnnouncementContent';
import '@/features/announcements/AnnouncementDialog.css';

const PAGE_SIZE = 10;

function isAdmin(): boolean {
  return getCurrentUser()?.roles?.some((r) => r.id === 5) ?? false;
}

/** 等价旧版 announcements.component */
export function AnnouncementsPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const lang = useStore(langStore);

  const currentPage = Number(searchParams.get('page') ?? 1) || 1;
  const rawType = searchParams.get('type');
  const type = isValidType(rawType) ? (rawType!.toUpperCase() as AnnouncementType) : undefined;

  const [announcements, setAnnouncements] = useState<Announcement[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [totalElements, setTotalElements] = useState(0);
  const [detail, setDetail] = useState<Announcement | null>(null);
  const [deleting, setDeleting] = useState<Announcement | null>(null);

  const loadAnnouncements = useCallback(
    (page: number) => {
      setLoading(true);
      // LCDX 公告统一走 lcdx/announcement/list（旧版此处按 isAdmin 分流 api/admin 与 api/user）
      void lcdx
        .get('lcdx/announcement/list', {
          lang: getCurrentLang(),
          page: page - 1,
          size: PAGE_SIZE,
          ...(type ? { type: type === AnnouncementType.OTHER ? 'OTHERS' : type } : {}),
        })
        .then((resp) => {
          if (resp?.status) {
            if (resp.status.code === StatusCode.OK && resp.data) {
              setTotalElements(resp.data.totalElements);
              setAnnouncements(resp.data.content.map((a: any) => Announcement.fromJSON(a)));
            } else {
              notice(t('AnnouncementsPage.OperationFailed'));
            }
            setLoading(false);
          }
        })
        .catch(() => {
          notice(t('Common.OperationFailed'));
          setLoading(false);
        });
    },
    [type, t],
  );

  useEffect(() => {
    loadAnnouncements(currentPage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentPage, type, lang]);

  function isValidType(value: string | null): boolean {
    return !!value && Object.values(AnnouncementType).includes(value.toUpperCase() as AnnouncementType);
  }

  function pageChanged(page: number) {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('page', String(page));
      return next;
    });
  }

  function setTypeFilter(nextType: AnnouncementType | undefined) {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.delete('page');
      if (nextType) next.set('type', nextType.toLowerCase());
      else next.delete('type');
      return next;
    });
  }

  function showAnnouncement(announcement: Announcement) {
    void lcdx
      .get('lcdx/announcement/item/' + announcement.id, { lang: getCurrentLang() })
      .then((resp) => {
        if (resp?.status) {
          if (resp.status.code === StatusCode.OK && resp.data) {
            setDetail(Announcement.fromJSON(resp.data));
          } else {
            notice(t('AnnouncementsPage.OperationFailed'));
          }
        }
      })
      .catch(() => notice(t('Common.OperationFailed')));
  }

  function itemContext(e: React.MouseEvent, id: number) {
    if (isAdmin()) {
      navigate(`/announcements/edit?id=${id}`);
      e.preventDefault();
    }
  }

  function deleteAnnouncement(announcement: Announcement) {
    void api
      .delete('api/admin/announcement/' + announcement.id)
      .then((resp) => {
        if (resp?.status?.code === StatusCode.OK) {
          loadAnnouncements(currentPage);
        } else {
          notice(t('AnnouncementsPage.OperationFailed'));
        }
        setDeleting(null);
      })
      .catch(() => {
        notice(t('Common.OperationFailed'));
        setDeleting(null);
      });
  }

  const chips: Array<[AnnouncementType | undefined, string]> = [
    [undefined, t('AnnouncementsPage.All')],
    [AnnouncementType.GENERAL, t('AnnouncementsPage.General')],
    [AnnouncementType.MAINTENANCE, t('AnnouncementsPage.Maintenance')],
    [AnnouncementType.UPDATE, t('AnnouncementsPage.Update')],
    [AnnouncementType.EVENT, t('AnnouncementsPage.Event')],
    [AnnouncementType.TUTORIAL, t('AnnouncementsPage.Tutorial')],
    [AnnouncementType.OTHER, t('AnnouncementsPage.Other')],
  ];

  const typeBadge: Record<string, string> = {
    GENERAL: 'tone-primary',
    MAINTENANCE: 'tone-warning',
    UPDATE: 'tone-info',
    EVENT: 'bg-orange',
    TUTORIAL: 'bg-teal',
    OTHER: 'bg-gray',
  };

  return (
    <div className="content">
      <h1 className="page-heading">{t('AnnouncementsPage.Title')}</h1>

      {isAdmin() && (
        <Link className="action action-compact action-primary mb-2" to="edit">
          {t('AnnouncementsPage.DraftNew')}
        </Link>
      )}

      <div className="flow-row mb-2 [--gutter:0.25rem]">
        <div className="w-full sm:flex-1">
          <div className="flow-row justify-start items-center [--gutter:0.25rem]">
            {chips.map(([value, label]) => (
              <div className="w-auto" key={label}>
                <button
                  type="button"
                  className={'tab-selector' + (type === value ? ' tab-selector-active' : '')}
                  onClick={() => setTypeFilter(value)}
                >
                  {label}
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      <Pagination
        current={currentPage}
        pageSize={PAGE_SIZE}
        totalItems={totalElements}
        onPageChange={pageChanged}
      />

      {loading && (
        <div className="skeleton-wave my-1">
          <div>
            <div className="skeleton-block font-light text-muted-foreground" style={{ width: '8em' }} />
          </div>
          <div>
            <h4 className="skeleton-block" style={{ width: '12em' }} />
          </div>
        </div>
      )}

      {!loading && announcements && announcements.length === 0 && (
        <div>
          <div className="panel select-none mb-2">
            <div className="panel-body">{t('AnnouncementsPage.Empty')}</div>
          </div>
        </div>
      )}

      {!loading && announcements && announcements.length > 0 && (
        <div>
          <div className="panel select-none mb-2">
            <ul className="item-list inset-list">
              {announcements.map((announcement) => (
                <li
                  key={announcement.id}
                  className="list-entry interactive-entry"
                  onClick={() => showAnnouncement(announcement)}
                  onContextMenu={(e) => itemContext(e, announcement.id)}
                >
                  <div className="flex items-center gap-1 mb-1">
                    <div className="font-light fine-print text-muted-foreground">
                      {announcement.updatedAt.toLocaleDateString()}
                    </div>
                    <span className={typeBadge[announcement.type] + ' tag rounded-full'}>
                      {t('AnnouncementsPage.' + typeToLabel(announcement.type))}
                    </span>
                    {isAdmin() && announcement.status === 'DRAFT' && (
                      <span className="tone-secondary tag rounded-full">{t('AnnouncementsPage.Draft')}</span>
                    )}
                    {isAdmin() && announcement.status === 'EXPIRED' && (
                      <span className="tone-danger tag rounded-full">{t('AnnouncementsPage.Expired')}</span>
                    )}
                    {announcement.priority > 0 && (
                      <span className="tag rounded-full bg-[var(--ui-destructive-subtle)] text-[var(--ui-destructive-text)] border border-[var(--ui-destructive-border)]">
                        {t('AnnouncementsPage.Pinned')}
                      </span>
                    )}
                    {isAdmin() && (
                      <ActionButton
                        variant="outline-danger"
                        size="sm"
                        className="ms-auto py-0"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleting(announcement);
                        }}
                      >
                        {t('AnnouncementsPage.Delete')}
                      </ActionButton>
                    )}
                  </div>
                  <h4 className="mb-1">{announcement.getLocalTitle(getCurrentLang())}</h4>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <Pagination
        current={currentPage}
        pageSize={PAGE_SIZE}
        totalItems={totalElements}
        onPageChange={pageChanged}
      />

      <AppDialog
        className="announcement-detail-dialog"
        open={!!detail}
        onClose={() => setDetail(null)}
        scrollable
      >
        {detail && (
          <AnnouncementContent content={detail.getLocalContent(getCurrentLang())} />
        )}
      </AppDialog>

      <AppDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title={t('AnnouncementsPage.Delete')}
      >
        <form>
          <div className="grid">
            <p className="mb-4 ms-1">{t('AnnouncementsPage.DeleteTip')}</p>
            <ActionButton variant="danger" size="sm" onClick={() => deleting && deleteAnnouncement(deleting)}>
              {t('Common.OK')}
            </ActionButton>
          </div>
        </form>
      </AppDialog>
    </div>
  );
}

function typeToLabel(type: AnnouncementType): string {
  switch (type) {
    case AnnouncementType.GENERAL:
      return 'General';
    case AnnouncementType.MAINTENANCE:
      return 'Maintenance';
    case AnnouncementType.UPDATE:
      return 'Update';
    case AnnouncementType.EVENT:
      return 'Event';
    case AnnouncementType.TUTORIAL:
      return 'Tutorial';
    default:
      return 'Other';
  }
}
