package tera.inventorysystemv2.dto;

import jakarta.validation.constraints.NotEmpty;
import java.time.LocalDate;
import java.util.List;
import tera.inventorysystemv2.domain.DeliveryType;
import tera.inventorysystemv2.domain.ProductStatus;

/**
 * 같은 라벨 그룹(=동일 customer/shipDate/productName) 의 N개 시스템을 한 트랜잭션 안에서
 * 일괄 갱신하기 위한 요청 DTO. UI 의 "그룹 상세 → 수정" 흐름에서 사용된다.
 *
 * 기존엔 클라이언트가 product 별로 PUT /api/products/{id} 를 N번 직렬 호출했는데,
 * 그 사이 어느 한 건이 실패하면 1·2번은 새 값, 3~N번은 옛 값으로 남는 절반-적용 상태가 발생했다.
 * 이 DTO 와 PUT /api/products/group 엔드포인트는 N개 product 를 하나의
 * {@code @Transactional} 경계 안에서 묶어 처리한다 → 중간 실패 시 전체 롤백.
 *
 * <p>{@code replaceParts == true} 이면 {@code parts} 가 모든 product 의 BOM 을 통째로 교체한다.
 * mixed-specs(그룹 내 사양이 서로 다른) 그룹은 false 로 호출하면 BOM 은 건드리지 않는다.
 */
public record ProductGroupUpdateRequest(
        @NotEmpty List<Long> productIds,
        String productName,
        String manufacturerName,
        Long customerId,
        Long siteId,
        LocalDate shipDate,
        // 납품일(생산일 shipDate 와 분리). updateDeliveryScheduledDate == true 일 때만 적용.
        // 캘린더 분할 이동으로 SN마다 예정일이 달라질 수 있어, 모달의 스테일 대표값이 그룹 전체를
        // 덮어쓰지 않도록 명시 플래그로 게이트한다(기본 false = 스킵).
        LocalDate deliveryScheduledDate,
        boolean updateDeliveryScheduledDate,
        Integer productQty,
        // notes 도 분할 이력으로 SN마다 달라질 수 있어 updateNotes == true 일 때만 그룹 일괄 적용(기본 false = 스킵).
        String notes,
        boolean updateNotes,
        ProductStatus status,
        Long salesOwnerUserId,
        Long qcUserId,
        // 납품자(기술지원팀, 실제 납품 나간 사람) 지정. null 이면 기존 값 유지(덮어쓰지 않음).
        // 단순 기록용 — 여기선 단계(status) 전이는 하지 않는다(전이는 대시보드 흐름이 담당).
        Long deliveredByUserId,
        // 납품 유형 변경(판매↔BMT). null 이면 기존 값 유지. BMT 로 바꾸면 bmtStatus 가 DEPLOYED 로 초기화된다.
        DeliveryType deliveryType,
        // 직접납품 여부. null 이면 기존 값 유지, non-null 이면 설정.
        // true 로 바꾸면 product_code·system_serial_no 를 비운다.
        Boolean isDirectDelivery,
        // 완본체 여부. null 이면 기존 값 유지, non-null 이면 그룹 전체에 일괄 적용.
        Boolean isFinishedUnit,
        boolean replaceParts,
        List<ProductPartDto> parts,
        // 수량 증가로 새로 생기는 유닛들의 product_code. 순서대로 매핑.
        // null/비어있으면 그룹 생산일 기준 자동 채번.
        List<String> newUnitCodes
) {
}
