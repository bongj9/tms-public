package tera.inventorysystemv2.dto;

/**
 * QC대기(PENDING) 묶음 안의 개별 SN 한 줄. 부분 QC 처리 UI 에서
 * 묶음을 펼쳐 SN 별 체크박스를 그리기 위한 라벨 정보다.
 *
 * <p>productId 는 체크박스가 선택될 때 qc-complete 액션에 넘길 식별자,
 * productCode 는 사람이 읽는 SN('YYYYMMDD-N'), systemSerialNo 는 시스템 일련번호다.
 */
public record QcPendingLabelDto(Long productId, String productCode, String systemSerialNo) {}
