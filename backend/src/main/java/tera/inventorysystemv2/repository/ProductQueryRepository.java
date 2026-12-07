package tera.inventorysystemv2.repository;

import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Pageable;
import tera.inventorysystemv2.dto.ProductGroupDetail;
import tera.inventorysystemv2.dto.ProductGroupRow;
import tera.inventorysystemv2.dto.ProductSearchRequest;
import tera.inventorysystemv2.dto.ProductSuggestionDto;
import tera.inventorysystemv2.dto.QcPendingGroupDto;
import tera.inventorysystemv2.dto.SystemDetail;
import tera.inventorysystemv2.dto.WeeklyBoardGroupDto;

public interface ProductQueryRepository {
    // 그룹 검색을 content/count 로 분리 — count 는 비싸서 서비스에서 캐싱한다.
    List<ProductGroupRow> searchContent(ProductSearchRequest request, Pageable pageable);
    long countGroups(ProductSearchRequest request);
    /**
     * 검색 조건과 매칭되는 모든 행의 SUM(productQty). 현재 페이지가 아닌 "검색 전체" 의 시스템 총 대수.
     * 운영자가 "이 조건에 총 몇 대 들어갔는지" 한 줄 요약으로 보기 위함.
     */
    long sumSystemQty(ProductSearchRequest request);
    List<ProductSuggestionDto> suggest(String query, int limitPerType);
    // deliveryScheduledDate 가 non-null 이면 상세 묶음을 그 예정일까지로 좁힌다(분할 이동 후 칩 단위 조회). null 이면 기존 동작.
    Optional<ProductGroupDetail> findGroupDetail(Long customerId, java.time.LocalDate shipDate, String productName, Long siteId, java.time.LocalDate deliveryScheduledDate);
    Optional<SystemDetail> findSystemDetail(Long productId);

    /**
     * 생산팀 대시보드용 — status = PENDING(QC대기) 이면서 shipDate 가 [weekStart, weekEnd) 범위인 제품을
     * 납품이력처럼 묶음(customer/shipDate/productName/site) 단위로 그룹핑해 반환한다.
     * weekStart 는 이번 주 월요일, weekEnd 는 다음 주 월요일(=weekStart + 7일, exclusive).
     */
    List<QcPendingGroupDto> findQcPendingGroups(java.time.LocalDate weekStart, java.time.LocalDate weekEnd);

    /**
     * 생산팀 "내 업무" 조립자 셀프 클레임용 — 조립자(assembleUser) 가 아직 지정되지 않았고(IS NULL)
     * shipDate(생산일) 가 [weekStart, weekEnd) 범위인 제품을 QC대기와 동일한 묶음 단위로 그룹핑해 반환한다.
     * QC대기와 동일한 DTO(QcPendingGroupDto) 를 재사용한다(조립자가 null 이라 assembleUserName 은 null).
     * weekStart 는 이번 주 월요일, weekEnd 는 다음 주 월요일(=weekStart + 7일, exclusive).
     */
    List<QcPendingGroupDto> findAssemblePendingGroups(java.time.LocalDate weekStart, java.time.LocalDate weekEnd);

    /**
     * 생산팀 주간 작업 보드용 — shipDate(생산일) 가 [weekStart, weekEnd) 범위인 제품을(status 필터 없음,
     * CANCELED 는 @SQLRestriction 자동 제외) 묶음(customer/shipDate/productName/site) 단위로 그룹핑하고,
     * 각 SN 의 조립/QC 마일스톤 상태(WeeklyBoardLabelDto) 를 함께 반환한다.
     * weekStart 는 이번 주 월요일, weekEnd 는 다음 주 월요일(=weekStart + 7일, exclusive).
     */
    List<WeeklyBoardGroupDto> findWeeklyBoardGroups(java.time.LocalDate weekStart, java.time.LocalDate weekEnd);
}
