package tera.inventorysystemv2.repository;

import jakarta.persistence.EntityManager;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.data.domain.Pageable;
import tera.inventorysystemv2.domain.BmtStatus;
import tera.inventorysystemv2.domain.DeliveryType;
import tera.inventorysystemv2.dto.BomPartInfo;
import tera.inventorysystemv2.dto.LabelInfo;
import tera.inventorysystemv2.dto.ProductGroupDetail;
import tera.inventorysystemv2.dto.ProductGroupRow;
import tera.inventorysystemv2.dto.UserRef;
import tera.inventorysystemv2.dto.ProductSearchRequest;
import tera.inventorysystemv2.dto.ProductSuggestionDto;
import tera.inventorysystemv2.dto.ProductSuggestionDto.SuggestionType;
import tera.inventorysystemv2.dto.PartSerialInfo;
import tera.inventorysystemv2.dto.QcPendingGroupDto;
import tera.inventorysystemv2.dto.QcPendingLabelDto;
import tera.inventorysystemv2.dto.SpecGroupSummary;
import tera.inventorysystemv2.dto.SystemDetail;
import tera.inventorysystemv2.dto.WeeklyBoardGroupDto;
import tera.inventorysystemv2.dto.WeeklyBoardLabelDto;
import tera.inventorysystemv2.domain.ProductStatus;

public class ProductQueryRepositoryImpl implements ProductQueryRepository {

    private final EntityManager em;

    public ProductQueryRepositoryImpl(EntityManager em) {
        this.em = em;
    }

    // ── 1. 그룹 검색 ────────────────────────────────────────────────────────

    @Override
    @SuppressWarnings("unchecked")
    public List<ProductGroupRow> searchContent(ProductSearchRequest request, Pageable pageable) {
        String where = buildWhere(request);
        String orderBy = buildOrderBy(request.sort());

        // productCode 형식이 'YYYYMMDD-N' 이므로 단순 문자열 MIN/MAX 는
        // '...-1' < '...-10' < '...-2' 처럼 사전순으로 정렬되어 라벨 범위가 잘못 계산됨.
        // LPAD 로 고정 폭으로 만들어 사전순 비교가 숫자 순서와 동일해지도록 보정.
        // labelStart/labelEnd 는 "원본 SN 범위" 로 한정 (is_additional=false) — 추가 납품 SN 이
        // MIN/MAX 에 끼어들어 카드 범위가 "20260430-1 ~ 20260526-2" 처럼 어색해지는 문제 차단.
        // 추가 SN 범위는 별도 컬럼(additionalLabelStart/End) 으로 분리해서 카드에 두 줄 표시.
        String jpql = "SELECT p.customer.id, c.customerName, p.shipDate, p.productName," +
                " SUM(p.productQty), COUNT(p.id), MIN(p.id)," +
                " MIN(CASE WHEN p.isAdditional = false THEN FUNCTION('LPAD', p.productCode, 30, '0') ELSE NULL END)," +
                " MAX(CASE WHEN p.isAdditional = false THEN FUNCTION('LPAD', p.productCode, 30, '0') ELSE NULL END)," +
                " MAX(p.status)," +
                " s.id, s.siteName," +
                " MAX(CASE WHEN p.isFinishedUnit = true THEN 1 ELSE 0 END)," +
                " SUM(CASE WHEN p.isAdditional = true THEN 1 ELSE 0 END)," +
                " MIN(CASE WHEN p.isAdditional = true THEN FUNCTION('LPAD', p.productCode, 30, '0') ELSE NULL END)," +
                " MAX(CASE WHEN p.isAdditional = true THEN FUNCTION('LPAD', p.productCode, 30, '0') ELSE NULL END)," +
                // 납품유형/BMT상태/회수일 — 그룹 단위로 균일하므로 GROUP BY 에 포함해 그대로 노출.
                " p.deliveryType, p.bmtStatus, MAX(p.bmtRecoveredDate)," +
                // 납품 담당자 — 행 단위 필드라 GROUP BY 에 넣지 않고 대표값으로 집계(MIN id / MAX 이름).
                // salesOwner(so) 와 동일하게 조인만 하고 그룹 키엔 넣지 않아 그룹 분할을 막는다.
                " MIN(db.id), MAX(db.userName)," +
                // 납품일 — 행 단위 필드. 그룹 키에 넣지 않고 대표값(MAX)으로 집계(V050 백필 후 그룹 내 균일).
                " MAX(p.deliveryScheduledDate)," +
                // 납품완료 대리 승인자 — 행 단위 필드. db 와 동일하게 대표값(MIN id / MAX 이름)으로 집계.
                " MIN(dcb.id), MAX(dcb.userName)" +
                " FROM Product p" +
                " LEFT JOIN p.customer c" +
                " LEFT JOIN p.endUser eu" +
                " LEFT JOIN p.site s" +
                " LEFT JOIN p.salesOwner so" +
                " LEFT JOIN p.deliveredByUser db" +
                " LEFT JOIN p.deliveredConfirmedByUser dcb" +
                " WHERE 1=1" +
                where +
                " GROUP BY p.customer.id, c.customerName, p.shipDate, p.productName, s.id, s.siteName," +
                " p.deliveryType, p.bmtStatus" +
                " " + orderBy;

        var query = em.createQuery(jpql);
        bindParams(query, request);
        query.setFirstResult((int) pageable.getOffset());
        query.setMaxResults(pageable.getPageSize());

        List<Object[]> rows = query.getResultList();

        // 추가 납품 담당자 — 그룹 대표 product(MIN(p.id)=r[6]) 기준으로 한 번에 배치 로드(N+1 방지).
        // 그룹 단위로 set 하므로 묶음 전체가 동일 집합 → 대표 1개의 set 을 그대로 노출한다.
        List<Long> repIds = rows.stream().map(r -> toLong(r[6])).filter(java.util.Objects::nonNull).toList();
        Map<Long, List<UserRef>> additionalByRep = loadAdditionalAssigneesByProductId(repIds);

        List<ProductGroupRow> content = rows.stream().map(r -> new ProductGroupRow(
                toLong(r[6]),
                (String) r[3],
                toLong(r[0]),
                displayCustomerName((String) r[1]),
                toLong(r[10]),
                (String) r[11],
                r[2] instanceof LocalDate ld ? ld : null,
                r[21] instanceof LocalDate dsd ? dsd : null,
                toLong(r[4]),
                toLong(r[5]),
                stripLeadingZeros((String) r[7]),
                stripLeadingZeros((String) r[8]),
                r[9] != null ? r[9].toString() : null,
                r[12] != null && ((Number) r[12]).intValue() == 1,
                toLong(r[13]),
                stripLeadingZeros((String) r[14]),
                stripLeadingZeros((String) r[15]),
                (DeliveryType) r[16],
                (BmtStatus) r[17],
                r[18] instanceof LocalDate rd ? rd : null,
                toLong(r[19]),
                (String) r[20],
                toLong(r[22]),
                (String) r[23],
                additionalByRep.getOrDefault(toLong(r[6]), List.of())
        )).toList();

        return content;
    }

    /**
     * product id 집합 → 각 product 의 추가 납품 담당자(additionalDeliveryAssignees) 목록.
     * 조인 테이블 product_delivery_assignees 를 한 번에 조회해 N+1 을 피한다. 삽입 순서(직원 id asc 안정)로 정렬.
     * 비어있는 product 는 결과 맵에 키가 없으므로 호출측에서 빈 리스트로 fallback 한다.
     */
    @SuppressWarnings("unchecked")
    private Map<Long, List<UserRef>> loadAdditionalAssigneesByProductId(List<Long> productIds) {
        if (productIds == null || productIds.isEmpty()) {
            return Map.of();
        }
        List<Object[]> rows = em.createQuery("""
                SELECT p.id, u.id, u.userName
                FROM Product p JOIN p.additionalDeliveryAssignees u
                WHERE p.id IN :ids
                ORDER BY p.id ASC, u.id ASC
                """)
                .setParameter("ids", productIds)
                .getResultList();
        Map<Long, List<UserRef>> grouped = new LinkedHashMap<>();
        for (Object[] row : rows) {
            Long productId = toLong(row[0]);
            grouped.computeIfAbsent(productId, k -> new ArrayList<>())
                    .add(new UserRef(toLong(row[1]), (String) row[2]));
        }
        return grouped;
    }

    @Override
    public long countGroups(ProductSearchRequest request) {
        String where = buildWhere(request);
        // 그룹 수 = GROUP BY 결과 행 수. 무필터 전체 조회는 product 풀스캔(temp+filesort)이라 비싸므로
        // 호출 측(ProductQueryService)에서 필터 시그니처 기준으로 짧게 캐싱한다.
        String countJpql = "SELECT 1 FROM Product p" +
                " LEFT JOIN p.customer c" +
                " LEFT JOIN p.endUser eu" +
                " LEFT JOIN p.site s" +
                // 납품 담당자 필터(deliveredById)가 db 별칭을 참조하므로 searchContent 와 동일하게 조인.
                " LEFT JOIN p.deliveredByUser db" +
                " WHERE 1=1" + where +
                " GROUP BY p.customer.id, c.customerName, p.shipDate, p.productName, s.id, s.siteName," +
                " p.deliveryType, p.bmtStatus";
        var countQuery = em.createQuery(countJpql);
        bindParams(countQuery, request);
        return countQuery.getResultList().size();
    }

    @Override
    public long sumSystemQty(ProductSearchRequest request) {
        String where = buildWhere(request);
        // 검색 조건과 매칭되는 모든 행의 SUM(productQty). countGroups 와 동일한 WHERE 사용.
        // GROUP BY 없이 단일 집계라 비용은 count 보다 작음 — 캐시 없이 매번 계산해도 부담 적음.
        String sumJpql = "SELECT COALESCE(SUM(p.productQty), 0) FROM Product p" +
                " LEFT JOIN p.customer c" +
                " LEFT JOIN p.endUser eu" +
                " LEFT JOIN p.site s" +
                // 납품 담당자 필터(deliveredById)가 db 별칭을 참조하므로 searchContent 와 동일하게 조인.
                " LEFT JOIN p.deliveredByUser db" +
                " WHERE 1=1" + where;
        var sumQuery = em.createQuery(sumJpql, Long.class);
        bindParams(sumQuery, request);
        Long result = sumQuery.getSingleResult();
        return result != null ? result : 0L;
    }

    // ── 2. 자동완성 ─────────────────────────────────────────────────────────

    @Override
    public List<ProductSuggestionDto> suggest(String query, int limitPerType) {
        String frontLike = query + "%";
        String anyLike = "%" + query + "%";

        List<ProductSuggestionDto> result = new ArrayList<>();
        result.addAll(suggestCustomers(frontLike, anyLike, limitPerType));
        result.addAll(suggestSites(frontLike, anyLike, limitPerType));
        result.addAll(suggestProducts(frontLike, anyLike, limitPerType));
        result.addAll(suggestLabels(frontLike, limitPerType));
        return result;
    }

    @SuppressWarnings("unchecked")
    private List<ProductSuggestionDto> suggestSites(String frontLike, String anyLike, int limit) {
        List<Object[]> rows = em.createQuery("""
                SELECT s.id, s.siteName, c.customerName, s.region
                FROM Site s
                JOIN s.customer c
                WHERE s.siteName LIKE :front OR s.siteName LIKE :any OR s.region LIKE :any
                ORDER BY s.siteName ASC
                """)
                .setParameter("front", frontLike)
                .setParameter("any", anyLike)
                .setMaxResults(limit)
                .getResultList();
        return rows.stream()
                .map(r -> {
                    String siteName = (String) r[1];
                    String customerName = (String) r[2];
                    String region = (String) r[3];
                    String label = region != null && !region.isBlank()
                            ? siteName + " (" + region + ")"
                            : siteName;
                    return new ProductSuggestionDto(
                            SuggestionType.SITE,
                            ((Number) r[0]).longValue(),
                            label,
                            customerName,
                            null,
                            null);
                })
                .toList();
    }

    // ── 3. 그룹 상세 (2단계) ────────────────────────────────────────────────

    @Override
    @SuppressWarnings("unchecked")
    public Optional<ProductGroupDetail> findGroupDetail(Long customerId, LocalDate shipDate, String productName, Long siteId, LocalDate deliveryScheduledDate) {
        // 그룹 안의 모든 product id 목록 조회
        List<Object[]> groupRows = em.createQuery("""
                SELECT p.id, p.productCode, p.systemSerialNo,
                       p.manufacturerName, p.notes,
                       so.id, so.userName, qc.id, qc.userName,
                       c.customerName, SUM(p.productQty),
                       s.id, s.siteName, s.region,
                       p.isFinishedUnit, pdf.id, pdf.originalFileName,
                       p.isAdditional, MAX(p.deliveryScheduledDate),
                       asm.id, asm.userName, db.id, db.userName, p.assembledAt,
                       CASE WHEN p.collectedSpecRaw IS NOT NULL OR p.collectedSpec IS NOT NULL OR p.sourceFileName IS NOT NULL THEN true ELSE false END,
                       p.qcConfirmedAt, p.deliveredByShipping, p.directDelivery,
                       dcb.id, dcb.userName
                FROM Product p
                LEFT JOIN p.customer c
                LEFT JOIN p.site s
                LEFT JOIN p.salesOwner so
                LEFT JOIN p.qcUser qc
                LEFT JOIN p.assembleUser asm
                LEFT JOIN p.deliveredByUser db
                LEFT JOIN p.deliveredConfirmedByUser dcb
                LEFT JOIN p.finishedUnitPdf pdf
                WHERE p.customer.id = :cid
                  AND p.productName = :pname
                  AND ((:sd IS NULL AND p.shipDate IS NULL) OR p.shipDate = :sd)
                  AND ((:siteId IS NULL AND p.site IS NULL) OR p.site.id = :siteId)
                  AND (:dsd IS NULL OR p.deliveryScheduledDate = :dsd)
                GROUP BY p.id, p.productCode, p.systemSerialNo,
                         p.manufacturerName, p.notes,
                         so.id, so.userName, qc.id, qc.userName, c.customerName,
                         s.id, s.siteName, s.region,
                         p.isFinishedUnit, pdf.id, pdf.originalFileName,
                         p.isAdditional, asm.id, asm.userName, db.id, db.userName, p.assembledAt,
                         CASE WHEN p.collectedSpecRaw IS NOT NULL OR p.collectedSpec IS NOT NULL OR p.sourceFileName IS NOT NULL THEN true ELSE false END,
                         p.qcConfirmedAt, p.deliveredByShipping, p.directDelivery, dcb.id, dcb.userName
                ORDER BY FUNCTION('LPAD', p.productCode, 30, '0') ASC, p.id ASC
                """)
                .setParameter("cid", customerId)
                .setParameter("pname", productName)
                .setParameter("sd", shipDate)
                .setParameter("siteId", siteId)
                .setParameter("dsd", deliveryScheduledDate)
                .getResultList();

        if (groupRows.isEmpty()) return Optional.empty();

        Object[] first = groupRows.get(0);
        Long repProductId = ((Number) first[0]).longValue();

        List<Long> productIds = groupRows.stream()
                .map(r -> ((Number) r[0]).longValue())
                .toList();
        Map<Long, List<BomPartInfo>> bomByProductId = loadBomByProductId(productIds);
        Map<String, Integer> specNoBySignature = new LinkedHashMap<>();
        Map<Integer, List<Long>> productIdsBySpecNo = new LinkedHashMap<>();
        Map<Long, Integer> specNoByProductId = new LinkedHashMap<>();

        for (Long productId : productIds) {
            String signature = buildBomSignature(bomByProductId.getOrDefault(productId, List.of()));
            Integer specNo = specNoBySignature.computeIfAbsent(signature, key -> specNoBySignature.size() + 1);
            specNoByProductId.put(productId, specNo);
            productIdsBySpecNo.computeIfAbsent(specNo, key -> new ArrayList<>()).add(productId);
        }

        List<BomPartInfo> bom = bomByProductId.getOrDefault(repProductId, List.of());

        // 라벨 목록 (그룹 내 전체 product)
        List<LabelInfo> labels = groupRows.stream()
                .map(r -> {
                    Long productId = ((Number) r[0]).longValue();
                    Boolean isAdditional = r[17] instanceof Boolean b ? b
                            : r[17] != null && ((Number) r[17]).intValue() == 1;
                    // r[24] = QC문서 보유여부 CASE. 방언에 따라 Boolean 또는 0/1 Number 로 올 수 있어 둘 다 처리.
                    boolean hasQcDocument = r[24] instanceof Boolean hb ? hb
                            : r[24] != null && ((Number) r[24]).intValue() == 1;
                    // r[27] = p.directDelivery(직접납품 여부). isAdditional/hasQcDocument 와 동일하게 방언 안전 처리.
                    Boolean isDirectDelivery = r[27] instanceof Boolean db ? db
                            : r[27] != null && ((Number) r[27]).intValue() == 1;
                    return new LabelInfo(
                            productId,
                            (String) r[1],
                            (String) r[2],
                            specNoByProductId.get(productId),
                            isAdditional,
                            hasQcDocument,
                            isDirectDelivery);
                })
                .toList();

        List<SpecGroupSummary> specGroups = productIdsBySpecNo.entrySet().stream()
                .map(entry -> {
                    Integer specNo = entry.getKey();
                    List<Long> ids = entry.getValue();
                    List<LabelInfo> specLabels = labels.stream()
                            .filter(label -> specNo.equals(label.specGroupNo()))
                            .toList();
                    String labelStart = specLabels.isEmpty() ? null : specLabels.get(0).productCode();
                    String labelEnd = specLabels.isEmpty() ? null : specLabels.get(specLabels.size() - 1).productCode();
                    List<BomPartInfo> specBom = bomByProductId.getOrDefault(ids.get(0), List.of());
                    return new SpecGroupSummary(specNo, (long) ids.size(), labelStart, labelEnd, specBom);
                })
                .toList();

        // first[0]=p.id, first[1]=productCode, first[2]=systemSerialNo
        // first[3]=manufacturerName, first[4]=notes
        // first[5]=so.id, first[6]=so.userName, first[7]=qc.id, first[8]=qc.userName
        // first[9]=customerName, r[10]=SUM(productQty)
        long totalQty = groupRows.stream()
                .mapToLong(r -> r[10] != null ? ((Number) r[10]).longValue() : 0L)
                .sum();

        // 완본체 그룹은 모든 product 가 같은 isFinishedUnit / finishedUnitPdf 를 갖는다.
        // 대표(first) row 기준으로 매핑.
        Boolean isFinishedUnit = first[14] instanceof Boolean b ? b
                : first[14] != null && ((Number) first[14]).intValue() == 1;
        Long finishedUnitPdfId = first[15] != null ? ((Number) first[15]).longValue() : null;
        String finishedUnitPdfOriginalFileName = (String) first[16];

        // 그룹 대표 납품일 — 행별 deliveryScheduledDate(r[18]) 중 최대값. V050 백필 후 그룹 내 균일.
        LocalDate representativeDeliveryDate = groupRows.stream()
                .map(r -> r[18] instanceof LocalDate ld ? ld : null)
                .filter(java.util.Objects::nonNull)
                .max(LocalDate::compareTo)
                .orElse(null);

        // 그룹 대표 QC확인 시점 — 행별 qcConfirmedAt(r[25]) 중 최대값(MAX). 그룹 내 가장 늦게 QC 확인된 시점을
        // 대표로 노출(qcUserName 과 같은 "그룹 대표값" 의미). QC 미확인 행은 null 이라 무시된다.
        java.time.LocalDateTime qcConfirmedAt = groupRows.stream()
                .map(r -> r[25] instanceof java.time.LocalDateTime qdt ? qdt : null)
                .filter(java.util.Objects::nonNull)
                .max(java.time.LocalDateTime::compareTo)
                .orElse(null);

        // 추가 납품 담당자 — 대표 product 기준. 달력 칩 클릭 상세에서 전체 담당자 명단을 보여주는 데 사용.
        List<UserRef> additionalAssignees =
                loadAdditionalAssigneesByProductId(List.of(repProductId))
                        .getOrDefault(repProductId, List.of());

        // 조립 담당자 대표값 — 조립자(asm r[19]) 가 있는 SN 중 "가장 최근 조립(assembledAt r[23])" 행을 고른다.
        // 주간 보드에서 SN별로 체크되므로, 한 건이라도 조립되면 그 이름·시점이 카드에 바로 보이게 한다.
        // assembledAt 이 없는 레거시(수동 지정) 행은 MIN 으로 취급해 뒤로 밀되 후보로는 남긴다.
        Object[] repAssembleRow = groupRows.stream()
                .filter(r -> r[19] != null)
                .max(java.util.Comparator.comparing(
                        r -> r[23] instanceof java.time.LocalDateTime dt ? dt : java.time.LocalDateTime.MIN))
                .orElse(null);
        Long assembleUserId = repAssembleRow != null && repAssembleRow[19] != null
                ? ((Number) repAssembleRow[19]).longValue() : null;
        String assembleUserName = repAssembleRow != null ? (String) repAssembleRow[20] : null;
        java.time.LocalDateTime assembledAt =
                repAssembleRow != null && repAssembleRow[23] instanceof java.time.LocalDateTime adt ? adt : null;

        // 배송(탁송) 납품 여부 — 그룹 내 SN 이 배송 처리됐으면 true (r[26]=p.deliveredByShipping).
        boolean deliveredByShipping = groupRows.stream()
                .anyMatch(r -> r[26] instanceof Boolean b ? b
                        : r[26] != null && ((Number) r[26]).intValue() == 1);
        return Optional.of(new ProductGroupDetail(
                productName,
                (String) first[3],
                customerId,
                (String) first[9],
                first[11] != null ? ((Number) first[11]).longValue() : null,
                (String) first[12],
                (String) first[13],
                shipDate,
                representativeDeliveryDate,
                totalQty,
                first[5] != null ? ((Number) first[5]).longValue() : null,
                (String) first[6],
                first[7] != null ? ((Number) first[7]).longValue() : null,
                (String) first[8],
                // QC확인 시점: 그룹 내 MAX(qcConfirmedAt) — 위에서 계산. ISO-8601 로 직렬화됨.
                qcConfirmedAt,
                // 조립자: 위에서 "가장 최근 조립된 SN" 기준으로 계산(이름+시점 같은 행). 납품자(db) r[21/22].
                assembleUserId,
                assembleUserName,
                assembledAt,
                first[21] != null ? ((Number) first[21]).longValue() : null,
                (String) first[22],
                first[28] != null ? ((Number) first[28]).longValue() : null,
                (String) first[29],
                additionalAssignees,
                (String) first[4],
                specGroups.size() > 1,
                specGroups.size(),
                specGroups,
                bom,
                labels,
                isFinishedUnit,
                finishedUnitPdfId,
                finishedUnitPdfOriginalFileName,
                deliveredByShipping
        ));
    }

    private Map<Long, List<BomPartInfo>> loadBomByProductId(List<Long> productIds) {
        if (productIds.isEmpty()) {
            return Map.of();
        }

        List<Object[]> rows = em.createQuery("""
                SELECT pp.product.id, pp.id, pp.part.id, pp.categorySnapshot, pp.partNameSnapshot, pp.requiredQty
                FROM ProductPart pp
                WHERE pp.product.id IN :ids
                ORDER BY pp.product.id, pp.categorySnapshot, pp.partNameSnapshot
                """)
                .setParameter("ids", productIds)
                .getResultList();

        Map<Long, List<BomPartInfo>> grouped = new LinkedHashMap<>();
        for (Object[] row : rows) {
            Long productId = ((Number) row[0]).longValue();
            grouped.computeIfAbsent(productId, key -> new ArrayList<>()).add(new BomPartInfo(
                    ((Number) row[1]).longValue(),
                    ((Number) row[2]).longValue(),
                    row[3] != null ? row[3].toString() : null,
                    (String) row[4],
                    row[5] != null ? ((Number) row[5]).intValue() : null));
        }
        return grouped;
    }

    private String buildBomSignature(List<BomPartInfo> bom) {
        return bom.stream()
                .sorted(Comparator
                        .comparing((BomPartInfo part) -> part.category() == null ? "" : part.category())
                        .thenComparing(part -> part.partName() == null ? "" : part.partName())
                        .thenComparing(part -> part.quantity() == null ? 0 : part.quantity()))
                .map(part -> String.join("|",
                        part.category() == null ? "" : part.category().toLowerCase(),
                        part.partName() == null ? "" : part.partName().trim().toLowerCase(),
                        String.valueOf(part.quantity() == null ? 0 : part.quantity())))
                .reduce((left, right) -> left + ";;" + right)
                .orElse("");
    }

    // ── 4. 시스템 상세 (3단계) ──────────────────────────────────────────────

    @Override
    @SuppressWarnings("unchecked")
    public Optional<SystemDetail> findSystemDetail(Long productId) {
        List<Object[]> productRows = em.createQuery("""
                SELECT p.id, p.productCode, p.systemSerialNo, p.status, p.collectedSpec, p.collectedSpecAt, p.collectedSpecRaw, p.sourceFileName
                FROM Product p WHERE p.id = :id
                """)
                .setParameter("id", productId)
                .getResultList();

        if (productRows.isEmpty()) return Optional.empty();

        Object[] p = productRows.get(0);

        List<Object[]> serialRows = em.createQuery("""
                SELECT pp.categorySnapshot, pps.slotPosition, pp.partNameSnapshot, pps.hardwareSerialNo
                FROM ProductPartSerial pps
                JOIN pps.productPart pp
                WHERE pp.product.id = :pid
                ORDER BY pp.categorySnapshot, pps.slotPosition
                """)
                .setParameter("pid", productId)
                .getResultList();

        List<PartSerialInfo> partSerials = serialRows.stream()
                .map(r -> new PartSerialInfo(
                        r[0] != null ? r[0].toString() : null,
                        (String) r[1],
                        (String) r[2],
                        (String) r[3]))
                .toList();

        return Optional.of(new SystemDetail(
                ((Number) p[0]).longValue(),
                (String) p[1],
                (String) p[2],
                (ProductStatus) p[3],
                (String) p[4],
                (LocalDateTime) p[5],
                (String) p[6],
                (String) p[7],
                partSerials
        ));
    }

    // ── 5. QC대기 묶음 (생산팀 대시보드) ────────────────────────────────────

    @Override
    @SuppressWarnings("unchecked")
    public List<QcPendingGroupDto> findQcPendingGroups(LocalDate weekStart, LocalDate weekEnd) {
        // status = PENDING(QC대기) 이고 shipDate 가 이번 주 [weekStart, weekEnd) 인 행을 묶음 단위로 집계.
        // 그룹 키: customer.id / shipDate / productName / site.id (+ 표시용 이름).
        // searchContent 의 GROUP BY 패턴을 그대로 따른다. 한 묶음(=같은 키)의 모든 product id 는
        // GROUP_CONCAT 대신 두 번째 평면 쿼리로 모아 Java 에서 그룹 키별로 묶는다(방언 의존 회피).
        List<Object[]> rows = em.createQuery("""
                SELECT MIN(p.id), p.productName, p.customer.id, c.customerName,
                       s.id, s.siteName, p.shipDate,
                       SUM(p.productQty), COUNT(p.id),
                       MIN(qc.id), MAX(qc.userName), MAX(asm.userName)
                FROM Product p
                LEFT JOIN p.customer c
                LEFT JOIN p.site s
                LEFT JOIN p.qcUser qc
                LEFT JOIN p.assembleUser asm
                WHERE p.status = :status
                  AND p.shipDate >= :weekStart
                  AND p.shipDate < :weekEnd
                GROUP BY p.productName, p.customer.id, c.customerName, s.id, s.siteName, p.shipDate
                ORDER BY p.shipDate ASC, c.customerName ASC, p.productName ASC, MIN(p.id) ASC
                """)
                .setParameter("status", ProductStatus.PENDING)
                .setParameter("weekStart", weekStart)
                .setParameter("weekEnd", weekEnd)
                .getResultList();

        if (rows.isEmpty()) {
            return List.of();
        }

        // 같은 주의 모든 PENDING product 를 한 번에 가져와 그룹 키별로 묶는다.
        // id 뿐 아니라 SN(productCode)·systemSerialNo 도 함께 가져와 라벨(체크박스 펼침용)을 만든다.
        List<Object[]> idRows = em.createQuery("""
                SELECT p.id, p.productName, p.customer.id, p.site.id, p.shipDate,
                       p.productCode, p.systemSerialNo
                FROM Product p
                WHERE p.status = :status
                  AND p.shipDate >= :weekStart
                  AND p.shipDate < :weekEnd
                ORDER BY p.id ASC
                """)
                .setParameter("status", ProductStatus.PENDING)
                .setParameter("weekStart", weekStart)
                .setParameter("weekEnd", weekEnd)
                .getResultList();

        Map<String, List<Long>> idsByGroupKey = new LinkedHashMap<>();
        Map<String, List<QcPendingLabelDto>> labelsByGroupKey = new LinkedHashMap<>();
        for (Object[] r : idRows) {
            String key = qcGroupKey((String) r[1], toLong(r[2]), toLong(r[3]),
                    r[4] instanceof LocalDate ld ? ld : null);
            idsByGroupKey.computeIfAbsent(key, k -> new ArrayList<>()).add(toLong(r[0]));
            labelsByGroupKey.computeIfAbsent(key, k -> new ArrayList<>())
                    .add(new QcPendingLabelDto(toLong(r[0]), (String) r[5], (String) r[6]));
        }
        // 라벨은 productCode 'YYYYMMDD-N' 의 시퀀스 숫자순으로 정렬 → 화면에 1,2,…,10 순서로 보이게.
        labelsByGroupKey.values().forEach(list ->
                list.sort(Comparator.comparing(QcPendingLabelDto::productCode,
                        Comparator.nullsLast(QC_LABEL_CODE_COMPARATOR))));

        return rows.stream().map(r -> {
            String productName = (String) r[1];
            Long customerId = toLong(r[2]);
            Long siteId = toLong(r[4]);
            LocalDate shipDate = r[6] instanceof LocalDate ld ? ld : null;
            String key = qcGroupKey(productName, customerId, siteId, shipDate);
            return new QcPendingGroupDto(
                    toLong(r[0]),
                    productName,
                    customerId,
                    displayCustomerName((String) r[3]),
                    siteId,
                    (String) r[5],
                    shipDate,
                    toLong(r[7]),
                    toLong(r[8]),
                    toLong(r[9]),
                    (String) r[10],
                    (String) r[11],
                    idsByGroupKey.getOrDefault(key, List.of()),
                    labelsByGroupKey.getOrDefault(key, List.of())
            );
        }).toList();
    }

    // ── 6. 조립대기 묶음 (생산팀 "내 업무" 조립자 셀프 클레임) ────────────────────
    // findQcPendingGroups 를 복제하되 필터만 status=PENDING → assembleUser IS NULL 로 교체.
    // 그룹 키/라벨 정렬/집계 컬럼/DTO 매핑은 전부 동일. assembleUser 가 null 이라 asm.userName 은 null.

    @Override
    @SuppressWarnings("unchecked")
    public List<QcPendingGroupDto> findAssemblePendingGroups(LocalDate weekStart, LocalDate weekEnd) {
        // 조립자(assembleUser) 미지정(IS NULL) 이고 shipDate 가 이번 주 [weekStart, weekEnd) 인 행을
        // 묶음 단위로 집계. 그룹 키/매핑은 QC대기와 동일. CANCELED 는 Product @SQLRestriction 으로 자동 제외.
        List<Object[]> rows = em.createQuery("""
                SELECT MIN(p.id), p.productName, p.customer.id, c.customerName,
                       s.id, s.siteName, p.shipDate,
                       SUM(p.productQty), COUNT(p.id),
                       MIN(qc.id), MAX(qc.userName), MAX(asm.userName)
                FROM Product p
                LEFT JOIN p.customer c
                LEFT JOIN p.site s
                LEFT JOIN p.qcUser qc
                LEFT JOIN p.assembleUser asm
                WHERE p.assembleUser IS NULL
                  AND p.shipDate >= :weekStart
                  AND p.shipDate < :weekEnd
                GROUP BY p.productName, p.customer.id, c.customerName, s.id, s.siteName, p.shipDate
                ORDER BY p.shipDate ASC, c.customerName ASC, p.productName ASC, MIN(p.id) ASC
                """)
                .setParameter("weekStart", weekStart)
                .setParameter("weekEnd", weekEnd)
                .getResultList();

        if (rows.isEmpty()) {
            return List.of();
        }

        // 같은 주의 모든 조립자 미지정 product 를 한 번에 가져와 그룹 키별로 묶는다.
        // id 뿐 아니라 SN(productCode)·systemSerialNo 도 함께 가져와 라벨(체크박스 펼침용)을 만든다.
        List<Object[]> idRows = em.createQuery("""
                SELECT p.id, p.productName, p.customer.id, p.site.id, p.shipDate,
                       p.productCode, p.systemSerialNo
                FROM Product p
                WHERE p.assembleUser IS NULL
                  AND p.shipDate >= :weekStart
                  AND p.shipDate < :weekEnd
                ORDER BY p.id ASC
                """)
                .setParameter("weekStart", weekStart)
                .setParameter("weekEnd", weekEnd)
                .getResultList();

        Map<String, List<Long>> idsByGroupKey = new LinkedHashMap<>();
        Map<String, List<QcPendingLabelDto>> labelsByGroupKey = new LinkedHashMap<>();
        for (Object[] r : idRows) {
            String key = qcGroupKey((String) r[1], toLong(r[2]), toLong(r[3]),
                    r[4] instanceof LocalDate ld ? ld : null);
            idsByGroupKey.computeIfAbsent(key, k -> new ArrayList<>()).add(toLong(r[0]));
            labelsByGroupKey.computeIfAbsent(key, k -> new ArrayList<>())
                    .add(new QcPendingLabelDto(toLong(r[0]), (String) r[5], (String) r[6]));
        }
        // 라벨은 productCode 'YYYYMMDD-N' 의 시퀀스 숫자순으로 정렬 → 화면에 1,2,…,10 순서로 보이게.
        labelsByGroupKey.values().forEach(list ->
                list.sort(Comparator.comparing(QcPendingLabelDto::productCode,
                        Comparator.nullsLast(QC_LABEL_CODE_COMPARATOR))));

        return rows.stream().map(r -> {
            String productName = (String) r[1];
            Long customerId = toLong(r[2]);
            Long siteId = toLong(r[4]);
            LocalDate shipDate = r[6] instanceof LocalDate ld ? ld : null;
            String key = qcGroupKey(productName, customerId, siteId, shipDate);
            return new QcPendingGroupDto(
                    toLong(r[0]),
                    productName,
                    customerId,
                    displayCustomerName((String) r[3]),
                    siteId,
                    (String) r[5],
                    shipDate,
                    toLong(r[7]),
                    toLong(r[8]),
                    toLong(r[9]),
                    (String) r[10],
                    (String) r[11],
                    idsByGroupKey.getOrDefault(key, List.of()),
                    labelsByGroupKey.getOrDefault(key, List.of())
            );
        }).toList();
    }

    // ── 7. 주간 작업 보드 (생산팀 이번 주 시스템 + SN별 조립/QC 마일스톤) ────────────
    // findQcPendingGroups 구조를 그대로 미러하되 status 필터를 제거하고(이번 주 전체),
    // 라벨 평면 쿼리에서 조립자/조립시점/QC담당자/QC시점을 함께 가져와 SN별 마일스톤 상태를 만든다.

    @Override
    @SuppressWarnings("unchecked")
    public List<WeeklyBoardGroupDto> findWeeklyBoardGroups(LocalDate weekStart, LocalDate weekEnd) {
        // 그룹 집계 — status 조건 없음. shipDate 가 이번 주 [weekStart, weekEnd) 인 행만(CANCELED 자동 제외).
        // 그룹 키/totalQty(SUM)/productCount(COUNT)/groupId(MIN id) 만. 담당자 대표값은 라벨에서 처리하므로 불필요.
        List<Object[]> rows = em.createQuery("""
                SELECT MIN(p.id), p.productName, p.customer.id, c.customerName,
                       s.id, s.siteName, p.shipDate,
                       SUM(p.productQty), COUNT(p.id)
                FROM Product p
                LEFT JOIN p.customer c
                LEFT JOIN p.site s
                WHERE p.shipDate >= :weekStart
                  AND p.shipDate < :weekEnd
                GROUP BY p.productName, p.customer.id, c.customerName, s.id, s.siteName, p.shipDate
                ORDER BY p.shipDate ASC, c.customerName ASC, p.productName ASC, MIN(p.id) ASC
                """)
                .setParameter("weekStart", weekStart)
                .setParameter("weekEnd", weekEnd)
                .getResultList();

        if (rows.isEmpty()) {
            return List.of();
        }

        // 라벨 평면 쿼리 — 이번 주의 모든 행을 한 번에 가져와 그룹 키별로 묶는다.
        // 조립자(asm)/조립시점(assembledAt)/QC담당자(qc)/QC시점(qcConfirmedAt) 을 함께 가져와 SN별 마일스톤을 만든다.
        List<Object[]> labelRows = em.createQuery("""
                SELECT p.id, p.productName, p.customer.id, p.site.id, p.shipDate,
                       p.productCode, p.systemSerialNo,
                       asm.userName, p.assembledAt, qc.userName, p.qcConfirmedAt
                FROM Product p
                LEFT JOIN p.assembleUser asm
                LEFT JOIN p.qcUser qc
                WHERE p.shipDate >= :weekStart
                  AND p.shipDate < :weekEnd
                ORDER BY p.id ASC
                """)
                .setParameter("weekStart", weekStart)
                .setParameter("weekEnd", weekEnd)
                .getResultList();

        Map<String, List<WeeklyBoardLabelDto>> labelsByGroupKey = new LinkedHashMap<>();
        for (Object[] r : labelRows) {
            String key = qcGroupKey((String) r[1], toLong(r[2]), toLong(r[3]),
                    r[4] instanceof LocalDate ld ? ld : null);
            String assembleUserName = (String) r[7];
            java.time.LocalDateTime assembledAt = r[8] instanceof java.time.LocalDateTime adt ? adt : null;
            String qcUserName = (String) r[9];
            java.time.LocalDateTime qcConfirmedAt = r[10] instanceof java.time.LocalDateTime qdt ? qdt : null;
            labelsByGroupKey.computeIfAbsent(key, k -> new ArrayList<>())
                    .add(new WeeklyBoardLabelDto(
                            toLong(r[0]),
                            (String) r[5],
                            (String) r[6],
                            assembleUserName != null,       // assembled = 조립자 존재
                            assembleUserName,
                            assembledAt,
                            qcConfirmedAt != null,           // qcDone = QC 시점 존재
                            qcUserName,
                            qcConfirmedAt));
        }
        // 라벨은 productCode 'YYYYMMDD-N' 의 시퀀스 숫자순으로 정렬 → 화면에 1,2,…,10 순서로 보이게.
        labelsByGroupKey.values().forEach(list ->
                list.sort(Comparator.comparing(WeeklyBoardLabelDto::productCode,
                        Comparator.nullsLast(QC_LABEL_CODE_COMPARATOR))));

        return rows.stream().map(r -> {
            String productName = (String) r[1];
            Long customerId = toLong(r[2]);
            Long siteId = toLong(r[4]);
            LocalDate shipDate = r[6] instanceof LocalDate ld ? ld : null;
            String key = qcGroupKey(productName, customerId, siteId, shipDate);
            return new WeeklyBoardGroupDto(
                    toLong(r[0]),
                    productName,
                    customerId,
                    displayCustomerName((String) r[3]),
                    siteId,
                    (String) r[5],
                    shipDate,
                    toLong(r[7]),
                    toLong(r[8]),
                    labelsByGroupKey.getOrDefault(key, List.of())
            );
        }).toList();
    }

    // productCode 'YYYYMMDD-N' 를 (날짜문자열, 시퀀스 숫자) 로 분해해 비교한다. 시퀀스는 숫자 정렬
    // (10 이 2 뒤로 가도록) — '-' 가 없거나 숫자가 아니면 문자열 비교로 안전 폴백.
    private static final Comparator<String> QC_LABEL_CODE_COMPARATOR = (a, b) -> {
        int dashA = a.lastIndexOf('-');
        int dashB = b.lastIndexOf('-');
        if (dashA < 0 || dashB < 0) {
            return a.compareTo(b);
        }
        String prefixA = a.substring(0, dashA);
        String prefixB = b.substring(0, dashB);
        int byPrefix = prefixA.compareTo(prefixB);
        if (byPrefix != 0) {
            return byPrefix;
        }
        try {
            return Integer.compare(
                    Integer.parseInt(a.substring(dashA + 1).trim()),
                    Integer.parseInt(b.substring(dashB + 1).trim()));
        } catch (NumberFormatException ignored) {
            return a.compareTo(b);
        }
    };

    // 그룹 키 — null 안전한 문자열 합성. 집계 쿼리와 id 평면 쿼리에서 동일하게 사용해 묶음을 일치시킨다.
    private static String qcGroupKey(String productName, Long customerId, Long siteId, LocalDate shipDate) {
        return (productName == null ? "" : productName) + "|"
                + (customerId == null ? "" : customerId) + "|"
                + (siteId == null ? "" : siteId) + "|"
                + (shipDate == null ? "" : shipDate);
    }

    // ── private helpers ──────────────────────────────────────────────────────

    private String buildWhere(ProductSearchRequest request) {
        StringBuilder sb = new StringBuilder();
        if (request.productId() != null) {
            sb.append(" AND p.id = :productId");
            return sb.toString();
        }
        if (request.customerId() != null) sb.append(" AND (p.customer.id = :customerId OR p.endUser.id = :customerId)");
        if (request.siteId() != null) sb.append(" AND p.site.id = :siteId");
        if (request.q() != null && !request.q().isBlank()) {
            sb.append(" AND (p.productName LIKE :q OR p.productCode LIKE :q")
              .append(" OR p.systemSerialNo LIKE :q OR c.customerName LIKE :q")
              .append(" OR eu.customerName LIKE :q")
              .append(" OR s.siteName LIKE :q OR s.region LIKE :q)");
        }
        // 납품 담당자 필터 — "내 납품": 주 담당자(deliveredByUser)이거나, 추가 담당자(additionalDeliveryAssignees)에
        // 포함된 product 를 모두 포함한다. db 별칭은 searchContent/countGroups/sumSystemQty 가 동일하게 조인하고,
        // 추가 담당자 매칭은 컬렉션 요소(AppUser)의 id 를 보는 EXISTS 서브쿼리로 평가하므로(:id MEMBER OF 는
        // 요소 타입이 AppUser 라 Long 비교가 불가) 세 패스의 총건수·목록이 어긋나지 않는다.
        if (request.deliveredById() != null) {
            sb.append(" AND (db.id = :deliveredById"
                    + " OR EXISTS (SELECT 1 FROM Product p2 JOIN p2.additionalDeliveryAssignees ada"
                    + " WHERE p2 = p AND ada.id = :deliveredById))");
        }
        // 다중 상태(IN)가 있으면 우선, 없으면 단일 status(=)로 하위호환.
        if (request.statuses() != null && !request.statuses().isEmpty()) sb.append(" AND p.status IN :statuses");
        else if (request.status() != null) sb.append(" AND p.status = :status");
        if (request.deliveryType() != null) sb.append(" AND p.deliveryType = :deliveryType");
        if (request.bmtStatus() != null) sb.append(" AND p.bmtStatus = :bmtStatus");
        if (request.startDate() != null) sb.append(" AND p.shipDate >= :startDate");
        if (request.endDate() != null) sb.append(" AND p.shipDate <= :endDate");
        // 납품일(deliveryScheduledDate) 범위 — 생산일(shipDate) 필터와 독립. endDate inclusive.
        if (request.deliveryStartDate() != null) sb.append(" AND p.deliveryScheduledDate >= :deliveryStartDate");
        if (request.deliveryEndDate() != null) sb.append(" AND p.deliveryScheduledDate <= :deliveryEndDate");
        // 등록일(createdAt, LocalDateTime) 범위 — 생산일/납품일과 독립. createdAt 은 시각이므로 endDate 는
        // +1일 00:00 미만(exclusive)으로 처리해 해당 날짜 하루 전체를 포함(inclusive 동작).
        if (request.registeredStartDate() != null) sb.append(" AND p.createdAt >= :registeredStartDate");
        if (request.registeredEndDate() != null) sb.append(" AND p.createdAt < :registeredEndExclusive");
        return sb.toString();
    }

    private String buildOrderBy(String sort) {
        String[] parts = (sort != null ? sort : "shipDate,desc").split(",");
        String field = parts[0].trim();
        boolean desc = parts.length < 2 || "desc".equalsIgnoreCase(parts[1].trim());
        String col = switch (field) {
            case "customerName" -> "c.customerName";
            case "productQty"   -> "SUM(p.productQty)";
            // 라벨 정렬은 LPAD 로 패딩해서 '20260430-2' < '20260430-10' 처럼 숫자 순서 유지.
            case "productCode"  -> "MIN(FUNCTION('LPAD', p.productCode, 30, '0'))";
            default             -> "p.shipDate";
        };
        return "ORDER BY " + col + (desc ? " DESC" : " ASC") + ", MIN(p.id) DESC";
    }

    private static String stripLeadingZeros(String padded) {
        if (padded == null) return null;
        int i = 0;
        while (i < padded.length() - 1 && padded.charAt(i) == '0') {
            i++;
        }
        return padded.substring(i);
    }

    private static Long toLong(Object value) {
        return value instanceof Number number ? number.longValue() : null;
    }

    private static String displayCustomerName(String customerName) {
        return customerName == null || customerName.isBlank() ? "고객사 미지정" : customerName;
    }

    private void bindParams(jakarta.persistence.Query query, ProductSearchRequest request) {
        if (request.productId() != null) { query.setParameter("productId", request.productId()); return; }
        if (request.customerId() != null) query.setParameter("customerId", request.customerId());
        if (request.siteId() != null) query.setParameter("siteId", request.siteId());
        if (request.q() != null && !request.q().isBlank()) query.setParameter("q", "%" + request.q() + "%");
        if (request.deliveredById() != null) query.setParameter("deliveredById", request.deliveredById());
        if (request.statuses() != null && !request.statuses().isEmpty()) query.setParameter("statuses", request.statuses());
        else if (request.status() != null) query.setParameter("status", request.status());
        if (request.deliveryType() != null) query.setParameter("deliveryType", request.deliveryType());
        if (request.bmtStatus() != null) query.setParameter("bmtStatus", request.bmtStatus());
        if (request.startDate() != null) query.setParameter("startDate", request.startDate());
        if (request.endDate() != null) query.setParameter("endDate", request.endDate());
        if (request.deliveryStartDate() != null) query.setParameter("deliveryStartDate", request.deliveryStartDate());
        if (request.deliveryEndDate() != null) query.setParameter("deliveryEndDate", request.deliveryEndDate());
        // 등록일(createdAt) 범위 — start 는 그날 00:00, end 는 +1일 00:00(exclusive) 으로 바인딩(endDate inclusive 동작).
        if (request.registeredStartDate() != null)
            query.setParameter("registeredStartDate", request.registeredStartDate().atStartOfDay());
        if (request.registeredEndDate() != null)
            query.setParameter("registeredEndExclusive", request.registeredEndDate().plusDays(1).atStartOfDay());
    }

    @SuppressWarnings("unchecked")
    private List<ProductSuggestionDto> suggestCustomers(String frontLike, String anyLike, int limit) {
        List<Object[]> front = em.createQuery(
                "SELECT c.id, c.customerName FROM Customer c WHERE c.customerName LIKE :p")
                .setParameter("p", frontLike).setMaxResults(limit).getResultList();
        List<ProductSuggestionDto> result = toCustomerDto(front);
        if (result.size() >= limit) return result;
        List<Long> foundIds = result.stream().map(ProductSuggestionDto::id).toList();
        String extra = foundIds.isEmpty()
                ? "SELECT c.id, c.customerName FROM Customer c WHERE c.customerName LIKE :p"
                : "SELECT c.id, c.customerName FROM Customer c WHERE c.customerName LIKE :p AND c.id NOT IN :ids";
        var q = em.createQuery(extra).setParameter("p", anyLike).setMaxResults(limit - result.size());
        if (!foundIds.isEmpty()) q.setParameter("ids", foundIds);
        List<ProductSuggestionDto> combined = new ArrayList<>(result);
        combined.addAll(toCustomerDto(q.getResultList()));
        return combined;
    }

    @SuppressWarnings("unchecked")
    private List<ProductSuggestionDto> suggestProducts(String frontLike, String anyLike, int limit) {
        // 서버명 앞글자 일치
        List<Object[]> front = em.createQuery(
                "SELECT p.id, p.productName, c.customerName, eu.customerName, p.productCode, p.systemSerialNo FROM Product p LEFT JOIN p.customer c LEFT JOIN p.endUser eu WHERE p.productName LIKE :p")
                .setParameter("p", frontLike).setMaxResults(limit).getResultList();
        List<ProductSuggestionDto> result = new ArrayList<>(toProductDto(front));
        if (result.size() >= limit) return result;

        // 서버명 부분 일치
        List<Long> foundIds = result.stream().map(ProductSuggestionDto::id).toList();
        String extra = foundIds.isEmpty()
                ? "SELECT p.id, p.productName, c.customerName, eu.customerName, p.productCode, p.systemSerialNo FROM Product p LEFT JOIN p.customer c LEFT JOIN p.endUser eu WHERE p.productName LIKE :p"
                : "SELECT p.id, p.productName, c.customerName, eu.customerName, p.productCode, p.systemSerialNo FROM Product p LEFT JOIN p.customer c LEFT JOIN p.endUser eu WHERE p.productName LIKE :p AND p.id NOT IN :ids";
        var q = em.createQuery(extra).setParameter("p", anyLike).setMaxResults(limit - result.size());
        if (!foundIds.isEmpty()) q.setParameter("ids", foundIds);
        result.addAll(toProductDto(q.getResultList()));
        if (result.size() >= limit) return result;

        // 사내 시리얼번호 부분 일치
        List<Long> allFoundIds = result.stream().map(ProductSuggestionDto::id).toList();
        String serialQuery = allFoundIds.isEmpty()
                ? "SELECT p.id, p.productName, c.customerName, eu.customerName, p.productCode, p.systemSerialNo FROM Product p LEFT JOIN p.customer c LEFT JOIN p.endUser eu WHERE p.systemSerialNo IS NOT NULL AND p.systemSerialNo LIKE :p"
                : "SELECT p.id, p.productName, c.customerName, eu.customerName, p.productCode, p.systemSerialNo FROM Product p LEFT JOIN p.customer c LEFT JOIN p.endUser eu WHERE p.systemSerialNo IS NOT NULL AND p.systemSerialNo LIKE :p AND p.id NOT IN :ids";
        var sq = em.createQuery(serialQuery).setParameter("p", anyLike).setMaxResults(limit - result.size());
        if (!allFoundIds.isEmpty()) sq.setParameter("ids", allFoundIds);
        result.addAll(toProductDto((List<Object[]>) sq.getResultList()));
        if (result.size() >= limit) return result;

        // 매출처/최종고객명 부분 일치로 제품 검색
        List<Long> afterSerial = result.stream().map(ProductSuggestionDto::id).toList();
        String customerQuery = afterSerial.isEmpty()
                ? "SELECT p.id, p.productName, c.customerName, eu.customerName, p.productCode, p.systemSerialNo FROM Product p LEFT JOIN p.customer c LEFT JOIN p.endUser eu WHERE c.customerName LIKE :p OR eu.customerName LIKE :p"
                : "SELECT p.id, p.productName, c.customerName, eu.customerName, p.productCode, p.systemSerialNo FROM Product p LEFT JOIN p.customer c LEFT JOIN p.endUser eu WHERE (c.customerName LIKE :p OR eu.customerName LIKE :p) AND p.id NOT IN :ids";
        var cq = em.createQuery(customerQuery).setParameter("p", anyLike).setMaxResults(limit - result.size());
        if (!afterSerial.isEmpty()) cq.setParameter("ids", afterSerial);
        result.addAll(toProductDto((List<Object[]>) cq.getResultList()));
        return result;
    }

    @SuppressWarnings("unchecked")
    private List<ProductSuggestionDto> suggestLabels(String frontLike, int limit) {
        List<Object[]> rows = em.createQuery("""
                SELECT p.id, p.productCode, p.productName, c.customerName, p.systemSerialNo
                FROM Product p LEFT JOIN p.customer c
                WHERE p.productCode IS NOT NULL AND p.productCode LIKE :p
                ORDER BY p.productCode
                """)
                .setParameter("p", frontLike)
                .setMaxResults(limit)
                .getResultList();
        return rows.stream()
                .map(r -> new ProductSuggestionDto(
                        SuggestionType.LABEL,
                        ((Number) r[0]).longValue(),
                        (String) r[1],
                        r[2] + " · " + r[3],
                        (String) r[1],
                        (String) r[4]))
                .toList();
    }

    private List<ProductSuggestionDto> toCustomerDto(List<Object[]> rows) {
        return rows.stream()
                .map(r -> new ProductSuggestionDto(SuggestionType.CUSTOMER, ((Number) r[0]).longValue(), (String) r[1], null, null, null))
                .toList();
    }

    private List<ProductSuggestionDto> toProductDto(List<Object[]> rows) {
        return rows.stream()
                .map(r -> new ProductSuggestionDto(
                        SuggestionType.PRODUCT,
                        ((Number) r[0]).longValue(),
                        (String) r[1],
                        productSuggestionSubLabel((String) r[2], r.length > 3 ? (String) r[3] : null),
                        r.length > 4 ? (String) r[4] : null,
                        r.length > 5 ? (String) r[5] : null))
                .toList();
    }

    private String productSuggestionSubLabel(String customerName, String endUserName) {
        if (endUserName == null || endUserName.isBlank() || endUserName.equals(customerName)) {
            return customerName;
        }
        if (customerName == null || customerName.isBlank()) {
            return "최종고객: " + endUserName;
        }
        return customerName + " → " + endUserName;
    }
}
