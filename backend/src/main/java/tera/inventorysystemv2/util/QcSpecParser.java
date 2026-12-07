package tera.inventorysystemv2.util;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 실제 하드웨어 스펙 txt(raw dmidecode/lspci/lsblk 등 명령 덤프)를 파싱한다.
 *
 * <p>프론트 {@code frontend-web/src/utils/parseInventorySpec.ts} 를 1:1 포팅한 순수 함수형 파서.
 * 납품 서버 스크립트가 raw txt 만 보내도 프론트 드롭과 동일한 결과(식별키 3종 + collectedSpec JSON)
 * 가 나오도록 한다.
 *
 * <p>txt 양식(섹션 헤더 + 들여쓰기 값) 섹션 순서(대표):
 *   CPU Name / System Name / MainBoard Serial No / Total MEM / RAM factor:.. /
 *   MEM intalled / Disk installed / PCI installed / rmm4 install(if 02 popup) / Extra Back Data
 *
 * <p>견고성: CRLF/CR, 탭·다중 공백, 없는 섹션/빈 섹션 허용. 식별 섹션이 전무하면 명확한 예외를 throw.
 *
 * <p>반환 JSON 모양은 프론트 {@code CollectedSpec} 타입과 정확히 동일해야 한다
 * (프론트 {@code CollectedSpecView} 가 이 JSON 을 그대로 렌더하므로 키/구조가 1바이트도 어긋나면 안 됨).
 */
public final class QcSpecParser {

    private QcSpecParser() {
        // 순수 유틸리티(상태 없음) — 인스턴스화 금지.
    }

    /**
     * collectedSpec JSON 직렬화 전용 ObjectMapper.
     * - {@code @JsonInclude(NON_NULL)} 을 disk.size 같은 optional 키에만 제한적으로 적용하기 위해
     *   필드 단위 어노테이션을 쓰고, 매퍼 전역으로는 null 도 그대로 직렬화한다
     *   (manufacturer/productName/cpu/memory 의 null 은 프론트가 {@code | null} 로 기대하므로 유지).
     */
    private static final ObjectMapper MAPPER = new ObjectMapper();

    /** parseInventorySpec 반환 구조. */
    public record ParsedInventorySpec(
            /** 시스템 시리얼 (System Name 섹션의 Serial Number). */
            String systemSerialNo,
            /** 메인보드 시리얼 (MainBoard Serial No 섹션의 Serial Number). */
            String mainboardSerialNo,
            /** dmidecode 시스템 UUID (System Name 섹션의 UUID). */
            String systemUuid,
            /** CollectedSpec 을 JSON.stringify 한 문자열 — 프론트 CollectedSpec 타입과 1:1. */
            String collectedSpecJson) {
    }

    // ── CollectedSpec JSON DTO (프론트 CollectedSpec 타입과 1:1 미러) ──────────────

    /** 프론트 CollectedSpec.cpu: {@code { model: string; count: number } | null} */
    private record CpuSpec(String model, int count) {
    }

    /** 프론트 memory.modules[]: {@code { sizeGb: number; count: number }} */
    private record MemoryModule(int sizeGb, int count) {
    }

    /** 프론트 CollectedSpec.memory: {@code { totalGb: number; modules: ... } | null} */
    private record MemorySpec(int totalGb, List<MemoryModule> modules) {
    }

    /**
     * 프론트 disks[]: {@code { model: string; size?: string }}.
     * {@code size} 는 없으면 키 자체를 생략(.ts 와 동일)하기 위해 NON_NULL 직렬화.
     */
    @JsonInclude(JsonInclude.Include.NON_NULL)
    private record DiskSpec(String model, String size) {
    }

    /** 프론트 nics[]: {@code { model: string; count: number }} */
    private record NicSpec(String model, int count) {
    }

    /** 프론트 gpus[]: {@code { model: string }} */
    private record GpuSpec(String model) {
    }

    /** 프론트 raids[]: {@code { model: string }} */
    private record RaidSpec(String model) {
    }

    /** 프론트 CollectedSpec 전체. 직렬화 키/순서가 프론트 타입과 1:1. */
    private record CollectedSpec(
            String manufacturer,
            String productName,
            CpuSpec cpu,
            MemorySpec memory,
            List<DiskSpec> disks,
            List<NicSpec> nics,
            List<GpuSpec> gpus,
            List<RaidSpec> raids) {
    }

    // ── 정리 함수들 ──────────────────────────────────────────────────────────────

    /** 트림 후 빈 문자열이면 null. */
    private static String nz(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.length() > 0 ? trimmed : null;
    }

    /**
     * raw txt 를 "섹션명 → 그 섹션에 속한 줄들(원본, 트림 전)" 로 분해한다.
     * 섹션 헤더 = 들여쓰기가 전혀 없는(맨 앞이 공백/탭이 아닌) 비어있지 않은 줄.
     * 단, 알려진 섹션 헤더 집합에 대해서만 섹션을 새로 연다(그 외 비들여쓰기 줄은 현재 섹션에 포함).
     */
    private static final String[] KNOWN_SECTION_HEADERS = {
            "CPU Name",
            "System Name",
            "MainBoard Serial No",
            "Total MEM",
            "MEM intalled", // 원문 오타 그대로(intalled). 방어적으로 'MEM installed' 도 인식.
            "MEM installed",
            "Disk installed",
            "PCI installed",
            "rmm4 install",
            "Extra Back Data",
    };

    private static Map<String, List<String>> splitSections(String text) {
        String[] lines = text.replaceAll("\\r\\n?", "\n").split("\n", -1);
        Map<String, List<String>> sections = new LinkedHashMap<>();
        String current = null;

        for (String rawLine : lines) {
            // 들여쓰기 여부: 맨 앞 문자가 공백/탭이면 값 줄.
            boolean isIndented = !rawLine.isEmpty()
                    && (rawLine.charAt(0) == ' ' || rawLine.charAt(0) == '\t');
            String trimmed = rawLine.trim();

            if (!isIndented && trimmed.length() > 0) {
                // 알려진 섹션 헤더로 시작하면 새 섹션을 연다.
                String matched = null;
                for (String h : KNOWN_SECTION_HEADERS) {
                    if (trimmed.equals(h) || trimmed.startsWith(h)) {
                        matched = h;
                        break;
                    }
                }
                if (matched != null) {
                    // 'MEM installed' 는 'MEM intalled' 와 같은 버킷으로 통합.
                    String key = matched.equals("MEM installed") ? "MEM intalled" : matched;
                    // 같은 섹션 헤더가 다시 등장 = 수집 스크립트(TMS_speck_send)가 같은 파일에
                    // append(>>)하여 덤프 블록이 통째로 2회 이상 누적된 경우. 둘째 블록부터는
                    // 무시(첫 블록만 사용)해야 CPU/RAM/디스크가 블록 수만큼 배로 부풀려지지 않는다.
                    if (sections.containsKey(key)) {
                        break;
                    }
                    current = key;
                    sections.put(key, new ArrayList<>());
                    continue;
                }
            }
            if (current != null) {
                sections.get(current).add(rawLine);
            }
        }
        return sections;
    }

    /** 한 섹션 안에서 `라벨: 값` 형태 첫 매칭 값. */
    private static String firstFieldValue(List<String> sectionLines, String label) {
        if (sectionLines == null) {
            return null;
        }
        Pattern re = Pattern.compile(
                "^\\s*" + Pattern.quote(label) + "\\s*:\\s*(.+?)\\s*$",
                Pattern.CASE_INSENSITIVE);
        for (String line : sectionLines) {
            Matcher m = re.matcher(line);
            if (m.matches()) {
                return nz(m.group(1));
            }
        }
        return null;
    }

    /** CPU 모델명 정리: 다중 공백 정리. */
    private static String cleanCpuModel(String raw) {
        return raw.replaceAll("\\s+", " ").trim();
    }

    /** CPU Name 섹션: Version: 줄 = 소켓별 CPU. 모델(첫 줄 트림) + count(줄 수). */
    private static CpuSpec parseCpu(List<String> sectionLines) {
        if (sectionLines == null) {
            return null;
        }
        Pattern re = Pattern.compile("^\\s*Version\\s*:\\s*(.+?)\\s*$", Pattern.CASE_INSENSITIVE);
        List<String> versions = new ArrayList<>();
        for (String line : sectionLines) {
            Matcher m = re.matcher(line);
            if (m.matches() && nz(m.group(1)) != null) {
                versions.add(cleanCpuModel(m.group(1)));
            }
        }
        if (versions.isEmpty()) {
            return null;
        }
        return new CpuSpec(versions.get(0), versions.size());
    }

    /** MEM intalled 섹션: `Size: NN GB` 줄만(‘Volatile Size’/‘No Module Installed’ 제외). 크기별 그룹핑. */
    private static MemorySpec parseMemory(List<String> sectionLines) {
        if (sectionLines == null) {
            return null;
        }
        // 'Volatile Size:' / 'Non-Volatile Size:' / 'Logical Size:' / 'Cache Size:' 제외 → 'Size:' 로 시작하는 줄만.
        Pattern re = Pattern.compile("^\\s*Size\\s*:\\s*(\\d+)\\s*GB\\s*$", Pattern.CASE_INSENSITIVE);
        // 삽입 순서 보존(.ts 는 Map 삽입 순서대로 쌓은 뒤 크기 내림차순 정렬).
        Map<Integer, Integer> counts = new LinkedHashMap<>();
        int totalGb = 0;
        for (String line : sectionLines) {
            Matcher m = re.matcher(line);
            if (!m.matches()) {
                continue;
            }
            int sizeGb;
            try {
                sizeGb = Integer.parseInt(m.group(1));
            } catch (NumberFormatException e) {
                continue;
            }
            if (sizeGb <= 0) {
                continue;
            }
            counts.merge(sizeGb, 1, Integer::sum);
            totalGb += sizeGb;
        }
        if (counts.isEmpty()) {
            return null;
        }
        List<MemoryModule> modules = new ArrayList<>();
        counts.entrySet().stream()
                .sorted((a, b) -> Integer.compare(b.getKey(), a.getKey()))
                .forEach(e -> modules.add(new MemoryModule(e.getKey(), e.getValue())));
        return new MemorySpec(totalGb, modules);
    }

    /** USB 부팅매체로 보이는 디스크 모델 제외 판정. */
    private static boolean isUsbBootMedia(String model) {
        String lower = model.toLowerCase();
        return lower.contains("sandisk") || lower.contains("cruzer");
    }

    /** Disk installed 섹션: `Disk model:` 줄 → 모델. 직전 `Disk /dev/..: <크기>` 와 페어링해 size. */
    private static List<DiskSpec> parseDisks(List<String> sectionLines) {
        List<DiskSpec> disks = new ArrayList<>();
        if (sectionLines == null) {
            return disks;
        }
        // 'Disk /dev/nvme0n1: 1.82 TiB, 2000398934016 bytes, ...' → 크기 캡처.
        Pattern devRe = Pattern.compile(
                "^\\s*Disk\\s+/dev/\\S+:\\s*([\\d.]+\\s*[KMGT]i?B)\\b",
                Pattern.CASE_INSENSITIVE);
        Pattern modelRe = Pattern.compile("^\\s*Disk model\\s*:\\s*(.+?)\\s*$", Pattern.CASE_INSENSITIVE);
        String pendingSize = null;
        for (String line : sectionLines) {
            Matcher dev = devRe.matcher(line);
            if (dev.find()) {
                pendingSize = nz(dev.group(1));
                continue;
            }
            Matcher model = modelRe.matcher(line);
            if (model.matches()) {
                String m = cleanCpuModel(model.group(1)); // 다중 공백 정리 재사용
                if (!m.isEmpty() && !isUsbBootMedia(m)) {
                    disks.add(pendingSize != null ? new DiskSpec(m, pendingSize) : new DiskSpec(m, null));
                }
                pendingSize = null;
            }
        }
        return disks;
    }

    /** Ethernet controller 모델명 정리: 'Intel Corporation ... X710 ... (rev 02)' → 'Intel X710 ...'. */
    private static String cleanNicModel(String raw) {
        String s = raw.trim();
        s = s.replaceAll("(?i)\\s*\\(rev [0-9a-f]+\\)\\s*$", ""); // rev 제거
        s = s.replaceFirst("(?i)Corporation\\s+", ""); // 'Intel Corporation' → 'Intel'
        s = s.replaceFirst("(?i)Ethernet Controller\\s+", ""); // 중복 'Ethernet Controller' 제거(모델 앞)
        return s.replaceAll("\\s+", " ").trim();
    }

    /** PCI installed 섹션: `Ethernet controller:` 줄. 완전중복 dedup 후 모델별 count. */
    private static List<NicSpec> parseNics(List<String> pciLines) {
        List<NicSpec> result = new ArrayList<>();
        if (pciLines == null) {
            return result;
        }
        // 'BUS Ethernet controller: <model>' — 완전 동일 줄 dedup(블록 2회 출력됨).
        Pattern re = Pattern.compile(
                "^([0-9a-f]{2}:[0-9a-f]{2}\\.[0-9a-f])\\s+Ethernet controller:\\s*(.+?)\\s*$",
                Pattern.CASE_INSENSITIVE);
        Set<String> seen = new LinkedHashSet<>();
        Map<String, Integer> byModel = new LinkedHashMap<>();
        for (String rawLine : pciLines) {
            String line = rawLine.trim();
            Matcher m = re.matcher(line);
            if (!m.matches()) {
                continue;
            }
            if (seen.contains(line)) {
                continue; // 완전 동일 줄(버스주소 포함) 중복 제거
            }
            seen.add(line);
            String model = cleanNicModel(m.group(2));
            if (model.isEmpty()) {
                continue;
            }
            byModel.merge(model, 1, Integer::sum);
        }
        byModel.forEach((model, count) -> result.add(new NicSpec(model, count)));
        return result;
    }

    /** PCI VGA/3D 컨트롤러 모델명 정리: 'NVIDIA Corporation GF108 [GeForce GT 730] (rev a1)' → 'NVIDIA GeForce GT 730'. */
    private static String cleanGpuModel(String raw) {
        String s = raw.trim();
        s = s.replaceAll("(?i)\\s*\\(rev [0-9a-f]+\\)\\s*$", "");
        // 대괄호 안 모델명이 있으면 그걸 선호: 'NVIDIA Corporation GF108 [GeForce GT 730]' → 'GeForce GT 730'
        Matcher bracket = Pattern.compile("\\[([^\\]]+)\\]").matcher(s);
        boolean hasBracket = bracket.find();
        String vendor;
        if (Pattern.compile("nvidia", Pattern.CASE_INSENSITIVE).matcher(s).find()) {
            vendor = "NVIDIA";
        } else if (Pattern.compile("amd|radeon|ati", Pattern.CASE_INSENSITIVE).matcher(s).find()) {
            vendor = "AMD";
        } else if (Pattern.compile("intel", Pattern.CASE_INSENSITIVE).matcher(s).find()) {
            vendor = "Intel";
        } else {
            vendor = "";
        }
        if (hasBracket) {
            String inner = bracket.group(1).trim();
            boolean vendorInInner = !vendor.isEmpty()
                    && Pattern.compile(Pattern.quote(vendor), Pattern.CASE_INSENSITIVE).matcher(inner).find();
            return (!vendor.isEmpty() && !vendorInInner ? vendor + " " + inner : inner).trim();
        }
        s = s.replaceFirst("(?i)Corporation\\s+", "");
        return s.replaceAll("\\s+", " ").trim();
    }

    /** PCI installed 섹션: VGA/3D 컨트롤러 → GPU. */
    private static List<GpuSpec> parseGpus(List<String> pciLines, List<String> extraBackLines) {
        List<GpuSpec> gpus = new ArrayList<>();
        Set<String> seen = new LinkedHashSet<>();
        if (pciLines != null) {
            Pattern re = Pattern.compile(
                    "\\b(?:VGA compatible controller|3D controller):\\s*(.+?)\\s*$",
                    Pattern.CASE_INSENSITIVE);
            for (String rawLine : pciLines) {
                String line = rawLine.trim();
                Matcher m = re.matcher(line);
                if (!m.find()) {
                    continue;
                }
                String model = cleanGpuModel(m.group(1));
                if (model.isEmpty() || seen.contains(model)) {
                    continue;
                }
                seen.add(model);
                gpus.add(new GpuSpec(model));
            }
        }
        // Extra Back Data 의 nvidia-smi 가 실패문구면 추가 정보 없음. 성공 표라면 PCI 결과로 충분.
        // (.ts 의 void extraBackLines 와 동일 — 현재는 사용하지 않음)
        return gpus;
    }

    /** PCI installed 섹션: RAID/SAS/MegaRAID 컨트롤러 줄. 완전중복 dedup. 없으면 []. */
    private static List<RaidSpec> parseRaids(List<String> pciLines) {
        List<RaidSpec> raids = new ArrayList<>();
        if (pciLines == null) {
            return raids;
        }
        Pattern re = Pattern.compile(
                "\\b(?:RAID bus controller|Serial Attached SCSI controller):\\s*(.+?)\\s*$",
                Pattern.CASE_INSENSITIVE);
        Pattern megaTail = Pattern.compile(":\\s*(.+?)\\s*$");
        Pattern megaDetect = Pattern.compile("MegaRAID", Pattern.CASE_INSENSITIVE);
        Set<String> seen = new LinkedHashSet<>();
        for (String rawLine : pciLines) {
            String line = rawLine.trim();
            String captured = null;
            Matcher m = re.matcher(line);
            if (m.find()) {
                captured = m.group(1);
            } else if (megaDetect.matcher(line).find()) {
                Matcher mm = megaTail.matcher(line);
                if (mm.find()) {
                    captured = mm.group(1);
                }
            }
            if (captured == null) {
                continue;
            }
            String model = captured
                    .replaceAll("(?i)\\s*\\(rev [0-9a-f]+\\)\\s*$", "")
                    .replaceFirst("(?i)Corporation\\s+", "")
                    .replaceAll("\\s+", " ")
                    .trim();
            if (model.isEmpty() || seen.contains(model)) {
                continue;
            }
            seen.add(model);
            raids.add(new RaidSpec(model));
        }
        return raids;
    }

    /**
     * 하드웨어 스펙 txt 본문을 파싱한다.
     *
     * @param text txt 파일 전체 텍스트
     * @return {systemSerialNo, mainboardSerialNo, systemUuid, collectedSpecJson}
     * @throws IllegalArgumentException 빈 파일이거나 식별 섹션이 전무하면(=올바른 스펙 txt 가 아니면)
     */
    public static ParsedInventorySpec parse(String text) {
        if (text == null || text.trim().isEmpty()) {
            throw new IllegalArgumentException("빈 파일입니다. 하드웨어 스펙 txt를 확인하세요.");
        }

        Map<String, List<String>> sections = splitSections(text);

        List<String> systemLines = sections.get("System Name");
        List<String> mainboardLines = sections.get("MainBoard Serial No");

        // 식별 섹션이 하나도 없으면 올바른 양식이 아님.
        if (systemLines == null && mainboardLines == null && sections.get("CPU Name") == null) {
            throw new IllegalArgumentException(
                    "인식할 수 있는 섹션(System Name / MainBoard Serial No / CPU Name)이 없습니다. "
                            + "올바른 하드웨어 스펙 txt가 맞는지 확인하세요.");
        }

        String systemSerialNo = firstFieldValue(systemLines, "Serial Number");
        String systemUuid = firstFieldValue(systemLines, "UUID");
        String manufacturer = firstFieldValue(systemLines, "Manufacturer");
        String productName = firstFieldValue(systemLines, "Product Name");
        String mainboardSerialNo = firstFieldValue(mainboardLines, "Serial Number");

        CollectedSpec spec = new CollectedSpec(
                manufacturer,
                productName,
                parseCpu(sections.get("CPU Name")),
                parseMemory(sections.get("MEM intalled")),
                parseDisks(sections.get("Disk installed")),
                parseNics(sections.get("PCI installed")),
                parseGpus(sections.get("PCI installed"), sections.get("Extra Back Data")),
                parseRaids(sections.get("PCI installed")));

        String json;
        try {
            json = MAPPER.writeValueAsString(spec);
        } catch (JsonProcessingException e) {
            // 순수 record 직렬화라 실질적으로 발생하지 않음. 발생 시 명확히 알린다.
            throw new IllegalStateException("collectedSpec JSON 직렬화에 실패했습니다.", e);
        }

        return new ParsedInventorySpec(systemSerialNo, mainboardSerialNo, systemUuid, json);
    }
}
