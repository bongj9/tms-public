package tera.inventorysystemv2.dto;

import java.time.LocalDate;
import java.util.List;

/**
 * 생산팀 대시보드 "이번 주 QC 확인할 건들" 묶음 한 줄.
 *
 * <p>status = PENDING(QC대기) 인 제품을 납품이력 카드처럼 묶음 단위로 그룹핑한 결과다.
 * 그룹 키는 customer.id / shipDate / productName / site.id (+ 표시용 이름)이며,
 * 한 묶음(=같은 키)의 모든 product id 를 {@code productIds} 에 담아 체크박스 액션
 * (POST /api/products/qc-complete)으로 한 번에 넘길 수 있게 한다.
 *
 * <p>대표값 규칙: groupId 는 MIN(product.id), qcUserId/qcUserName/assembleUserName 은
 * 행 단위 필드라 그룹 키에 넣지 않고 대표값(MIN id / MAX 이름)으로 집계한다.
 * 같은 묶음 안에서 담당자가 섞여 있으면 한 명만 대표로 보일 수 있다.
 *
 * <p>{@code labels} 는 이 묶음의 QC대기(PENDING) SN 목록(productId·productCode·systemSerialNo)이며,
 * productCode 'YYYYMMDD-N' 의 숫자 시퀀스 순으로 정렬된다. 부분 QC(15대 중 일부만) UI 에서
 * 묶음을 펼쳐 SN 별 체크박스를 그리는 데 쓴다. productIds 와 같은 행 집합을 가리킨다.
 */
public record QcPendingGroupDto(
        Long groupId,
        String productName,
        Long customerId,
        String customerName,
        Long siteId,
        String siteName,
        LocalDate shipDate,
        Long totalQty,
        Long productCount,
        Long qcUserId,
        String qcUserName,
        String assembleUserName,
        List<Long> productIds,
        List<QcPendingLabelDto> labels
) {}
