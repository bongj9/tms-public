import { useCallback, useEffect, useRef, useState } from 'react';
import { suggestProducts } from '../api/productQueryApi';
import { useAutocomplete } from '../hooks/useAutocomplete';
import type { ProductSuggestionDto } from '../types/inventory';

export type SearchSelection = {
  type: 'CUSTOMER' | 'SITE' | 'PRODUCT' | 'LABEL' | 'FREE';
  id?: number;
  label: string;
};

type Props = {
  apiBaseUrl: string;
  onSelect: (selection: SearchSelection) => void;
  placeholder?: string;
  // 이미 활성 필터로 선택된 항목들. "TYPE-ID" 형식의 키 배열.
  // 자동완성 드롭다운에서 해당 항목을 숨겨 같은 선택을 다시 권하지 않도록 한다.
  excludeKeys?: string[];
};

export function ProductSearchBox({ apiBaseUrl, onSelect, placeholder = '업체명 또는 제품명 검색', excludeKeys }: Props) {
  const [inputValue, setInputValue] = useState('');
  const [highlightIndex, setHighlightIndex] = useState(-1);
  const [isOpen, setIsOpen] = useState(false);
  // "사용자가 명시적으로 드롭다운을 닫음" 플래그. true 일 때는 suggestions 가 비동기로
  // 다시 채워져도 자동 재열림을 막는다. (검색 버튼/Enter/Esc 후에도 드롭다운이 잠시 뒤
  // 다시 뜨던 문제 해결.) 다음 input 편집(=새로운 검색 의도) 시 false 로 리셋.
  const [dismissed, setDismissed] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const dropdownRef = useRef<HTMLUListElement>(null);

  // 디바운싱 + AbortController + 제외 키 필터를 한 훅으로 처리
  const fetchSuggestions = useCallback(
    (q: string, signal: AbortSignal) =>
      suggestProducts(apiBaseUrl, q, 5, signal).then(items => {
        const exclude = new Set(excludeKeys ?? []);
        return exclude.size > 0
          ? items.filter(item => !exclude.has(`${item.type}-${item.id}`))
          : items;
      }),
    [apiBaseUrl, excludeKeys],
  );
  const { results: suggestions, setResults: setSuggestions } =
    useAutocomplete<ProductSuggestionDto>({
      query: inputValue,
      fetcher: fetchSuggestions,
      delay: 200,
    });

  useEffect(() => {
    // 사용자가 닫아둔 상태(dismissed) 면 suggestions 가 새로 와도 자동 재열림하지 않음.
    setIsOpen(!dismissed && suggestions.length > 0);
    setHighlightIndex(-1);
  }, [suggestions, dismissed]);

  function confirmSelection(item: ProductSuggestionDto) {
    setInputValue(item.label);
    setSuggestions([]);
    setIsOpen(false);
    setHighlightIndex(-1);
    setDismissed(true);
    onSelect({ type: item.type, id: item.id, label: item.label });
  }

  function confirmFreeText() {
    const text = inputValue.trim();
    if (!text) return;
    setSuggestions([]);
    setIsOpen(false);
    setHighlightIndex(-1);
    setDismissed(true);
    onSelect({ type: 'FREE', label: text });
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!isOpen) {
      if (e.key === 'Enter') confirmFreeText();
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIndex(i => Math.min(i + 1, suggestions.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIndex(i => Math.max(i - 1, -1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (highlightIndex >= 0) {
        confirmSelection(suggestions[highlightIndex]);
      } else {
        confirmFreeText();
      }
    } else if (e.key === 'Escape') {
      setIsOpen(false);
      setHighlightIndex(-1);
      setDismissed(true);
    }
  }

  function handleBlur(e: React.FocusEvent) {
    // 드롭다운 클릭 시 blur가 먼저 오므로 약간 지연
    if (!dropdownRef.current?.contains(e.relatedTarget as Node)) {
      setIsOpen(false);
      // blur 로 닫힌 뒤 in-flight debounced fetch 가 suggestions 를 채워도
      // 50번 효과가 다시 열지 못하도록 dismissed 도 세운다.
      // 다음 input 편집(onChange) 시 false 로 리셋되므로 새 검색은 정상 노출.
      setDismissed(true);
    }
  }

  return (
    <div className="product-search-box">
      <div className="product-search-input-row">
        <input
          ref={inputRef}
          type="text"
          value={inputValue}
          placeholder={placeholder}
          onChange={e => {
            setInputValue(e.target.value);
            // 사용자가 다시 타이핑 시작 → 자동완성 자동 노출 재개.
            setDismissed(false);
          }}
          onKeyDown={handleKeyDown}
          onBlur={handleBlur}
          onFocus={() => { if (!dismissed && suggestions.length > 0) setIsOpen(true); }}
          autoComplete="off"
        />
        <button
          className="system-search-button"
          onClick={confirmFreeText}
          type="button"
        >
          검색
        </button>
      </div>

      {isOpen && suggestions.length > 0 && (
        <ul ref={dropdownRef} className={`product-suggest-dropdown${highlightIndex >= 0 ? ' keyboard-nav' : ''}`}>
          {suggestions.map((item, index) => (
            <li
              key={`${item.type}-${item.id}`}
              className={`product-suggest-item${index === highlightIndex ? ' highlighted' : ''}`}
              onMouseDown={e => { e.preventDefault(); confirmSelection(item); }}
              onMouseMove={() => setHighlightIndex(-1)}
            >
              <span className={`suggest-type-badge suggest-type-${item.type.toLowerCase()}`}>
                {item.type === 'CUSTOMER' ? '업체'
                  : item.type === 'SITE' ? '사이트'
                  : item.type === 'PRODUCT' ? '제품'
                  : '라벨'}
              </span>
              <span className="suggest-label">{item.label}</span>
              {item.subLabel && (
                <span className="suggest-sublabel">{item.subLabel}</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
