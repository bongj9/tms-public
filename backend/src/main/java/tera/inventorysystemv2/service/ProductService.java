package tera.inventorysystemv2.service;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tera.inventorysystemv2.domain.AppUser;
import tera.inventorysystemv2.domain.BmtStatus;
import tera.inventorysystemv2.domain.Customer;
import tera.inventorysystemv2.domain.DeliveryType;
import tera.inventorysystemv2.domain.Part;
import tera.inventorysystemv2.domain.Product;
import tera.inventorysystemv2.domain.ProductPart;
import tera.inventorysystemv2.domain.ProductPartSerial;
import tera.inventorysystemv2.domain.ActivityAction;
import tera.inventorysystemv2.domain.ProductStatus;
import tera.inventorysystemv2.domain.Site;
import tera.inventorysystemv2.domain.UserRole;
import tera.inventorysystemv2.dto.BmtRecoverRequest;
import tera.inventorysystemv2.dto.PartCategoryPatch;
import tera.inventorysystemv2.dto.ProductDeliveredByPatch;
import tera.inventorysystemv2.dto.ProductDto;
import tera.inventorysystemv2.dto.ProductGroupAdditionalAssigneesRequest;
import tera.inventorysystemv2.dto.ProductGroupAssembleUserRequest;
import tera.inventorysystemv2.dto.ProductGroupDeliveredByRequest;
import tera.inventorysystemv2.dto.ProductGroupUpdateRequest;
import tera.inventorysystemv2.dto.ProductMetaPatch;
import tera.inventorysystemv2.dto.ProductPartDto;
import tera.inventorysystemv2.dto.ProductDeliveryScheduledDateBulkUpdateRequest;
import tera.inventorysystemv2.dto.ProductDeliveryScheduledDateBulkUpdateResult;
import tera.inventorysystemv2.dto.ProductPartSerialDto;
import tera.inventorysystemv2.dto.QcSerialsRequest;
import tera.inventorysystemv2.exception.ProductCodeConflictException;
import tera.inventorysystemv2.exception.ResourceNotFoundException;
import tera.inventorysystemv2.repository.AppUserRepository;
import tera.inventorysystemv2.repository.CustomerRepository;
import tera.inventorysystemv2.repository.PartRepository;
import tera.inventorysystemv2.repository.ProductPartRepository;
import tera.inventorysystemv2.repository.ProductRepository;
import tera.inventorysystemv2.repository.SiteRepository;
import tera.inventorysystemv2.security.UserPermissionPolicy;

@Service
@Transactional(readOnly = true)
public class ProductService implements CrudFacade<ProductDto> {

    private static final Logger log = LoggerFactory.getLogger(ProductService.class);

    private final ProductRepository productRepository;
    private final PartRepository partRepository;
    private final CustomerRepository customerRepository;
    private final AppUserRepository appUserRepository;
    private final ProductPartRepository productPartRepository;
    private final SiteRepository siteRepository;
    private final LabelService labelService;
    private final NotificationService notificationService;
    private final ActivityLogService activityLogService;

    public ProductService(
            ProductRepository productRepository,
            PartRepository partRepository,
            CustomerRepository customerRepository,
            AppUserRepository appUserRepository,
            ProductPartRepository productPartRepository,
            SiteRepository siteRepository,
            LabelService labelService,
            NotificationService notificationService,
            ActivityLogService activityLogService
    ) {
        this.productRepository = productRepository;
        this.partRepository = partRepository;
        this.customerRepository = customerRepository;
        this.appUserRepository = appUserRepository;
        this.productPartRepository = productPartRepository;
        this.siteRepository = siteRepository;
        this.labelService = labelService;
        this.notificationService = notificationService;
        this.activityLogService = activityLogService;
    }

    @Override
    public List<ProductDto> findAll() {
        return productRepository.findAll().stream()
                .map(this::toDto)
                .toList();
    }

    @Override
    public ProductDto findById(Long id) {
        return toDto(getProduct(id));
    }

    /**
     * documentNo 기준 전체 개정 이력을 오래된 순서대로 반환 (UI 이력 타임라인용).
     * @SQLRestriction 에 의해 CANCELED 상태는 자동 제외됨.
     */
    public List<ProductDto> findRevisionsByDocumentNo(String documentNo) {
        return productRepository.findAllRevisionsByDocumentNo(documentNo).stream()
                .map(this::toDto)
                .toList();
    }

    @Override
    @Transactional
    public ProductDto create(ProductDto dto) {
        Product product = new Product();
        apply(product, dto);
        fillFixedStaff(product);
        // 생산일/납품일 분리: 등록 시 납품일(deliveryScheduledDate)을 사용자가 비워두면
        // 생산일(shipDate)을 납품일 기본값으로 채운다. 단건/그룹/일괄(TXT import 등) 모든 생성
        // 경로가 이 create() 를 거치므로 fallback 을 여기 한 곳에서 일괄 적용한다.
        if (dto.deliveryScheduledDate() != null) {
            product.setDeliveryScheduledDate(dto.deliveryScheduledDate());
        } else if (product.getDeliveryScheduledDate() == null) {
            product.setDeliveryScheduledDate(product.getShipDate());
        }
        // 라벨 시퀀스(productCode)는 클라이언트가 LabelService.preview 결과를 그대로 보내므로
        // 두 사용자가 동시에 같은 출고일을 등록하면 productCode UNIQUE 충돌 가능.
        // 충돌 시 명확한 에러 메시지로 변환해 사용자가 라벨을 재발급(재미리보기) 받게 유도.
        try {
            Product saved = productRepository.saveAndFlush(product);
            activityLogService.record(currentActorUserId(), ActivityAction.PRODUCT_CREATED,
                    "제품 등록 — " + productLabel(saved), LINK_MY_TASKS,
                    saved.getId() != null ? String.valueOf(saved.getId()) : null);
            return toDto(saved);
        } catch (DataIntegrityViolationException race) {
            throw new IllegalStateException(
                    "라벨 번호 '" + dto.productCode() + "' 가 이미 사용 중입니다. " +
                    "출고일 라벨 미리보기를 다시 받아 등록해 주세요.",
                    race);
        }
    }

    @Override
    @Transactional
    public ProductDto update(Long id, ProductDto dto) {
        Product product = getProduct(id);
        apply(product, dto);
        return toDto(productRepository.save(product));
    }

    /**
     * 같은 라벨 그룹의 N개 시스템을 단일 트랜잭션으로 일괄 갱신한다.
     * 중간 한 건이 실패하면 모두 롤백 → "절반만 적용" 상태가 생기지 않는다.
     *
     * <p>호출 측이 BOM(parts) 까지 일괄 적용하려는 경우 {@code replaceParts=true} 로 보내고,
     * 그룹 내 사양이 섞여있어 BOM 은 건드리지 말아야 할 땐 false 로 보낸다.
     */
    @Transactional
    public List<ProductDto> updateGroup(ProductGroupUpdateRequest request) {
        if (request.productIds() == null || request.productIds().isEmpty()) {
            throw new IllegalArgumentException("그룹 업데이트 대상 productIds 가 비어있습니다.");
        }
        List<Product> products = productRepository.findAllById(request.productIds());
        if (products.size() != request.productIds().size()) {
            throw new ResourceNotFoundException(
                    "Product (group) — 일부 product 를 찾지 못했습니다. 요청 " +
                            request.productIds().size() + "건, 조회 " + products.size() + "건",
                    -1L);
        }

        // 그룹 수정 경로에서 납품 담당자(deliveredByUser) 를 실제로 지정/변경하는 경우에만 직급 가드를 적용한다.
        // 프론트(그룹 상세 수정)는 담당자를 안 바꿔도 현재 값을 그대로 실어 보내므로, 값 존재만으로 가드를
        // 걸면 일반 편집(이름/수량/직접납품 등)까지 ENGINEER 가 403 을 맞는다. 요청 값이 기존 담당자와
        // 다를 때(=진짜 지정/변경)만 권한을 요구한다 — 무변경이면 일반 편집으로 통과.
        if (request.deliveredByUserId() != null) {
            boolean changingDeliverer = products.stream().anyMatch(p -> {
                AppUser current = p.getDeliveredByUser();
                return current == null || !request.deliveredByUserId().equals(current.getId());
            });
            if (changingDeliverer) {
                UserPermissionPolicy.requireCanAssignDeliveryTeam();
            }
        }

        Customer customer = request.customerId() != null ? findCustomer(request.customerId()) : null;
        Site site = resolveSite(request.siteId(), request.customerId());
        AppUser salesOwner = findUser(request.salesOwnerUserId());
        AppUser qcUser = findUser(request.qcUserId());

        for (Product product : products) {
            if (hasText(request.productName())) {
                product.setProductName(request.productName().trim());
            }
            if (request.manufacturerName() != null) {
                product.setManufacturerName(normalizeText(request.manufacturerName()));
            }
            if (customer != null) {
                product.setCustomer(customer);
                // 직거래 그룹은 endUser 도 동일하게 동기화
                if (product.getEndUser() == null
                        || product.getEndUser().getId().equals(product.getCustomer().getId())) {
                    product.setEndUser(customer);
                }
            }
            if (request.siteId() != null || site == null) {
                product.setSite(site);
            }
            if (request.shipDate() != null) {
                product.setShipDate(request.shipDate());
                product.setMaintenanceEndDate(resolveMaintenanceEndDate(
                        request.shipDate(),
                        product.getMaintenancePeriodMonths(),
                        product.getMaintenanceEndDate()));
            }
            // 납품일은 명시적으로 변경 요청(updateDeliveryScheduledDate)했을 때만 갱신한다.
            // 캘린더 분할 이동 후 모달의 스테일 대표값이 그룹 전체를 덮어써 분할이 원복되던 버그 방지.
            if (request.updateDeliveryScheduledDate()) {
                product.setDeliveryScheduledDate(request.deliveryScheduledDate());
            }
            // productQty 는 더 이상 행 단위 필드로 덮어쓰지 않는다. 그룹 단위 "총 수량" 으로 다루며
            // 아래의 추가 행 생성 블록에서 차분만큼 새 행을 만든다 (legacy productQty 값은 보존).
            // notes 도 SN마다 다를 수 있어(분할 이력) 명시 요청(updateNotes) 때만 그룹 일괄 적용.
            if (request.updateNotes()) {
                product.setNotes(request.notes());
            }
            if (request.status() != null) {
                product.setStatus(request.status());
            }
            if (request.salesOwnerUserId() != null) {
                product.setSalesOwner(salesOwner);
            }
            if (request.qcUserId() != null) {
                product.setQcUser(qcUser);
            }
            // QC담당자가 새로 지정되며 조립자까지 채워졌고 현재 단계가 배정 대기 이전이면 자동으로 배정 대기로 전진.
            // 아래 deliveredBy 전이 블록보다 먼저 호출 — 방금 배정 대기로 올라온 건에 담당자가 함께 지정되면
            // 이어서 '납품중'까지 자연스럽게 전이된다. 이후 단계/종결 상태면 무해 no-op(되돌림 없음).
            autoAdvanceToDeliveryPendingIfReady(product);
            // 납품자(기술지원팀) 지정 — patchDeliveredBy 와 동일하게 단계도 함께 전이한다.
            // 배정 대기에서 담당자를 지정하면 '납품중'으로 넘어가야 하므로(상세/그룹 수정 경로에서도
            // 동일하게 반영). null 이면 키 미전송으로 보고 건드리지 않는다(그룹 일괄수정의 null=유지 규약).
            if (request.deliveredByUserId() != null) {
                product.setDeliveredByUser(findUser(request.deliveredByUserId()));
                if (product.getStatus() == ProductStatus.DELIVERY_PENDING) {
                    // 배정 대기 → 납품중: 달력 '담당' 표시(deliveryAssignee)·지정시각도 동기화.
                    product.setDeliveryAssignee(product.getDeliveredByUser());
                    product.setDeliveryAssignedAt(LocalDateTime.now());
                    product.setStatus(ProductStatus.IN_DELIVERY);
                    // 배정 대기→납품중 전이로 담당자가 새로 정해진 순간 알림(본인 배정 시 서비스에서 생략).
                    notificationService.notifyDeliveryAssigned(
                            product.getDeliveredByUser().getId(), currentActorUserId(), product);
                } else if (product.getStatus() == ProductStatus.IN_DELIVERY) {
                    // 이미 납품중에서 담당자만 변경 — 표시 동기화.
                    product.setDeliveryAssignee(product.getDeliveredByUser());
                }
            }
            if (request.deliveryType() != null) {
                // 기존 BMT 상태/회수일은 보존하면서 유형만 전환 (BMT→SALE 이면 내부에서 초기화).
                applyDeliveryType(product, request.deliveryType(),
                        product.getBmtStatus(), product.getBmtRecoveredDate());
            }
            // 직접납품 플래그: null 이면 미전송으로 보고 건드리지 않는다(그룹 null=유지 규약).
            // 코드/시리얼 nulling 은 수량 확장(createAdditionalRows) 이후에 그룹 전체를 순회하며 한 번에 처리한다.
            if (request.isDirectDelivery() != null) {
                product.setDirectDelivery(request.isDirectDelivery());
            }
            if (request.isFinishedUnit() != null) {
                product.setFinishedUnit(request.isFinishedUnit());
            }
            if (request.replaceParts()) {
                replaceParts(product, request.parts());
            }
            // 데이터 정합성: "1 row = 1 unit" 모델로 통일. 과거 버그로 productQty 가 N(>1)
            // 로 부풀려진 행이 있어도 매 저장 시점에 1 로 정규화 → "제품 N건 · 납품 N대" 가 일치한다.
            product.setProductQty(1);
        }

        // 수량 증가 시 신규 SN(Product 행) 자동 생성.
        //   * 비교 기준: request.productQty 와 현재 "행 수"(products.size). productQty SUM 이 아닌
        //     실제 행 수와 비교 → "제품 N건" 표기와 정확히 일치.
        //   * 신규 행: productQty=1, is_additional=true, 같은 그룹 속성 + 첫 번째 행의 BOM 딥카피.
        //   * SN(productCode): "수정 시점(오늘)" 의 마지막 시퀀스 다음 번호부터 발급
        //     — 그날의 추가 납품으로 처리하기 위함. shipDate 자체는 그룹 유지를 위해 원본 사용.
        //   * 수량 감소는 자동 처리하지 않는다 (어떤 행을 지울지 모호 + 데이터 손실 위험).
        if (request.productQty() != null && !products.isEmpty()) {
            int desired = sanitizeQuantity(request.productQty());
            int diff = desired - products.size();
            if (diff > 0) {
                createAdditionalRows(products, diff, request);
            }
        }

        // 직접납품이면 라벨/시리얼 원천 제거 — apply() 와 동일 시맨틱을 그룹 경로에서 재현.
        // 수량 확장(createAdditionalRows)이 새로 채번한 productCode 까지 확실히 비우도록 확장 이후에 순회한다.
        // product_code UNIQUE 는 MariaDB 다중 NULL 허용이라 여러 행이 null 이어도 충돌하지 않는다.
        for (Product product : products) {
            if (product.isDirectDelivery()) {
                product.setProductCode(null);
                product.setSystemSerialNo(null);
            }
        }

        return productRepository.saveAll(products).stream()
                .map(this::toDto)
                .toList();
    }

    /**
     * BMT 납품 그룹을 일괄 회수 처리한다. 대상 product 들의 bmtStatus 를 RECOVERED 로,
     * bmtRecoveredDate 를 지정 회수일로 설정한다. 단일 트랜잭션 — 중간 실패 시 전체 롤백.
     * 판매(SALE) 제품이 섞여 있으면 잘못된 호출이므로 예외.
     */
    @Transactional
    public List<ProductDto> recoverBmtGroup(BmtRecoverRequest request) {
        if (request.productIds() == null || request.productIds().isEmpty()) {
            throw new IllegalArgumentException("회수 대상 productIds 가 비어있습니다.");
        }
        if (request.recoveredDate() == null) {
            throw new IllegalArgumentException("회수일(recoveredDate)은 필수입니다.");
        }
        List<Product> products = productRepository.findAllById(request.productIds());
        if (products.size() != request.productIds().size()) {
            throw new ResourceNotFoundException(
                    "Product (BMT 회수) — 일부 product 를 찾지 못했습니다. 요청 " +
                            request.productIds().size() + "건, 조회 " + products.size() + "건",
                    -1L);
        }
        for (Product product : products) {
            if (product.getDeliveryType() != DeliveryType.BMT) {
                throw new IllegalArgumentException(
                        "BMT 가 아닌 제품은 회수할 수 없습니다 (id=" + product.getId() + ").");
            }
            product.setBmtStatus(BmtStatus.RECOVERED);
            product.setBmtRecoveredDate(request.recoveredDate());
        }
        return productRepository.saveAll(products).stream()
                .map(this::toDto)
                .toList();
    }

    /**
     * 그룹에 추가 SN 행을 N개 만든다. 첫 번째 기존 행을 템플릿으로 사용.
     * 생성된 행은 in-place 로 products 리스트에 append → saveAll 한 번으로 함께 영속화.
     */
    private void createAdditionalRows(List<Product> products, int count, ProductGroupUpdateRequest request) {
        Product template = products.get(0);
        // shipDate 는 "그룹 유지용" — 원본 그룹의 출고일을 새 행에 그대로 설정해서 같은 그룹으로 묶이게.
        LocalDate groupShipDate = request.shipDate() != null
                ? request.shipDate()
                : template.getShipDate();
        if (groupShipDate == null) {
            throw new IllegalStateException(
                    "수량 증가 처리 실패: 그룹 출고일이 없어 새 행에 연결할 수 없습니다. " +
                    "먼저 그룹의 출고일을 지정해 주세요.");
        }
        // 새 유닛의 productCode 결정 — saveAll 이전에 전부 확정·검증한다(충돌 시 여기서 던져
        // @Transactional 전체 롤백 → 기존 행 필드 변경도 함께 되돌아가 "아무것도 적용 안 됨" 보장).
        List<String> newCodes = resolveNewUnitCodes(request.newUnitCodes(), groupShipDate, count);

        for (int i = 0; i < count; i++) {
            Product row = new Product();
            row.setProductCode(newCodes.get(i));
            row.setProductName(template.getProductName());
            row.setManufacturerName(template.getManufacturerName());
            row.setShipDate(groupShipDate);
            row.setProductQty(1);
            row.setStatus(ProductStatus.PENDING); // 추가 분은 QC 대기 상태로 시작
            row.setAdditional(true);
            row.setIsLatest("Y");
            row.setRevisionId(0);
            row.setCustomer(template.getCustomer());
            row.setEndUser(template.getEndUser());
            row.setSite(template.getSite());
            row.setSalesOwner(template.getSalesOwner());
            row.setQcUser(template.getQcUser());
            row.setAssembleUser(template.getAssembleUser());
            row.setMaintenancePeriodMonths(template.getMaintenancePeriodMonths());
            row.setMaintenanceEndDate(resolveMaintenanceEndDate(
                    groupShipDate,
                    template.getMaintenancePeriodMonths(),
                    null));

            // BOM 딥카피 (시리얼 정보는 새 행이라 비움 — QC 시 채워짐)
            List<ProductPart> newParts = new ArrayList<>();
            for (ProductPart srcPart : template.getParts()) {
                ProductPart pp = new ProductPart();
                pp.setProduct(row);
                pp.setPart(srcPart.getPart());
                pp.setCategorySnapshot(srcPart.getCategorySnapshot());
                pp.setPartNameSnapshot(srcPart.getPartNameSnapshot());
                pp.setRequiredQty(srcPart.getRequiredQty() != null ? srcPart.getRequiredQty() : 1);
                newParts.add(pp);
            }
            row.setParts(newParts);

            products.add(row);
        }
    }

    /**
     * 수량 증가로 새로 생기는 유닛들의 productCode 를 결정한다.
     *
     * <p>request.newUnitCodes() 가 비어있으면 그룹 생산일(groupShipDate) 기준으로 자동 채번한다
     * (사용자 요구: 추가 유닛의 라벨은 "오늘"이 아니라 그 서류/생산일 날짜로 붙는다).
     *
     * <p>사용자가 코드를 직접 지정한 경우:
     *   * 개수는 count 와 정확히 일치해야 한다(다르면 400).
     *   * 각 코드 trim/normalize (changeProductCode 와 동일).
     *   * 배치 내 중복 금지(제공된 코드끼리 겹치면 400).
     *   * 기존 전 행(CANCELED 포함) 과의 UNIQUE 충돌 검사 — 새 행은 아직 id 가 없어 제외 대상이
     *     없으므로 -1L 센티넬로 전 행을 대상 검사한다. 충돌 시 409(ProductCodeConflictException).
     *   * 모든 검사는 saveAll 이전에 수행 → 충돌 시 트랜잭션 전체 롤백(원자성).
     */
    private List<String> resolveNewUnitCodes(List<String> provided, LocalDate groupShipDate, int count) {
        if (provided == null || provided.isEmpty()) {
            // 자동 채번 — 그룹 생산일 기준(그날의 시퀀스 다음 번호). CANCELED 행도 점유하므로 MAX 기반 회피.
            return labelService.preview(groupShipDate, count).labels();
        }
        if (provided.size() != count) {
            throw new IllegalArgumentException(
                    "지정한 새 유닛 코드 수(" + provided.size() + ")가 추가 수량(" + count + ")과 다릅니다.");
        }
        List<String> result = new ArrayList<>(count);
        Set<String> seen = new LinkedHashSet<>();
        for (String raw : provided) {
            if (!hasText(raw)) {
                throw new IllegalArgumentException("새 유닛 코드(SN)에 빈 값이 있습니다.");
            }
            String code = raw.trim();
            if (!seen.add(code)) {
                throw new IllegalArgumentException("새 유닛 코드(SN)가 서로 중복됩니다: " + code);
            }
            // 기존 전 행(CANCELED 포함) 대상 충돌 검사 — changeProductCode 와 동일 패턴.
            productRepository.findCodeConflict(code, -1L).ifPresent(conflict -> {
                throw new ProductCodeConflictException(
                        code,
                        conflict.getProductName(),
                        conflict.getCustomerName(),
                        parseStatus(conflict.getStatus()));
            });
            result.add(code);
        }
        return result;
    }

    @Override
    @Transactional
    public void delete(Long id) {
        if (!productRepository.existsById(id)) {
            throw new ResourceNotFoundException("Product", id);
        }
        productRepository.deleteById(id);
    }

    /**
     * Phase 3: 제품을 soft-delete 한다.
     *   * status → CANCELED 로 전환 → @SQLRestriction 때문에 기본 조회에서 자동 제외
     *   * cancelReason 기록 (필수)
     */
    /**
     * 취소(soft-delete) 된 시스템 목록 조회. "삭제 기록" 화면 용도.
     * 권한 정책 통과한 사용자만 호출 가능.
     */
    public List<ProductDto> listCanceled() {
        UserPermissionPolicy.requireCanDeleteProduct();
        return productRepository.findAllCanceled().stream().map(this::toDto).toList();
    }

    @Transactional
    public ProductDto cancelProduct(Long id, String reason) {
        // 정책: ADMIN 또는 실장/상무/부장/차장 직급만 시스템 취소 가능.
        UserPermissionPolicy.requireCanDeleteProduct();
        if (!hasText(reason)) {
            throw new IllegalArgumentException("취소 사유(cancelReason)는 필수입니다.");
        }
        Product product = getProduct(id);
        product.setStatus(ProductStatus.CANCELED);
        product.setCancelReason(reason.trim());
        Product saved = productRepository.save(product);
        activityLogService.record(currentActorUserId(), ActivityAction.PRODUCT_CANCELED,
                "제품 삭제 — " + productLabel(saved) + " · 사유: " + reason.trim(), LINK_MY_TASKS,
                saved.getId() != null ? String.valueOf(saved.getId()) : null);
        return toDto(saved);
    }

    @Transactional
    public ProductDto patchMeta(Long id, ProductMetaPatch patch) {
        Product product = getProduct(id);
        if (patch.productName() != null && !patch.productName().isBlank()) {
            product.setProductName(patch.productName().trim());
        }
        if (patch.manufacturerName() != null) {
            product.setManufacturerName(patch.manufacturerName().trim());
        }
        if (patch.notes() != null) {
            product.setNotes(patch.notes());
        }
        return toDto(productRepository.save(product));
    }

    /**
     * 납품 제품의 SN(productCode)을 변경한다.
     *
     * 정책:
     *   * 대상 제품이 없으면 404.
     *   * 새 코드는 trim. 기존 코드와 같으면 변경 없이 그대로 반환(no-op).
     *   * 중복 검사: 같은 코드를 점유한 '다른' 행이 있으면 409(ProductCodeConflictException).
     *     product_code 는 UNIQUE(uk_product_code) 라 CANCELED 행도 번호를 점유하므로,
     *     검사는 status 무관하게 전 행을 대상으로 한다(native query findCodeConflict).
     *   * 충돌 없으면 product_code 갱신 후 저장(@PreUpdate/updatedAt 은 엔티티 콜백이 갱신).
     *
     * 참고: product_code 는 다른 엔티티에서 FK 가 아니라 '경로 식별자'로만 참조된다
     *   (예: PATCH /api/products/{productCode}/qc-serials 는 호출 시점에 코드로 행을 조회).
     *   부품 시리얼·BOM 등은 product 의 PK(id) 로 연결돼 있으므로, 코드만 바꿔도
     *   하위 데이터 동기화는 불필요하다. 외부 스크립트(QC)가 옛 코드로 재호출할 경우
     *   404 가 나는 운영상 영향만 있으나, 코드 변경은 사용자가 의도적으로 하는 작업이다.
     */
    @Transactional
    public ProductDto changeProductCode(Long id, String newCode) {
        Product product = getProduct(id);

        if (!hasText(newCode)) {
            throw new IllegalArgumentException("변경할 SN(productCode)은 필수입니다.");
        }
        String trimmed = newCode.trim();

        // 기존과 동일하면 변경 없이 통과.
        if (trimmed.equals(product.getProductCode())) {
            return toDto(product);
        }

        // 중복 검사 — 자기 자신 제외, CANCELED 포함 전 행 대상.
        productRepository.findCodeConflict(trimmed, id).ifPresent(conflict -> {
            ProductStatus conflictStatus = parseStatus(conflict.getStatus());
            throw new ProductCodeConflictException(
                    trimmed,
                    conflict.getProductName(),
                    conflict.getCustomerName(),
                    conflictStatus);
        });

        product.setProductCode(trimmed);
        return toDto(productRepository.save(product));
    }

    /** native 쿼리가 돌려준 status 문자열을 ProductStatus 로 안전 변환(미상이면 null). */
    private ProductStatus parseStatus(String raw) {
        if (!hasText(raw)) {
            return null;
        }
        try {
            return ProductStatus.valueOf(raw.trim());
        } catch (IllegalArgumentException ignored) {
            return null;
        }
    }

    /**
     * 납품 담당자(=프론트 "기술지원팀") 지정/변경/해제.
     * 정책: 제한 없음 — 인증된 사용자 누구나 지정·변경·해제 가능.
     *   (과거: 변경=부장·실장·상무/ADMIN, 해제=금지 → 사용자 요청으로 전면 개방)
     *   * deliveredByUserId == null 이면 해제(담당자 비움).
     *   * 값이 있으면 해당 AppUser 를 납품 담당자로 지정 (없는 id 면 404).
     */
    @Transactional
    public ProductDto patchDeliveredBy(Long id, ProductDeliveredByPatch patch) {
        // 납품 담당자 지정/변경/해제는 부장·상무·소장·실장(또는 ADMIN)만 가능하도록 제한한다.
        // (과거 전면 개방 → 다시 직급 게이트로 통일. 해제 포함 모든 mutation 에 동일 가드.)
        UserPermissionPolicy.requireCanAssignDeliveryTeam();
        Product product = getProduct(id);
        AppUser deliveredBy = patch.deliveredByUserId() != null ? findUser(patch.deliveredByUserId()) : null;
        boolean newlyAssigned = applyDeliveredByTransition(product, deliveredBy);
        Product saved = productRepository.save(product);
        // 배정 대기→납품중 전이로 담당자가 새로 정해진 순간에만 알림 1건(본인 배정 시 서비스에서 생략).
        if (newlyAssigned && deliveredBy != null) {
            notificationService.notifyDeliveryAssigned(deliveredBy.getId(), currentActorUserId(), saved);
            activityLogService.record(currentActorUserId(), ActivityAction.DELIVERY_ASSIGNED,
                    "납품 배정 — " + productLabel(saved) + " → " + deliveredBy.getUserName(), LINK_MY_TASKS,
                    saved.getId() != null ? String.valueOf(saved.getId()) : null);
        }
        return toDto(saved);
    }

    /**
     * 라벨 그룹(=동일 customer/shipDate/productName/site) 전체에 납품 담당자(기술지원팀)를
     * 한 번에 지정/해제하고, 각 product 의 단계를 patchDeliveredBy 와 동일한 규칙으로 전이한다.
     *
     * <p>단건 patchDeliveredBy 는 대표 SN 한 대만 전이하므로, 15대 묶음을 한 번에 '납품중'으로
     * 넘기려면 이 그룹 경로를 쓴다. 그룹 키 매칭은 findGroup(완본체 PDF 그룹 첨부와 동일 쿼리) 을
     * 재사용한다 — siteId 가 null 이면 site IS NULL 매칭, CANCELED 행은 @SQLRestriction 으로 자동 제외.
     *   * deliveredByUserId == null 이면 그룹 전체 담당자 해제, 값이 있으면 해당 AppUser 로 지정(없는 id 면 404).
     *   * 단일 트랜잭션 — 중간 한 건이 실패하면 전체 롤백되어 '절반만 전이' 상태가 생기지 않는다.
     * 권한: 단건 patchDeliveredBy 와 동일하게 게이트 없음(인증만 필요).
     *
     * @return 그룹의 모든 product 를 전이 후 ProductDto 로 반환
     */
    @Transactional
    public List<ProductDto> patchGroupDeliveredBy(ProductGroupDeliveredByRequest request) {
        // 납품 담당자 그룹 지정/변경/해제도 부장·상무·소장·실장(또는 ADMIN)만 가능.
        UserPermissionPolicy.requireCanAssignDeliveryTeam();
        if (request.customerId() == null) {
            throw new IllegalArgumentException("그룹 키 customerId 는 필수입니다.");
        }
        if (request.shipDate() == null) {
            throw new IllegalArgumentException("그룹 키 shipDate 는 필수입니다.");
        }
        if (!hasText(request.productName())) {
            throw new IllegalArgumentException("그룹 키 productName 은 필수입니다.");
        }
        List<Product> products = scopeByDeliveryScheduledDate(productRepository.findGroup(
                request.customerId(), request.shipDate(), request.productName(), request.siteId()),
                request.deliveryScheduledDate());
        if (products.isEmpty()) {
            throw new ResourceNotFoundException(
                    "납품 담당자 지정 대상 라벨 그룹의 product 가 없습니다. "
                            + "customer=" + request.customerId() + " shipDate=" + request.shipDate()
                            + " productName=" + request.productName() + " site=" + request.siteId(),
                    -1L);
        }
        // 담당자는 그룹 내 모든 product 가 공유하므로 한 번만 조회(없는 id 면 404).
        AppUser deliveredBy = request.deliveredByUserId() != null ? findUser(request.deliveredByUserId()) : null;
        int newlyAssignedCount = 0;
        for (Product product : products) {
            if (applyDeliveredByTransition(product, deliveredBy)) {
                newlyAssignedCount++;
            }
        }
        List<Product> saved = productRepository.saveAll(products);
        // 그룹 중 새로 '납품중'으로 전이된 건이 하나라도 있으면 대표 정보로 1건만 알림(본인 배정 시 생략).
        if (newlyAssignedCount > 0 && deliveredBy != null) {
            notificationService.notifyDeliveryAssignedGroup(
                    deliveredBy.getId(), currentActorUserId(), saved.get(0), newlyAssignedCount);
            activityLogService.record(currentActorUserId(), ActivityAction.DELIVERY_ASSIGNED,
                    "납품 배정(그룹 " + newlyAssignedCount + "대) — " + productLabel(saved.get(0))
                            + " → " + deliveredBy.getUserName(), LINK_MY_TASKS,
                    saved.get(0).getId() != null ? String.valueOf(saved.get(0).getId()) : null);
        }
        return saved.stream()
                .map(this::toDto)
                .toList();
    }

    /**
     * 라벨 그룹(=동일 customer/shipDate/productName/site) 전체에 조립 담당자(생산팀)를
     * 한 번에 지정/변경/해제한다.
     *
     * <p>patchGroupDeliveredBy 를 미러하지만 조립자는 "누가 조립했는지"라는 사실 기록일 뿐이라
     * 5단계 상태머신과 무관하다 — 따라서 단계 전이도, 알림도 발생하지 않는다. 등록 시점에만 잡히던
     * 조립자를 등록 이후에도 그룹 단위로 교체하기 위한 경로다.
     *   * 그룹 키 매칭은 findGroup 을 재사용한다 — siteId 가 null 이면 site IS NULL 매칭, CANCELED 행은
     *     @SQLRestriction 으로 자동 제외된다.
     *   * assembleUserId == null 이면 그룹 전체 조립자 해제, 값이 있으면 해당 AppUser 로 지정(없는 id 면 404).
     *   * 단일 트랜잭션 — 중간 한 건이 실패하면 전체 롤백된다.
     * 권한: 게이트 없음(인증만 필요). 조립자는 생산팀 사실 기록이라 납품 담당자 권한과 성격이 다르고,
     *       서버 등록 화면에서도 개방돼 있으므로 직급 가드를 두지 않는다.
     *
     * @return 그룹의 모든 product 를 ProductDto 로 반환
     */
    @Transactional
    public List<ProductDto> patchGroupAssembleUser(ProductGroupAssembleUserRequest request) {
        if (request.customerId() == null) {
            throw new IllegalArgumentException("그룹 키 customerId 는 필수입니다.");
        }
        if (request.shipDate() == null) {
            throw new IllegalArgumentException("그룹 키 shipDate 는 필수입니다.");
        }
        if (!hasText(request.productName())) {
            throw new IllegalArgumentException("그룹 키 productName 은 필수입니다.");
        }
        List<Product> products = productRepository.findGroup(
                request.customerId(), request.shipDate(), request.productName(), request.siteId());
        if (products.isEmpty()) {
            throw new ResourceNotFoundException(
                    "조립 담당자 지정 대상 라벨 그룹의 product 가 없습니다. "
                            + "customer=" + request.customerId() + " shipDate=" + request.shipDate()
                            + " productName=" + request.productName() + " site=" + request.siteId(),
                    -1L);
        }
        // 조립자는 그룹 내 모든 product 가 공유하므로 한 번만 조회(없는 id 면 404).
        AppUser assembler = request.assembleUserId() != null ? findUser(request.assembleUserId()) : null;
        for (Product product : products) {
            product.setAssembleUser(assembler); // 조립자 사실 기록(해제 시 null). 알림 없음.
            // 조립자 지정 시 조립 시점도 함께 기록, 해제(null) 시 함께 비운다(독립 마일스톤).
            product.setAssembledAt(assembler != null ? LocalDateTime.now() : null);
            // 조립자가 지정되며 qcUser 까지 채워졌고 현재 단계가 배정 대기 이전이면 자동으로 배정 대기로 전진.
            // 해제(assembler==null)면 헬퍼 내부에서 가드되어 no-op — 되돌림 없음.
            // 이후 단계/종결 상태도 화이트리스트에서 빠져 무해 no-op.
            autoAdvanceToDeliveryPendingIfReady(product);
        }
        return productRepository.saveAll(products).stream()
                .map(this::toDto)
                .toList();
    }

    /**
     * 라벨 그룹(=동일 customer/shipDate/productName/site) 전체의 "추가 납품 담당자"(여러 명)를
     * assigneeUserIds 집합으로 교체(set)한다. 주 담당자(deliveredByUser)는 건드리지 않는다.
     *
     * <p>A/S 추가 담당자(AsRequestService) 와 동일한 미러 동작:
     *   * assigneeUserIds 의 null/중복은 정리하고, 존재하지 않는 id 가 있으면 404.
     *   * 주 담당자(deliveredByUser)와 겹치는 id 는 추가 담당자 집합에서 제외한다(중복 방지).
     *   * 단일 트랜잭션 — 중간 실패 시 전체 롤백.
     *   * 알림: 이번에 "새로 추가된"(이전 집합에 없던) 담당자 각각에게 notifyDeliveryAssigned
     *     (actor != recipient 규칙은 서비스 내부에서 처리). 대표 product 정보로 메시지를 만든다.
     * 권한: 부장·상무·소장·실장(또는 ADMIN)만. 컨트롤러/서비스 진입부 가드.
     *
     * @return 그룹의 모든 product 를 ProductDto 로 반환
     */
    @Transactional
    public List<ProductDto> patchGroupAdditionalAssignees(ProductGroupAdditionalAssigneesRequest request) {
        UserPermissionPolicy.requireCanAssignDeliveryTeam();
        if (request.customerId() == null) {
            throw new IllegalArgumentException("그룹 키 customerId 는 필수입니다.");
        }
        if (request.shipDate() == null) {
            throw new IllegalArgumentException("그룹 키 shipDate 는 필수입니다.");
        }
        if (!hasText(request.productName())) {
            throw new IllegalArgumentException("그룹 키 productName 은 필수입니다.");
        }
        List<Product> products = productRepository.findGroup(
                request.customerId(), request.shipDate(), request.productName(), request.siteId());
        if (products.isEmpty()) {
            throw new ResourceNotFoundException(
                    "추가 담당자 지정 대상 라벨 그룹의 product 가 없습니다. "
                            + "customer=" + request.customerId() + " shipDate=" + request.shipDate()
                            + " productName=" + request.productName() + " site=" + request.siteId(),
                    -1L);
        }

        // 새 집합(없는 id 면 404). 순서 보존 LinkedHashSet.
        Set<AppUser> nextAssignees = resolveAssignees(request.assigneeUserIds());

        // 그룹은 모든 product 가 동일 집합을 공유하므로, "이전 집합" 은 대표 product 1개 기준으로 판단한다.
        // (group 단위로 한 번에 set 하므로 그룹 내 product 들의 기존 집합은 균일하다고 본다.)
        Set<Long> previousIds = new LinkedHashSet<>();
        for (AppUser u : products.get(0).getAdditionalDeliveryAssignees()) {
            if (u.getId() != null) previousIds.add(u.getId());
        }

        for (Product product : products) {
            // 주 담당자와 겹치면 추가 담당자에서 제외(중복 방지) — product 별로 deliveredByUser 가 다를 수 있어 행마다 계산.
            Long primaryId = product.getDeliveredByUser() != null ? product.getDeliveredByUser().getId() : null;
            Set<AppUser> applied = new LinkedHashSet<>();
            for (AppUser u : nextAssignees) {
                if (primaryId != null && primaryId.equals(u.getId())) continue;
                applied.add(u);
            }
            product.getAdditionalDeliveryAssignees().clear();
            product.getAdditionalDeliveryAssignees().addAll(applied);
        }
        List<Product> saved = productRepository.saveAll(products);

        // 새로 추가된(이전 집합에 없던) 담당자에게만 알림 1건씩. 대표 product 로 메시지 생성.
        Product representative = saved.get(0);
        Long actorUserId = currentActorUserId();
        for (AppUser u : nextAssignees) {
            if (u.getId() == null) continue;
            if (previousIds.contains(u.getId())) continue; // 기존 담당자 — 재알림 안 함.
            notificationService.notifyDeliveryAssigned(u.getId(), actorUserId, representative);
        }

        return saved.stream()
                .map(this::toDto)
                .toList();
    }

    /**
     * 추가 담당자 userId 목록 → AppUser 집합. null/빈 리스트면 빈 집합.
     * null·중복 id 는 정리하고, 존재하지 않는 id 가 하나라도 있으면 404 로 거부한다.
     * 삽입 순서를 보존하기 위해 LinkedHashSet 으로 반환한다. (AsRequestService.resolveAdditionalHandlers 미러)
     */
    private Set<AppUser> resolveAssignees(List<Long> userIds) {
        if (userIds == null || userIds.isEmpty()) {
            return new LinkedHashSet<>();
        }
        List<Long> distinctIds = userIds.stream()
                .filter(java.util.Objects::nonNull)
                .distinct()
                .toList();
        if (distinctIds.isEmpty()) {
            return new LinkedHashSet<>();
        }
        java.util.Map<Long, AppUser> byId = new java.util.LinkedHashMap<>();
        appUserRepository.findAllById(distinctIds).forEach(u -> byId.put(u.getId(), u));
        Set<AppUser> result = new LinkedHashSet<>();
        for (Long id : distinctIds) {
            AppUser user = byId.get(id);
            if (user == null) {
                throw new ResourceNotFoundException("User not found: " + id, id);
            }
            result.add(user);
        }
        return result;
    }

    /**
     * 납품 담당자 지정/해제에 따른 공통 전이 규칙. patchDeliveredBy(단건) 와
     * patchGroupDeliveredBy(그룹) 가 공유해 동작이 한 곳에서 정의되게 한다.
     *
     * <p>단계 연동: 납품대기에서 기술지원팀(담당자)을 지정하는 순간 '납품중'으로 전환.
     * 반대로 납품중에서 담당자를 해제하면 다시 '납품대기'로 되돌린다.
     * (그 외 단계 — QC대기/QC완료/납품완료 등 — 에서는 상태를 건드리지 않고 담당자만 바꾼다.)
     *
     * <p>반환값(=알림 트리거) 시맨틱: "담당자가 새로 지정된 순간" 이면 true.
     *   * 배정 대기→납품중 전이(정상 흐름)
     *   * QC대기/QC완료 단계에서 담당자를 null→값으로 처음 지정(조기 배정) — 상태는 그대로,
     *     알림만 발송한다. 변경(값→값)·해제(값→null)는 false(재알림/해제알림 없음).
     */
    private boolean applyDeliveredByTransition(Product product, AppUser deliveredBy) {
        boolean assigning = deliveredBy != null;
        boolean wasUnassigned = product.getDeliveredByUser() == null; // 이전 값 — 덮어쓰기 전에 포착.
        product.setDeliveredByUser(deliveredBy);
        if (assigning && product.getStatus() == ProductStatus.DELIVERY_PENDING) {
            product.setDeliveryAssignee(product.getDeliveredByUser()); // 달력 '담당' 표시 동기화
            product.setDeliveryAssignedAt(LocalDateTime.now());
            product.setStatus(ProductStatus.IN_DELIVERY);
            return true; // 배정 대기→납품중: 담당자가 새로 정해진 시점(알림 트리거).
        } else if (!assigning && product.getStatus() == ProductStatus.IN_DELIVERY) {
            product.setStatus(ProductStatus.DELIVERY_PENDING);
        } else if (assigning && product.getStatus() == ProductStatus.IN_DELIVERY) {
            product.setDeliveryAssignee(product.getDeliveredByUser()); // 담당자 변경 시 동기화
        } else if (assigning && wasUnassigned
                && (product.getStatus() == ProductStatus.PENDING
                        || product.getStatus() == ProductStatus.COMPLETED)) {
            // QC 전(QC대기/QC완료) 조기 배정 — 상태는 전진시키지 않고 담당자만 지정하되,
            // '새로 지정' 이므로 정상 배정과 동일하게 알림을 트리거한다(변경/해제는 제외).
            return true;
        }
        return false;
    }

    /**
     * TimeTree 납품 이벤트 자동배정 — 고객사 + 납품예정일로 살아있는 product 그룹을 찾아
     * 정담당(deliveredBy)과 부담당(additional)을 배정한다. TimeTreeService.syncDeliveryAssignments 전용 경로.
     *
     * <p>매칭 group 이 하나도 없으면 아무 것도 하지 않고 false 를 돌려준다(호출측이 handled 기록을 건너뛰어,
     * 나중에 Product 가 생기면 재스캔 시 배정되게 한다). 그룹이 있으면 각 product 에 대해:
     *   * deliveredBy 가 있으면 {@link #applyDeliveredByTransition} 로 주 담당자 지정(배정대기→납품중 전이 포함).
     *   * additional 중 주 담당자와 겹치지 않고 아직 없는 사람만 추가 담당자 집합에 add.
     * 새로 배정된(=이전에 없던) 담당자에게만 대표 product 로 배정 알림 1건씩 보낸다(actor 본인은 서비스에서 생략).
     *
     * @return 그룹이 존재해 배정을 수행했으면 true(호출측이 markHandled), 그룹이 없으면 false.
     */
    @Transactional
    public boolean assignDeliveryFromTimeTree(
            Long customerId, LocalDate deliveryScheduledDate,
            AppUser deliveredBy, List<AppUser> additional, Long actorUserId) {
        if (customerId == null || deliveryScheduledDate == null) {
            return false;
        }
        List<Product> group =
                productRepository.findByCustomerIdAndDeliveryScheduledDate(customerId, deliveryScheduledDate);
        if (group.isEmpty()) {
            return false; // Product 없음 — handled 기록도 하지 않는다(나중에 생기면 배정되게).
        }
        List<AppUser> additionalUsers = additional != null ? additional : List.of();

        Set<Long> toNotify = new LinkedHashSet<>();
        for (Product product : group) {
            if (deliveredBy != null && applyDeliveredByTransition(product, deliveredBy)) {
                toNotify.add(deliveredBy.getId());
            }
            Long primaryId = product.getDeliveredByUser() != null ? product.getDeliveredByUser().getId() : null;
            for (AppUser candidate : additionalUsers) {
                if (candidate.getId() == null) continue;
                if (candidate.getId().equals(primaryId)) continue; // 주 담당자와 중복 방지
                boolean already = product.getAdditionalDeliveryAssignees().stream()
                        .anyMatch(u -> candidate.getId().equals(u.getId()));
                if (already) continue;
                product.getAdditionalDeliveryAssignees().add(candidate);
                toNotify.add(candidate.getId());
            }
        }
        List<Product> saved = productRepository.saveAll(group);
        Product representative = saved.get(0);
        for (Long recipientId : toNotify) {
            notificationService.notifyDeliveryAssigned(recipientId, actorUserId, representative);
        }
        return true;
    }

    /**
     * "내가 아니에요" — 현재 로그인 사용자를 이 제품이 속한 납품 그룹의 담당에서 제외한다.
     * 자동배정 오배정 대비 셀프 제외 경로다. 그룹 키(customer/shipDate/productName/site) 전체에서
     * 본인을 빼되(자동배정이 그룹 단위이므로), 납품예정일이 갈린 분할 그룹은 해당 예정일 행으로 좁힌다.
     *   * 본인이 주 담당자(deliveredByUser)면 → {@link #applyDeliveredByTransition}(null) 로 해제(납품중→배정대기 되돌림 포함).
     *   * 추가 담당자에 있으면 → 제거.
     *   * 둘 다 아니면 no-op. 예외를 던지지 않는다(멱등). 권한 게이트 없음 — 누구나 자기 자신만 제외.
     * @return 요청한 id 제품의 갱신된 ProductDto(필드 추가 없음).
     */
    @Transactional
    public ProductDto removeSelfFromDelivery(Long id) {
        AppUser current = UserPermissionPolicy.currentUser();
        Long myId = current != null ? current.getId() : null;
        Product product = getProduct(id);
        if (myId == null) {
            return toDto(product); // 인증 정보 없음 — 무해 반환(컨트롤러/시큐리티가 인증 보장).
        }

        Long customerId = product.getCustomer() != null ? product.getCustomer().getId() : null;
        Long siteId = product.getSite() != null ? product.getSite().getId() : null;
        List<Product> group = customerId != null
                ? scopeByDeliveryScheduledDate(
                        productRepository.findGroup(customerId, product.getShipDate(), product.getProductName(), siteId),
                        product.getDeliveryScheduledDate())
                : List.of();
        if (group.isEmpty()) {
            group = List.of(product); // 그룹 조회 불가(고객사 없음 등) 시 단건만 처리.
        }

        for (Product p : group) {
            if (p.getDeliveredByUser() != null && myId.equals(p.getDeliveredByUser().getId())) {
                applyDeliveredByTransition(p, null); // 주 담당자 해제(납품중→배정대기 되돌림 포함).
            }
            p.getAdditionalDeliveryAssignees().removeIf(u -> myId.equals(u.getId()));
        }
        productRepository.saveAll(group);
        return toDto(product);
    }

    /**
     * 현재 로그인 사용자 id(알림 actor). SecurityContext 가 없는 비대화형 경로(테스트/배치 등)에서는
     * null 을 반환한다 — 알림은 부가기능이라 본 흐름을 막지 않기 위함.
     */
    private Long currentActorUserId() {
        try {
            AppUser actor = UserPermissionPolicy.currentUser();
            return actor != null ? actor.getId() : null;
        } catch (RuntimeException ignored) {
            return null;
        }
    }

    /** 활동 기록 링크 힌트(NotificationService 의 my_tasks 와 같은 의미) — 제품 상세로 이동. */
    private static final String LINK_MY_TASKS = "my_tasks";

    /** 활동 기록 요약용 제품 라벨(예: "TS-2400 (가람정보기술)"). 없는 값은 조용히 생략한다. */
    private String productLabel(Product p) {
        if (p == null) return "제품";
        String name = hasText(p.getProductName()) ? p.getProductName() : p.getProductCode();
        String customer = p.getCustomer() != null ? p.getCustomer().getCustomerName() : null;
        StringBuilder sb = new StringBuilder();
        if (name != null && !name.isBlank()) sb.append(name);
        if (customer != null && !customer.isBlank()) {
            sb.append(sb.length() > 0 ? " (" + customer + ")" : customer);
        }
        return sb.length() > 0 ? sb.toString() : "제품";
    }

    // ─────────────────────────────────────────────────────────────
    //  5단계 상태 머신 전이
    //  정상 흐름: PENDING → COMPLETED → DELIVERY_PENDING → DELIVERED → DONE
    //  - COMPLETED 전환(=QC완료)은 기존 applyQcSerials 가 담당(별도 경로).
    //  - 아래 3개 전이는 서비스 레이어에서 "직전 상태"를 강제해 순서를 보장한다.
    //    잘못된 단계에서 호출하면 IllegalStateException → GlobalExceptionHandler 가 400.
    //    권한 위반은 UserPermissionPolicy 가 AccessDeniedException → 403.
    // ─────────────────────────────────────────────────────────────

    /**
     * 제품 상태(단계)를 사용자에게 보여줄 한글 이름으로 바꾼다. 전이 안내 메시지에서
     * 영어 enum(COMPLETED 등) 대신 "QC완료" 처럼 화면 단계명과 같은 말을 쓰기 위함.
     */
    private static String stageLabel(ProductStatus status) {
        if (status == null) return "알 수 없음";
        return switch (status) {
            case PENDING -> "QC대기";
            case COMPLETED -> "QC완료";
            case DELIVERY_PENDING -> "배정 대기";
            case IN_DELIVERY -> "납품중";
            case DELIVERED -> "납품완료";
            case DONE -> "완료";
            case FAILED -> "불량";
            case CANCELED -> "취소";
        };
    }

    /**
     * DELIVERED(납품완료, 최종)로의 전이. 정상 흐름은 IN_DELIVERY(납품중) → DELIVERED 지만,
     * "조기 배정 납품완료" 를 위해 QC대기/QC완료/배정 대기 단계에서도 <b>주 담당자(deliveredByUser)가
     * 지정돼 있으면</b> 곧장 납품완료할 수 있게 허용한다(외근자가 QC 전 배정 건을 현장에서 완료 처리).
     *   * 허용 출발: PENDING·COMPLETED·DELIVERY_PENDING·IN_DELIVERY.
     *     - IN_DELIVERY 는 정의상 담당자가 있으므로 무조건 허용.
     *     - 그 외 단계는 deliveredByUser 가 있어야만 허용(없으면 먼저 지정하라고 안내).
     *   * 거부: DELIVERED/DONE/FAILED/CANCELED (이미 완료/취소·종결 단계).
     * 전이는 언제나 전진(→DELIVERED)이라 상태머신 단일방향 불변. deliveredAt=now.
     *   * QC 미기록 조기 완료 시 완료 처리자가 QC 확인자(qcUser)로 기록된다(qcConfirmedAt=now) — 감사 목적.
     *     이미 QC 기록이 있으면 덮어쓰지 않으며 조립자는 건드리지 않는다.
     * 권한: 지정된 담당자(주 담당자 deliveredByUser/deliveryAssignee 또는 추가 담당자
     * additionalDeliveryAssignees 중 본인) 또는 ADMIN. 함께 나간 담당자 한 명만 체크하면 납품완료.
     */
    @Transactional
    public ProductDto confirmDelivered(Long id) {
        Product product = getProduct(id);
        ProductStatus status = product.getStatus();
        boolean terminal = status == ProductStatus.DELIVERED || status == ProductStatus.DONE
                || status == ProductStatus.FAILED || status == ProductStatus.CANCELED;
        if (terminal) {
            throw new IllegalStateException(
                    "지금은 ‘" + stageLabel(status) + "’ 단계라 ‘납품완료’로 바꿀 수 없어요. "
                            + "납품 진행 중(QC대기·QC완료·배정 대기·납품중)인 건만 완료 처리할 수 있습니다.");
        }
        if (status != ProductStatus.IN_DELIVERY && product.getDeliveredByUser() == null) {
            // QC 전 조기 완료는 주 담당자가 지정된 건에만 허용 — 미지정이면 먼저 지정하라고 안내.
            throw new IllegalStateException(
                    "‘납품완료’로 바꾸려면 기술지원팀 담당자를 먼저 지정해 주세요. "
                            + "지금은 ‘" + stageLabel(status) + "’ 단계이고 담당자가 비어 있습니다.");
        }
        AppUser current = UserPermissionPolicy.currentUser();
        // ADMIN·상급자(부장/소장/실장/상무)는 팀원 건을 대리 승인(대리 납품완료)할 수 있다.
        // 그 외 일반 사용자는 지정된 담당자(주·추가) 본인만 허용.
        if (current.getRole() != UserRole.ADMIN
                && !UserPermissionPolicy.canConfirmDeliveredForOthers(current)) {
            Long assigneeId = product.getDeliveryAssignee() != null
                    ? product.getDeliveryAssignee().getId() : null;
            Long deliveredById = product.getDeliveredByUser() != null
                    ? product.getDeliveredByUser().getId() : null;
            // 추가 납품 담당자(여러 명) 중 본인도 납품완료 체크 가능 — 함께 나간 담당자 1명만
            // 체크하면 묶음이 납품완료로 넘어가게 한다.
            boolean isAdditionalAssignee = product.getAdditionalDeliveryAssignees().stream()
                    .anyMatch(u -> current.getId().equals(u.getId()));
            if (!current.getId().equals(assigneeId)
                    && !current.getId().equals(deliveredById)
                    && !isAdditionalAssignee) {
                throw new org.springframework.security.access.AccessDeniedException(
                        "납품완료 체크는 지정된 담당자(주·추가) 또는 부장급 이상 상급자만 할 수 있어요.");
            }
        }
        // QC 미기록 조기 완료: QC 확인자가 비어 있으면 완료 처리자를 QC 확인자로 남긴다(감사 목적).
        // 이미 QC 기록이 있으면(COMPLETED 등) 덮어쓰지 않는다. 조립자는 건드리지 않는다(QC 만).
        if (status != ProductStatus.IN_DELIVERY && product.getQcUser() == null) {
            product.setQcUser(current);
            if (product.getQcConfirmedAt() == null) {
                product.setQcConfirmedAt(LocalDateTime.now());
            }
        }
        // 납품완료를 실제로 누른 사람(actor)을 항상 기록 — 본인 완료면 deliveredByUser 와 같고,
        // 상급자 대리 승인이면 다르다. 상세/목록에서 "OO 승인" 표시에 쓴다(감사 목적).
        product.setDeliveredConfirmedByUser(current);
        product.setDeliveredAt(LocalDateTime.now());
        product.setStatus(ProductStatus.DELIVERED);
        Product saved = productRepository.save(product);
        activityLogService.record(current != null ? current.getId() : null,
                ActivityAction.PRODUCT_DELIVERED, "납품완료 — " + productLabel(saved), LINK_MY_TASKS,
                saved.getId() != null ? String.valueOf(saved.getId()) : null);
        return toDto(saved);
    }

    /**
     * "배송 처리"(그룹) — 라벨 그룹(=동일 customer/shipDate/productName/site) 전체를 기술지원팀 지정·납품중
     * 단계 없이 택배(배송)로 한 번에 납품완료(DELIVERED)로 전이한다. UI(GroupDetailModal)는 그룹 단위로만 호출한다.
     *   * deliveredByShipping=true 로 마킹(목록/상세에서 "배송" 구분 표시).
     *   * deliveredAt=now, deliveredByUser 는 감사용 현재 actor(담당자 본인 제약 없음).
     * 그룹 키 매칭은 patchGroupDeliveredBy 와 동일한 findGroup(CANCELED 자동 제외) 을 재사용한다.
     * 단일 트랜잭션 — 중간 한 건이 실패하면 전체 롤백되어 '절반만 전이' 상태가 생기지 않는다.
     * 권한: SecurityConfig 에서 ADMIN·PRODUCTION·ENGINEER 만 호출 가능(SALES 제외) — 메서드 가드 없음.
     */
    @Transactional
    public List<ProductDto> shipDeliveredGroup(ProductGroupDeliveredByRequest request) {
        if (request.customerId() == null) {
            throw new IllegalArgumentException("그룹 키 customerId 는 필수입니다.");
        }
        if (request.shipDate() == null) {
            throw new IllegalArgumentException("그룹 키 shipDate 는 필수입니다.");
        }
        if (!hasText(request.productName())) {
            throw new IllegalArgumentException("그룹 키 productName 은 필수입니다.");
        }
        List<Product> products = scopeByDeliveryScheduledDate(productRepository.findGroup(
                request.customerId(), request.shipDate(), request.productName(), request.siteId()),
                request.deliveryScheduledDate());
        if (products.isEmpty()) {
            throw new ResourceNotFoundException(
                    "배송 처리 대상 라벨 그룹의 product 가 없습니다. "
                            + "customer=" + request.customerId() + " shipDate=" + request.shipDate()
                            + " productName=" + request.productName() + " site=" + request.siteId(),
                    -1L);
        }
        for (Product product : products) {
            applyShipDeliveredTransition(product);
        }
        List<Product> saved = productRepository.saveAll(products);
        activityLogService.record(currentActorUserId(), ActivityAction.PRODUCT_DELIVERED,
                "배송 납품완료(그룹 " + saved.size() + "대) — " + productLabel(saved.get(0)), LINK_MY_TASKS,
                saved.get(0).getId() != null ? String.valueOf(saved.get(0).getId()) : null);
        return saved.stream()
                .map(this::toDto)
                .toList();
    }

    /**
     * 배송 처리 전이 규칙(shipDeliveredGroup 공유 헬퍼).
     * DELIVERY_PENDING 또는 IN_DELIVERY 단계만 허용 — 그 외 단계에서 호출하면 400.
     */
    private void applyShipDeliveredTransition(Product product) {
        ProductStatus status = product.getStatus();
        // 배송 처리는 '지정 전' 단계(QC대기/QC완료/배정대기)와 납품중에서 모두 가능 —
        // 이미 종결(납품완료/완료)되거나 취소/불량인 건만 막는다.
        if (status == ProductStatus.DELIVERED || status == ProductStatus.DONE
                || status == ProductStatus.FAILED || status == ProductStatus.CANCELED) {
            throw new IllegalStateException(
                    "‘배송 처리’는 이미 납품완료/취소된 건에는 할 수 없어요. "
                            + "지금은 ‘" + stageLabel(status) + "’ 단계입니다.");
        }
        // 배송은 기술지원팀(담당자)이 없다 — 지정돼 있던 담당자도 비운다(화면엔 "업체에 직접 발송"으로 표기).
        product.setDeliveredByUser(null);
        product.setDeliveredByShipping(true);
        product.setDeliveredAt(LocalDateTime.now());
        // 예정일을 오늘로 덮어쓰면 달력 칩이 원래 예정일 칸에서 사라져 보인다 —
        // 이미 잡힌 예정일은 유지하고, 없을 때만 오늘로 채워 달력에 나타나게 한다.
        if (product.getDeliveryScheduledDate() == null) {
            product.setDeliveryScheduledDate(LocalDate.now());
        }
        product.setStatus(ProductStatus.DELIVERED);
    }

    /**
     * 배송 전용 고객사 자동 배송완료 — 이 고객사들은 항상 택배/배송으로 나가므로,
     * 납품예정일이 지나도 미종결(QC대기~납품중)인 건을 매일 새벽 배송 납품완료로 자동 전환한다.
     * 담당자 지정·예정일은 applyShipDeliveredTransition 규칙 그대로(예정일 유지 → 달력 제자리).
     */
    private static final Set<String> AUTO_SHIP_CUSTOMER_NAMES =
            Set.of("카람미디어", "타래시스템", "가람정보기술", "차람보안");

    /**
     * 가람정보기술 납품은 QC 담당자(김가람)·조립 담당자(이나래)가 고정이다.
     * 등록 시 칸이 비어 있으면 자동으로 채운다. 사용자가 직접 고른 사람은 그대로 둔다.
     * 기존 건은 V086 마이그레이션이 같은 규칙으로 채웠다.
     */
    void fillFixedStaff(Product product) {
        if (product.getCustomer() == null
                || !"가람정보기술".equals(product.getCustomer().getCustomerName())) {
            return;
        }
        if (product.getQcUser() == null) {
            appUserRepository.findByUserNameIgnoreCase("김가람").ifPresent(qc -> {
                product.setQcUser(qc);
                if (product.getQcConfirmedAt() == null) {
                    product.setQcConfirmedAt(LocalDateTime.now());
                }
            });
        }
        if (product.getAssembleUser() == null) {
            appUserRepository.findByUserNameIgnoreCase("이나래").ifPresent(product::setAssembleUser);
            syncAssembledAt(product);
        }
        // apply() 의 전진 검사는 이 채움 전에 돌았다 — 두 담당자가 찼으니 같은 규칙으로 배정 대기까지 보낸다.
        autoAdvanceToDeliveryPendingIfReady(product);
    }

    @Scheduled(cron = "0 10 0 * * *") // 매일 00:10
    @Transactional
    public void autoShipDeliverPastDue() {
        List<Product> targets = productRepository.findPastDueByCustomerNames(
                AUTO_SHIP_CUSTOMER_NAMES,
                LocalDate.now(),
                EnumSet.of(ProductStatus.PENDING, ProductStatus.COMPLETED,
                        ProductStatus.DELIVERY_PENDING, ProductStatus.IN_DELIVERY));
        if (targets.isEmpty()) {
            return;
        }
        for (Product product : targets) {
            applyShipDeliveredTransition(product);
        }
        List<Product> saved = productRepository.saveAll(targets);
        log.info("자동 배송완료 처리 {}건 — 대상 고객사 {}", saved.size(), AUTO_SHIP_CUSTOMER_NAMES);
        activityLogService.record(null, ActivityAction.PRODUCT_DELIVERED,
                "예정일 경과 자동 배송완료 " + saved.size() + "대 — " + productLabel(saved.get(0))
                        + (saved.size() > 1 ? " 외" : ""),
                LINK_MY_TASKS,
                saved.get(0).getId() != null ? String.valueOf(saved.get(0).getId()) : null);
    }

    /**
     * 납품예정일(deliveryScheduledDate) 일괄 변경 — 캘린더에서 선택한 productIds 를 새 예정일로 분할/일괄 이동한다.
     *
     * <p>shipDate(생산일)는 product_code 자동채번(YYYYMMDD-N)의 기준이라 절대 건드리지 않는다. 캘린더 이동은
     * deliveryScheduledDate 만 바꾼다(기술지원 캘린더 칩은 DashboardService.monthlySchedule 이 이 필드로 그린다).
     *   * 선택된 제품을 "기존 deliveryScheduledDate 기준 그룹(customer/deliveryScheduledDate/productName/site)"
     *     별로 묶어, 몇 대 중 몇 대가 옮겨지는지(분할 vs 일괄)를 계산해 notes 에 이력 메모를 자동 append 한다.
     *   * 취소(CANCELED)/불량(FAILED) 건만 옮기지 않고 skippedCount 로 집계한다.
     *     납품완료 건도 달력에 남으므로 예정일 이동은 허용(deliveredAt 실기록은 불변).
     *   * saveAll 이 PostUpdate 를 태워 {@link tera.inventorysystemv2.domain.ProductCalendarChangeListener}
     *     가 캘린더 SSE 를 발행하므로 별도 발행 코드는 없다.
     * 권한: 납품 담당자 그룹 지정과 동일하게 부장·상무·소장·실장(또는 ADMIN)만.
     *
     * <p>autoflush 교차 오염 방지: findGroupByDeliveryScheduledDate(기존 예정일) 조회를 모두 마친 뒤(Phase 1)
     * 예정일을 일괄 변경(Phase 2)한다 — 그렇지 않으면 A그룹을 옮긴 새 날짜가 우연히 B그룹의 기존 날짜와 같을 때
     * B의 조회가 방금 옮긴 A의 행까지 집계해 원대수가 부풀 수 있다.
     */
    @Transactional
    public ProductDeliveryScheduledDateBulkUpdateResult updateDeliveryScheduledDateBulk(
            ProductDeliveryScheduledDateBulkUpdateRequest request) {
        UserPermissionPolicy.requireCanAssignDeliveryTeam();
        if (request.newDate() == null) {
            throw new IllegalArgumentException("새 납품예정일(newDate) 은 필수입니다.");
        }
        List<Long> ids = request.productIds();
        if (ids == null || ids.isEmpty()) {
            return new ProductDeliveryScheduledDateBulkUpdateResult(0, 0);
        }
        LocalDate newDate = request.newDate();

        // 이동 대상 선별 — 취소/불량만 제외. 납품완료 건도 달력에 남으므로 예정일 이동은 허용한다
        // (예정일은 달력 배치용 필드일 뿐, 실제 납품 시각 deliveredAt 기록은 안 바뀐다).
        Map<String, List<Product>> movedByGroup = new LinkedHashMap<>();
        int movedCount = 0;
        int skippedCount = 0;
        for (Product p : productRepository.findAllById(ids)) {
            ProductStatus st = p.getStatus();
            if (st == ProductStatus.CANCELED || st == ProductStatus.FAILED) {
                skippedCount++;
                continue;
            }
            movedByGroup.computeIfAbsent(groupKey(p), k -> new ArrayList<>()).add(p);
            movedCount++;
        }
        if (movedByGroup.isEmpty()) {
            return new ProductDeliveryScheduledDateBulkUpdateResult(0, skippedCount);
        }

        String today = shortDate(LocalDate.now());
        String actor = currentActorName();

        // Phase 1: 그룹별 원대수 산정 후 메모 계획만 수립(아직 예정일 미변경).
        record NotePlan(Product product, String note, boolean move) {}
        List<NotePlan> plans = new ArrayList<>();
        for (List<Product> movedInGroup : movedByGroup.values()) {
            Product sample = movedInGroup.get(0);
            LocalDate oldDate = sample.getDeliveryScheduledDate();
            Long customerId = sample.getCustomer() != null ? sample.getCustomer().getId() : null;
            Long siteId = sample.getSite() != null ? sample.getSite().getId() : null;
            List<Product> wholeGroup = productRepository.findGroupByDeliveryScheduledDate(
                    customerId, oldDate, sample.getProductName(), siteId);
            Set<Long> movedIds = new HashSet<>();
            for (Product p : movedInGroup) movedIds.add(p.getId());
            List<Product> remaining = wholeGroup.stream()
                    .filter(p -> !movedIds.contains(p.getId()))
                    .toList();
            int originalCount = wholeGroup.size();
            int movedInGroupCount = movedInGroup.size();
            int remainingCount = remaining.size();
            boolean full = remainingCount == 0;

            String movedNote = full
                    ? String.format("[%s] 예정일 %s→%s (%d대 전체, %s)",
                            today, shortDate(oldDate), shortDate(newDate), originalCount, actor)
                    : String.format("[%s] 예정일 %s→%s (%d대 중 %d대, %s)",
                            today, shortDate(oldDate), shortDate(newDate), originalCount, movedInGroupCount, actor);
            for (Product p : movedInGroup) plans.add(new NotePlan(p, movedNote, true));

            if (!full) {
                String remNote = String.format("[%s] %d대가 %s로 분할 (%d→%d대)",
                        today, movedInGroupCount, shortDate(newDate), originalCount, remainingCount);
                for (Product p : remaining) plans.add(new NotePlan(p, remNote, false));
            }
        }

        // Phase 2: 메모 append + 이동분 예정일 변경. 남은분은 메모만 갱신. shipDate 는 절대 불변.
        List<Product> touched = new ArrayList<>(plans.size());
        for (NotePlan plan : plans) {
            appendNote(plan.product(), plan.note());
            if (plan.move()) plan.product().setDeliveryScheduledDate(newDate);
            touched.add(plan.product());
        }
        productRepository.saveAll(touched);
        return new ProductDeliveryScheduledDateBulkUpdateResult(movedCount, skippedCount);
    }

    /** 납품예정일 그룹 키(기존 deliveryScheduledDate 기준) — customer/deliveryScheduledDate/productName/site 조합 문자열. */
    private static String groupKey(Product p) {
        Long customerId = p.getCustomer() != null ? p.getCustomer().getId() : null;
        Long siteId = p.getSite() != null ? p.getSite().getId() : null;
        return customerId + "|" + p.getDeliveryScheduledDate() + "|" + p.getProductName() + "|" + siteId;
    }

    /** 메모용 날짜 축약 — MM/dd, 올해가 아니면 yy/MM/dd. null 이면 "미정". */
    private static String shortDate(LocalDate d) {
        if (d == null) return "미정";
        return d.getYear() == LocalDate.now().getYear()
                ? String.format("%02d/%02d", d.getMonthValue(), d.getDayOfMonth())
                : String.format("%02d/%02d/%02d", d.getYear() % 100, d.getMonthValue(), d.getDayOfMonth());
    }

    /** dsd 가 non-null 이면 그룹을 해당 납품예정일 행으로 좁힌다(분할 이동 후 칩 단위 적용). null 이면 그대로. */
    private static List<Product> scopeByDeliveryScheduledDate(List<Product> group, LocalDate dsd) {
        if (dsd == null) return group;
        return group.stream().filter(p -> dsd.equals(p.getDeliveryScheduledDate())).toList();
    }

    /** notes 끝에 한 줄 append(비어 있으면 그 줄로 시작). */
    private static void appendNote(Product p, String line) {
        String cur = p.getNotes();
        p.setNotes(cur == null || cur.isBlank() ? line : cur + "\n" + line);
    }

    /** 현재 로그인 사용자 이름(감사/이력 메모용). SecurityContext 없으면 "시스템". */
    private String currentActorName() {
        try {
            AppUser actor = UserPermissionPolicy.currentUser();
            return actor != null ? actor.getUserName() : "시스템";
        } catch (RuntimeException ignored) {
            return "시스템";
        }
    }

    /**
     * (구) DELIVERED → DONE 전이. 상태 흐름 개편으로 '완료(DONE)' 단계는 제거됐다.
     * 레거시/외부 호출 호환을 위해 메서드는 남겨두되, 더 이상 정상 흐름에서 호출하지 않는다.
     * 호출되면 납품완료가 최종임을 안내한다.
     */
    @Transactional
    public ProductDto complete(Long id) {
        throw new IllegalStateException(
                "‘납품완료’가 최종 단계예요. 더 이상 진행할 단계가 없습니다.");
    }

    /**
     * QC 스크립트에서 수집한 부품 시리얼 번호를 저장하고,
     * 저장 완료 시 제품 상태를 COMPLETED 로 자동 전환합니다.
     *
     * Phase 3:
     *   * 메인보드 시리얼 / 시스템 UUID / 원본파일명 저장
     *   * 조립 담당자 동기화 (assembleUserId / assembleUserName)
     *   * 부품 시리얼 필드명 (hardwareSerialNo / slotPosition / companyAssetTag) 적용
     */
    @Transactional
    public ProductDto applyQcSerials(String productCode, QcSerialsRequest request) {
        Product product = productRepository.findByProductCode(productCode)
                .orElseThrow(() -> new ResourceNotFoundException("Product (code=" + productCode + ")", -1L));

        if (request.serials() == null || request.serials().isEmpty()) {
            throw new IllegalArgumentException("시리얼 목록이 비어있습니다.");
        }

        // 담당자 동기화: ID 우선, 없으면 이름 조회 (등록된 AppUser 아니면 건너뜀)
        if (request.salesOwnerUserId() != null) {
            product.setSalesOwner(findUser(request.salesOwnerUserId()));
        } else if (hasText(request.salesOwnerName())) {
            findUserByNameOptional(request.salesOwnerName())
                    .ifPresent(product::setSalesOwner);
        }
        if (request.qcUserId() != null) {
            product.setQcUser(findUser(request.qcUserId()));
        } else if (hasText(request.qcUserName())) {
            findUserByNameOptional(request.qcUserName())
                    .ifPresent(product::setQcUser);
        }
        if (request.assembleUserId() != null) {
            product.setAssembleUser(findUser(request.assembleUserId()));
        } else if (hasText(request.assembleUserName())) {
            findUserByNameOptional(request.assembleUserName())
                    .ifPresent(product::setAssembleUser);
        }
        // 조립자가 지정됐는데 조립 시점이 비어 있으면 now 로 채운다(이미 값 있으면 보존).
        syncAssembledAt(product);

        // 핵심 식별키 3종: 값이 들어오면 덮어쓰기 (공란이면 유지)
        if (hasText(request.systemSerialNo())) {
            product.setSystemSerialNo(normalizeText(request.systemSerialNo()));
        }
        if (hasText(request.mainboardSerialNo())) {
            product.setMainboardSerialNo(normalizeText(request.mainboardSerialNo()));
        }
        if (hasText(request.systemUuid())) {
            product.setSystemUuid(normalizeText(request.systemUuid()));
        }
        if (hasText(request.sourceFileName())) {
            product.setSourceFileName(normalizeText(request.sourceFileName()));
        }

        for (QcSerialsRequest.QcPartSerial qcSerial : request.serials()) {
            if (!hasText(qcSerial.hardwareSerialNo()) && !hasText(qcSerial.deviceName())) {
                continue;
            }

            String targetCategory = qcSerial.category() == null
                    ? "other"
                    : qcSerial.category().trim().toLowerCase();
            ProductPart targetPart = product.getParts().stream()
                    .filter(pp -> targetCategory.equals(pp.getCategorySnapshot()))
                    .filter(pp -> qcSerial.slotPosition() == null || pp.getSerials().stream()
                            .noneMatch(s -> qcSerial.slotPosition().equalsIgnoreCase(s.getSlotPosition())))
                    .findFirst()
                    .orElse(null);

            if (targetPart == null) {
                targetPart = product.getParts().stream()
                        .filter(pp -> targetCategory.equals(pp.getCategorySnapshot()))
                        .findFirst()
                        .orElse(null);
            }

            if (targetPart == null) {
                continue;
            }

            ProductPartSerial serial = new ProductPartSerial();
            serial.setProductPart(targetPart);
            serial.setHardwareSerialNo(normalizeText(qcSerial.hardwareSerialNo()));
            serial.setCompanyAssetTag(normalizeText(qcSerial.companyAssetTag()));
            serial.setSlotPosition(normalizeText(qcSerial.slotPosition()));
            serial.setDeviceName(normalizeText(qcSerial.deviceName()));
            targetPart.getSerials().add(serial);
        }

        // QC완료 확정. 새로 QC완료되는 건은 곧장 '납품대기'(DELIVERY_PENDING)로 자동 전환해
        // 납품팀 대기열로 넘긴다(생산실 → 납품팀 핸드오프). qcConfirmedAt 으로 QC완료 시점은 보존되어
        // 단계 표시줄에서 'QC완료'가 통과 처리된다. (레거시 COMPLETED 건은 이 경로를 안 타므로 불변)
        product.setQcConfirmedAt(LocalDateTime.now());
        product.setStatus(ProductStatus.DELIVERY_PENDING);
        chainToInDeliveryIfAssigned(product); // 담당자가 미리 지정돼 있으면 곧장 '납품중'까지 이어 전진.

        return toDto(productRepository.save(product));
    }

    /**
     * 비파괴 하드웨어 시리얼 보강(enrichment).
     * 운영자가 납품이력 화면에서 이미 납품완료/납품중인 서버에 QC txt 를 드롭해
     * 하드웨어 시리얼·식별키만 채워넣는 별도 경로다.
     *
     * <p>{@link #applyQcSerials} 와의 차이:
     * <ul>
     *   <li><b>상태 머신을 절대 건드리지 않는다</b> — status / qcConfirmedAt / qcUser /
     *       salesOwner / assembleUser / assembledAt 를 일절 변경하지 않는다.
     *       (txt 의 manager/sales 이름은 무시 — 이미 납품된 서버의 담당자를 덮어쓰면 안 됨.)</li>
     *   <li>부품 시리얼은 <b>slotPosition 기준 멱등 upsert</b> — 같은 txt 를 다시 드롭해도
     *       기존 행을 갱신할 뿐 중복 추가하지 않는다.</li>
     *   <li>serials 가 비어 있어도 예외를 던지지 않는다(식별키만 채우는 경우 허용).</li>
     * </ul>
     */
    @Transactional
    public ProductDto applyHardwareSerials(String productCode, QcSerialsRequest request) {
        Product product = productRepository.findByProductCode(productCode)
                .orElseThrow(() -> new ResourceNotFoundException("Product (code=" + productCode + ")", -1L));

        // 핵심 식별키 3종 + 원본파일명: 값이 들어오면 덮어쓰기 (공란이면 유지)
        if (hasText(request.systemSerialNo())) {
            product.setSystemSerialNo(normalizeText(request.systemSerialNo()));
        }
        if (hasText(request.mainboardSerialNo())) {
            product.setMainboardSerialNo(normalizeText(request.mainboardSerialNo()));
        }
        if (hasText(request.systemUuid())) {
            product.setSystemUuid(normalizeText(request.systemUuid()));
        }
        if (hasText(request.sourceFileName())) {
            product.setSourceFileName(normalizeText(request.sourceFileName()));
        }

        // 부품 시리얼: slotPosition 기준 멱등 upsert. serials 가 null/빈 목록이면 식별키만 채우고 끝낸다.
        int skipped = 0;
        if (request.serials() != null) {
            for (QcSerialsRequest.QcPartSerial qcSerial : request.serials()) {
                if (!hasText(qcSerial.hardwareSerialNo()) && !hasText(qcSerial.deviceName())) {
                    continue;
                }

                String targetCategory = qcSerial.category() == null
                        ? "other"
                        : qcSerial.category().trim().toLowerCase();

                // 카테고리(소문자 트림)로 매칭되는 ProductPart 를 찾는다.
                ProductPart targetPart = product.getParts().stream()
                        .filter(pp -> targetCategory.equals(pp.getCategorySnapshot()))
                        .findFirst()
                        .orElse(null);

                if (targetPart == null) {
                    // 매칭되는 카테고리 부품이 없으면 스킵(applyQcSerials 와 동일).
                    skipped++;
                    continue;
                }

                // slotPosition 이 있으면 동일 슬롯(대소문자 무시) 행을 찾아 갱신, 없으면 새로 추가.
                ProductPartSerial existing = null;
                if (hasText(qcSerial.slotPosition())) {
                    existing = targetPart.getSerials().stream()
                            .filter(s -> qcSerial.slotPosition().equalsIgnoreCase(s.getSlotPosition()))
                            .findFirst()
                            .orElse(null);
                }

                if (existing != null) {
                    // 멱등 upsert: 기존 행 갱신(새 행 추가 금지). 들어온 값이 있을 때만 덮어쓴다.
                    if (hasText(qcSerial.hardwareSerialNo())) {
                        existing.setHardwareSerialNo(normalizeText(qcSerial.hardwareSerialNo()));
                    }
                    if (hasText(qcSerial.deviceName())) {
                        existing.setDeviceName(normalizeText(qcSerial.deviceName()));
                    }
                    if (hasText(qcSerial.companyAssetTag())) {
                        existing.setCompanyAssetTag(normalizeText(qcSerial.companyAssetTag()));
                    }
                } else {
                    ProductPartSerial serial = new ProductPartSerial();
                    serial.setProductPart(targetPart);
                    serial.setHardwareSerialNo(normalizeText(qcSerial.hardwareSerialNo()));
                    serial.setCompanyAssetTag(normalizeText(qcSerial.companyAssetTag()));
                    serial.setSlotPosition(normalizeText(qcSerial.slotPosition()));
                    serial.setDeviceName(normalizeText(qcSerial.deviceName()));
                    targetPart.getSerials().add(serial);
                }
            }
        }

        if (skipped > 0) {
            log.info("[hardware-serials] product={} 매칭 부품 없어 스킵된 시리얼 {}건", productCode, skipped);
        }

        // 수집 사양(collectedSpec): 값이 들어오면 verbatim 저장 + 수집 시각 기록(공란이면 유지).
        // 백엔드는 JSON 을 파싱하지 않고 문자열 그대로 보관한다. 상태/담당자/QC 와 무관.
        if (hasText(request.collectedSpec())) {
            product.setCollectedSpec(request.collectedSpec());
            product.setCollectedSpecAt(LocalDateTime.now());
        }
        // 수집 사양 원본 txt(collectedSpecRaw): 값이 들어오면 원문 그대로 저장(공란이면 유지).
        // collectedSpecAt 은 위 collectedSpec 쪽에서 now 로 찍히므로 별도 시각 기록 불필요.
        if (hasText(request.collectedSpecRaw())) {
            product.setCollectedSpecRaw(request.collectedSpecRaw());
        }

        // 상태 머신 미변경: status / qcConfirmedAt / 담당자 모두 그대로 둔다.
        return toDto(productRepository.save(product));
    }

    /**
     * "이번 주 QC 확인" 체크박스 액션 — 시리얼 입력 없이 체크 한 번으로 QC완료 처리한다.
     *
     * <p><b>기록과 전이를 분리한다.</b> 주간 보드는 "상태와 무관한 독립 마일스톤 뷰"
     * (qcDone = qcConfirmedAt != null)인데, 예전엔 PENDING 이 아니면 통째로 스킵해서
     * 상태가 먼저 지나간 건(수동 전이·조기 배정 등)은 체크가 영영 안 찍혔다 —
     * 200 인데 화면 반영이 안 되던 원인.
     *
     * <p>각 productId 에 대해:
     *   * 기록 — qcConfirmedAt 이 비어 있으면 상태와 무관하게 qcUser/qcConfirmedAt 을 찍는다.
     *     이미 기록된 건은 스킵(원기록 보존 — 여러 사람이 동시에 체크해도 안전). CANCELED 도 스킵.
     *   * 전이 — status 가 PENDING(QC대기) 일 때만 DELIVERY_PENDING(배정 대기)으로 보낸다(기존 그대로).
     *
     * <p>권한 게이트 없음 — 인증된 사용자 누구나 체크할 수 있다(생산팀 정책). currentUserId 는
     * 컨트롤러에서 resolveCurrentUserId(authentication) 로 넘어온 로그인 사용자 id.
     *
     * @return 실제로 QC 기록이 찍힌 제품 건수 (전이 건수가 아님)
     */
    @Transactional
    public int completeQc(List<Long> productIds, Long currentUserId) {
        if (productIds == null || productIds.isEmpty()) {
            return 0;
        }
        AppUser qcUser = findUser(currentUserId);
        List<Product> products = productRepository.findAllById(productIds);
        int updated = 0;
        for (Product product : products) {
            // 기록 스킵 조건은 "이미 기록됨/취소됨"뿐 — 상태는 전이에만 관여한다.
            if (product.getQcConfirmedAt() != null || product.getStatus() == ProductStatus.CANCELED) {
                continue;
            }
            product.setQcUser(qcUser);
            product.setQcConfirmedAt(LocalDateTime.now());
            updated++;
            // 전이는 QC대기(PENDING) 건만. 이미 다른 단계로 지나간 건은 기록만 남기고 상태는 존중.
            if (product.getStatus() == ProductStatus.PENDING) {
                // QC완료 처리. 납품 담당자(기술지원팀)를 미리 지정해 둔 건은 곧장 '납품중'으로 보낸다
                // (담당자 먼저 지정 → QC완료 = 납품중). 담당자가 없으면 '배정 대기'에 머문다(지금까지의 기본).
                product.setStatus(ProductStatus.DELIVERY_PENDING);
                chainToInDeliveryIfAssigned(product);
            }
        }
        productRepository.saveAll(products);
        return updated;
    }

    /**
     * "이번 주 조립할 건" 셀프 클레임 액션 — 콤보박스 없이 SN 클릭 한 번으로 로그인 사용자를 조립자로 기록한다.
     *
     * <p>각 productId 에 대해 조립자(assembleUser) 가 아직 비어 있는(== null) 것만 현재 사용자로 지정한다.
     * 이미 조립자가 있는 건은 무해하게 스킵된다(남의 클레임 덮어쓰기 방지 — completeQc 의 'PENDING 아니면 스킵'과 동일한 무해 스킵).
     * 조립자는 5단계 상태머신과 무관하므로 <b>상태/납품담당자/qc 등 다른 필드는 절대 건드리지 않는다</b>(전이 없음).
     *
     * <p>권한 게이트 없음 — 인증된 사용자 누구나 호출할 수 있다(생산팀 정책). currentUserId 는
     * 컨트롤러에서 resolveCurrentUserId(authentication) 로 넘어온 로그인 사용자 id.
     *
     * @return 실제로 조립자가 기록된(=비어 있던) 제품 건수
     */
    @Transactional
    public int claimAssemble(List<Long> productIds, Long currentUserId) {
        if (productIds == null || productIds.isEmpty()) {
            return 0;
        }
        AppUser actor = findUser(currentUserId);
        List<Product> products = productRepository.findAllById(productIds);
        int updated = 0;
        for (Product product : products) {
            if (product.getAssembleUser() != null) {
                continue; // 이미 조립자가 있음 — 스킵(무해, 남의 클레임 보존)
            }
            product.setAssembleUser(actor);
            product.setAssembledAt(LocalDateTime.now()); // 조립자 기록과 함께 조립 시점 기록(독립 마일스톤).
            // 조립자가 새로 기록되며 qcUser 까지 채워졌고 현재 단계가 배정 대기 이전이면 자동으로 배정 대기로 전진.
            // (조립자 자체는 상태머신과 무관하지만, qc+조립 충족은 핸드오프 준비 완료를 뜻한다.)
            // 이후 단계/종결 상태면 화이트리스트에서 빠져 무해 no-op — 되돌림 없음.
            autoAdvanceToDeliveryPendingIfReady(product);
            updated++;
        }
        productRepository.saveAll(products);
        return updated;
    }

    /**
     * 등록/수정 경로용 — 조립자(assembleUser) 가 지정돼 있는데 조립 시점(assembledAt) 이 비어 있으면 now 로 채운다.
     * 이미 값이 있으면 보존하고, 조립자가 없으면 손대지 않는다(null 유지). 상태/qc 등 다른 필드는 건드리지 않는다.
     */
    private void syncAssembledAt(Product product) {
        if (product.getAssembleUser() != null && product.getAssembledAt() == null) {
            product.setAssembledAt(LocalDateTime.now());
        }
    }

    /**
     * 자동전환 허용 출발 상태(화이트리스트). DELIVERY_PENDING "이전" 단계만 자동으로
     * 배정 대기로 전진시킨다. enum ordinal 비교는 쓰지 않는다 —
     * DONE/FAILED/CANCELED 는 enum 선언 순서상 DELIVERY_PENDING 뒤에 있지만 상태머신 바깥의
     * 종결 상태라, ordinal 로 "이전" 을 판정하면 이들을 잘못 포함/제외할 위험이 있다.
     * 명시적 화이트리스트로 "QC대기·QC완료에서만 전진"을 못박는다.
     */
    private static final Set<ProductStatus> AUTO_ADVANCE_FROM =
            EnumSet.of(ProductStatus.PENDING, ProductStatus.COMPLETED);

    /**
     * QC담당자(qcUser)와 조립자(assembleUser)가 둘 다 채워졌을 때, 현재 단계가
     * 배정 대기(DELIVERY_PENDING) "이전" 단계(QC대기·QC완료)이면 자동으로 배정 대기로 전진시킨다.
     *
     * <p><b>되돌림(regress) 절대 금지 — 전진 전용.</b> 이미 IN_DELIVERY/DELIVERED 등 이후 단계이거나
     * FAILED/CANCELED/DONE 종결 상태면 화이트리스트({@link #AUTO_ADVANCE_FROM})에 없으므로 무해 no-op.
     * 이미 DELIVERY_PENDING 인 건도 화이트리스트에 없어 그대로 둔다(중복 전이 없음).
     *
     * <p>두 담당자가 모두 채워진 시점은 "생산실 핸드오프 준비 완료"를 뜻하므로, applyQcSerials 가
     * 시리얼 입력으로 QC완료를 확정할 때와 동일하게 납품팀 대기열(배정 대기)로 올린다. 자동 전진 시
     * QC완료 시점(qcConfirmedAt)이 비어 있으면 now 로 채워 단계 표시줄에서 'QC완료'가 통과 처리되게 한다
     * (이미 값이 있으면 보존 — 과하게 건드리지 않음).
     */
    private void autoAdvanceToDeliveryPendingIfReady(Product product) {
        if (product.getQcUser() == null || product.getAssembleUser() == null) {
            return; // 둘 중 하나라도 비면 전진하지 않는다.
        }
        if (!AUTO_ADVANCE_FROM.contains(product.getStatus())) {
            return; // 배정 대기 이전 단계가 아니면(이후 단계·종결 상태) 절대 되돌리지 않는다.
        }
        if (product.getQcConfirmedAt() == null) {
            product.setQcConfirmedAt(LocalDateTime.now()); // QC완료 시점 정합(기존 값은 보존).
        }
        product.setStatus(ProductStatus.DELIVERY_PENDING);
        chainToInDeliveryIfAssigned(product); // 담당자가 미리 있으면 배정 대기에서 멈추지 않고 '납품중'까지.
    }

    /**
     * 배정 대기(DELIVERY_PENDING) 도달 직후, 주 담당자(deliveredByUser)가 이미 지정돼 있으면
     * 곧장 IN_DELIVERY(납품중)로 이어 전진하고 달력 표시(deliveryAssignee)·지정시각을 동기화한다.
     * 담당자가 없으면 no-op(배정 대기에 머문다). QC완료→배정 대기 전환이 일어나는 모든 경로
     * (autoAdvance/applyQcSerials/completeQc)가 공유해 "담당자 먼저 지정 → QC완료 = 납품중" 을 일관 적용.
     * 전진 단일방향 — 이미 IN_DELIVERY 등 이후 단계면 조건 불충족으로 손대지 않는다.
     */
    private void chainToInDeliveryIfAssigned(Product product) {
        if (product.getStatus() == ProductStatus.DELIVERY_PENDING
                && product.getDeliveredByUser() != null) {
            product.setDeliveryAssignee(product.getDeliveredByUser());
            product.setDeliveryAssignedAt(LocalDateTime.now());
            product.setStatus(ProductStatus.IN_DELIVERY);
        }
    }

    @Transactional
    public void patchPartCategory(Long productPartId, PartCategoryPatch patch) {
        ProductPart pp = productPartRepository.findById(productPartId)
                .orElseThrow(() -> new ResourceNotFoundException("ProductPart", productPartId));
        pp.setCategorySnapshot(patch.category() == null ? "other" : patch.category().trim().toLowerCase());
        productPartRepository.save(pp);
    }

    private Product getProduct(Long id) {
        return productRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Product", id));
    }

    private void apply(Product entity, ProductDto dto) {
        if (hasText(dto.productCode())) {
            entity.setProductCode(dto.productCode().trim());
        } else if (!hasText(entity.getProductCode())) {
            throw new IllegalArgumentException("productCode is required (라벨 코드가 필요합니다)");
        }
        entity.setProductName(dto.productName());
        entity.setManufacturerName(normalizeText(dto.manufacturerName()));
        Customer customer = findCustomer(dto.customerId());
        entity.setCustomer(customer);
        // endUserCustomerId 가 null 이면 직거래로 간주하고 customer 와 동일하게 매핑
        entity.setEndUser(dto.endUserCustomerId() != null
                ? findCustomerOptional(dto.endUserCustomerId())
                : customer);
        entity.setSite(resolveSite(dto.siteId(), dto.customerId()));
        entity.setSalesOwner(findUser(dto.salesOwnerUserId()));
        entity.setQcUser(findUser(dto.qcUserId()));
        entity.setAssembleUser(findUser(dto.assembleUserId()));
        // 조립자가 지정됐는데 조립 시점이 비어 있으면 now 로 채운다(이미 값 있으면 보존, 조립자 없으면 그대로 null).
        syncAssembledAt(entity);
        entity.setShipDate(dto.shipDate());
        entity.setMaintenancePeriodMonths(sanitizeMaintenancePeriod(dto.maintenancePeriodMonths()));
        entity.setMaintenanceEndDate(resolveMaintenanceEndDate(
                dto.shipDate(),
                entity.getMaintenancePeriodMonths(),
                dto.maintenanceEndDate()
        ));
        entity.setProductQty(sanitizeQuantity(dto.productQty()));
        entity.setSystemSerialNo(normalizeText(dto.systemSerialNo()));
        entity.setMainboardSerialNo(normalizeText(dto.mainboardSerialNo()));
        entity.setSystemUuid(normalizeText(dto.systemUuid()));
        entity.setSourceFileName(normalizeText(dto.sourceFileName()));
        entity.setDocumentNo(normalizeText(dto.documentNo()));
        entity.setCompanyAssetTag(normalizeText(dto.companyAssetTag()));
        if (dto.revisionId() != null) {
            entity.setRevisionId(dto.revisionId());
        }
        if (hasText(dto.isLatest())) {
            entity.setIsLatest(dto.isLatest().trim());
        }
        entity.setQcConfirmedAt(resolveQcConfirmedAt(entity, dto.qcUserId(), dto.qcConfirmedAt()));
        entity.setNotes(dto.notes());
        entity.setStatus(dto.status() != null ? dto.status() : ProductStatus.PENDING);
        if (hasText(dto.cancelReason())) {
            entity.setCancelReason(dto.cancelReason().trim());
        }
        applyDeliveryType(entity, dto.deliveryType(), dto.bmtStatus(), dto.bmtRecoveredDate());
        // 완본체 플래그만 여기서 반영. PDF 첨부 자체는 별도 endpoint(POST /api/products/group/pdf)에서
        // 그룹 단위로 한 번에 부착되므로 finishedUnitPdf 는 여기서 건드리지 않는다.
        if (dto.isFinishedUnit() != null) {
            entity.setFinishedUnit(dto.isFinishedUnit());
        }
        if (dto.isAdditional() != null) {
            entity.setAdditional(dto.isAdditional());
        }
        if (dto.isDirectDelivery() != null) {
            entity.setDirectDelivery(dto.isDirectDelivery());
        }
        // 직접납품이면 라벨/시리얼 원천 제거 — 신규는 안 붙고, 수정으로 켜면 기존 값도 비움
        if (entity.isDirectDelivery()) {
            entity.setProductCode(null);
            entity.setSystemSerialNo(null);
        }
        if (dto.parts() != null) {
            replaceParts(entity, dto.parts());
        }
        // QC담당자+조립자가 둘 다 채워졌고 현재 단계가 배정 대기 이전이면 자동으로 배정 대기로 전진.
        // status 가 위에서 확정된(또는 dto 로 지정된) 뒤에 호출 — 되돌림 없는 전진 전용 가드.
        autoAdvanceToDeliveryPendingIfReady(entity);
    }

    /**
     * 납품 유형/BMT 상태를 반영한다.
     *   - SALE 이면 BMT 관련 필드는 모두 비운다.
     *   - BMT 이면 bmtStatus 가 없을 때 DEPLOYED(납품중) 로 초기화한다 (기존 값 보존 우선).
     * 실제 회수 처리(상태→RECOVERED + 회수일)는 전용 엔드포인트에서 수행하므로 여기선 초기화만 담당.
     */
    private void applyDeliveryType(Product entity, DeliveryType deliveryType, BmtStatus bmtStatus, LocalDate recoveredDate) {
        DeliveryType resolved = deliveryType != null ? deliveryType : DeliveryType.SALE;
        entity.setDeliveryType(resolved);
        if (resolved == DeliveryType.BMT) {
            BmtStatus resolvedStatus = bmtStatus != null
                    ? bmtStatus
                    : (entity.getBmtStatus() != null ? entity.getBmtStatus() : BmtStatus.DEPLOYED);
            entity.setBmtStatus(resolvedStatus);
            entity.setBmtRecoveredDate(resolvedStatus == BmtStatus.RECOVERED ? recoveredDate : null);
        } else {
            entity.setBmtStatus(null);
            entity.setBmtRecoveredDate(null);
        }
    }

    private void replaceParts(Product product, List<ProductPartDto> productPartDtos) {
        product.getParts().clear();
        if (productPartDtos == null || productPartDtos.isEmpty()) {
            return;
        }

        for (ProductPartDto productPartDto : productPartDtos) {
            Part part = partRepository.findById(productPartDto.partId())
                    .orElseThrow(() -> new ResourceNotFoundException("Part", productPartDto.partId()));

            ProductPart productPart = new ProductPart();
            productPart.setProduct(product);
            productPart.setPart(part);
            productPart.setCategorySnapshot(productPartDto.category() != null ? productPartDto.category() : part.getCategory());
            productPart.setPartNameSnapshot(part.getPartName());
            productPart.setRequiredQty(defaultInteger(productPartDto.requiredQty(), 1));
            replacePartSerials(productPart, productPartDto.serials());
            product.getParts().add(productPart);
        }
    }

    private void replacePartSerials(ProductPart productPart, List<ProductPartSerialDto> serialDtos) {
        productPart.getSerials().clear();
        if (serialDtos == null || serialDtos.isEmpty()) {
            return;
        }

        for (ProductPartSerialDto serialDto : serialDtos) {
            if (serialDto == null) {
                continue;
            }

            if (!hasText(serialDto.hardwareSerialNo())
                    && !hasText(serialDto.companyAssetTag())
                    && !hasText(serialDto.slotPosition())
                    && !hasText(serialDto.deviceName())
                    && !hasText(serialDto.notes())) {
                continue;
            }

            ProductPartSerial serial = new ProductPartSerial();
            serial.setProductPart(productPart);
            serial.setHardwareSerialNo(normalizeText(serialDto.hardwareSerialNo()));
            serial.setCompanyAssetTag(normalizeText(serialDto.companyAssetTag()));
            serial.setSlotPosition(normalizeText(serialDto.slotPosition()));
            serial.setDeviceName(normalizeText(serialDto.deviceName()));
            serial.setNotes(normalizeText(serialDto.notes()));
            productPart.getSerials().add(serial);
        }
    }

    private ProductDto toDto(Product entity) {
        return new ProductDto(
                entity.getId(),
                entity.getProductCode(),
                entity.getProductName(),
                entity.getManufacturerName(),
                entity.getCustomer() != null ? entity.getCustomer().getId() : null,
                entity.getCustomer() != null ? entity.getCustomer().getCustomerName() : null,
                entity.getEndUser() != null ? entity.getEndUser().getId() : null,
                entity.getEndUser() != null ? entity.getEndUser().getCustomerName() : null,
                entity.getSite() != null ? entity.getSite().getId() : null,
                entity.getSite() != null ? entity.getSite().getSiteName() : null,
                entity.getSite() != null ? entity.getSite().getRegion() : null,
                entity.getShipDate(),
                entity.getMaintenancePeriodMonths(),
                entity.getMaintenanceEndDate(),
                entity.getProductQty(),
                entity.getNotes(),
                entity.getStatus(),
                entity.getCreatedAt(),
                entity.getUpdatedAt(),
                entity.getParts().stream().map(this::toDto).toList(),
                entity.getSystemSerialNo(),
                entity.getSalesOwner() != null ? entity.getSalesOwner().getId() : null,
                entity.getSalesOwner() != null ? entity.getSalesOwner().getUserName() : null,
                entity.getQcUser() != null ? entity.getQcUser().getId() : null,
                entity.getQcUser() != null ? entity.getQcUser().getUserName() : null,
                entity.getAssembleUser() != null ? entity.getAssembleUser().getId() : null,
                entity.getAssembleUser() != null ? entity.getAssembleUser().getUserName() : null,
                entity.getDeliveredByUser() != null ? entity.getDeliveredByUser().getId() : null,
                entity.getDeliveredByUser() != null ? entity.getDeliveredByUser().getUserName() : null,
                entity.getDeliveredConfirmedByUser() != null ? entity.getDeliveredConfirmedByUser().getId() : null,
                entity.getDeliveredConfirmedByUser() != null ? entity.getDeliveredConfirmedByUser().getUserName() : null,
                entity.getQcConfirmedAt(),
                entity.getDeliveryAssignee() != null ? entity.getDeliveryAssignee().getId() : null,
                entity.getDeliveryAssignee() != null ? entity.getDeliveryAssignee().getUserName() : null,
                entity.getDeliveryScheduledDate(),
                entity.getDeliveryAssignedAt(),
                entity.getDeliveredAt(),
                entity.getDoneAt(),
                entity.getDocumentNo(),
                entity.getCompanyAssetTag(),
                entity.getRevisionId(),
                entity.getIsLatest(),
                entity.getMainboardSerialNo(),
                entity.getSystemUuid(),
                entity.getSourceFileName(),
                entity.getCancelReason(),
                entity.isFinishedUnit(),
                entity.getFinishedUnitPdf() != null ? entity.getFinishedUnitPdf().getId() : null,
                entity.getFinishedUnitPdf() != null ? entity.getFinishedUnitPdf().getOriginalFileName() : null,
                entity.isAdditional(),
                entity.isDirectDelivery(),
                entity.isDeliveredByShipping(),
                entity.getDeliveryType(),
                entity.getBmtStatus(),
                entity.getBmtRecoveredDate(),
                entity.getCollectedSpec(),
                entity.getCollectedSpecAt(),
                entity.getCollectedSpecRaw()
        );
    }

    private ProductPartDto toDto(ProductPart productPart) {
        Part part = productPart.getPart();
        return new ProductPartDto(
                productPart.getId(),
                productPart.getProduct() != null ? productPart.getProduct().getId() : null,
                part != null ? part.getId() : null,
                productPart.getCategorySnapshot() != null ? productPart.getCategorySnapshot() : (part != null ? part.getCategory() : null),
                hasText(productPart.getPartNameSnapshot()) ? productPart.getPartNameSnapshot() : (part != null ? part.getPartName() : null),
                productPart.getRequiredQty(),
                productPart.getCreatedAt(),
                productPart.getSerials().stream().map(this::toDto).toList()
        );
    }

    private ProductPartSerialDto toDto(ProductPartSerial serial) {
        return new ProductPartSerialDto(
                serial.getId(),
                serial.getProductPart() != null ? serial.getProductPart().getId() : null,
                serial.getHardwareSerialNo(),
                serial.getCompanyAssetTag(),
                serial.getSlotPosition(),
                serial.getDeviceName(),
                serial.getNotes(),
                serial.getCreatedAt()
        );
    }

    private int defaultInteger(Integer value, int defaultValue) {
        return value != null ? value : defaultValue;
    }

    private int sanitizeQuantity(Integer value) {
        return value != null && value > 0 ? value : 1;
    }

    private Integer sanitizeMaintenancePeriod(Integer value) {
        if (value == null || value <= 0) {
            return null;
        }
        return Math.min(value, 240);
    }

    private java.time.LocalDate resolveMaintenanceEndDate(
            java.time.LocalDate shipDate,
            Integer maintenancePeriodMonths,
            java.time.LocalDate requestedEndDate
    ) {
        if (maintenancePeriodMonths != null && shipDate != null) {
            return shipDate.plusMonths(maintenancePeriodMonths);
        }
        return requestedEndDate;
    }

    private Customer findCustomer(Long id) {
        if (id == null) {
            throw new IllegalArgumentException("Customer id is required");
        }
        return customerRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Customer", id));
    }

    private Customer findCustomerOptional(Long id) {
        if (id == null) {
            return null;
        }
        return customerRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Customer", id));
    }

    private Site resolveSite(Long siteId, Long customerId) {
        if (siteId == null) {
            return null;
        }
        Site site = siteRepository.findById(siteId)
                .orElseThrow(() -> new ResourceNotFoundException("Site", siteId));
        if (customerId != null && site.getCustomer() != null
                && !customerId.equals(site.getCustomer().getId())) {
            throw new IllegalArgumentException("선택한 사이트가 고객사에 속해 있지 않습니다.");
        }
        return site;
    }

    private AppUser findUser(Long id) {
        if (id == null) {
            return null;
        }
        return appUserRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("AppUser", id));
    }

    private Optional<AppUser> findUserByNameOptional(String name) {
        if (!hasText(name)) {
            return Optional.empty();
        }
        return appUserRepository.findByUserNameIgnoreCase(name.trim());
    }

    private LocalDateTime resolveQcConfirmedAt(Product entity, Long qcUserId, LocalDateTime requestedQcConfirmedAt) {
        if (qcUserId == null) {
            return null;
        }
        if (requestedQcConfirmedAt != null) {
            return requestedQcConfirmedAt;
        }
        if (entity.getQcConfirmedAt() != null) {
            return entity.getQcConfirmedAt();
        }
        return LocalDateTime.now();
    }

    private boolean hasText(String value) {
        return value != null && !value.trim().isEmpty();
    }

    private String normalizeText(String value) {
        return hasText(value) ? value.trim() : null;
    }
}
