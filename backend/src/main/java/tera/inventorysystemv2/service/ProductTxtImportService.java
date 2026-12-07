package tera.inventorysystemv2.service;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import tera.inventorysystemv2.domain.AppUser;
import tera.inventorysystemv2.domain.Customer;
import tera.inventorysystemv2.domain.Part;
import tera.inventorysystemv2.dto.ProductDto;
import tera.inventorysystemv2.dto.ProductImportPartPreviewDto;
import tera.inventorysystemv2.dto.ProductPartDto;
import tera.inventorysystemv2.dto.ProductPartSerialDto;
import tera.inventorysystemv2.dto.ProductTxtImportPreviewDto;
import tera.inventorysystemv2.repository.AppUserRepository;
import tera.inventorysystemv2.repository.CustomerRepository;
import tera.inventorysystemv2.repository.PartCategoryDefRepository;
import tera.inventorysystemv2.repository.PartRepository;

@Service
public class ProductTxtImportService {

    private static final DateTimeFormatter SHIP_DATE_FORMAT = DateTimeFormatter.ofPattern("yyyy-MM-dd");

    private static final Map<String, String> CUSTOMER_ALIAS_MAP = Map.of(
            "naraesoft", "나래소프트",
            "naraesoft(1)", "나래소프트",
            "naraesoft (1)", "나래소프트",
            "daongrid", "다온정보",
            "garam", "가람정보기술"
    );

    private final ProductService productService;
    private final CustomerRepository customerRepository;
    private final PartRepository partRepository;
    private final PartCategoryDefRepository partCategoryDefRepository;
    private final AppUserRepository appUserRepository;
    private final LabelService labelService;

    public ProductTxtImportService(
            ProductService productService,
            CustomerRepository customerRepository,
            PartRepository partRepository,
            PartCategoryDefRepository partCategoryDefRepository,
            AppUserRepository appUserRepository,
            LabelService labelService
    ) {
        this.productService = productService;
        this.customerRepository = customerRepository;
        this.partRepository = partRepository;
        this.partCategoryDefRepository = partCategoryDefRepository;
        this.appUserRepository = appUserRepository;
        this.labelService = labelService;
    }

    public ProductTxtImportPreviewDto preview(MultipartFile file, Long salesOwnerUserId) {
        ParsedTxtData parsed = parse(file, salesOwnerUserId);
        return toPreviewDto(parsed);
    }

    @Transactional
    public ProductDto importFile(MultipartFile file, Long salesOwnerUserId) {
        ParsedTxtData parsed = parse(file, salesOwnerUserId);

        Customer customer = parsed.customer()
                .orElseGet(() -> createCustomer(parsed.customerName()));

        List<ProductPartDto> productPartsWithSerials = parsed.parts().stream()
                .map(part -> {
                    Part matchedPart = resolvePart(part.category(), part.partName());
                    List<ProductPartSerialDto> serials = parsed.partSerials().stream()
                            .filter(s -> s.category().equals(part.category()) && s.partName().equals(part.partName()))
                            // ProductPartSerialDto(id, productPartId, hardwareSerialNo, companyAssetTag, slotPosition, deviceName, notes, createdAt)
                            .map(s -> new ProductPartSerialDto(null, null, s.serial(), null, s.slotName(), s.slotName(), null, null))
                            .toList();
                    return new ProductPartDto(
                            null,
                            null,
                            matchedPart.getId(),
                            matchedPart.getCategory(),
                            matchedPart.getPartName(),
                            part.quantity(),
                            null,
                            serials
                    );
                })
                .toList();

        List<ProductPartDto> productPartsNoSerials = productPartsWithSerials.stream()
                .map(pp -> new ProductPartDto(
                        pp.id(), pp.productId(), pp.partId(), pp.category(),
                        pp.partName(), pp.requiredQty(), pp.createdAt(), List.of()))
                .toList();

        AppUser salesOwner = parsed.salesOwner().orElse(null);
        AppUser qcUser = parsed.qcUser().orElse(null);

        int totalQty = parsed.productQty() != null && parsed.productQty() > 0 ? parsed.productQty() : 1;
        List<String> labelCodes = generateLabelCodes(parsed.shipDate(), parsed.internalSerialNo(), totalQty);

        ProductDto firstCreated = null;
        for (int i = 0; i < totalQty; i++) {
            String code = labelCodes.get(i);
            // 시리얼은 첫 레코드에만 귀속 (나머지는 라벨/시스템 껍데기만 생성)
            List<ProductPartDto> partsForThis = (i == 0) ? productPartsWithSerials : productPartsNoSerials;

            ProductDto createRequest = new ProductDto(
                    null,                               // id
                    code,                               // productCode
                    parsed.productName(),               // productName
                    parsed.manufacturerName(),          // manufacturerName
                    customer.getId(),                   // customerId
                    customer.getCustomerName(),         // customerName
                    null,                               // endUserCustomerId (null → 서버가 customer 로 폴백)
                    null,                               // endUserCustomerName
                    null,                               // siteId
                    null,                               // siteName
                    null,                               // siteRegion
                    parsed.shipDate(),                  // shipDate
                    null,                               // maintenancePeriodMonths
                    null,                               // maintenanceEndDate
                    1,                                  // productQty
                    buildImportNotes(parsed),           // notes
                    null,                               // status → 기본 PENDING
                    null,                               // createdAt
                    null,                               // updatedAt
                    partsForThis,                       // parts
                    i == 0 ? parsed.systemSerialNo() : null,                     // systemSerialNo
                    salesOwner != null ? salesOwner.getId() : null,              // salesOwnerUserId
                    salesOwner != null ? salesOwner.getUserName() : null,        // salesOwnerName
                    qcUser != null ? qcUser.getId() : null,                      // qcUserId
                    qcUser != null ? qcUser.getUserName() : null,                // qcUserName
                    null,                               // assembleUserId
                    null,                               // assembleUserName
                    null,                               // deliveredById
                    null,                               // deliveredByName
                    null,                               // deliveredConfirmedById
                    null,                               // deliveredConfirmedByName
                    null,                               // qcConfirmedAt
                    null,                               // deliveryAssigneeId
                    null,                               // deliveryAssigneeName
                    null,                               // deliveryScheduledDate (null → create() 가 shipDate 로 폴백)
                    null,                               // deliveryAssignedAt
                    null,                               // deliveredAt
                    null,                               // doneAt
                    null,                               // documentNo
                    null,                               // companyAssetTag
                    null,                               // revisionId (기본 0)
                    null,                               // isLatest (기본 'Y')
                    null,                               // mainboardSerialNo
                    null,                               // systemUuid
                    parsed.sourceFileName(),            // sourceFileName ← TXT 원본 파일명 전달
                    null,                               // cancelReason
                    null,                               // isFinishedUnit (기본 false, 완본체 아님)
                    null,                               // finishedUnitPdfId
                    null,                               // finishedUnitPdfOriginalFileName
                    null,                               // isAdditional (기본 false)
                    null,                               // isDirectDelivery (기본 false, 직접납품 아님)
                    null,                               // deliveredByShipping (기본 false, 배송 처리 아님)
                    null,                               // deliveryType (null → 서버가 SALE 로 폴백)
                    null,                               // bmtStatus
                    null,                               // bmtRecoveredDate
                    null,                               // collectedSpec (TXT import 경로에선 수집 사양 없음)
                    null,                               // collectedSpecAt
                    null                                // collectedSpecRaw (TXT import 경로에선 원본 보관 없음)
            );

            ProductDto created = productService.create(createRequest);
            if (firstCreated == null) {
                firstCreated = created;
            }
        }
        return firstCreated;
    }

    private List<String> generateLabelCodes(LocalDate shipDate, String fallbackInternalSerial, int quantity) {
        if (shipDate != null) {
            return labelService.preview(shipDate, quantity).labels();
        }
        String base = fallbackInternalSerial != null && !fallbackInternalSerial.isBlank()
                ? fallbackInternalSerial
                : "SYS-" + System.currentTimeMillis();
        if (quantity == 1) {
            return List.of(base);
        }
        List<String> codes = new ArrayList<>(quantity);
        for (int i = 1; i <= quantity; i++) {
            codes.add(base + "-" + i);
        }
        return codes;
    }

    private ProductTxtImportPreviewDto toPreviewDto(ParsedTxtData parsed) {
        AppUser salesOwner = parsed.salesOwner().orElse(null);
        AppUser qcUser = parsed.qcUser().orElse(null);

        return new ProductTxtImportPreviewDto(
                parsed.sourceFileName(),
                parsed.productName(),
                parsed.manufacturerName(),
                parsed.customerName(),
                parsed.customer().map(Customer::getId).orElse(null),
                parsed.internalSerialNo(),    // productCode (라벨코드 미리보기용)
                parsed.managerName(),
                qcUser != null ? qcUser.getId() : null,
                qcUser != null ? qcUser.getUserName() : null,
                salesOwner != null ? salesOwner.getId() : null,
                salesOwner != null ? salesOwner.getUserName() : null,
                parsed.shipDate(),
                parsed.productQty(),
                parsed.systemSerialNo(),
                parsed.parts().stream()
                        .map(part -> new ProductImportPartPreviewDto(
                                part.category(),
                                part.partName(),
                                part.quantity(),
                                part.matchedPart() != null ? part.matchedPart().getId() : null
                        ))
                        .toList(),
                parsed.warnings()
        );
    }

    private ParsedTxtData parse(MultipartFile file, Long salesOwnerUserId) {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("TXT 파일을 선택하세요.");
        }

        String content = readFile(file);
        Map<String, List<String>> sections = parseSections(content);

        Map<String, String> header = parseKvLines(sections.getOrDefault("HEADER", List.of()));
        Map<String, String> system = parseKvLines(sections.getOrDefault("SYSTEM", List.of()));

        String productName = header.getOrDefault("system_name", "UNKNOWN");
        String manufacturerName = header.getOrDefault("manufacturer", "TERA");
        String customerToken = header.getOrDefault("customer_name", "미분류");
        String internalSerialNo = header.get("internal_serial_no");
        String managerName = header.get("manager_name");
        String salesNameFromFile = header.get("sales_name");
        String shipDateStr = header.get("ship_date");
        int productQty = parseQty(header.getOrDefault("quantity", "1"));

        String systemSerialNo = system.get("system_serial");

        String normalizedCustomerName = resolveCustomerName(customerToken);
        Optional<Customer> customer = customerRepository.findFirstByCustomerNameIgnoreCaseOrderByIdAsc(normalizedCustomerName);
        Optional<AppUser> salesOwner = salesOwnerUserId != null
                ? appUserRepository.findById(salesOwnerUserId)
                : resolveSalesOwnerByName(salesNameFromFile);
        Optional<AppUser> qcUser = hasText(managerName)
                ? appUserRepository.findByInitialCodeIgnoreCase(managerName)
                : Optional.empty();

        LocalDate shipDate = parseShipDate(shipDateStr);

        List<ParsedPart> parsedParts = parseParts(sections.getOrDefault("PARTS", List.of()));
        List<ParsedPartSerial> parsedSerials = parsePartSerials(sections.getOrDefault("PART_SERIALS", List.of()));

        List<String> warnings = new ArrayList<>();
        if (customer.isEmpty()) {
            warnings.add("등록되지 않은 고객사라서 저장 시 새 고객사로 생성됩니다.");
        }
        if (qcUser.isEmpty()) {
            warnings.add("QC 이니셜과 일치하는 사용자가 없어 QC 담당자는 비워집니다.");
        }
        if (salesOwner.isEmpty()) {
            warnings.add("영업 담당자를 식별하지 못했습니다. (sales_name 또는 salesOwnerUserId를 확인하세요)");
        }
        if (shipDate == null) {
            warnings.add("파일에서 출고일을 읽지 못했습니다.");
        }
        if (parsedParts.isEmpty()) {
            warnings.add("파일에서 부품 정보를 읽지 못했습니다. [PARTS] 섹션을 확인하세요.");
        }

        return new ParsedTxtData(
                sanitizeFileName(file.getOriginalFilename()),
                productName,
                manufacturerName,
                normalizedCustomerName,
                customer,
                internalSerialNo,
                managerName,
                salesOwner,
                qcUser,
                shipDate,
                productQty,
                systemSerialNo,
                parsedParts,
                parsedSerials,
                warnings
        );
    }

    // ── 섹션 파싱 ──────────────────────────────────────────────

    private Map<String, List<String>> parseSections(String content) {
        Map<String, List<String>> sections = new LinkedHashMap<>();
        String currentSection = null;

        for (String rawLine : content.split("\n")) {
            String line = rawLine.trim();
            if (line.startsWith("[") && line.endsWith("]")) {
                currentSection = line.substring(1, line.length() - 1).toUpperCase();
                sections.put(currentSection, new ArrayList<>());
            } else if (currentSection != null && !line.isEmpty()) {
                sections.get(currentSection).add(line);
            }
        }
        return sections;
    }

    private Map<String, String> parseKvLines(List<String> lines) {
        Map<String, String> map = new LinkedHashMap<>();
        for (String line : lines) {
            int eq = line.indexOf('=');
            if (eq > 0) {
                map.put(line.substring(0, eq).trim(), line.substring(eq + 1).trim());
            }
        }
        return map;
    }

    private List<ParsedPart> parseParts(List<String> lines) {
        List<ParsedPart> parts = new ArrayList<>();
        for (String line : lines) {
            String[] tokens = line.split("\\|");
            if (tokens.length < 3) continue;

            String category = resolveCategory(tokens[0].trim());
            if (category == null) continue;

            String partName = tokens[1].trim();
            String sizeLabel = null;
            int quantity;

            if (tokens.length >= 4) {
                // CATEGORY|name|size|qty
                sizeLabel = tokens[2].trim();
                quantity = parseQty(tokens[tokens.length - 1].trim());
            } else {
                // CATEGORY|name|qty
                quantity = parseQty(tokens[2].trim());
            }

            if (!hasText(partName) || quantity <= 0) continue;

            Part matched = partRepository.findByCategoryAndPartNameIgnoreCase(category, partName).orElse(null);
            parts.add(new ParsedPart(category, partName, sizeLabel, quantity, matched));
        }
        return parts;
    }

    private List<ParsedPartSerial> parsePartSerials(List<String> lines) {
        List<ParsedPartSerial> serials = new ArrayList<>();
        for (String line : lines) {
            String[] tokens = line.split("\\|");
            // CATEGORY|name|size|slot|serial (5개) 또는 CATEGORY|name|slot|serial (4개)
            if (tokens.length < 4) continue;

            String category = resolveCategory(tokens[0].trim());
            if (category == null) continue;

            String partName = tokens[1].trim();
            String slotName;
            String serial;

            if (tokens.length >= 5) {
                slotName = tokens[3].trim();
                serial = tokens[4].trim();
            } else {
                slotName = tokens[2].trim();
                serial = tokens[3].trim();
            }

            if (!hasText(serial)) continue;
            serials.add(new ParsedPartSerial(category, partName, slotName, serial));
        }
        return serials;
    }

    // ── 헬퍼 ──────────────────────────────────────────────────

    // V019 이후 카테고리는 part_category 마스터에서 code 로 조회 (소문자 기준).
    // 토큰의 복수형/대소문자 변형을 정리한 뒤 마스터에 있으면 그 code 반환, 없으면 null.
    private String resolveCategory(String token) {
        String lower = token.trim().toLowerCase();
        if (lower.isEmpty()) return null;
        if (partCategoryDefRepository.findByCode(lower).isPresent()) return lower;
        if (lower.endsWith("s")) {
            String singular = lower.substring(0, lower.length() - 1);
            if (partCategoryDefRepository.findByCode(singular).isPresent()) return singular;
        }
        return null;
    }

    private Optional<AppUser> resolveSalesOwnerByName(String salesName) {
        if (!hasText(salesName)) return Optional.empty();
        // Try initialCode first (e.g. "HGD"), then userName
        Optional<AppUser> byInitial = appUserRepository.findByInitialCodeIgnoreCase(salesName.trim());
        if (byInitial.isPresent()) return byInitial;
        return appUserRepository.findByUserNameIgnoreCase(salesName.trim());
    }

    private int parseQty(String value) {
        try {
            return Integer.parseInt(value.trim());
        } catch (NumberFormatException e) {
            return 1;
        }
    }

    private LocalDate parseShipDate(String dateStr) {
        if (!hasText(dateStr)) return null;
        try {
            return LocalDate.parse(dateStr.trim(), SHIP_DATE_FORMAT);
        } catch (DateTimeParseException e) {
            return null;
        }
    }

    private String resolveCustomerName(String customerToken) {
        String normalizedToken = normalizeLookup(customerToken);
        if (CUSTOMER_ALIAS_MAP.containsKey(normalizedToken)) {
            return CUSTOMER_ALIAS_MAP.get(normalizedToken);
        }

        return customerRepository.findAll().stream()
                .filter(c -> normalizeLookup(c.getCustomerName()).contains(normalizedToken))
                .map(Customer::getCustomerName)
                .findFirst()
                .orElseGet(() -> hasText(customerToken) ? customerToken.trim() : "미분류 고객사");
    }

    private String normalizeLookup(String value) {
        if (!hasText(value)) return "";
        return value.toLowerCase().replaceAll("[^a-z0-9가-힣]", "");
    }

    private Customer createCustomer(String customerName) {
        Customer customer = new Customer();
        customer.setCustomerName(customerName);
        return customerRepository.save(customer);
    }

    private Part resolvePart(String category, String partName) {
        return partRepository.findByCategoryAndPartNameIgnoreCase(category, partName)
                .orElseGet(() -> {
                    Part part = new Part();
                    part.setCategory(category);
                    part.setPartName(partName);
                    return partRepository.save(part);
                });
    }

    private String buildImportNotes(ParsedTxtData parsed) {
        List<String> lines = new ArrayList<>();
        lines.add("TXT 자동 등록");
        lines.add("원본 파일: " + parsed.sourceFileName());
        if (hasText(parsed.internalSerialNo())) {
            lines.add("내부 시리얼: " + parsed.internalSerialNo());
        }
        if (hasText(parsed.managerName())) {
            lines.add("담당자: " + parsed.managerName());
        }
        return String.join("\n", lines);
    }

    private String sanitizeFileName(String originalFilename) {
        return hasText(originalFilename) ? originalFilename.trim() : "uploaded.txt";
    }

    private String readFile(MultipartFile file) {
        try {
            return new String(file.getBytes(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new IllegalArgumentException("TXT 파일을 읽지 못했습니다.");
        }
    }

    private boolean hasText(String value) {
        return value != null && !value.trim().isEmpty();
    }

    // ── 내부 레코드 ───────────────────────────────────────────

    private record ParsedPart(
            String category,
            String partName,
            String sizeLabel,
            Integer quantity,
            Part matchedPart
    ) {}

    private record ParsedPartSerial(
            String category,
            String partName,
            String slotName,
            String serial
    ) {}

    private record ParsedTxtData(
            String sourceFileName,
            String productName,
            String manufacturerName,
            String customerName,
            Optional<Customer> customer,
            String internalSerialNo,
            String managerName,
            Optional<AppUser> salesOwner,
            Optional<AppUser> qcUser,
            LocalDate shipDate,
            Integer productQty,
            String systemSerialNo,
            List<ParsedPart> parts,
            List<ParsedPartSerial> partSerials,
            List<String> warnings
    ) {}
}
