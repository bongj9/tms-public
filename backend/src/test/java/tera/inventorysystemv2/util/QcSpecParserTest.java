package tera.inventorysystemv2.util;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;

/**
 * {@link QcSpecParser} 단위 테스트.
 *
 * <p>프론트 parseInventorySpec.ts 1:1 포팅 결과가 식별키 3종과 collectedSpec JSON
 * (프론트 CollectedSpec 타입과 동일한 모양)을 올바로 만드는지 검증한다.
 */
class QcSpecParserTest {

    private static final ObjectMapper MAPPER = new ObjectMapper();

    /** dmidecode/lspci/lsblk 덤프를 본뜬 대표 샘플 txt(섹션 헤더 + 들여쓰기 값). */
    private static final String SAMPLE = String.join("\n",
            "CPU Name",
            "\tVersion: Intel(R) Xeon(R) Silver 4310 CPU @ 2.10GHz",
            "\tVersion: Intel(R) Xeon(R) Silver 4310 CPU @ 2.10GHz",
            "System Name",
            "\tManufacturer: Supermicro",
            "\tProduct Name: Super Server",
            "\tSerial Number: S123456789",
            "\tUUID: 11111111-2222-3333-4444-555555555555",
            "MainBoard Serial No",
            "\tSerial Number: MB-987654321",
            "MEM intalled",
            "\tSize: 32 GB",
            "\tVolatile Size: 64 GB",
            "\tSize: 32 GB",
            "\tSize: 16 GB",
            "\tNo Module Installed",
            "Disk installed",
            "\tDisk /dev/nvme0n1: 1.82 TiB, 2000398934016 bytes, 3907029168 sectors",
            "\tDisk model: Samsung SSD 980 PRO 2TB",
            "\tDisk /dev/sda: 14.55 GiB, 15625879552 bytes",
            "\tDisk model: SanDisk Cruzer Blade",
            "PCI installed",
            "\t3b:00.0 Ethernet controller: Intel Corporation Ethernet Controller X710 for 10GBASE-T (rev 02)",
            "\t3b:00.0 Ethernet controller: Intel Corporation Ethernet Controller X710 for 10GBASE-T (rev 02)",
            "\t3b:00.1 Ethernet controller: Intel Corporation Ethernet Controller X710 for 10GBASE-T (rev 02)",
            "\t01:00.0 VGA compatible controller: NVIDIA Corporation GF108 [GeForce GT 730] (rev a1)",
            "\t18:00.0 RAID bus controller: Broadcom / LSI MegaRAID Tri-Mode SAS3508 (rev 01)",
            "Extra Back Data",
            "\tNVIDIA-SMI has failed because it couldn't communicate with the NVIDIA driver.",
            "");

    @Test
    void parsesIdentityKeysAndCollectedSpec() throws Exception {
        QcSpecParser.ParsedInventorySpec parsed = QcSpecParser.parse(SAMPLE);

        // 식별키 3종
        assertThat(parsed.systemSerialNo()).isEqualTo("S123456789");
        assertThat(parsed.mainboardSerialNo()).isEqualTo("MB-987654321");
        assertThat(parsed.systemUuid()).isEqualTo("11111111-2222-3333-4444-555555555555");

        // collectedSpec JSON — 프론트 CollectedSpec 타입과 동일한 키/구조
        JsonNode spec = MAPPER.readTree(parsed.collectedSpecJson());

        assertThat(spec.get("manufacturer").asText()).isEqualTo("Supermicro");
        assertThat(spec.get("productName").asText()).isEqualTo("Super Server");

        // cpu: { model, count } — 동일 모델 2소켓
        assertThat(spec.get("cpu").get("model").asText())
                .isEqualTo("Intel(R) Xeon(R) Silver 4310 CPU @ 2.10GHz");
        assertThat(spec.get("cpu").get("count").asInt()).isEqualTo(2);

        // memory: totalGb=32+32+16=80, 'Volatile Size'/'No Module Installed' 제외, 크기 내림차순 그룹핑
        assertThat(spec.get("memory").get("totalGb").asInt()).isEqualTo(80);
        JsonNode modules = spec.get("memory").get("modules");
        assertThat(modules).hasSize(2);
        assertThat(modules.get(0).get("sizeGb").asInt()).isEqualTo(32);
        assertThat(modules.get(0).get("count").asInt()).isEqualTo(2);
        assertThat(modules.get(1).get("sizeGb").asInt()).isEqualTo(16);
        assertThat(modules.get(1).get("count").asInt()).isEqualTo(1);

        // disks: USB 부팅매체(SanDisk Cruzer) 제외 → 1개, size 페어링
        JsonNode disks = spec.get("disks");
        assertThat(disks).hasSize(1);
        assertThat(disks.get(0).get("model").asText()).isEqualTo("Samsung SSD 980 PRO 2TB");
        assertThat(disks.get(0).get("size").asText()).isEqualTo("1.82 TiB");

        // nics: 완전 동일 줄 dedup 후 모델별 count(같은 모델 2포트) → count=2, 모델명 정리
        JsonNode nics = spec.get("nics");
        assertThat(nics).hasSize(1);
        assertThat(nics.get(0).get("model").asText()).isEqualTo("Intel X710 for 10GBASE-T");
        assertThat(nics.get(0).get("count").asInt()).isEqualTo(2);

        // gpus: 대괄호 내부 모델명 선호 + 벤더 접두 → 'NVIDIA GeForce GT 730'
        JsonNode gpus = spec.get("gpus");
        assertThat(gpus).hasSize(1);
        assertThat(gpus.get(0).get("model").asText()).isEqualTo("NVIDIA GeForce GT 730");

        // raids: MegaRAID 줄 캡처
        JsonNode raids = spec.get("raids");
        assertThat(raids).hasSize(1);
        assertThat(raids.get(0).get("model").asText())
                .isEqualTo("Broadcom / LSI MegaRAID Tri-Mode SAS3508");
    }

    @Test
    void duplicatedDumpBlocksParsedAsSingleBlock() throws Exception {
        // 수집 스크립트(TMS_speck_send)가 파일명에 타임스탬프 없이 같은 파일에 append(>>)하면,
        // 같은 서버를 재실행했을 때 덤프 블록이 통째로 2회(이상) 누적된다.
        // 이때도 첫 블록만 잡아 CPU/RAM/디스크가 블록 수만큼 배로 부풀려지지 않아야 한다.
        String doubled = SAMPLE + "\n" + SAMPLE;
        QcSpecParser.ParsedInventorySpec parsed = QcSpecParser.parse(doubled);

        // 식별키는 첫 블록에서 정상 추출
        assertThat(parsed.systemSerialNo()).isEqualTo("S123456789");
        assertThat(parsed.mainboardSerialNo()).isEqualTo("MB-987654321");

        JsonNode spec = MAPPER.readTree(parsed.collectedSpecJson());

        // CPU: 4 가 아니라 2 (소켓 2개)
        assertThat(spec.get("cpu").get("count").asInt()).isEqualTo(2);

        // RAM: 160 이 아니라 80, 32GB 모듈도 ×4 가 아니라 ×2
        assertThat(spec.get("memory").get("totalGb").asInt()).isEqualTo(80);
        JsonNode modules = spec.get("memory").get("modules");
        assertThat(modules).hasSize(2);
        assertThat(modules.get(0).get("sizeGb").asInt()).isEqualTo(32);
        assertThat(modules.get(0).get("count").asInt()).isEqualTo(2);
        assertThat(modules.get(1).get("sizeGb").asInt()).isEqualTo(16);
        assertThat(modules.get(1).get("count").asInt()).isEqualTo(1);

        // 디스크: 4 가 아니라 1 (USB 제외 후 단일)
        assertThat(spec.get("disks")).hasSize(1);
        assertThat(spec.get("disks").get(0).get("model").asText()).isEqualTo("Samsung SSD 980 PRO 2TB");

        // NIC: 모델 1종 ×2포트 (블록 중복과 무관)
        assertThat(spec.get("nics")).hasSize(1);
        assertThat(spec.get("nics").get(0).get("count").asInt()).isEqualTo(2);

        // GPU/RAID 도 중복 없이 1개씩
        assertThat(spec.get("gpus")).hasSize(1);
        assertThat(spec.get("raids")).hasSize(1);
    }

    @Test
    void diskWithoutSizeOmitsSizeKey() throws Exception {
        String txt = String.join("\n",
                "System Name",
                "\tSerial Number: SX",
                "Disk installed",
                "\tDisk model: WD Blue 1TB",
                "");
        QcSpecParser.ParsedInventorySpec parsed = QcSpecParser.parse(txt);
        JsonNode disks = MAPPER.readTree(parsed.collectedSpecJson()).get("disks");
        assertThat(disks).hasSize(1);
        assertThat(disks.get(0).has("size")).isFalse(); // size 없으면 키 자체 생략(.ts 와 동일)
        assertThat(disks.get(0).get("model").asText()).isEqualTo("WD Blue 1TB");
    }

    @Test
    void nullFieldsSerializedAsNull() throws Exception {
        // 식별 섹션은 있으나 사양 섹션이 없는 최소 txt → cpu/memory/manufacturer 등 null
        String txt = String.join("\n",
                "MainBoard Serial No",
                "\tSerial Number: MB-ONLY",
                "");
        QcSpecParser.ParsedInventorySpec parsed = QcSpecParser.parse(txt);
        assertThat(parsed.mainboardSerialNo()).isEqualTo("MB-ONLY");

        JsonNode spec = MAPPER.readTree(parsed.collectedSpecJson());
        assertThat(spec.get("manufacturer").isNull()).isTrue();
        assertThat(spec.get("productName").isNull()).isTrue();
        assertThat(spec.get("cpu").isNull()).isTrue();
        assertThat(spec.get("memory").isNull()).isTrue();
        // 빈 배열들도 키가 존재해야 한다
        assertThat(spec.get("disks").isArray()).isTrue();
        assertThat(spec.get("disks")).isEmpty();
        assertThat(spec.get("nics")).isEmpty();
        assertThat(spec.get("gpus")).isEmpty();
        assertThat(spec.get("raids")).isEmpty();
    }

    @Test
    void throwsOnEmptyText() {
        assertThatThrownBy(() -> QcSpecParser.parse("   "))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void throwsWhenNoRecognizableSection() {
        assertThatThrownBy(() -> QcSpecParser.parse("garbage line\nanother garbage line\n"))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
