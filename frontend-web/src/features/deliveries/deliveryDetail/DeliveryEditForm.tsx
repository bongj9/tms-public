import type { CustomerDto } from '../../../types/inventory';
import type {
  RegisteredServerRow,
  SelectedServerPart,
  ServerPartCandidate,
} from '../../../types/uiTypes';
import { findCustomerByName, formatServerPartDisplayName } from '../../../utils/serverParts';

export function DeliveryEditForm({
  customerOptions,
  selectedServerRow,
  editProductName,
  setEditProductName,
  setEditCustomerId,
  editCustomerName,
  setEditCustomerName,
  editMemo,
  setEditMemo,
  editIsDirectDelivery,
  setEditIsDirectDelivery,
  editPartSearchInput,
  setEditPartSearchInput,
  editPartSearch,
  filteredEditPartCandidates,
  editSelectedPartRows,
  setEditSelectedPartRows,
  sortedEditSelectedPartRows,
  isSavingProductEdit,
  onSearchPart,
  onAddPart,
  onCancel,
  onSave,
}: {
  customerOptions: CustomerDto[];
  selectedServerRow: RegisteredServerRow;
  editProductName: string;
  setEditProductName: (value: string) => void;
  setEditCustomerId: (value: number | null) => void;
  editCustomerName: string;
  setEditCustomerName: (value: string) => void;
  editMemo: string;
  setEditMemo: (value: string) => void;
  editIsDirectDelivery: boolean;
  setEditIsDirectDelivery: (value: boolean) => void;
  editPartSearchInput: string;
  setEditPartSearchInput: (value: string) => void;
  editPartSearch: string;
  filteredEditPartCandidates: ServerPartCandidate[];
  editSelectedPartRows: SelectedServerPart[];
  setEditSelectedPartRows: React.Dispatch<React.SetStateAction<SelectedServerPart[]>>;
  sortedEditSelectedPartRows: SelectedServerPart[];
  isSavingProductEdit: boolean;
  onSearchPart: () => void;
  onAddPart: (candidate: ServerPartCandidate) => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  return (
    <>
      <article className="delivery-subpanel delivery-edit-panel">
        <div className="delivery-subpanel-header">
          <h4>시스템 수정</h4>
          <div className="delivery-edit-header-note">
            생산일, 수량, SN은 현재 고정됩니다.
          </div>
        </div>
        <div className="legacy-reg-section delivery-edit-section">
          <div className="legacy-form-table system-form-table">
            <label className="legacy-form-row">
              <span>제품명</span>
              <div>
                <input
                  onChange={event => setEditProductName(event.target.value)}
                  value={editProductName}
                />
              </div>
            </label>
            <label className="legacy-form-row">
              <span>고객사</span>
              <div>
                <input
                  list="delivery-edit-customer-options"
                  onChange={event => {
                    const nextName = event.target.value;
                    const matchedCustomer = findCustomerByName(customerOptions, nextName);
                    setEditCustomerName(nextName);
                    setEditCustomerId(matchedCustomer?.id ?? null);
                  }}
                  value={editCustomerName}
                />
                <datalist id="delivery-edit-customer-options">
                  {customerOptions.map(customer => (
                    <option key={customer.id} value={customer.customerName} />
                  ))}
                </datalist>
              </div>
            </label>
            <label className="legacy-form-row textarea">
              <span>메모</span>
              <div>
                <textarea
                  onChange={event => setEditMemo(event.target.value)}
                  placeholder="납품 메모를 입력하세요."
                  rows={3}
                  value={editMemo}
                />
              </div>
            </label>
            <label className="legacy-form-row">
              <span>직접납품</span>
              <div className="finished-unit-checkbox">
                <input
                  checked={editIsDirectDelivery}
                  onChange={event => setEditIsDirectDelivery(event.target.checked)}
                  type="checkbox"
                />
                <span>직접납품 (시리얼번호·라벨 없음)</span>
              </div>
            </label>
          </div>

          <div className="delivery-edit-readonly-row">
            <span>생산일 {selectedServerRow.shipDate}</span>
            <span>수량 {selectedServerRow.productQty}</span>
            <span>
              SN: {selectedServerRow.firstLabel} ~ {selectedServerRow.lastLabel}
            </span>
          </div>
        </div>
      </article>

      <article className="delivery-subpanel delivery-edit-panel">
        <div className="delivery-subpanel-header">
          <h4>부품 수정</h4>
        </div>
        <div className="legacy-reg-section delivery-edit-section">
          <div className="legacy-search-row">
            <span>파 트</span>
            <input
              onChange={event => setEditPartSearchInput(event.target.value)}
              onKeyDown={event => {
                if (event.key === 'Enter') {
                  onSearchPart();
                }
              }}
              placeholder="부품명, 분류, ID 검색"
              value={editPartSearchInput}
            />
            <button
              className="primary-button system-search-button"
              onClick={onSearchPart}
              type="button">
              검 색
            </button>
          </div>

          <div className="system-part-stack delivery-edit-part-stack">
            <div className="legacy-table-panel">
              <div className="legacy-subhead">
                <strong>검색 결과</strong>
                <span>{editPartSearch ? `${filteredEditPartCandidates.length}건` : '검색 대기'}</span>
              </div>
              <div className="part-search-table legacy-table">
                <div className="part-search-row part-search-head legacy-head">
                  <span>ID</span>
                  <span>제품명</span>
                  <span>분류</span>
                </div>
                {!editPartSearch ? (
                  <div className="part-search-empty">
                    검색어를 입력한 뒤 `검 색` 버튼을 누르면 등록된 부품 목록이 표시됩니다.
                  </div>
                ) : null}
                {filteredEditPartCandidates.slice(0, 14).map(candidate => {
                  const isSelected = editSelectedPartRows.some(
                    row => row.partId === candidate.partId,
                  );

                  return (
                    <div
                      className={`part-search-row system-part-clickable ${
                        isSelected ? 'is-selected' : ''
                      }`}
                      key={`edit-${candidate.categoryKey}-${candidate.partId}`}
                      onClick={() => onAddPart(candidate)}
                      onKeyDown={event => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          onAddPart(candidate);
                        }
                      }}
                      role="button"
                      tabIndex={0}>
                      <span>{candidate.partId}</span>
                      <span className="part-name-cell">
                        <strong>{formatServerPartDisplayName(candidate)}</strong>
                        <small>
                          {isSelected ? '이미 선택됨' : '클릭하면 오른쪽 목록에 추가됩니다.'}
                        </small>
                      </span>
                      <span>{candidate.categoryLabel}</span>
                    </div>
                  );
                })}
                {editPartSearch && filteredEditPartCandidates.length === 0 ? (
                  <div className="part-search-empty">
                    검색 결과가 없습니다. 다른 제조사명이나 부품명으로 다시 검색해보세요.
                  </div>
                ) : null}
              </div>
            </div>

            <div className="legacy-table-panel">
              <div className="legacy-subhead">
                <strong>선택된 부품</strong>
                <span>{editSelectedPartRows.length}건</span>
              </div>
              <div className="part-selected-table legacy-table">
                <div className="part-selected-row part-selected-head legacy-head">
                  <span>ID</span>
                  <span>제품명</span>
                  <span>분류</span>
                  <span>수량</span>
                </div>
                {sortedEditSelectedPartRows.map(row => (
                  <div
                    className="part-selected-row system-selected-row"
                    key={`edit-selected-${row.categoryKey}-${row.partId}`}>
                    <span>{row.partId}</span>
                    <div className="part-selected-main">
                      <strong>{formatServerPartDisplayName(row)}</strong>
                      <small>선택된 부품</small>
                    </div>
                    <span>{row.categoryLabel}</span>
                    <div className="system-qty-cell">
                      <input
                        className="qty-input"
                        min="1"
                        onChange={event =>
                          setEditSelectedPartRows(current =>
                            current.map(item =>
                              item.partId === row.partId
                                ? { ...item, quantity: event.target.value }
                                : item,
                            ),
                          )
                        }
                        type="number"
                        value={row.quantity}
                      />
                      <button
                        className="ghost-button is-small system-delete-button"
                        onClick={() =>
                          setEditSelectedPartRows(current =>
                            current.filter(item => item.partId !== row.partId),
                          )
                        }
                        type="button">
                        삭제
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              {editSelectedPartRows.length === 0 ? (
                <div className="empty-note">
                  검색 결과에서 부품을 선택하면 여기에 추가됩니다.
                </div>
              ) : null}
            </div>
          </div>

          <div className="delivery-edit-actions">
            <button
              className="ghost-button"
              onClick={onCancel}
              type="button">
              취소
            </button>
            <button
              className="primary-button legacy-save-button"
              disabled={isSavingProductEdit}
              onClick={onSave}
              type="button">
              {isSavingProductEdit ? '저장 중...' : '수정 저장'}
            </button>
          </div>
        </div>
      </article>
    </>
  );
}
