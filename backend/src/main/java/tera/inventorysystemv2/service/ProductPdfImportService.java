package tera.inventorysystemv2.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import net.sourceforge.tess4j.Tesseract;
import net.sourceforge.tess4j.TesseractException;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.rendering.ImageType;
import org.apache.pdfbox.rendering.PDFRenderer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.multipart.MultipartFile;
import tera.inventorysystemv2.domain.AppUser;
import tera.inventorysystemv2.domain.Customer;
import tera.inventorysystemv2.dto.ProductImportPartPreviewDto;
import tera.inventorysystemv2.dto.ProductTxtImportPreviewDto;
import tera.inventorysystemv2.repository.AppUserRepository;
import tera.inventorysystemv2.repository.CustomerRepository;
import tera.inventorysystemv2.repository.PartRepository;

/**
 * 설치의뢰서 PDF 파서.
 * PDFBox → 300DPI 이미지 렌더링 → Tesseract OCR → Ollama(Qwen3.5) JSON 추출
 * 비용 $0, 사내망 완결 처리
 */
@Service
public class ProductPdfImportService {

    private static final Logger log = LoggerFactory.getLogger(ProductPdfImportService.class);

    private static final float RENDER_DPI = 400f;

    private final String tessdataPath;
    private final String ollamaBaseUrl;
    private final String ollamaModel;
    private final CustomerRepository customerRepository;
    private final AppUserRepository appUserRepository;
    private final PartRepository partRepository;
    private final ObjectMapper objectMapper;
    private final RestTemplate restTemplate;

    public ProductPdfImportService(
            @Value("${app.ocr.tessdata-path:/opt/homebrew/share/tessdata}") String tessdataPath,
            @Value("${app.ollama.base-url:http://localhost:11434}") String ollamaBaseUrl,
            @Value("${app.ollama.model:qwen3.5:7b}") String ollamaModel,
            CustomerRepository customerRepository,
            AppUserRepository appUserRepository,
            PartRepository partRepository
    ) {
        this.tessdataPath = tessdataPath;
        this.ollamaBaseUrl = ollamaBaseUrl;
        this.ollamaModel = ollamaModel;
        this.customerRepository = customerRepository;
        this.appUserRepository = appUserRepository;
        this.partRepository = partRepository;
        this.objectMapper = new ObjectMapper();
        this.restTemplate = new RestTemplate();
    }

    // ── 공개 API ──────────────────────────────────────────────────

    public ProductTxtImportPreviewDto preview(MultipartFile file, Long salesOwnerUserId) {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("PDF 파일을 선택하세요.");
        }
        try {
            String ocrText = extractTextWithOcr(file.getBytes(), file.getOriginalFilename());
            String llmJson  = askLlmToParseJson(ocrText);
            return buildDto(llmJson, sanitizeFileName(file.getOriginalFilename()), salesOwnerUserId);
        } catch (IOException e) {
            throw new IllegalArgumentException("PDF 파일을 읽지 못했습니다: " + e.getMessage());
        }
    }

    /** 디버그용: OCR 원본 텍스트 반환 */
    public String extractRawText(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("PDF 파일을 선택하세요.");
        }
        try {
            return extractTextWithOcr(file.getBytes(), file.getOriginalFilename());
        } catch (IOException e) {
            throw new IllegalArgumentException("PDF 파일을 읽지 못했습니다: " + e.getMessage());
        }
    }

    // ── 1단계: PDFBox 렌더링 + Tesseract OCR ─────────────────────

    // ── 1단계: PDFBox 렌더링 + Tesseract OCR ─────────────────────
    private String extractTextWithOcr(byte[] pdfBytes, String fileName) throws IOException {
        BufferedImage pageImage;
        try (PDDocument doc = Loader.loadPDF(pdfBytes)) {
            log.info("PDF 렌더링 시작: {} ({}페이지)", fileName, doc.getNumberOfPages());
            PDFRenderer renderer = new PDFRenderer(doc);
            pageImage = renderer.renderImageWithDPI(0, RENDER_DPI, ImageType.RGB);
        }

        log.info("이미지 크기: {}x{}, Tesseract OCR 시작...", pageImage.getWidth(), pageImage.getHeight());

        System.setProperty("jna.library.path", "/opt/homebrew/lib");

        Tesseract tesseract = new Tesseract();
        tesseract.setDatapath(tessdataPath);
        tesseract.setLanguage("kor+eng");
        tesseract.setOcrEngineMode(1); // LSTM 엔진
        tesseract.setPageSegMode(3);   // 자동 페이지 분할

        try {
            String text = tesseract.doOCR(pageImage);

            // 🌟 [추가] 콘솔에서 전체 텍스트를 한눈에 확인하기 위한 로그 🌟
            System.out.println("\n" + "=".repeat(30) + " [OCR RAW TEXT CHECK] " + "=".repeat(30));
            System.out.println(text);
            System.out.println("=".repeat(80) + "\n");

            log.info("OCR 완료, 추출 글자수: {}", text.length());
            return text;
        } catch (TesseractException e) {
            throw new IllegalArgumentException("OCR 처리 중 오류: " + e.getMessage());
        }
    }
//    private String extractTextWithOcr(byte[] pdfBytes, String fileName) throws IOException {
//        BufferedImage pageImage;
//        try (PDDocument doc = Loader.loadPDF(pdfBytes)) {
//            log.info("PDF 렌더링 시작: {} ({}페이지)", fileName, doc.getNumberOfPages());
//            PDFRenderer renderer = new PDFRenderer(doc);
//            pageImage = renderer.renderImageWithDPI(0, RENDER_DPI, ImageType.RGB);
//        }
//
//        log.info("이미지 크기: {}x{}, Tesseract OCR 시작...", pageImage.getWidth(), pageImage.getHeight());
//
//        // 🌟 바로 여기에 추가합니다! (Mac Homebrew Tesseract C++ 라이브러리 경로 강제 지정) 🌟
//        System.setProperty("jna.library.path", "/opt/homebrew/lib");
//
//        Tesseract tesseract = new Tesseract();
//        tesseract.setDatapath(tessdataPath);
//        tesseract.setLanguage("kor+eng");
//        tesseract.setOcrEngineMode(1); // LSTM 엔진
//        tesseract.setPageSegMode(3);   // 자동 페이지 분할
//
//        try {
//            String text = tesseract.doOCR(pageImage);
//            log.info("OCR 완료, 추출 글자수: {}", text.length());
//            log.debug("OCR 텍스트 앞 500자:\n{}", text.substring(0, Math.min(500, text.length())));
//            return text;
//        } catch (TesseractException e) {
//            throw new IllegalArgumentException("OCR 처리 중 오류: " + e.getMessage());
//        }
//
//
//    }
    // ── 2단계: Ollama(Qwen3.5) 호출 → JSON ───────────────────────

    private String askLlmToParseJson(String ocrText) {
        String prompt = buildPrompt(ocrText);

        // think:false → qwen3.x 사고 모드 비활성화 (속도 향상)
        Map<String, Object> requestBody = Map.of(
                "model", ollamaModel,
                "prompt", prompt,
                "stream", false,
                "format", "json",
                "think", false
        );

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        HttpEntity<Map<String, Object>> entity = new HttpEntity<>(requestBody, headers);

        log.info("Ollama 요청: model={}, url={}", ollamaModel, ollamaBaseUrl);

        try {
            @SuppressWarnings("unchecked")
            Map<String, Object> response = restTemplate.postForObject(
                    ollamaBaseUrl + "/api/generate", entity, Map.class);

            if (response == null || !response.containsKey("response")) {
                log.warn("Ollama 응답이 비어있음");
                return "{}";
            }

            String json = (String) response.get("response");
            log.info("Ollama 응답: {}", json);
            return json;

        } catch (Exception e) {
            log.error("Ollama 호출 실패: {}", e.getMessage());
            throw new IllegalStateException(
                "AI 모델 호출에 실패했습니다. Ollama 서버가 실행 중인지 확인하세요: " + e.getMessage());
        }
    }

    private String buildPrompt(String ocrText) {
        return """
                /no_think
                당신은 데이터 추출 전문가입니다.
                아래 텍스트는 서버 납품 견적서(설치의뢰서)를 OCR로 읽은 결과입니다. 
                텍스트가 다소 섞여있더라도, 문맥을 파악하여 '부품 목록(BOM) 표' 데이터만 정확하게 추출하세요.

                --- OCR 텍스트 시작 ---
                %s
                --- OCR 텍스트 끝 ---

                [추출 규칙]
                1. 표 영역 집중: '구분', '내역', '수량' 등이 적힌 표 영역을 찾아서 그 아래의 데이터만 부품으로 인식하세요. 안내사항이나 결제조건 등은 무시하세요.
                2. 부품 분리 (매우 중요): 여러 부품(RAID 카드, NIC, 각종 Cable 등)이 텍스트상에서 하나로 뭉쳐있더라도, 문맥을 파악하여 반드시 각각 개별 부품(별도의 배열 객체)으로 쪼개서 분리하세요.
                3. 카테고리(category): 부품의 성격에 맞춰 PLATFORM, CPU, RAM, SSD, HDD, RAID, NIC, MCP, CABLE, GPU, NPU, OTHER 중 하나만 정확히 선택하세요. 매칭하기 어려우면 OTHER를 사용하세요.
                4. 부품명(partName): 영문 모델명과 스펙을 최대한 보존하세요.
                5. 수량(quantity): 무조건 **순수 정수(숫자)**만 입력해야 합니다. (절대 문자열 금지). 모델명에 있는 16GB, 24TB, 44800 등의 숫자를 수량으로 착각하지 마세요. 통상적으로 수량은 1~100 사이의 작은 숫자입니다.
                6. 고객사명: 문서 상단의 '상호' 항목에서 '(주)테라', '테라텍' 같은 자사명을 제외한 실제 납품처(예: 하늘네트웍스, 자동차연구원 등)를 추출하세요.

                [응답 JSON 형식]
                {
                  "customerName": "고객사명",
                  "projectName": "프로젝트명",
                  "shipDate": "YYYY-MM-DD",
                  "parts": [
                    {
                      "category": "PLATFORM",
                      "partName": "부품 전체 명칭",
                      "quantity": 1
                    }
                  ]
                }
                
                오직 JSON 데이터만 출력하세요. 마크다운이나 부가 설명은 절대 하지 마세요.
                """.formatted(ocrText);
    }

    // ── 3단계: JSON → DTO ─────────────────────────────────────────

    @SuppressWarnings("unchecked")
    private ProductTxtImportPreviewDto buildDto(String json, String fileName, Long salesOwnerUserId) {
        List<String> warnings = new ArrayList<>();
        String customerName = "미분류 고객사";
        String productName  = "UNKNOWN";
        LocalDate shipDate  = null;
        List<ProductImportPartPreviewDto> parts = new ArrayList<>();

        try {
            String cleanJson = stripCodeBlock(json);
            Map<String, Object> data = objectMapper.readValue(
                    cleanJson, new TypeReference<>() {});

            String rawCustomer = (String) data.get("customerName");
            if (hasText(rawCustomer)) customerName = rawCustomer.trim();
            else warnings.add("고객사를 인식하지 못했습니다. 직접 입력해 주세요.");

            String rawProject = (String) data.get("projectName");
            if (hasText(rawProject)) productName = rawProject.trim();
            else warnings.add("제품명을 인식하지 못했습니다. 직접 입력해 주세요.");

            String rawDate = (String) data.get("shipDate");
            if (hasText(rawDate) && !"null".equalsIgnoreCase(rawDate)) {
                shipDate = parseDate(rawDate, warnings);
            } else {
                warnings.add("납품일을 인식하지 못했습니다. 직접 입력해 주세요.");
            }

            List<Map<String, Object>> rawParts =
                    (List<Map<String, Object>>) data.get("parts");
            if (rawParts != null) {
                for (Map<String, Object> p : rawParts) {
                    String category = parseCategory((String) p.get("category"));
                    String partName = (String) p.get("partName");
                    int qty = parseQty(p.get("quantity"));
                    if (!hasText(partName)) continue;

                    Long matchedPartId = partRepository
                            .findByCategoryAndPartNameIgnoreCase(category, partName.trim())
                            .map(part -> part.getId())
                            .orElse(null);
                    parts.add(new ProductImportPartPreviewDto(
                            category, partName.trim(), qty, matchedPartId));
                }
            }
            if (parts.isEmpty()) {
                warnings.add("부품 정보를 추출하지 못했습니다. 수동으로 추가해 주세요.");
            }

        } catch (Exception e) {
            log.error("LLM 응답 파싱 실패: {}", e.getMessage());
            warnings.add("AI 응답 파싱에 실패했습니다. 수동으로 입력해 주세요.");
        }

        // 고객사 DB 매칭
        final String finalCustomerName = customerName;
        Optional<Customer> customer = customerRepository
                .findFirstByCustomerNameIgnoreCaseOrderByIdAsc(finalCustomerName);
        if (customer.isEmpty()) {
            customer = customerRepository.findAll().stream()
                    .filter(c -> normalize(c.getCustomerName()).contains(normalize(finalCustomerName))
                              || normalize(finalCustomerName).contains(normalize(c.getCustomerName())))
                    .findFirst();
        }
        if (customer.isEmpty()) {
            warnings.add("등록되지 않은 고객사입니다. 저장 시 새 고객사로 생성됩니다.");
        }

        Optional<AppUser> salesOwner = salesOwnerUserId != null
                ? appUserRepository.findById(salesOwnerUserId)
                : Optional.empty();
        if (salesOwner.isEmpty()) {
            warnings.add("영업 담당자를 지정해 주세요.");
        }

        return new ProductTxtImportPreviewDto(
                fileName, productName, "TERA", customerName,
                customer.map(Customer::getId).orElse(null),
                null, null, null, null,
                salesOwner.map(AppUser::getId).orElse(null),
                salesOwner.map(AppUser::getUserName).orElse(null),
                shipDate, 1, null, parts, warnings
        );
    }

    // ── 유틸 ──────────────────────────────────────────────────────

    private String stripCodeBlock(String text) {
        String s = text.trim();
        if (s.startsWith("```")) {
            s = s.replaceAll("^```[a-zA-Z]*\\n?", "").replaceAll("```$", "").trim();
        }
        return s;
    }

    // LLM 응답의 카테고리 토큰 → part_category 마스터 code (소문자) 매칭. 실패 시 'other'.
    private String parseCategory(String raw) {
        if (!hasText(raw)) return "other";
        return raw.trim().toLowerCase();
    }

    private int parseQty(Object raw) {
        if (raw == null) return 1;
        try {
            if (raw instanceof Number) return Math.max(1, ((Number) raw).intValue());
            return Math.max(1, Integer.parseInt(raw.toString().trim()));
        } catch (NumberFormatException e) {
            return 1;
        }
    }

    private LocalDate parseDate(String raw, List<String> warnings) {
        if (!hasText(raw)) return null;
        String normalized = raw.trim().replace("/", "-").replace(".", "-");
        try {
            return LocalDate.parse(normalized);
        } catch (DateTimeParseException e) {
            if (warnings != null) warnings.add("날짜 형식을 인식하지 못했습니다: " + raw);
            return null;
        }
    }

    private String normalize(String value) {
        if (!hasText(value)) return "";
        return value.toLowerCase().replaceAll("[^a-z0-9가-힣]", "");
    }

    private String sanitizeFileName(String name) {
        return hasText(name) ? name.trim() : "uploaded.pdf";
    }

    private boolean hasText(String value) {
        return value != null && !value.isBlank();
    }
}
