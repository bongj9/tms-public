package tera.inventorysystemv2.service;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.net.MalformedURLException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellType;
import org.apache.poi.ss.usermodel.DataFormatter;
import org.apache.poi.ss.usermodel.DateUtil;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.Resource;
import org.springframework.core.io.UrlResource;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import tera.inventorysystemv2.domain.AppUser;
import tera.inventorysystemv2.dto.EnterpriseAssetFieldValuesDto;
import tera.inventorysystemv2.domain.EnterpriseAsset;
import tera.inventorysystemv2.domain.EnterpriseAssetComponent;
import tera.inventorysystemv2.domain.EnterpriseAssetImportFile;
import tera.inventorysystemv2.domain.EnterpriseAssetInternalStatus;
import tera.inventorysystemv2.domain.EnterpriseAssetRevisionLog;
import tera.inventorysystemv2.domain.EnterpriseComponentType;
import tera.inventorysystemv2.domain.Part;
import tera.inventorysystemv2.dto.EnterpriseAssetComponentDto;
import tera.inventorysystemv2.dto.EnterpriseAssetDto;
import tera.inventorysystemv2.dto.EnterpriseAssetImportCommitRequest;
import tera.inventorysystemv2.dto.EnterpriseAssetImportPreviewResponse;
import tera.inventorysystemv2.dto.EnterpriseAssetRevisionLogDto;
import tera.inventorysystemv2.dto.EnterpriseCompanyDashboardDto;
import tera.inventorysystemv2.dto.EnterpriseDashboardMetricDto;
import tera.inventorysystemv2.dto.EnterpriseDashboardSummaryDto;
import tera.inventorysystemv2.dto.EnterpriseImportSheetDto;
import tera.inventorysystemv2.dto.EnterpriseImportSheetRowDto;
import tera.inventorysystemv2.dto.EnterpriseLocationCountDto;
import tera.inventorysystemv2.dto.PageResponse;
import tera.inventorysystemv2.exception.ResourceNotFoundException;
import tera.inventorysystemv2.repository.AppUserRepository;
import tera.inventorysystemv2.repository.EnterpriseAssetImportFileRepository;
import tera.inventorysystemv2.repository.EnterpriseAssetRepository;
import tera.inventorysystemv2.repository.EnterpriseAssetRevisionLogRepository;
import tera.inventorysystemv2.repository.PartRepository;

@Service
@Transactional(readOnly = true)
public class EnterpriseAssetService {
    private static final DateTimeFormatter DOT_DATE = DateTimeFormatter.ofPattern("yyyy.M.d");
    private static final DateTimeFormatter DASH_DATE = DateTimeFormatter.ISO_LOCAL_DATE;
    private static final String XLSX_CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    private static final Pattern NUMBER_PATTERN = Pattern.compile("-?\\d+(?:\\.\\d+)?");

    private final EnterpriseAssetRepository assetRepository;
    private final EnterpriseAssetRevisionLogRepository revisionLogRepository;
    private final AppUserRepository appUserRepository;
    private final PartRepository partRepository;
    private final EnterpriseAssetImportFileRepository importFileRepository;
    private final Path importFileRoot;

    public EnterpriseAssetService(
            EnterpriseAssetRepository assetRepository,
            EnterpriseAssetRevisionLogRepository revisionLogRepository,
            AppUserRepository appUserRepository,
            PartRepository partRepository,
            EnterpriseAssetImportFileRepository importFileRepository,
            // 엔터프라이즈 A/S 첨부와 같은 저장 루트를 재사용하고 하위 폴더(asset-imports)로만 구분한다.
            @Value("${app.upload.enterprise-as-attachments-path:uploads/enterprise-as-attachments}") String uploadPath
    ) {
        this.assetRepository = assetRepository;
        this.revisionLogRepository = revisionLogRepository;
        this.appUserRepository = appUserRepository;
        this.partRepository = partRepository;
        this.importFileRepository = importFileRepository;
        this.importFileRoot = Paths.get(uploadPath).toAbsolutePath().normalize().resolve("asset-imports");
    }

    public PageResponse<EnterpriseAssetDto> search(String query, String owner, String loc, Pageable pageable) {
        // loc 은 대시보드 locations[].key 와 같은 "site|zone|rack" 모양이라 trim 하지 않는다.
        Page<EnterpriseAssetDto> page = assetRepository.searchLatest(
                        query == null ? "" : query.trim(),
                        owner == null ? "" : owner.trim(),
                        loc == null ? "" : loc,
                        pageable)
                .map(this::toDto);
        return PageResponse.from(page);
    }

    public EnterpriseAssetFieldValuesDto fieldValues() {
        List<EnterpriseAsset> assets = assetRepository.findDashboardAssets(EnterpriseAssetInternalStatus.CANCELED);
        return new EnterpriseAssetFieldValuesDto(
                distinctValues(assets, EnterpriseAsset::getProjectName),
                distinctValues(assets, EnterpriseAsset::getLocationSite),
                distinctValues(assets, EnterpriseAsset::getLocationZone),
                distinctValues(assets, EnterpriseAsset::getOwnerName),
                distinctValues(assets, EnterpriseAsset::getMaintenanceCompany),
                distinctValues(assets, EnterpriseAsset::getManufacturer),
                distinctValues(assets, EnterpriseAsset::getModel));
    }

    private static List<String> distinctValues(List<EnterpriseAsset> assets, java.util.function.Function<EnterpriseAsset, String> field) {
        return assets.stream().map(field).filter(Objects::nonNull).map(String::trim)
                .filter(v -> !v.isEmpty()).distinct().sorted().toList();
    }

    public EnterpriseDashboardSummaryDto dashboard() {
        LocalDate today = LocalDate.now();
        LocalDate monthStart = today.withDayOfMonth(1);
        LocalDate nextMonthStart = monthStart.plusMonths(1);
        List<EnterpriseAsset> assets = assetRepository.findDashboardAssets(EnterpriseAssetInternalStatus.CANCELED);

        Map<String, List<EnterpriseAsset>> grouped = assets.stream()
                .collect(Collectors.groupingBy(this::dashboardCompanyName, LinkedHashMap::new, Collectors.toList()));
        List<EnterpriseCompanyDashboardDto> companies = grouped.entrySet().stream()
                .map(entry -> toCompanyDashboard(entry.getKey(), entry.getValue(), today, monthStart, nextMonthStart))
                .sorted(Comparator.comparing(EnterpriseCompanyDashboardDto::totalAssets).reversed()
                        .thenComparing(EnterpriseCompanyDashboardDto::companyName))
                .toList();

        long expiringThisMonth = assets.stream()
                .filter(asset -> isWithin(asset.getMaintenanceEndDate(), monthStart, nextMonthStart))
                .count();
        long expired = assets.stream()
                .filter(asset -> asset.getMaintenanceEndDate() != null && asset.getMaintenanceEndDate().isBefore(today))
                .count();

        return new EnterpriseDashboardSummaryDto(today, assets.size(), grouped.size(), expiringThisMonth, expired, companies);
    }

    public EnterpriseAssetDto findById(Long id) {
        return toDto(requireAsset(id));
    }

    public List<EnterpriseAssetRevisionLogDto> findRevisionLogs(Long id) {
        EnterpriseAsset asset = requireAsset(id);
        Long originId = asset.getOriginId() != null ? asset.getOriginId() : asset.getId();
        return revisionLogRepository.findByOriginIdOrderByRevisionIdDescCreatedAtDesc(originId)
                .stream()
                .map(this::toRevisionDto)
                .toList();
    }

    // ponytail: 미리보기만 하고 저장(commit)하지 않으면 원본 파일·메타 행이 그대로 남는다.
    //  정리 작업은 없음 — 쌓이는 양이 문제되면 source_file_id 로 참조되지 않는 오래된 행을 지우는 배치를 추가.
    @Transactional
    public EnterpriseAssetImportPreviewResponse previewImport(MultipartFile file, Long currentUserId) {
        byte[] bytes = readValidatedXlsx(file);
        String originalName = cleanFileName(file.getOriginalFilename());

        List<EnterpriseAssetDto> rows;
        try (Workbook workbook = new XSSFWorkbook(new ByteArrayInputStream(bytes))) {
            rows = parseImportRows(importSheet(workbook), originalName);
        } catch (IOException e) {
            throw new IllegalArgumentException("엑셀 파일을 읽지 못했습니다: " + e.getMessage());
        }

        List<String> existingSerials = existingSerials(rows);

        EnterpriseAssetImportFile saved = storeImportFile(bytes, originalName, currentUserId);
        long validRows = rows.stream().filter(row -> row.warnings().isEmpty()).count();
        return new EnterpriseAssetImportPreviewResponse(originalName, rows.size(), (int) validRows, rows, saved.getId(), existingSerials);
    }

    /** 파일 행 중 이미 등록된 서버(최신 리비전)의 일련번호. 대소문자는 구분하지 않는다. */
    private List<String> existingSerials(List<EnterpriseAssetDto> rows) {
        List<String> serials = rows.stream().map(EnterpriseAssetDto::serialNumber)
                .filter(v -> !isBlank(v)).map(String::trim).distinct().toList();
        if (serials.isEmpty()) return List.of();
        java.util.Set<String> found = assetRepository.findBySerialNumberInAndIsLatest(serials, "Y").stream()
                .map(a -> a.getSerialNumber().trim().toUpperCase(Locale.ROOT))
                .collect(Collectors.toSet());
        return serials.stream().filter(v -> found.contains(v.toUpperCase(Locale.ROOT))).toList();
    }

    public ImportFileContent loadImportFile(Long id) {
        EnterpriseAssetImportFile importFile = importFileRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("업로드 원본 파일을 찾을 수 없습니다: " + id));
        Path filePath = importFileRoot.resolve(importFile.getStoragePath()).normalize();
        if (!filePath.startsWith(importFileRoot)) {
            throw new IllegalArgumentException("잘못된 파일 경로입니다.");
        }
        try {
            Resource resource = new UrlResource(filePath.toUri());
            if (!resource.exists() || !resource.isReadable()) {
                throw new ResourceNotFoundException("업로드 원본 파일이 디스크에 없습니다: " + id);
            }
            return new ImportFileContent(resource, importFile.getContentType(), importFile.getFileSize(), importFile.getOriginalFileName());
        } catch (MalformedURLException e) {
            throw new IllegalStateException("업로드 원본 파일 경로가 올바르지 않습니다.", e);
        }
    }

    /**
     * 저장된 원본 엑셀을 표로 돌려준다. 행 판정은 업로드 파서(parseImportRows)를 그대로 써서
     * 미리보기에 나온 서버 행과 같은 행만 보인다. 비밀번호 머리글 열은 값을 비운다.
     */
    public EnterpriseImportSheetDto loadImportSheet(Long id) {
        ImportFileContent content = loadImportFile(id);
        try (var in = content.resource().getInputStream(); Workbook workbook = new XSSFWorkbook(in)) {
            Sheet sheet = importSheet(workbook);
            List<EnterpriseAssetDto> parsed = parseImportRows(sheet, content.originalFileName());
            Row groupRow = sheet.getRow(0);
            Row detailRow = sheet.getRow(1);

            int width = Math.max(lastCell(groupRow), lastCell(detailRow));
            for (EnterpriseAssetDto dto : parsed) width = Math.max(width, lastCell(sheet.getRow(dto.sourceRowNumber() - 1)));

            List<String> groups = new ArrayList<>();
            List<String> headers = new ArrayList<>();
            String group = "";
            for (int c = 0; c < width; c++) {
                String g = displayText(groupRow, c);
                if (!g.isEmpty()) group = g;
                groups.add(group);
                headers.add(displayText(detailRow, c));
            }
            List<EnterpriseImportSheetRowDto> rows = new ArrayList<>();
            for (EnterpriseAssetDto dto : parsed) {
                Row row = sheet.getRow(dto.sourceRowNumber() - 1);
                List<String> cells = new ArrayList<>();
                for (int c = 0; c < width; c++) {
                    cells.add(isPasswordHeader(groups.get(c)) || isPasswordHeader(headers.get(c)) ? "" : displayText(row, c));
                }
                rows.add(new EnterpriseImportSheetRowDto(dto.sourceRowNumber(), dto.serialNumber(), cells));
            }

            // 끝쪽 완전 빈 열(머리글·모든 행이 비어 있음)만 잘라낸다. 중간 빈 열은 그대로 둔다.
            int keep = width;
            while (keep > 0 && isBlankColumn(keep - 1, groupRow, detailRow, headers, rows)) keep--;
            final int k = keep;
            return new EnterpriseImportSheetDto(
                    id, content.originalFileName(), sheet.getSheetName(),
                    new ArrayList<>(groups.subList(0, k)), new ArrayList<>(headers.subList(0, k)),
                    rows.stream().map(r -> new EnterpriseImportSheetRowDto(r.rowNumber(), r.serialNumber(), new ArrayList<>(r.cells().subList(0, k)))).toList());
        } catch (IOException e) {
            throw new IllegalStateException("업로드 원본 파일을 읽지 못했습니다: " + e.getMessage(), e);
        }
    }

    @Transactional
    public List<EnterpriseAssetDto> commitImport(EnterpriseAssetImportCommitRequest request, Long currentUserId) {
        if (request.rows() == null || request.rows().isEmpty()) {
            throw new IllegalArgumentException("저장할 자산 데이터가 없습니다.");
        }
        AppUser user = requireUser(currentUserId);
        return request.rows()
                .stream()
                .map(row -> saveAsNewRevision(row, user, "IMPORT", "엑셀 업로드 저장", request.importFileId()))
                .toList();
    }

    @Transactional
    public EnterpriseAssetDto create(EnterpriseAssetDto request, Long currentUserId) {
        // 수기 등록은 새 서버만 — 같은 일련번호가 있으면 덮어쓰지 않고 막는다(수정은 서버 조회에서).
        if (!isBlank(request.serialNumber())
                && assetRepository.findFirstBySerialNumberIgnoreCaseAndIsLatest(request.serialNumber().trim(), "Y").isPresent()) {
            throw new IllegalArgumentException("이미 등록된 일련번호입니다: " + request.serialNumber().trim()
                    + ". 기존 서버를 고치려면 서버 조회에서 수정하세요.");
        }
        return saveAsNewRevision(request, requireUser(currentUserId), "CREATE", "수기 등록", null);
    }

    @Transactional
    public EnterpriseAssetDto update(Long id, EnterpriseAssetDto request, Long currentUserId) {
        EnterpriseAsset current = requireAsset(id);
        EnterpriseAssetDto normalized = request.id() == null ? request : withSerialFallback(request, current.getSerialNumber());
        return saveRevisionFromCurrent(current, normalized, requireUser(currentUserId), "UPDATE", "자산 정보 수정", null);
    }

    @Transactional
    public EnterpriseAssetDto updateHostName(Long id, String hostName, Long currentUserId) {
        EnterpriseAsset current = requireAsset(id);
        // 현재 최신 자산 DTO 를 그대로 가져와 hostName 만 교체(record with-copy).
        // 스테일 풀-DTO 전송으로 다른 필드가 덮어써지는 것을 피한다.
        EnterpriseAssetDto c = toDto(current);
        EnterpriseAssetDto modified = new EnterpriseAssetDto(
                c.id(), c.originId(), c.revisionId(), c.isLatest(), c.internalStatus(),
                c.ciNumber(), c.ownerAssetNumber(), c.extAssetNumber(), c.hwType(), c.assetStatus(),
                c.manufacturer(), c.model(), c.serialNumber(), c.tomsSync(), clean(hostName),
                c.unitSize(), c.locationSite(), c.locationZone(), c.locationRow(), c.locationRack(), c.locationHall(),
                c.standardSpec(), c.maintenanceCompany(), c.maintenanceStartDate(), c.maintenanceEndDate(),
                c.ownerName(), c.receivedDate(), c.disposedDate(), c.serviceName(), c.serviceSubCodeName(),
                c.serverGroupName(), c.systemManager(), c.sam(), c.businessManager(), c.developerManager(),
                c.usagePurpose(), c.accessControlled(), c.virtualized(), c.vmStatus(), c.hypervisor(),
                c.dataStore(), c.parentCi(), c.osVersion(), c.osArchitecture(), c.oobMac(), c.notes(),
                c.sourceFileName(), c.projectName(), c.sourceFileId(), c.createdByUserId(), c.createdByUserName(), c.updatedByUserId(),
                c.updatedByUserName(), c.createdAt(), c.updatedAt(), c.components(), c.warnings(),
                c.sourceRowNumber());
        return saveRevisionFromCurrent(current, modified, requireUser(currentUserId), "UPDATE", "호스트명 수정", null);
    }

    @Transactional
    public void delete(Long id, Long currentUserId) {
        EnterpriseAsset current = requireAsset(id);
        current.setIsLatest("N");
        current.setInternalStatus(EnterpriseAssetInternalStatus.CANCELED);
        current.setUpdatedBy(requireUser(currentUserId));
        writeLog(current, "CANCEL", current.getUpdatedBy(), "자산 삭제 처리");
    }

    private Sheet importSheet(Workbook workbook) {
        Sheet sheet = workbook.getSheet("대량입력양식");
        return sheet != null ? sheet : workbook.getSheetAt(0);
    }

    /** 업로드 파서 행 판정(6행부터, 숨김·빈·예시·안내 행 제외). 미리보기와 원본 표 보기가 함께 쓴다. */
    private List<EnterpriseAssetDto> parseImportRows(Sheet sheet, String fileName) {
        ImportLayout layout = resolveLayout(sheet);
        List<EnterpriseAssetDto> rows = new ArrayList<>();
        for (int i = 5; i <= sheet.getLastRowNum(); i++) {
            Row row = sheet.getRow(i);
            // 숨김 행은 양식 안내/예시용이라 건너뛴다.
            if (row == null || row.getZeroHeight() || isEmpty(row)) {
                continue;
            }
            EnterpriseAssetDto dto = parseRow(row, fileName, layout);
            if (isTemplateOrGuideRow(row, dto)) {
                continue;
            }
            rows.add(dto);
        }
        return rows;
    }

    private int lastCell(Row row) {
        return row == null ? 0 : Math.max(row.getLastCellNum(), 0);
    }

    /** 화면에 보이는 문자열. 날짜 셀은 yyyy-MM-dd, 빈 칸은 "". */
    private String displayText(Row row, int index) {
        Cell cell = row == null ? null : row.getCell(index);
        if (cell == null) return "";
        if (cell.getCellType() == CellType.NUMERIC && DateUtil.isCellDateFormatted(cell)) {
            return cell.getLocalDateTimeCellValue().toLocalDate().format(DASH_DATE);
        }
        return new DataFormatter(Locale.KOREA).formatCellValue(cell).trim();
    }

    private boolean isPasswordHeader(String header) {
        String h = header.toLowerCase(Locale.ROOT);
        return h.contains("password") || h.contains("passwd") || h.contains("pwd") || h.contains("비밀번호") || h.contains("암호");
    }

    private boolean isBlankColumn(int c, Row groupRow, Row detailRow, List<String> headers, List<EnterpriseImportSheetRowDto> rows) {
        // 그룹명은 이어 채운 값이 아니라 원래 칸 값으로 판단한다.
        return displayText(groupRow, c).isEmpty() && headers.get(c).isEmpty()
                && rows.stream().allMatch(r -> r.cells().get(c).isEmpty());
    }

    private EnterpriseAssetDto parseRow(Row row, String fileName, ImportLayout layout) {
        List<String> warnings = new ArrayList<>();
        EnterpriseAssetDto dto = new EnterpriseAssetDto(
                null,
                null,
                0,
                "Y",
                EnterpriseAssetInternalStatus.ACTIVE,
                text(row, 1),
                text(row, 2),
                text(row, 3),
                text(row, 4),
                text(row, 5),
                text(row, 6),
                text(row, 7),
                text(row, 8),
                text(row, 9),
                text(row, 10),
                integer(row, 11),
                text(row, 12),
                text(row, 13),
                text(row, 14),
                text(row, 15),
                text(row, 16),
                text(row, 17),
                text(row, 18),
                date(row, 19),
                date(row, 20),
                text(row, 21),
                date(row, 22),
                date(row, 23),
                text(row, 26),
                text(row, 27),
                text(row, 28),
                text(row, 29),
                text(row, 30),
                text(row, 31),
                text(row, 32),
                text(row, 33),
                text(row, 34),
                text(row, 35),
                text(row, 36),
                text(row, 37),
                text(row, 38),
                text(row, 39),
                text(row, 40),
                text(row, 41),
                text(row, 42),
                text(row, layout.notesColumn()),
                fileName,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                parseComponents(row, layout),
                warnings,
                row.getRowNum() + 1
        );
        if (isBlank(dto.serialNumber())) warnings.add("일련번호가 비어 있습니다.");
        if (isBlank(dto.model())) warnings.add("모델이 비어 있습니다.");
        if (dto.unitSize() == null) warnings.add("유닛 수를 숫자로 인식하지 못했습니다.");
        return dto;
    }

    private List<EnterpriseAssetComponentDto> parseComponents(Row row, ImportLayout layout) {
        List<EnterpriseAssetComponentDto> components = new ArrayList<>();
        addComponent(components, EnterpriseComponentType.CPU, "CPU", 0, text(row, 43), text(row, 44), text(row, 45), integer(row, 46), null, null, integer(row, 47), null, null, null, null);
        addComponent(components, EnterpriseComponentType.MEM, "Mem", 10, text(row, 48), text(row, 49), null, null, integer(row, 50), null, integer(row, 51), null, null, null, null);
        addComponent(components, EnterpriseComponentType.HDD, "HDD1", 20, text(row, 52), text(row, 53), null, null, integer(row, 55), text(row, 54), integer(row, 56), text(row, 57), null, null, null);
        addComponent(components, EnterpriseComponentType.HDD, "HDD2", 21, text(row, 58), text(row, 59), null, null, integer(row, 61), text(row, 60), integer(row, 62), text(row, 63), null, null, null);
        addComponent(components, EnterpriseComponentType.RAID, "RAID", 30, text(row, 64), text(row, 65), null, null, null, null, null, null, text(row, 66), null, null);
        addComponent(components, EnterpriseComponentType.GPU, "GPU", 40, text(row, 67), text(row, 68), null, null, null, null, integer(row, 69), null, null, null, null);
        for (int i = 0; i < layout.nics().size(); i++) {
            NicColumns nic = layout.nics().get(i);
            String mac = nic.macColumns().stream()
                    .map(col -> text(row, col))
                    .filter(value -> !isBlank(value))
                    .collect(Collectors.joining(", "));
            addComponent(components, EnterpriseComponentType.NIC, "NIC " + (i + 1), 50 + i, textOrNull(row, nic.manufacturer()), textOrNull(row, nic.model()), null, null, null, null, null, null, null, textOrNull(row, nic.ip()), mac.isEmpty() ? null : mac);
        }
        return components;
    }

    /** NIC n 의 칸 위치. 포트형 양식은 MAC 이 MAC_Port0..N 여러 칸이다. 양식에 없는 칸은 null. */
    private record NicColumns(Integer manufacturer, Integer model, Integer ip, List<Integer> macColumns) {
    }

    private String textOrNull(Row row, Integer column) {
        return column == null ? null : text(row, column);
    }

    private record ImportLayout(List<NicColumns> nics, int notesColumn) {
    }

    /**
     * 고객 CI 대량입력양식은 NIC 영역부터 표준형(NIC 마다 4칸)/포트형(MAC_Port 칸 수가 카드마다 다름)으로 갈린다.
     * 1행(그룹명, 병합셀이라 첫 칸만 값)을 오른쪽으로 이어 붙여 (그룹, 세부명) 으로 NIC·비고 칸을 찾는다.
     * 헤더를 못 찾은 항목은 표준형 고정 인덱스(NIC n → 70+4(n-1), 비고 → 102)로 폴백한다.
     */
    private ImportLayout resolveLayout(Sheet sheet) {
        Row groupRow = sheet.getRow(0);
        Row detailRow = sheet.getRow(1);
        Map<String, List<Integer>> columns = new LinkedHashMap<>();
        Integer notesColumn = null;
        if (groupRow != null && detailRow != null) {
            int last = Math.max(groupRow.getLastCellNum(), detailRow.getLastCellNum());
            String group = "";
            for (int c = 0; c < last; c++) {
                String g = text(groupRow, c);
                if (!isBlank(g)) group = headerKey(g);
                if (group.equals("비고") && notesColumn == null) notesColumn = c;
                String detail = text(detailRow, c);
                if (isBlank(detail)) continue;
                columns.computeIfAbsent(group + "|" + headerKey(detail), k -> new ArrayList<>()).add(c);
            }
        }
        List<NicColumns> nics = new ArrayList<>();
        for (int n = 1; n <= 8; n++) {
            int base = 70 + (n - 1) * 4;
            String prefix = "NIC" + n + "|";
            List<Integer> macs = new ArrayList<>();
            boolean groupFound = columns.keySet().stream().anyMatch(key -> key.startsWith(prefix));
            columns.forEach((key, cols) -> {
                if (!key.startsWith(prefix)) return;
                String detail = key.substring(prefix.length()).replace("_", "");
                if (detail.equals("MAC") || detail.startsWith("MACPORT")) macs.addAll(cols);
            });
            macs.sort(Comparator.naturalOrder());
            if (groupFound) {
                // 헤더에 NIC n 그룹이 있으면 그 그룹 안에서만 찾는다. 없는 칸을 표준형 위치로 읽으면 옆 칸 값이 섞인다.
                nics.add(new NicColumns(
                        firstColumn(columns, prefix + "제조사", null),
                        firstColumn(columns, prefix + "모델", null),
                        firstColumn(columns, prefix + "IP", null),
                        macs));
            } else {
                nics.add(new NicColumns(base, base + 1, base + 2, List.of(base + 3)));
            }
        }
        return new ImportLayout(nics, notesColumn != null ? notesColumn : 102);
    }

    private Integer firstColumn(Map<String, List<Integer>> columns, String key, Integer fallback) {
        List<Integer> found = columns.get(key);
        return found == null || found.isEmpty() ? fallback : found.get(0);
    }

    /** 헤더 비교용: 공백 제거 + 대문자("NIC 1" → "NIC1", "MAC_Port0" → "MAC_PORT0"). */
    private String headerKey(String value) {
        return value.replaceAll("\\s+", "").toUpperCase(Locale.ROOT);
    }

    private byte[] readValidatedXlsx(MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("엑셀 파일이 필요합니다.");
        }
        String name = file.getOriginalFilename();
        if (name == null || !name.toLowerCase(Locale.ROOT).endsWith(".xlsx")) {
            throw new IllegalArgumentException(".xlsx 파일만 업로드할 수 있습니다.");
        }
        byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (IOException e) {
            throw new IllegalArgumentException("엑셀 파일을 읽지 못했습니다: " + e.getMessage());
        }
        // 확장자는 위조 가능 — xlsx 는 ZIP 컨테이너라 첫 바이트가 PK\x03\x04 여야 한다.
        if (bytes.length < 4 || bytes[0] != 0x50 || bytes[1] != 0x4B || bytes[2] != 0x03 || bytes[3] != 0x04) {
            throw new IllegalArgumentException("엑셀(.xlsx) 파일이 아닙니다. (ZIP 시그니처 불일치)");
        }
        return bytes;
    }

    private EnterpriseAssetImportFile storeImportFile(byte[] bytes, String originalName, Long currentUserId) {
        String storedName = UUID.randomUUID() + ".xlsx";
        Path target = importFileRoot.resolve(storedName).normalize();
        try {
            Files.createDirectories(importFileRoot);
            Files.write(target, bytes);
        } catch (IOException e) {
            throw new IllegalStateException("업로드 원본 파일 저장에 실패했습니다.", e);
        }
        EnterpriseAssetImportFile importFile = new EnterpriseAssetImportFile();
        importFile.setOriginalFileName(originalName);
        importFile.setStoredFileName(storedName);
        importFile.setStoragePath(storedName);
        // 클라이언트 Content-Type 은 신뢰하지 않고 검증을 통과한 xlsx 고정값으로 저장.
        importFile.setContentType(XLSX_CONTENT_TYPE);
        importFile.setFileSize((long) bytes.length);
        importFile.setUploadedBy(currentUserId == null ? null : appUserRepository.findById(currentUserId).orElse(null));
        return importFileRepository.save(importFile);
    }

    private String cleanFileName(String fileName) {
        if (fileName == null || fileName.isBlank()) return "enterprise-assets.xlsx";
        return Paths.get(fileName).getFileName().toString();
    }

    public record ImportFileContent(Resource resource, String contentType, Long fileSize, String originalFileName) {
    }

    private void addComponent(
            List<EnterpriseAssetComponentDto> components,
            EnterpriseComponentType type,
            String slot,
            int sortOrder,
            String manufacturer,
            String model,
            String clockValue,
            Integer coreCount,
            Integer capacityGb,
            String interfaceType,
            Integer quantity,
            String raidType,
            String firmwareVersion,
            String ipAddress,
            String macAddress
    ) {
        if (isBlank(manufacturer) && isBlank(model) && isBlank(ipAddress) && isBlank(macAddress) && quantity == null) {
            return;
        }
        components.add(new EnterpriseAssetComponentDto(null, type, slot, manufacturer, model, clockValue, coreCount,
                capacityGb, interfaceType, quantity, raidType, firmwareVersion, ipAddress, macAddress, null, sortOrder));
    }

    /** importFileId 가 있으면(엑셀 commit) 행 값 대신 그 원본 파일 id 를 source_file_id 로 저장한다. */
    private EnterpriseAssetDto saveAsNewRevision(EnterpriseAssetDto request, AppUser user, String action, String summary, Long importFileId) {
        if (isBlank(request.serialNumber())) {
            throw new IllegalArgumentException("일련번호는 필수입니다.");
        }
        return assetRepository.findFirstBySerialNumberIgnoreCaseAndIsLatest(request.serialNumber().trim(), "Y")
                .map(current -> saveRevisionFromCurrent(current,
                        "IMPORT".equals(action) ? keepCurrentWhereBlank(request, toDto(current)) : request,
                        user, action.equals("CREATE") ? "UPDATE" : action, summary, importFileId))
                .orElseGet(() -> saveNewAsset(request, user, action, summary, importFileId));
    }

    /**
     * 엑셀로 기존 서버를 갱신할 때: 엑셀이 비어 있는 칸(null·빈 문자열·빈 부품 목록)은 지금 값을 유지한다.
     * TMS 에서 직접 고친 호스트명·비고 등이 엑셀 빈 칸 때문에 지워지지 않게.
     */
    // ponytail: 레코드 필드 55개를 하나씩 쓰지 않으려고 리플렉션. 필드가 늘어도 자동으로 따라간다.
    public static EnterpriseAssetDto keepCurrentWhereBlank(EnterpriseAssetDto incoming, EnterpriseAssetDto current) {
        try {
            var parts = EnterpriseAssetDto.class.getRecordComponents();
            Object[] args = new Object[parts.length];
            Class<?>[] types = new Class<?>[parts.length];
            for (int i = 0; i < parts.length; i++) {
                types[i] = parts[i].getType();
                Object v = parts[i].getAccessor().invoke(incoming);
                boolean blank = v == null || (v instanceof String str && str.isBlank())
                        || (v instanceof java.util.Collection<?> c && c.isEmpty());
                args[i] = blank ? parts[i].getAccessor().invoke(current) : v;
            }
            return EnterpriseAssetDto.class.getDeclaredConstructor(types).newInstance(args);
        } catch (ReflectiveOperationException e) {
            throw new IllegalStateException("엑셀 갱신 값 병합 실패", e);
        }
    }

    private EnterpriseAssetDto saveNewAsset(EnterpriseAssetDto request, AppUser user, String action, String summary, Long importFileId) {
        EnterpriseAsset asset = new EnterpriseAsset();
        copyFields(request, asset);
        if (importFileId != null) asset.setSourceFileId(importFileId);
        asset.setRevisionId(0);
        asset.setIsLatest("Y");
        asset.setCreatedBy(user);
        asset.setUpdatedBy(user);
        rebuildComponents(asset, request.components());
        EnterpriseAsset saved = assetRepository.save(asset);
        saved.setOriginId(saved.getId());
        writeLog(saved, action, user, summary);
        return toDto(saved);
    }

    private EnterpriseAssetDto saveRevisionFromCurrent(EnterpriseAsset current, EnterpriseAssetDto request, AppUser user, String action, String summary, Long importFileId) {
        current.setIsLatest("N");
        current.setUpdatedBy(user);

        EnterpriseAsset next = new EnterpriseAsset();
        copyFields(request, next);
        if (importFileId != null) next.setSourceFileId(importFileId);
        next.setOriginId(current.getOriginId() != null ? current.getOriginId() : current.getId());
        next.setRevisionId((current.getRevisionId() == null ? 0 : current.getRevisionId()) + 1);
        next.setIsLatest("Y");
        next.setCreatedBy(current.getCreatedBy() != null ? current.getCreatedBy() : user);
        next.setUpdatedBy(user);
        rebuildComponents(next, request.components());
        EnterpriseAsset saved = assetRepository.save(next);
        writeLog(saved, action, user, summary);
        return toDto(saved);
    }

    private void copyFields(EnterpriseAssetDto source, EnterpriseAsset target) {
        target.setInternalStatus(source.internalStatus() != null ? source.internalStatus() : EnterpriseAssetInternalStatus.ACTIVE);
        target.setCiNumber(clean(source.ciNumber()));
        target.setOwnerAssetNumber(clean(source.ownerAssetNumber()));
        target.setExtAssetNumber(clean(source.extAssetNumber()));
        target.setHwType(clean(source.hwType()));
        target.setAssetStatus(clean(source.assetStatus()));
        target.setManufacturer(clean(source.manufacturer()));
        target.setModel(clean(source.model()));
        target.setSerialNumber(clean(source.serialNumber()));
        target.setTomsSync(clean(source.tomsSync()));
        target.setHostName(clean(source.hostName()));
        target.setUnitSize(source.unitSize());
        target.setLocationSite(clean(source.locationSite()));
        target.setLocationZone(clean(source.locationZone()));
        target.setLocationRow(clean(source.locationRow()));
        target.setLocationRack(clean(source.locationRack()));
        target.setLocationHall(clean(source.locationHall()));
        target.setStandardSpec(clean(source.standardSpec()));
        target.setMaintenanceCompany(clean(source.maintenanceCompany()));
        target.setMaintenanceStartDate(source.maintenanceStartDate());
        target.setMaintenanceEndDate(source.maintenanceEndDate());
        target.setOwnerName(clean(source.ownerName()));
        target.setReceivedDate(source.receivedDate());
        target.setDisposedDate(source.disposedDate());
        target.setServiceName(clean(source.serviceName()));
        target.setServiceSubCodeName(clean(source.serviceSubCodeName()));
        target.setServerGroupName(clean(source.serverGroupName()));
        target.setSystemManager(clean(source.systemManager()));
        target.setSam(clean(source.sam()));
        target.setBusinessManager(clean(source.businessManager()));
        target.setDeveloperManager(clean(source.developerManager()));
        target.setUsagePurpose(clean(source.usagePurpose()));
        target.setAccessControlled(clean(source.accessControlled()));
        target.setVirtualized(clean(source.virtualized()));
        target.setVmStatus(clean(source.vmStatus()));
        target.setHypervisor(clean(source.hypervisor()));
        target.setDataStore(clean(source.dataStore()));
        target.setParentCi(clean(source.parentCi()));
        target.setOsVersion(clean(source.osVersion()));
        target.setOsArchitecture(clean(source.osArchitecture()));
        target.setOobMac(clean(source.oobMac()));
        target.setNotes(clean(source.notes()));
        target.setSourceFileName(clean(source.sourceFileName()));
        target.setProjectName(clean(source.projectName()));
        target.setSourceFileId(source.sourceFileId());
    }

    private void rebuildComponents(EnterpriseAsset asset, List<EnterpriseAssetComponentDto> components) {
        asset.getComponents().clear();
        if (components == null) return;
        components.stream()
                .filter(c -> c.componentType() != null)
                .sorted(Comparator.comparing(c -> c.sortOrder() == null ? 0 : c.sortOrder()))
                .forEach(dto -> {
                    EnterpriseAssetComponent component = new EnterpriseAssetComponent();
                    component.setAsset(asset);
                    component.setComponentType(dto.componentType());
                    component.setSlotName(clean(dto.slotName()));
                    component.setManufacturer(clean(dto.manufacturer()));
                    component.setModel(clean(dto.model()));
                    component.setClockValue(clean(dto.clockValue()));
                    component.setCoreCount(dto.coreCount());
                    component.setCapacityGb(dto.capacityGb());
                    component.setInterfaceType(clean(dto.interfaceType()));
                    component.setQuantity(dto.quantity());
                    component.setRaidType(clean(dto.raidType()));
                    component.setFirmwareVersion(clean(dto.firmwareVersion()));
                    component.setIpAddress(clean(dto.ipAddress()));
                    component.setMacAddress(clean(dto.macAddress()));
                    component.setSortOrder(dto.sortOrder() == null ? 0 : dto.sortOrder());
                    component.setPart(resolvePart(component));
                    asset.getComponents().add(component);
                });
    }

    private Part resolvePart(EnterpriseAssetComponent component) {
        if (isBlank(component.getModel())) {
            return null;
        }
        // EnterpriseAssetComponentType → part_category.code 매핑. V019 이후 String + 소문자 통일.
        String category = switch (component.getComponentType()) {
            case CPU -> "cpu";
            case MEM -> "ram";
            case HDD -> "hdd";
            case RAID -> "raid";
            case GPU -> "gpu";
            case NIC -> "nic";
        };
        String partName = normalizePartModel(component.getModel());
        return partRepository.findFirstByCategoryAndNameOrCodeIgnoreCase(category, partName)
                .orElseGet(() -> {
                    Part part = new Part();
                    part.setCategory(category);
                    // part_code is globally UNIQUE in the shared part master.
                    // Enterprise CI sheets often repeat/truncate vendor model names, so keep the
                    // model as part_name and leave part_code empty to avoid false unique conflicts.
                    part.setPartCode(null);
                    part.setPartName(partName.length() > 150 ? partName.substring(0, 150) : partName);
                    part.setLegacy(false);
                    return partRepository.save(part);
                });
    }

    private void writeLog(EnterpriseAsset asset, String action, AppUser user, String summary) {
        EnterpriseAssetRevisionLog log = new EnterpriseAssetRevisionLog();
        log.setAsset(asset);
        log.setOriginId(asset.getOriginId() != null ? asset.getOriginId() : asset.getId());
        log.setRevisionId(asset.getRevisionId());
        log.setActionType(action);
        log.setChangedBy(user);
        log.setChangeSummary(summary);
        revisionLogRepository.save(log);
    }

    private EnterpriseAsset requireAsset(Long id) {
        return assetRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("EnterpriseAsset", id));
    }

    private AppUser requireUser(Long id) {
        if (id == null) throw new ResourceNotFoundException("로그인이 필요합니다.");
        return appUserRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("User not found: " + id));
    }

    private EnterpriseAssetDto toDto(EnterpriseAsset e) {
        return new EnterpriseAssetDto(
                e.getId(), e.getOriginId(), e.getRevisionId(), e.getIsLatest(), e.getInternalStatus(),
                e.getCiNumber(), e.getOwnerAssetNumber(), e.getExtAssetNumber(), e.getHwType(), e.getAssetStatus(),
                e.getManufacturer(), e.getModel(), e.getSerialNumber(), e.getTomsSync(), e.getHostName(),
                e.getUnitSize(), e.getLocationSite(), e.getLocationZone(), e.getLocationRow(), e.getLocationRack(), e.getLocationHall(),
                e.getStandardSpec(), e.getMaintenanceCompany(), e.getMaintenanceStartDate(), e.getMaintenanceEndDate(),
                e.getOwnerName(), e.getReceivedDate(), e.getDisposedDate(), e.getServiceName(), e.getServiceSubCodeName(),
                e.getServerGroupName(), e.getSystemManager(), e.getSam(), e.getBusinessManager(), e.getDeveloperManager(),
                e.getUsagePurpose(), e.getAccessControlled(), e.getVirtualized(), e.getVmStatus(), e.getHypervisor(),
                e.getDataStore(), e.getParentCi(), e.getOsVersion(), e.getOsArchitecture(), e.getOobMac(), e.getNotes(),
                e.getSourceFileName(),
                e.getProjectName(),
                e.getSourceFileId(),
                e.getCreatedBy() != null ? e.getCreatedBy().getId() : null,
                e.getCreatedBy() != null ? e.getCreatedBy().getUserName() : null,
                e.getUpdatedBy() != null ? e.getUpdatedBy().getId() : null,
                e.getUpdatedBy() != null ? e.getUpdatedBy().getUserName() : null,
                e.getCreatedAt(), e.getUpdatedAt(),
                e.getComponents().stream().map(this::toComponentDto).toList(),
                List.of(),
                null
        );
    }

    private EnterpriseAssetComponentDto toComponentDto(EnterpriseAssetComponent c) {
        return new EnterpriseAssetComponentDto(c.getId(), c.getComponentType(), c.getSlotName(), c.getManufacturer(),
                c.getModel(), c.getClockValue(), c.getCoreCount(), c.getCapacityGb(), c.getInterfaceType(),
                c.getQuantity(), c.getRaidType(), c.getFirmwareVersion(), c.getIpAddress(), c.getMacAddress(),
                c.getPart() != null ? c.getPart().getId() : null, c.getSortOrder());
    }

    private EnterpriseAssetRevisionLogDto toRevisionDto(EnterpriseAssetRevisionLog log) {
        return new EnterpriseAssetRevisionLogDto(log.getId(), log.getAsset().getId(), log.getOriginId(), log.getRevisionId(),
                log.getActionType(), log.getChangedBy() != null ? log.getChangedBy().getId() : null,
                log.getChangedBy() != null ? log.getChangedBy().getUserName() : null, log.getChangeSummary(), log.getCreatedAt());
    }

    private EnterpriseAssetDto withSerialFallback(EnterpriseAssetDto request, String serialNumber) {
        return new EnterpriseAssetDto(request.id(), request.originId(), request.revisionId(), request.isLatest(), request.internalStatus(),
                request.ciNumber(), request.ownerAssetNumber(), request.extAssetNumber(), request.hwType(), request.assetStatus(),
                request.manufacturer(), request.model(), isBlank(request.serialNumber()) ? serialNumber : request.serialNumber(),
                request.tomsSync(), request.hostName(), request.unitSize(), request.locationSite(), request.locationZone(),
                request.locationRow(), request.locationRack(), request.locationHall(), request.standardSpec(), request.maintenanceCompany(),
                request.maintenanceStartDate(), request.maintenanceEndDate(), request.ownerName(), request.receivedDate(),
                request.disposedDate(), request.serviceName(), request.serviceSubCodeName(), request.serverGroupName(),
                request.systemManager(), request.sam(), request.businessManager(), request.developerManager(), request.usagePurpose(),
                request.accessControlled(), request.virtualized(), request.vmStatus(), request.hypervisor(), request.dataStore(),
                request.parentCi(), request.osVersion(), request.osArchitecture(), request.oobMac(), request.notes(),
                request.sourceFileName(), request.projectName(), request.sourceFileId(), request.createdByUserId(), request.createdByUserName(), request.updatedByUserId(),
                request.updatedByUserName(), request.createdAt(), request.updatedAt(), request.components(), request.warnings(),
                request.sourceRowNumber());
    }

    private EnterpriseCompanyDashboardDto toCompanyDashboard(
            String companyName,
            List<EnterpriseAsset> assets,
            LocalDate today,
            LocalDate monthStart,
            LocalDate nextMonthStart
    ) {
        long active = assets.stream()
                .filter(asset -> asset.getInternalStatus() == EnterpriseAssetInternalStatus.ACTIVE)
                .count();
        long disposed = assets.stream()
                .filter(asset -> asset.getInternalStatus() == EnterpriseAssetInternalStatus.DISPOSED)
                .count();
        long maintenanceManaged = assets.stream()
                .filter(asset -> asset.getMaintenanceEndDate() != null)
                .count();
        long expiringThisMonth = assets.stream()
                .filter(asset -> isWithin(asset.getMaintenanceEndDate(), monthStart, nextMonthStart))
                .count();
        long expired = assets.stream()
                .filter(asset -> asset.getMaintenanceEndDate() != null && asset.getMaintenanceEndDate().isBefore(today))
                .count();
        long locationCount = assets.stream()
                .map(this::dashboardLocation)
                .filter(label -> !"미지정".equals(label))
                .distinct()
                .count();

        return new EnterpriseCompanyDashboardDto(
                companyName,
                assets.size(),
                active,
                disposed,
                maintenanceManaged,
                expiringThisMonth,
                expired,
                locationCount,
                topMetrics(assets, this::dashboardLocation, 5),
                topMetrics(assets, asset -> fallback(asset.getHwType(), "미지정"), 5),
                locations(assets)
        );
    }

    // 업체의 설치 위치 전체(대시보드 top5 와 별개). key 는 조회 API 의 loc 파라미터와 같은 모양.
    List<EnterpriseLocationCountDto> locations(List<EnterpriseAsset> assets) {
        Comparator<String> nullsLast = Comparator.nullsLast(Comparator.naturalOrder());
        return assets.stream()
                .collect(Collectors.groupingBy(
                        asset -> Arrays.asList(blankToNull(asset.getLocationSite()),
                                blankToNull(asset.getLocationZone()), blankToNull(asset.getLocationRack())),
                        Collectors.counting()))
                .entrySet().stream()
                .map(entry -> {
                    List<String> parts = entry.getKey();
                    String site = parts.get(0), zone = parts.get(1), rack = parts.get(2);
                    String key = (site == null ? "" : site) + "|" + (zone == null ? "" : zone) + "|" + (rack == null ? "" : rack);
                    String label = parts.stream().filter(Objects::nonNull).collect(Collectors.joining(" / "));
                    return new EnterpriseLocationCountDto(key, label.isEmpty() ? "미지정" : label, site, zone, rack, entry.getValue());
                })
                .sorted(Comparator.comparing(EnterpriseLocationCountDto::site, nullsLast)
                        .thenComparing(EnterpriseLocationCountDto::zone, nullsLast)
                        .thenComparing(EnterpriseLocationCountDto::rack, nullsLast))
                .toList();
    }

    private String blankToNull(String value) {
        return isBlank(value) ? null : value.trim();
    }

    private List<EnterpriseDashboardMetricDto> topMetrics(
            List<EnterpriseAsset> assets,
            java.util.function.Function<EnterpriseAsset, String> classifier,
            int limit
    ) {
        return assets.stream()
                .collect(Collectors.groupingBy(classifier, Collectors.counting()))
                .entrySet().stream()
                .sorted(Map.Entry.<String, Long>comparingByValue().reversed().thenComparing(Map.Entry.comparingByKey()))
                .limit(limit)
                .map(entry -> new EnterpriseDashboardMetricDto(entry.getKey(), entry.getValue()))
                .toList();
    }

    private String dashboardCompanyName(EnterpriseAsset asset) {
        // 업체 목록은 납품처(소유자) 기준. 유지보수 회사는 늘 테라텍이라 업체로 쓰지 않는다.
        return fallback(asset.getOwnerName(), "미지정");
    }

    private String dashboardLocation(EnterpriseAsset asset) {
        List<String> tokens = new ArrayList<>();
        if (!isBlank(asset.getLocationSite())) tokens.add(asset.getLocationSite());
        if (!isBlank(asset.getLocationZone())) tokens.add(asset.getLocationZone());
        if (!isBlank(asset.getLocationRack())) tokens.add(asset.getLocationRack());
        return tokens.isEmpty() ? "미지정" : String.join(" / ", tokens);
    }

    private boolean isWithin(LocalDate target, LocalDate startInclusive, LocalDate endExclusive) {
        return target != null && !target.isBefore(startInclusive) && target.isBefore(endExclusive);
    }

    private String fallback(String value, String defaultValue) {
        return isBlank(value) ? defaultValue : value.trim();
    }

    private boolean isTemplateOrGuideRow(Row row, EnterpriseAssetDto dto) {
        String serial = dto.serialNumber();
        return "공급업체".equals(serial) || "필수".equals(serial) || "변경불가".equals(serial)
                // 양식에 들어 있는 예시 행(0번 칸 '예시', 예시 일련번호).
                || "예시".equals(text(row, 0)) || "SGH650XVKL".equalsIgnoreCase(serial);
    }

    private boolean isEmpty(Row row) {
        for (int i = row.getFirstCellNum(); i < row.getLastCellNum(); i++) {
            if (!isBlank(text(row, i))) return false;
        }
        return true;
    }

    private String text(Row row, int index) {
        Cell cell = row.getCell(index);
        if (cell == null) return null;
        DataFormatter formatter = new DataFormatter(Locale.KOREA);
        String value = formatter.formatCellValue(cell);
        return clean(value);
    }

    private Integer integer(Row row, int index) {
        String value = text(row, index);
        if (isBlank(value) || "-".equals(value)) return null;
        try {
            return (int) Math.round(Double.parseDouble(value.replace(",", "")));
        } catch (NumberFormatException e) {
            Matcher matcher = NUMBER_PATTERN.matcher(value.replace(",", ""));
            if (!matcher.find()) return null;
            return (int) Math.round(Double.parseDouble(matcher.group()));
        }
    }

    private LocalDate date(Row row, int index) {
        Cell cell = row.getCell(index);
        if (cell == null) return null;
        if (cell.getCellType() == CellType.NUMERIC && DateUtil.isCellDateFormatted(cell)) {
            return cell.getDateCellValue().toInstant().atZone(ZoneId.systemDefault()).toLocalDate();
        }
        String value = text(row, index);
        if (isBlank(value) || "-".equals(value)) return null;
        try {
            return LocalDate.parse(value, DASH_DATE);
        } catch (DateTimeParseException ignored) {
            try {
                return LocalDate.parse(value, DOT_DATE);
            } catch (DateTimeParseException ignoredAgain) {
                return null;
            }
        }
    }

    private String clean(String value) {
        if (value == null) return null;
        String trimmed = value.trim();
        if (trimmed.isEmpty() || "-".equals(trimmed)) return null;
        return trimmed;
    }

    private String normalizePartModel(String value) {
        return clean(value).replaceAll("\\s+", " ");
    }

    private boolean isBlank(String value) {
        return value == null || value.trim().isEmpty();
    }
}
