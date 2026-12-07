package tera.inventorysystemv2.repository;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;

import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import tera.inventorysystemv2.domain.EnterpriseAsset;
import tera.inventorysystemv2.dto.EnterpriseAssetDto;
import tera.inventorysystemv2.dto.EnterpriseCompanyDashboardDto;
import tera.inventorysystemv2.dto.EnterpriseLocationCountDto;
import tera.inventorysystemv2.service.EnterpriseAssetService;

@DataJpaTest
class EnterpriseAssetRepositorySearchTest {

    @Autowired
    private EnterpriseAssetRepository repository;

    private static final PageRequest PAGE = PageRequest.of(0, 50,
            Sort.by("locationSite", "locationZone", "locationRow", "locationRack", "locationHall", "serialNumber"));

    @BeforeEach
    void setUp() {
        repository.save(asset("S3", "ZETA", "판교", "판교_3F_D", "R01"));
        repository.save(asset("S1", "ZETA", "판교", "판교_3F_D", "R01"));
        repository.save(asset("S2", "ZETA", "판교", null, "R02"));
        repository.save(asset("S4", null, null, null, null));
        repository.save(asset("S5", " ", "분당", "B1", "R09"));
        repository.save(asset("S6", "KT", "판교", "판교_3F_D", "R01"));
    }

    @Test
    void ownerAndLocFilterWithLocationSort() {
        assertThat(serials("", "ZETA", "")).containsExactly("S2", "S1", "S3"); // NULL zone 먼저(MariaDB ASC 와 동일)
        assertThat(serials("", "ZETA", "판교|판교_3F_D|R01")).containsExactly("S1", "S3");
        assertThat(serials("", "ZETA", "판교||R02")).containsExactly("S2");
        assertThat(serials("", "미지정", "")).containsExactlyInAnyOrder("S4", "S5");
        assertThat(serials("", "", "||")).containsExactly("S4");
        assertThat(serials("", "ZETA", "판교")).containsExactly("S2", "S1", "S3"); // '|' 없으면 국사만으로 거른다
        assertThat(serials("", "", "판교")).hasSize(4);
        assertThat(serials("", "", "")).hasSize(6);
    }

    @Test
    void dashboardLocationsListsEveryLocationSorted() {
        EnterpriseAssetService service = new EnterpriseAssetService(repository,
                mock(EnterpriseAssetRevisionLogRepository.class), mock(AppUserRepository.class),
                mock(PartRepository.class), mock(EnterpriseAssetImportFileRepository.class), "build/tmp-upload");
        EnterpriseCompanyDashboardDto owner = service.dashboard().companies().stream()
                .filter(c -> "ZETA".equals(c.companyName())).findFirst().orElseThrow();
        assertThat(owner.locations()).containsExactly(
                new EnterpriseLocationCountDto("판교|판교_3F_D|R01", "판교 / 판교_3F_D / R01", "판교", "판교_3F_D", "R01", 2),
                new EnterpriseLocationCountDto("판교||R02", "판교 / R02", "판교", null, "R02", 1));

        EnterpriseCompanyDashboardDto none = service.dashboard().companies().stream()
                .filter(c -> "미지정".equals(c.companyName())).findFirst().orElseThrow();
        assertThat(none.locations()).extracting(EnterpriseLocationCountDto::key).containsExactly("분당|B1|R09", "||");
        assertThat(none.locations().get(1).label()).isEqualTo("미지정");
    }

    @Test
    void fieldValuesAreDistinctTrimmedSorted() {
        EnterpriseAssetService service = new EnterpriseAssetService(repository,
                mock(EnterpriseAssetRevisionLogRepository.class), mock(AppUserRepository.class),
                mock(PartRepository.class), mock(EnterpriseAssetImportFileRepository.class), "build/tmp-upload");
        var values = service.fieldValues();
        assertThat(values.sites()).containsExactly("분당", "판교");
        assertThat(values.owners()).containsExactly("KT", "ZETA"); // 공백(" ")·null 은 빠진다
        assertThat(values.zones()).containsExactly("B1", "판교_3F_D");
    }

    @Test
    void manualCreateRejectsExistingSerial() {
        EnterpriseAssetService service = new EnterpriseAssetService(repository,
                mock(EnterpriseAssetRevisionLogRepository.class), mock(AppUserRepository.class),
                mock(PartRepository.class), mock(EnterpriseAssetImportFileRepository.class), "build/tmp-upload");
        EnterpriseAssetDto existing = new EnterpriseAssetDto(null, null, null, null, null, null, null, null, null, null,
                null, null, "s1", null, null, null, null, null, null, null, null, null, null, null, null, null, null, null,
                null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null,
                null, null, null, null, null, null, null, null, null, List.of(), null, null);
        assertThatThrownBy(() -> service.create(existing, 1L)).hasMessageContaining("이미 등록된 일련번호");
    }

    @Test
    void excelUpdateKeepsCurrentValuesWhereExcelIsBlank() {
        EnterpriseAssetDto current = dto("S1", "host-a", "직접 고친 비고", List.of(
                new tera.inventorysystemv2.dto.EnterpriseAssetComponentDto(null, null, "CPU", null, "X", null, null, null, null, 1, null, null, null, null, null, 1)));
        EnterpriseAssetDto excel = dto("S1", " ", null, List.of());
        EnterpriseAssetDto merged = EnterpriseAssetService.keepCurrentWhereBlank(excel, current);
        assertThat(merged.hostName()).isEqualTo("host-a");
        assertThat(merged.notes()).isEqualTo("직접 고친 비고");
        assertThat(merged.components()).hasSize(1);

        EnterpriseAssetDto excel2 = dto("S1", "host-b", null, List.of());
        assertThat(EnterpriseAssetService.keepCurrentWhereBlank(excel2, current).hostName()).isEqualTo("host-b"); // 값이 있으면 엑셀이 이긴다
    }

    private static EnterpriseAssetDto dto(String serial, String host, String notes, List<tera.inventorysystemv2.dto.EnterpriseAssetComponentDto> comps) {
        return new EnterpriseAssetDto(null, null, null, null, null, null, null, null, null, null,
                null, null, serial, null, host, null, null, null, null, null, null, null, null, null, null, null, null, null,
                null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, notes,
                null, null, null, null, null, null, null, null, null, comps, null, null);
    }

    private List<String> serials(String q, String owner, String loc) {
        return repository.searchLatest(q, owner, loc, PAGE).map(EnterpriseAsset::getSerialNumber).getContent();
    }

    private EnterpriseAsset asset(String serial, String owner, String site, String zone, String rack) {
        EnterpriseAsset a = new EnterpriseAsset();
        a.setSerialNumber(serial);
        a.setOwnerName(owner);
        a.setLocationSite(site);
        a.setLocationZone(zone);
        a.setLocationRack(rack);
        return a;
    }
}
