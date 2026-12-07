import { useEffect, useMemo, useRef, useState } from 'react';

import type { BomPartInfo, InventoryBundle } from '../../../types/inventory';
import { formatCategoryLabel, sortBom } from '../../../utils/serverParts';

export type EditableBomItem = {
  partId: number;
  category: string;
  partName: string;
  quantity: number;
};

export function GroupBomEditor({
  bundle,
  isEditing,
  representativeBom,
  editBomList,
  setEditBomList,
}: {
  bundle: InventoryBundle;
  isEditing: boolean;
  representativeBom: BomPartInfo[];
  editBomList: EditableBomItem[];
  setEditBomList: React.Dispatch<React.SetStateAction<EditableBomItem[]>>;
}) {
  // 카테고리를 먼저 고르지 않는다 — 전체에서 검색하고, 고른 부품의 카테고리가 자동으로 붙는다.
  const [addPart, setAddPart] = useState<{ id: number; category: string } | null>(null);
  const [addQty, setAddQty] = useState<number>(1);
  // 부품 검색 콤보박스: 입력어 + 후보 리스트 노출 여부.
  const [addPartSearch, setAddPartSearch] = useState<string>('');
  const [addPartOpen, setAddPartOpen] = useState<boolean>(false);
  const partWrapRef = useRef<HTMLDivElement>(null);

  // 전 카테고리 카탈로그 평탄화 — 각 부품에 소속 카테고리를 붙인다.
  const allParts = useMemo(
    () =>
      Object.entries(bundle.catalogs).flatMap(([category, parts]) =>
        (parts ?? []).map(p => ({ id: p.id, partName: p.partName, category })),
      ),
    [bundle.catalogs],
  );

  // 부품명(partName) 기준 대소문자 무시 부분일치 필터. 후보가 많아도 상위 20개만 노출.
  const filteredParts = useMemo(() => {
    const keyword = addPartSearch.trim().toLowerCase();
    const list = keyword
      ? allParts.filter(p => p.partName.toLowerCase().includes(keyword))
      : allParts;
    return list.slice(0, 20);
  }, [allParts, addPartSearch]);

  // 바깥 클릭 시 후보 리스트 닫기(SiteCombobox/DeliveredByCombobox 패턴).
  useEffect(() => {
    if (!addPartOpen) return;
    function handleClickOutside(event: globalThis.MouseEvent) {
      if (partWrapRef.current && !partWrapRef.current.contains(event.target as Node)) {
        setAddPartOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [addPartOpen]);

  const addBomItem = () => {
    if (!addPart) return;
    const part = allParts.find(p => p.id === addPart.id && p.category === addPart.category);
    if (!part) return;
    setEditBomList(prev => [
      ...prev,
      { partId: part.id, category: part.category, partName: part.partName, quantity: addQty },
    ]);
    setAddPart(null);
    setAddPartSearch('');
    setAddPartOpen(false);
    setAddQty(1);
  };

  const removeBomItem = (idx: number) => {
    setEditBomList(prev => prev.filter((_, i) => i !== idx));
  };

  const showRows = isEditing ? editBomList.length > 0 : representativeBom.length > 0;
  const showEmptyEdit = isEditing && editBomList.length === 0;

  if (!showRows && !showEmptyEdit) {
    return null;
  }

  return (
    <div className="group-detail-section">
      <div className="group-detail-section-title">부품 구성</div>

      {showRows && !isEditing && (
        <div className="group-bom-card-list">
          {sortBom(representativeBom).map((b, i) => (
            <div className="group-bom-card" key={`${b.category}-${b.partName}-${i}`}>
              <span>{formatCategoryLabel(b.category)}</span>
              <strong>{b.partName}</strong>
              <em>{b.quantity}개</em>
            </div>
          ))}
        </div>
      )}

      {showRows && isEditing && (
        <table className="group-bom-table">
          <thead>
            <tr>
              <th>카테고리</th><th>부품명</th><th>수량</th>
              {isEditing && <th style={{ width: '2rem' }} />}
            </tr>
          </thead>
          <tbody>
            {editBomList.map((b, idx) => (
                  <tr key={idx}>
                    <td>
                      <select
                        className="group-edit-select"
                        value={b.category}
                        onChange={e =>
                          setEditBomList(prev =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, category: e.target.value } : item,
                            ),
                          )
                        }>
                        {bundle.partCategories.filter(c => !c.deletedAt).map(c => (
                          <option key={c.code} value={c.code}>{c.label}</option>
                        ))}
                      </select>
                    </td>
                    <td>{b.partName}</td>
                    <td>
                      <input
                        className="group-edit-qty"
                        type="number"
                        min="1"
                        value={b.quantity}
                        onChange={e =>
                          setEditBomList(prev =>
                            prev.map((item, i) =>
                              i === idx
                                ? { ...item, quantity: Math.max(1, Number(e.target.value)) }
                                : item,
                            ),
                          )
                        }
                      />
                    </td>
                    <td>
                      <button
                        className="bom-remove-btn"
                        onClick={() => removeBomItem(idx)}
                        type="button"
                        title="삭제">
                        ✕
                      </button>
                    </td>
                  </tr>
                ))}
          </tbody>
        </table>
      )}

      {showEmptyEdit && (
        <div className="bom-empty-hint">부품이 없습니다. 아래에서 추가하세요.</div>
      )}

      {isEditing && (
        <div className="bom-add-row">
          {/* 카테고리 칸(그리드 110px 첫 칸) — select 대신 자동 분류 결과를 보여주는 칩.
              항상 렌더해야 검색 입력이 두 번째 칸(1fr)에 앉는다(빼면 입력이 110px 칸으로 밀림). */}
          <span className={`bom-part-cat-selected${addPart ? '' : ' is-empty'}`}>
            {addPart ? formatCategoryLabel(addPart.category) : '자동 분류'}
          </span>
          {/* 전체 검색 — 고른 부품의 카테고리가 자동으로 붙는다.
              후보에 카테고리 라벨을 함께 보여줘 동명 부품(다른 카테고리)도 구분해 고를 수 있다. */}
          <div className="reg-autocomplete-wrap bom-add-part-search" ref={partWrapRef}>
            <input
              type="text"
              placeholder="부품명 검색 (전체 카테고리)"
              value={addPartSearch}
              onFocus={() => setAddPartOpen(true)}
              onChange={e => {
                setAddPartSearch(e.target.value);
                // 입력을 바꾸면 기존 선택은 무효화(다시 후보에서 골라야 함).
                setAddPart(null);
                setAddPartOpen(true);
              }}
            />
            {addPartOpen && filteredParts.length > 0 && (
              <div className="reg-autocomplete-list">
                {filteredParts.map(p => (
                  <button
                    key={`${p.category}-${p.id}`}
                    type="button"
                    onClick={() => {
                      setAddPart({ id: p.id, category: p.category });
                      setAddPartSearch(p.partName);
                      setAddPartOpen(false);
                    }}>
                    <span className="bom-part-cat-tag">{formatCategoryLabel(p.category)}</span>
                    {p.partName}
                  </button>
                ))}
              </div>
            )}
          </div>
          <input
            className="group-edit-qty"
            type="number"
            min="1"
            value={addQty}
            onChange={e => setAddQty(Math.max(1, Number(e.target.value)))}
          />
          <button
            className="bom-add-btn"
            onClick={addBomItem}
            disabled={!addPart}
            type="button">
            + 추가
          </button>
        </div>
      )}
    </div>
  );
}
