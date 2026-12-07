package tera.inventorysystemv2.repository;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.data.jpa.test.autoconfigure.DataJpaTest;
import tera.inventorysystemv2.domain.EnterpriseAsRequest;
import tera.inventorysystemv2.domain.EnterpriseAsset;
import tera.inventorysystemv2.dto.EnterpriseAsRequestDto;
import tera.inventorysystemv2.service.EnterpriseAsRequestService;

@DataJpaTest
class EnterpriseAsRequestProjectTest {

    @Autowired
    private EnterpriseAsRequestRepository asRepository;
    @Autowired
    private EnterpriseAssetRepository assetRepository;

    private EnterpriseAsRequestService service;
    private EnterpriseAsset rev0;
    private EnterpriseAsset rev1;

    @BeforeEach
    void setUp() {
        service = new EnterpriseAsRequestService(asRepository, assetRepository,
                mock(AppUserRepository.class), mock(EnterpriseAsRequestModificationLogRepository.class),
                mock(EnterpriseSupportTicketRepository.class));

        // 같은 서버의 리비전 2개(rev0 = 최초, rev1 = 수정본)
        rev0 = asset("S1", "알파사업");
        rev0.setIsLatest("N");
        rev0 = assetRepository.save(rev0);
        rev0.setOriginId(rev0.getId());
        rev1 = asset("S1", "알파사업");
        rev1.setOriginId(rev0.getId());
        rev1.setRevisionId(1);
        rev1 = assetRepository.save(rev1);
        EnterpriseAsset other = assetRepository.save(asset("S2", "베타사업"));

        asRepository.save(as("rev0 건", rev0, null));
        asRepository.save(as("rev1 건", rev1, null));
        asRepository.save(as("다른 서버 건", other, null));
        asRepository.save(as("자유 접수 알파", null, "알파사업"));

        // 운영 이관 데이터: 예전 리비전(사업명 없음)에 연결된 A/S, 최신 리비전에만 사업명이 있다.
        EnterpriseAsset old = asset("S3", null);
        old.setIsLatest("N");
        old = assetRepository.save(old);
        old.setOriginId(old.getId());
        EnterpriseAsset latest = asset("S3", "감마사업");
        latest.setOriginId(old.getId());
        latest.setRevisionId(1);
        assetRepository.save(latest);
        asRepository.save(as("예전 리비전 건", old, null));
    }

    @Test
    void oldRevisionRequestUsesLatestRevisionProjectName() {
        assertThat(service.findByProject("감마사업")).extracting(EnterpriseAsRequestDto::issueSummary)
                .containsExactly("예전 리비전 건");
        assertThat(service.findByProject("감마사업").get(0).projectName()).isEqualTo("감마사업");
        assertThat(service.search("감마")).extracting(EnterpriseAsRequestDto::projectName).containsExactly("감마사업");
    }

    @Test
    void byAssetIgnoresRevision() {
        assertThat(service.findByAsset(rev1.getId())).extracting(EnterpriseAsRequestDto::issueSummary)
                .containsExactlyInAnyOrder("rev0 건", "rev1 건");
        assertThat(service.findByAsset(rev0.getId())).hasSize(2);
        assertThat(service.findByAsset(999_999L)).isEmpty();
    }

    @Test
    void byProjectMatchesRequestOrAssetProjectName() {
        assertThat(service.findByProject("알파사업")).extracting(EnterpriseAsRequestDto::issueSummary)
                .containsExactlyInAnyOrder("rev0 건", "rev1 건", "자유 접수 알파");
        assertThat(service.findByProject("알파사업")).allMatch(d -> "알파사업".equals(d.projectName()));
        assertThat(service.findByProject(" ")).isEmpty();
    }

    @Test
    void searchMatchesProjectName() {
        assertThat(service.search("베타")).extracting(EnterpriseAsRequestDto::issueSummary)
                .containsExactly("다른 서버 건");
        assertThat(service.search("알파")).hasSize(3);
    }

    private EnterpriseAsset asset(String serial, String projectName) {
        EnterpriseAsset a = new EnterpriseAsset();
        a.setSerialNumber(serial);
        a.setProjectName(projectName);
        return a;
    }

    private EnterpriseAsRequest as(String summary, EnterpriseAsset asset, String projectName) {
        EnterpriseAsRequest r = new EnterpriseAsRequest();
        r.setIssueSummary(summary);
        r.setAsset(asset);
        r.setProjectName(projectName);
        return r;
    }
}
