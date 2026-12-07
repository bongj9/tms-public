import { useEffect, useRef, useState } from 'react';

import {
  createCustomer,
  createCustomerContact,
  deleteCustomer,
  deleteCustomerContact,
  deleteSite,
  fetchCustomerContacts,
  fetchSiteDeliveryCounts,
  updateCustomer,
  updateCustomerContact,
} from '../../api';
import { searchProducts } from '../../api/productQueryApi';
import { GroupDetailModal } from '../deliveries/GroupDetailModal';
import { SiteContactManagerModal } from '../sites/SiteContactManagerModal';
import type { SearchSelection } from '../../components/ProductSearchBox';
import type {
  AppUserDto,
  CustomerContactDto,
  CustomerDto,
  InventoryBundle,
  ProductGroupRow,
  SiteDto,
} from '../../types/inventory';
import type { NotifyHandler } from '../../types/uiTypes';

/**
 * 고객사 등록·수정 + 사이트 관리(인라인) 모달.
 *
 * - mode='create': 비어있는 폼. 저장 시 등록.
 * - mode='edit':   기존 값으로 채워진 폼 + 사이트 목록(담당자 관리/사이트 삭제) + 고객사 삭제 버튼.
 */
export function CustomerEditModal({
  apiBaseUrl,
  mode,
  customer,
  customerSites,
  users,
  bundle,
  currentUser,
  onClose,
  onSaved,
  onDeleted,
  onSiteDeleted,
  onNotify,
  onOpenDeliveriesSearch,
}: {
  apiBaseUrl: string;
  mode: 'create' | 'edit';
  customer: CustomerDto | null;
  customerSites: SiteDto[];
  users: AppUserDto[];
  // 최근 납품 행 클릭 → 납품이력 상세(GroupDetailModal) 연동에 필요(고객/사용자 목록 등).
  bundle: InventoryBundle;
  currentUser: AppUserDto | null;
  onClose: () => void;
  onSaved: (saved: { id?: number | null; customerName: string }) => Promise<void> | void;
  onDeleted: (deletedId: number) => Promise<void> | void;
  onSiteDeleted: () => Promise<void> | void;
  onNotify: NotifyHandler;
  // [더보기] → 모달 닫고 납품 관리 탭으로 이 고객사 검색 시드를 넘긴다.
  onOpenDeliveriesSearch?: (selection: SearchSelection) => void;
}) {
  const [draft, setDraft] = useState({
    customerName: customer?.customerName ?? '',
    customerCode: customer?.customerCode ?? '',
    // 업종/시설 분류는 UI 에서 제거됐지만 DTO 필드는 그대로 보존(덮어쓰지 않음).
    salesOwnerId: customer?.salesOwnerId ?? null,
  });
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deletingSiteId, setDeletingSiteId] = useState<number | null>(null);
  const [siteContactModalSiteId, setSiteContactModalSiteId] = useState<number | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  const isEdit = mode === 'edit';
  const editingId = customer?.id ?? null;

  // 업종/시설 분류는 UI 에서 빠졌으나 수정 시 기존 값을 그대로 다시 보내 보존한다.
  const preservedIndustry = customer?.industryCategory ?? null;
  const preservedFacility = customer?.facilityCategory ?? null;

  const salesOwnerOptions = users.filter(
    u => u.status !== 'INACTIVE' && u.role === 'SALES',
  );
  // DELETE /api/customer-contacts/{id} 는 ADMIN+PRODUCTION 게이팅(백엔드 SecurityConfig 거울).
  // 고객사 도메인 삭제(고객사·현장·담당자)는 백엔드에서 ADMIN·PRODUCTION·ENGINEER 허용.
  // 담당자 삭제 버튼 가시성도 동일하게 맞춰 서버 가드와 UI 를 일치시킨다.
  const canDeleteContact =
    currentUser?.role === 'ADMIN' ||
    currentUser?.role === 'PRODUCTION' ||
    currentUser?.role === 'ENGINEER';

  // ── 고객사 담당자(여러 명) 관리 상태 ──
  const [contacts, setContacts] = useState<CustomerContactDto[]>([]);
  const [isContactsLoading, setIsContactsLoading] = useState(false);
  const [contactDraft, setContactDraft] = useState({ contactName: '', phoneNumber: '', position: '', email: '' });
  const [editingContactId, setEditingContactId] = useState<number | null>(null);
  const [isContactSaving, setIsContactSaving] = useState(false);
  const [deletingContactId, setDeletingContactId] = useState<number | null>(null);

  // 편집 모드일 때만 이 고객사의 최근 납품 5건(그룹 단위)을 가져와 미리보기 표시.
  const [recentDeliveries, setRecentDeliveries] = useState<ProductGroupRow[] | null>(null);
  const [recentTotal, setRecentTotal] = useState<number>(0);
  const [isRecentLoading, setIsRecentLoading] = useState(false);
  // 최근 납품 행 클릭 → 납품이력 상세 모달(GroupDetailModal) 재사용.
  const [selectedGroupRow, setSelectedGroupRow] = useState<ProductGroupRow | null>(null);
  // 상세 모달에서 수정/취소 후 최근 납품 목록을 다시 불러오기 위한 토큰.
  const [recentReloadToken, setRecentReloadToken] = useState(0);

  // 납품지역별 납품 건수 (siteId -> count). 로드 실패해도 목록은 정상 표시(카운트만 생략).
  const [siteDeliveryCounts, setSiteDeliveryCounts] = useState<Record<number, number>>({});

  useEffect(() => {
    nameInputRef.current?.focus();
    nameInputRef.current?.select();
  }, []);

  useEffect(() => {
    if (!isEdit || editingId == null) {
      setRecentDeliveries(null);
      setRecentTotal(0);
      return;
    }
    let cancelled = false;
    setIsRecentLoading(true);
    // 백엔드 기본 정렬이 shipDate,desc 이므로 sort 생략 = 최신 납품 순.
    searchProducts(apiBaseUrl, {
      customerId: editingId,
      page: 0,
      size: 5,
    })
      .then(page => {
        if (cancelled) return;
        setRecentDeliveries(page.content ?? []);
        setRecentTotal(page.totalElements ?? 0);
      })
      .catch(() => {
        if (cancelled) return;
        setRecentDeliveries([]);
        setRecentTotal(0);
      })
      .finally(() => {
        if (!cancelled) setIsRecentLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [apiBaseUrl, isEdit, editingId, recentReloadToken]);

  // 편집 모드일 때 이 고객사의 납품지역별 납품 건수를 로드한다.
  // 0건 사이트는 응답에 없으므로, 표시 시 map 에 없는 siteId 는 0 으로 간주.
  useEffect(() => {
    if (!isEdit || editingId == null) {
      setSiteDeliveryCounts({});
      return;
    }
    let cancelled = false;
    fetchSiteDeliveryCounts(apiBaseUrl, editingId)
      .then(rows => {
        if (cancelled) return;
        const map: Record<number, number> = {};
        for (const row of rows) map[row.siteId] = row.deliveryCount;
        setSiteDeliveryCounts(map);
      })
      .catch(err => {
        // 로드 실패해도 납품지역 목록 자체는 정상 표시(카운트만 생략).
        if (cancelled) return;
        console.warn('납품지역 납품 건수 로드 실패 — 카운트 생략', err);
        setSiteDeliveryCounts({});
      });
    return () => {
      cancelled = true;
    };
  }, [apiBaseUrl, isEdit, editingId]);

  // 편집 모드일 때 고객사 담당자 목록 로드.
  const reloadContacts = async () => {
    if (!isEdit || editingId == null) {
      setContacts([]);
      return;
    }
    setIsContactsLoading(true);
    try {
      const list = await fetchCustomerContacts(apiBaseUrl, editingId);
      setContacts(list);
    } catch {
      setContacts([]);
    } finally {
      setIsContactsLoading(false);
    }
  };

  useEffect(() => {
    if (!isEdit || editingId == null) {
      setContacts([]);
      return;
    }
    let cancelled = false;
    setIsContactsLoading(true);
    fetchCustomerContacts(apiBaseUrl, editingId)
      .then(list => {
        if (!cancelled) setContacts(list);
      })
      .catch(() => {
        if (!cancelled) setContacts([]);
      })
      .finally(() => {
        if (!cancelled) setIsContactsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [apiBaseUrl, isEdit, editingId]);

  const resetContactDraft = () => {
    setContactDraft({ contactName: '', phoneNumber: '', position: '', email: '' });
    setEditingContactId(null);
  };

  const handleSaveContact = async () => {
    if (editingId == null) return;
    const name = contactDraft.contactName.trim();
    if (!name) {
      onNotify('담당자 이름은 필수입니다.', 'error');
      return;
    }
    setIsContactSaving(true);
    try {
      const payload: CustomerContactDto = {
        customerId: editingId,
        contactName: name,
        phoneNumber: contactDraft.phoneNumber.trim() || null,
        position: contactDraft.position.trim() || null,
        email: contactDraft.email.trim() || null,
      };
      if (editingContactId != null) {
        await updateCustomerContact(apiBaseUrl, editingContactId, payload);
        onNotify(`담당자 "${name}" 수정 완료`, 'success');
      } else {
        await createCustomerContact(apiBaseUrl, editingId, payload);
        onNotify(`담당자 "${name}" 추가 완료`, 'success');
      }
      resetContactDraft();
      await reloadContacts();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '담당자 저장 실패';
      onNotify(msg, 'error');
    } finally {
      setIsContactSaving(false);
    }
  };

  const handleEditContact = (contact: CustomerContactDto) => {
    setEditingContactId(contact.id ?? null);
    setContactDraft({
      contactName: contact.contactName ?? '',
      phoneNumber: contact.phoneNumber ?? '',
      position: contact.position ?? '',
      email: contact.email ?? '',
    });
  };

  const handleDeleteContact = async (contact: CustomerContactDto) => {
    if (contact.id == null) return;
    if (!window.confirm(`담당자 '${contact.contactName}' 를 삭제할까요?`)) return;
    setDeletingContactId(contact.id);
    try {
      await deleteCustomerContact(apiBaseUrl, contact.id);
      onNotify(`담당자 "${contact.contactName}" 삭제 완료`, 'success');
      if (editingContactId === contact.id) resetContactDraft();
      await reloadContacts();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '담당자 삭제 실패';
      onNotify(msg, 'error');
    } finally {
      setDeletingContactId(null);
    }
  };

  const handleSubmit = async () => {
    const name = draft.customerName.trim();
    if (!name) {
      onNotify('고객사명은 필수입니다.', 'error');
      return;
    }
    setIsSaving(true);
    try {
      const payload: Partial<CustomerDto> = {
        customerName: name,
        customerCode: draft.customerCode.trim() || null,
        // 업종/시설은 UI 에서 빠졌지만 기존 값을 그대로 다시 보내 보존(덮어쓰지 않음).
        industryCategory: preservedIndustry,
        facilityCategory: preservedFacility,
        salesOwnerId: draft.salesOwnerId,
      };
      if (isEdit && editingId != null) {
        await updateCustomer(apiBaseUrl, editingId, payload);
        onNotify(`"${name}" 수정 완료`, 'success');
        await onSaved({ id: editingId, customerName: name });
      } else {
        const created = await createCustomer(apiBaseUrl, payload);
        onNotify(`"${name}" 등록 완료`, 'success');
        await onSaved({ id: created.id ?? null, customerName: name });
      }
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '저장 실패';
      onNotify(msg, 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteCustomer = async () => {
    if (editingId == null) return;
    if (!window.confirm(
      `'${customer?.customerName}' 고객사를 삭제할까요?\n\n` +
      '※ 연결된 납품지역/시스템이 있으면 FK 제약으로 실패할 수 있습니다.',
    )) return;
    setIsDeleting(true);
    try {
      await deleteCustomer(apiBaseUrl, editingId);
      onNotify(`"${customer?.customerName}" 삭제 완료`, 'success');
      await onDeleted(editingId);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '삭제 실패';
      onNotify(msg, 'error');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleDeleteSite = async (site: SiteDto) => {
    if (site.id == null) return;
    if (!window.confirm(
      `'${site.siteName}' 납품지역을 삭제할까요?\n\n` +
      '연결된 시스템이 없으면 실제 삭제되고, 있으면 목록에서 숨김 처리됩니다.',
    )) return;
    setDeletingSiteId(site.id);
    try {
      await deleteSite(apiBaseUrl, site.id);
      onNotify(`"${site.siteName}" 납품지역 정리 완료`, 'success');
      await onSiteDeleted();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '납품지역 삭제 실패';
      onNotify(msg, 'error');
    } finally {
      setDeletingSiteId(null);
    }
  };

  return (
    <>
      <div className="customer-modal-backdrop" onClick={onClose} role="presentation">
        <div className="customer-modal-card" onClick={e => e.stopPropagation()} role="dialog">
          <header className="customer-modal-header">
            <div>
              <span className="customer-modal-eyebrow">
                {isEdit ? '고객사 수정' : '신규 고객사'}
              </span>
              <h2>{isEdit ? customer?.customerName : '새 고객사 등록'}</h2>
            </div>
            <button
              className="customer-modal-close"
              onClick={onClose}
              type="button"
              aria-label="닫기">
              ✕
            </button>
          </header>

          <section className="customer-modal-body">
            <div className="customer-modal-field-grid">
              <label className="customer-modal-field is-required">
                <span>고객사명 <em>*</em></span>
                <input
                  ref={nameInputRef}
                  onChange={e => setDraft(d => ({ ...d, customerName: e.target.value }))}
                  placeholder="예: 다온정보"
                  value={draft.customerName}
                />
              </label>
              <label className="customer-modal-field">
                <span>고객사 코드</span>
                <input
                  onChange={e => setDraft(d => ({ ...d, customerCode: e.target.value }))}
                  placeholder="예: PUDC-0001"
                  value={draft.customerCode}
                />
              </label>
              <label className="customer-modal-field">
                <span>영업담당자</span>
                <select
                  onChange={e =>
                    setDraft(d => ({
                      ...d,
                      salesOwnerId: e.target.value ? Number(e.target.value) : null,
                    }))
                  }
                  value={draft.salesOwnerId ?? ''}>
                  <option value="">미지정</option>
                  {salesOwnerOptions.map(u => (
                    <option key={u.id ?? u.loginId} value={u.id ?? ''}>
                      {u.userName}
                      {u.jobTitle ? ` (${u.jobTitle})` : ''}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {isEdit ? (
              <div className="customer-modal-contacts">
                <div className="customer-modal-sites-head">
                  <strong>고객사 담당자</strong>
                  <span className="customer-modal-sites-count">
                    {isContactsLoading ? '조회 중…' : `${contacts.length}명`}
                  </span>
                </div>
                {isContactsLoading ? (
                  <div className="customer-modal-sites-empty">불러오는 중…</div>
                ) : contacts.length === 0 ? (
                  <div className="customer-modal-sites-empty">
                    등록된 담당자가 없습니다. 아래에서 추가하세요.
                  </div>
                ) : (
                  <ul className="customer-modal-contact-list">
                    {contacts.map(contact => (
                      <li className="customer-modal-contact-row" key={contact.id ?? contact.contactName}>
                        <span className="customer-modal-contact-info">
                          <strong>{contact.contactName}</strong>
                          {contact.position ? <em> · {contact.position}</em> : null}
                          {contact.phoneNumber ? (
                            <span className="customer-modal-contact-phone"> · {contact.phoneNumber}</span>
                          ) : null}
                          {contact.email ? (
                            <span className="customer-modal-contact-email"> · {contact.email}</span>
                          ) : null}
                        </span>
                        <div className="customer-modal-site-actions">
                          <button
                            className="ghost-button is-small"
                            onClick={() => handleEditContact(contact)}
                            type="button">
                            수정
                          </button>
                          {canDeleteContact ? (
                            <button
                              className="ghost-button is-small system-delete-button"
                              disabled={deletingContactId === contact.id}
                              onClick={() => void handleDeleteContact(contact)}
                              type="button">
                              {deletingContactId === contact.id ? '삭제 중…' : '삭제'}
                            </button>
                          ) : null}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="customer-modal-contact-form">
                  <input
                    className="customer-modal-contact-input"
                    onChange={e => setContactDraft(d => ({ ...d, contactName: e.target.value }))}
                    placeholder="이름 *"
                    value={contactDraft.contactName}
                  />
                  <input
                    className="customer-modal-contact-input"
                    onChange={e => setContactDraft(d => ({ ...d, position: e.target.value }))}
                    placeholder="직급"
                    value={contactDraft.position}
                  />
                  <input
                    className="customer-modal-contact-input"
                    onChange={e => setContactDraft(d => ({ ...d, phoneNumber: e.target.value }))}
                    placeholder="연락처"
                    value={contactDraft.phoneNumber}
                  />
                  <input
                    className="customer-modal-contact-input"
                    type="email"
                    onChange={e => setContactDraft(d => ({ ...d, email: e.target.value }))}
                    placeholder="이메일 (선택)"
                    value={contactDraft.email}
                  />
                  <button
                    className="primary-button is-small"
                    disabled={isContactSaving || !contactDraft.contactName.trim()}
                    onClick={() => void handleSaveContact()}
                    type="button">
                    {isContactSaving
                      ? '저장 중…'
                      : editingContactId != null
                        ? '담당자 수정'
                        : '담당자 추가'}
                  </button>
                  {editingContactId != null ? (
                    <button
                      className="ghost-button is-small"
                      disabled={isContactSaving}
                      onClick={resetContactDraft}
                      type="button">
                      취소
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}

            {isEdit ? (
              <div className="customer-modal-recent">
                <div className="customer-modal-sites-head">
                  <strong>최근 납품 시스템</strong>
                  <span className="customer-modal-sites-count">
                    {isRecentLoading ? '조회 중…' : `${recentTotal.toLocaleString('ko-KR')}건`}
                  </span>
                </div>
                {isRecentLoading ? (
                  <div className="customer-modal-sites-empty">불러오는 중…</div>
                ) : !recentDeliveries || recentDeliveries.length === 0 ? (
                  <div className="customer-modal-sites-empty">아직 납품된 시스템이 없습니다.</div>
                ) : (
                  <ul className="customer-modal-recent-list">
                    {recentDeliveries.map(row => (
                      <li
                        className="customer-modal-recent-row is-clickable"
                        key={row.groupId}
                        role="button"
                        tabIndex={0}
                        title="클릭하면 납품이력 상세를 엽니다"
                        onClick={() => setSelectedGroupRow(row)}
                        onKeyDown={e => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedGroupRow(row);
                          }
                        }}>
                        <span className="customer-modal-recent-name">
                          <strong>{row.productName}</strong>
                          {row.siteName ? <em> · {row.siteName}</em> : null}
                        </span>
                        <span className="customer-modal-recent-meta">
                          <span>{row.shipDate ?? '-'}</span>
                          <span className="customer-modal-recent-qty">{row.totalQty}대</span>
                          <span className="customer-modal-recent-detail">상세 보기</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {recentTotal > 0 ? (
                  onOpenDeliveriesSearch && editingId != null ? (
                    <button
                      className="customer-modal-recent-more is-clickable"
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenDeliveriesSearch({
                          type: 'CUSTOMER',
                          id: editingId,
                          label: draft.customerName || customer?.customerName || '',
                        });
                      }}>
                      더보기
                    </button>
                  ) : (
                    <div className="customer-modal-recent-more">
                      +{(recentTotal - (recentDeliveries?.length ?? 0)).toLocaleString('ko-KR')}건 추가 · 전체 내역은 [납품 관리] 탭에서 확인
                    </div>
                  )
                ) : null}
              </div>
            ) : null}

            {isEdit ? (
              <div className="customer-modal-sites">
                <div className="customer-modal-sites-head">
                  <strong>등록된 납품지역</strong>
                  <span className="customer-modal-sites-count">{customerSites.length}곳</span>
                </div>
                {customerSites.length === 0 ? (
                  <div className="customer-modal-sites-empty">
                    등록된 납품지역이 없습니다. 시스템 등록 시 자동으로 추가됩니다.
                  </div>
                ) : (
                  <ul className="customer-modal-site-list">
                    {customerSites.map(site => {
                      const deliveryCount = site.id != null ? (siteDeliveryCounts[site.id] ?? 0) : 0;
                      return (
                      <li className="customer-modal-site-row" key={site.id ?? site.siteName}>
                        <span className="customer-modal-site-name">
                          {site.siteName}
                          {site.region ? <em> · {site.region}</em> : null}
                          <span
                            className={
                              deliveryCount > 0
                                ? 'customer-modal-site-count'
                                : 'customer-modal-site-count is-zero'
                            }>
                            납품 {deliveryCount.toLocaleString('ko-KR')}건
                          </span>
                        </span>
                        <div className="customer-modal-site-actions">
                          <button
                            className="ghost-button is-small"
                            onClick={() => site.id != null && setSiteContactModalSiteId(site.id)}
                            type="button">
                            담당자
                          </button>
                          <button
                            className="ghost-button is-small system-delete-button"
                            disabled={deletingSiteId === site.id}
                            onClick={() => void handleDeleteSite(site)}
                            type="button">
                            {deletingSiteId === site.id ? '정리 중…' : '삭제'}
                          </button>
                        </div>
                      </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            ) : null}
          </section>

          <footer className="customer-modal-footer">
            {isEdit ? (
              <button
                className="ghost-button system-delete-button customer-modal-delete-customer"
                disabled={isDeleting || isSaving}
                onClick={() => void handleDeleteCustomer()}
                type="button">
                {isDeleting ? '삭제 중…' : '고객사 삭제'}
              </button>
            ) : <span />}
            <div className="customer-modal-footer-right">
              <button
                className="ghost-button"
                onClick={onClose}
                type="button"
                disabled={isSaving}>
                취소
              </button>
              <button
                className="primary-button"
                disabled={isSaving || !draft.customerName.trim()}
                onClick={() => void handleSubmit()}
                type="button">
                {isSaving ? '저장 중…' : isEdit ? '수정 저장' : '등록'}
              </button>
            </div>
          </footer>
        </div>
      </div>

      {siteContactModalSiteId != null && (
        <SiteContactManagerModal
          apiBaseUrl={apiBaseUrl}
          siteId={siteContactModalSiteId}
          onClose={() => setSiteContactModalSiteId(null)}
          onNotify={onNotify}
        />
      )}

      {/* 최근 납품 행 클릭 → 납품이력과 동일한 상세 모달(수정 기능 내장).
          수정/취소 후에는 최근 납품 목록을 다시 불러와 stale 을 방지한다. */}
      <GroupDetailModal
        apiBaseUrl={apiBaseUrl}
        bundle={bundle}
        currentUser={currentUser}
        groupRow={selectedGroupRow}
        onClose={() => setSelectedGroupRow(null)}
        onNotify={onNotify}
        onRefreshList={() => setRecentReloadToken(t => t + 1)}
      />
    </>
  );
}
