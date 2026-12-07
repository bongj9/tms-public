package tera.inventorysystemv2.service;

import java.util.ArrayList;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tera.inventorysystemv2.domain.AppUser;
import tera.inventorysystemv2.domain.Customer;
import tera.inventorysystemv2.domain.Part;
import tera.inventorysystemv2.domain.Product;
import tera.inventorysystemv2.domain.ProductPart;
import tera.inventorysystemv2.domain.ProductPartSerial;
import tera.inventorysystemv2.domain.Site;
import tera.inventorysystemv2.dto.ProductPartDto;
import tera.inventorysystemv2.dto.ProductPartSerialDto;
import tera.inventorysystemv2.dto.ProductRevisionCreateRequest;
import tera.inventorysystemv2.exception.ResourceNotFoundException;
import tera.inventorysystemv2.repository.AppUserRepository;
import tera.inventorysystemv2.repository.CustomerRepository;
import tera.inventorysystemv2.repository.PartRepository;
import tera.inventorysystemv2.repository.ProductRepository;
import tera.inventorysystemv2.repository.SiteRepository;

/**
 * 제품 스펙 변경 이력(Revision) 관리 서비스.
 *
 * === 핵심 4단계 플로우 (INSERT-not-UPDATE) ===
 *   1) 원본 조회  : documentNo + is_latest='Y' 로 현재 최신 row 를 찾는다.
 *   2) 원본 강등  : 원본의 is_latest 를 'N' 으로 바꾸고, UNIQUE 제약을 피하기 위해
 *                   productCode / companyAssetTag 에 "-r{revisionId}" 접미사를 붙여 보존한다.
 *                   ※ modifierUser 는 절대 건드리지 않는다 (과거 수정자 기록 보존).
 *   3) 딥카피     : 원본 스냅샷을 기반으로 새 Product 엔티티를 만들고 요청값으로 override 한다.
 *                   parts 는 payload.parts 가 null 이면 원본 BOM 을 그대로 복제, non-null 이면 교체한다.
 *   4) 신규 저장  : revision_id = 원본+1, is_latest='Y', modifierUser = 이번 개정을 수행한 사용자(currentUser).
 *                   INSERT 로 저장 → id 는 새로 발급 (과거 id 유지 X).
 *
 * 과거 N 로 강등된 row 는 감사용으로 DB 에 남아있고,
 * @SQLRestriction("status <> 'CANCELED'") 의 대상은 아니므로 이력 조회에 그대로 노출된다.
 */
@Service
@Transactional(readOnly = true)
public class ProductRevisionService {

    private static final String Y = "Y";
    private static final String N = "N";

    private final ProductRepository productRepository;
    private final AppUserRepository appUserRepository;
    private final CustomerRepository customerRepository;
    private final SiteRepository siteRepository;
    private final PartRepository partRepository;
    private final ProductService productService; // toDto 재사용은 하지 않지만, 향후 DTO 변환 일원화를 위해 의존성 주입만 열어둠

    public ProductRevisionService(
            ProductRepository productRepository,
            AppUserRepository appUserRepository,
            CustomerRepository customerRepository,
            SiteRepository siteRepository,
            PartRepository partRepository,
            ProductService productService
    ) {
        this.productRepository = productRepository;
        this.appUserRepository = appUserRepository;
        this.customerRepository = customerRepository;
        this.siteRepository = siteRepository;
        this.partRepository = partRepository;
        this.productService = productService;
    }

    /**
     * 개정 이력을 생성한다.
     *
     * @param documentNo     개정 대상 문서 번호 (원본 식별자)
     * @param request        변경할 스펙 (null 필드는 원본 값 승계)
     * @param modifierUserId 이번 개정을 수행하는 사용자 ID (NEW row 의 fk_modifier_user_id 에 매핑)
     * @return 새로 생성된 최신 Product 의 ID
     */
    @Transactional
    public Long createRevision(String documentNo, ProductRevisionCreateRequest request, Long modifierUserId) {
        if (!hasText(documentNo)) {
            throw new IllegalArgumentException("documentNo 가 비어있습니다.");
        }
        if (modifierUserId == null) {
            throw new IllegalArgumentException("modifierUserId 는 필수입니다. (개정 수행자 기록)");
        }

        AppUser modifier = appUserRepository.findById(modifierUserId)
                .orElseThrow(() -> new ResourceNotFoundException("AppUser", modifierUserId));

        // 1) 원본 조회
        Product original = productRepository
                .findByDocumentNoAndIsLatest(documentNo.trim(), Y)
                .orElseThrow(() -> new ResourceNotFoundException(
                        "최신 제품을 찾을 수 없습니다 (documentNo=" + documentNo + ", is_latest='Y')"));

        int originalRevision = original.getRevisionId() != null ? original.getRevisionId() : 0;
        String originalProductCode = original.getProductCode();
        String originalAssetTag    = original.getCompanyAssetTag();

        // 2) 원본 강등 (is_latest='N' + UNIQUE 충돌 회피를 위한 suffix 리네이밍)
        //    modifierUser 는 절대 건드리지 않음 (과거 수정자 기록 보존)
        original.setIsLatest(N);
        if (hasText(originalProductCode)) {
            original.setProductCode(truncate(originalProductCode + "-r" + originalRevision, 100));
        }
        if (hasText(originalAssetTag)) {
            original.setCompanyAssetTag(truncate(originalAssetTag + "-r" + originalRevision, 100));
        }
        productRepository.saveAndFlush(original); // UNIQUE 제약 해제를 위해 먼저 flush

        // 3) 딥카피 + 요청값 override
        Product revised = new Product();
        revised.setDocumentNo(original.getDocumentNo());
        revised.setRevisionId(originalRevision + 1);
        revised.setIsLatest(Y);

        // 원본이 가지고 있던 "깨끗한" 코드/태그를 NEW row 로 승계 (override 있으면 덮어씀)
        revised.setProductCode(originalProductCode);
        revised.setCompanyAssetTag(
                hasText(request.companyAssetTag()) ? request.companyAssetTag().trim() : originalAssetTag);

        revised.setProductName(firstNonBlank(request.productName(), original.getProductName()));
        revised.setManufacturerName(
                request.manufacturerName() != null ? request.manufacturerName().trim() : original.getManufacturerName());
        revised.setShipDate(request.shipDate() != null ? request.shipDate() : original.getShipDate());
        revised.setProductQty(request.productQty() != null ? request.productQty() : original.getProductQty());
        revised.setNotes(request.notes() != null ? request.notes() : original.getNotes());
        revised.setStatus(request.status() != null ? request.status() : original.getStatus());

        revised.setSystemSerialNo(coalesce(request.systemSerialNo(), original.getSystemSerialNo()));
        revised.setMainboardSerialNo(coalesce(request.mainboardSerialNo(), original.getMainboardSerialNo()));
        revised.setSystemUuid(coalesce(request.systemUuid(), original.getSystemUuid()));
        revised.setSourceFileName(coalesce(request.sourceFileName(), original.getSourceFileName()));

        // FK: 요청에 있으면 새로 로드, 없으면 원본의 엔티티 참조 그대로 재사용
        Customer revisedCustomer = request.customerId() != null
                ? requireCustomer(request.customerId())
                : original.getCustomer();
        revised.setCustomer(revisedCustomer);
        // endUser: 요청에 값이 있으면 해당 고객으로, 없으면 원본의 endUser 를 승계.
        // 단, 매출처(customerId) 가 바뀌었는데 원본의 endUser 가 바뀐 매출처와 다르면
        //   → 원본 endUser 가 유효한 별도 실사용자일 수 있으므로 그대로 승계.
        //   → endUser 가 아예 null 인 경우(레거시 데이터)는 신규 customer 로 폴백.
        if (request.endUserCustomerId() != null) {
            revised.setEndUser(requireCustomer(request.endUserCustomerId()));
        } else if (original.getEndUser() != null) {
            revised.setEndUser(original.getEndUser());
        } else {
            revised.setEndUser(revisedCustomer);
        }
        revised.setSite(request.siteId() != null
                ? requireSite(request.siteId())
                : original.getSite());
        revised.setSalesOwner(request.salesOwnerUserId() != null
                ? requireUser(request.salesOwnerUserId())
                : original.getSalesOwner());
        revised.setQcUser(request.qcUserId() != null
                ? requireUser(request.qcUserId())
                : original.getQcUser());
        revised.setAssembleUser(request.assembleUserId() != null
                ? requireUser(request.assembleUserId())
                : original.getAssembleUser());

        // qcConfirmedAt 은 개정 시점에 재QC 없이 복사 (필요 시 이후 QC 플로우가 덮어씀)
        revised.setQcConfirmedAt(original.getQcConfirmedAt());

        // ★ 핵심: 이번 개정 수행자 기록 — NEW row 에만 매핑
        revised.setModifierUser(modifier);

        // BOM: payload.parts 우선, 없으면 원본 BOM 딥카피
        if (request.parts() != null) {
            applyPartsFromPayload(revised, request.parts());
        } else {
            copyPartsFromOriginal(revised, original);
        }

        Product saved = productRepository.save(revised);
        return saved.getId();
    }

    // ── helpers ──────────────────────────────────────────────

    private void copyPartsFromOriginal(Product target, Product source) {
        for (ProductPart srcPart : source.getParts()) {
            ProductPart newPart = new ProductPart();
            newPart.setProduct(target);
            newPart.setPart(srcPart.getPart());
            newPart.setCategorySnapshot(srcPart.getCategorySnapshot());
            newPart.setPartNameSnapshot(srcPart.getPartNameSnapshot());
            newPart.setRequiredQty(srcPart.getRequiredQty() != null ? srcPart.getRequiredQty() : 1);

            List<ProductPartSerial> newSerials = new ArrayList<>();
            for (ProductPartSerial srcSerial : srcPart.getSerials()) {
                ProductPartSerial newSerial = new ProductPartSerial();
                newSerial.setProductPart(newPart);
                newSerial.setHardwareSerialNo(srcSerial.getHardwareSerialNo());
                newSerial.setCompanyAssetTag(srcSerial.getCompanyAssetTag());
                newSerial.setSlotPosition(srcSerial.getSlotPosition());
                newSerial.setDeviceName(srcSerial.getDeviceName());
                newSerial.setNotes(srcSerial.getNotes());
                newSerials.add(newSerial);
            }
            newPart.setSerials(newSerials);
            target.getParts().add(newPart);
        }
    }

    private void applyPartsFromPayload(Product target, List<ProductPartDto> partDtos) {
        for (ProductPartDto dto : partDtos) {
            if (dto == null || dto.partId() == null) {
                continue;
            }
            Part part = partRepository.findById(dto.partId())
                    .orElseThrow(() -> new ResourceNotFoundException("Part", dto.partId()));

            ProductPart pp = new ProductPart();
            pp.setProduct(target);
            pp.setPart(part);
            pp.setCategorySnapshot(dto.category() != null ? dto.category() : part.getCategory());
            pp.setPartNameSnapshot(part.getPartName());
            pp.setRequiredQty(dto.requiredQty() != null ? dto.requiredQty() : 1);

            List<ProductPartSerial> serials = new ArrayList<>();
            if (dto.serials() != null) {
                for (ProductPartSerialDto sDto : dto.serials()) {
                    if (sDto == null) continue;
                    ProductPartSerial s = new ProductPartSerial();
                    s.setProductPart(pp);
                    s.setHardwareSerialNo(trimOrNull(sDto.hardwareSerialNo()));
                    s.setCompanyAssetTag(trimOrNull(sDto.companyAssetTag()));
                    s.setSlotPosition(trimOrNull(sDto.slotPosition()));
                    s.setDeviceName(trimOrNull(sDto.deviceName()));
                    s.setNotes(trimOrNull(sDto.notes()));
                    serials.add(s);
                }
            }
            pp.setSerials(serials);
            target.getParts().add(pp);
        }
    }

    private AppUser requireUser(Long id) {
        return appUserRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("AppUser", id));
    }

    private Customer requireCustomer(Long id) {
        return customerRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Customer", id));
    }

    private Site requireSite(Long id) {
        return siteRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Site", id));
    }

    private static boolean hasText(String v) {
        return v != null && !v.trim().isEmpty();
    }

    private static String trimOrNull(String v) {
        return hasText(v) ? v.trim() : null;
    }

    private static String coalesce(String override, String fallback) {
        return hasText(override) ? override.trim() : fallback;
    }

    private static String firstNonBlank(String override, String fallback) {
        return hasText(override) ? override.trim() : fallback;
    }

    private static String truncate(String v, int max) {
        if (v == null) return null;
        return v.length() <= max ? v : v.substring(0, max);
    }
}
