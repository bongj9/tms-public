package tera.inventorysystemv2.service;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import tera.inventorysystemv2.service.TimeTreeService.ParsedTitle;

/**
 * {@link TimeTreeService#parseTitle} / {@link TimeTreeService#isNoiseTitle} 단위 테스트.
 *
 * <p>외부 호출(RestTemplate/로그인)은 대상 아님 — 순수 제목 파싱 분기만 검증한다.
 */
class TimeTreeTitleParserTest {

    @Test
    void singleName() {
        ParsedTitle p = TimeTreeService.parseTitle("홍길동 - 가람정보기술 - 서버 점검");
        assertThat(p.people()).containsExactly("홍길동");
        assertThat(p.customerText()).isEqualTo("가람정보기술");
        assertThat(p.normalizedCustomer()).isEqualTo("가람정보기술");
        assertThat(p.workSummary()).isEqualTo("서버 점검");
    }

    @Test
    void multipleNamesByComma() {
        ParsedTitle p = TimeTreeService.parseTitle("홍길동,김철수 - 한울대 - 설치");
        assertThat(p.people()).containsExactly("홍길동", "김철수");
        // 별칭: 한울대 → 한울대학교
        assertThat(p.customerText()).isEqualTo("한울대");
        assertThat(p.normalizedCustomer()).isEqualTo("한울대학교");
        assertThat(p.workSummary()).isEqualTo("설치");
    }

    @Test
    void customerWithRegionParens() {
        ParsedTitle p = TimeTreeService.parseTitle("홍길동 - 가람정보기술(부산) - A/S");
        assertThat(p.customerText()).isEqualTo("가람정보기술");
        assertThat(p.workSummary()).isEqualTo("A/S");
    }

    @Test
    void multipleCustomersTakesFirst() {
        ParsedTitle p = TimeTreeService.parseTitle("홍길동 - 가람정보,한울대 - 납품");
        assertThat(p.customerText()).isEqualTo("가람정보");
        // 별칭: 가람정보 → 가람정보기술
        assertThat(p.normalizedCustomer()).isEqualTo("가람정보기술");
        assertThat(p.workSummary()).isEqualTo("납품");
    }

    @Test
    void noiseTitlesExcluded() {
        assertThat(TimeTreeService.isNoiseTitle("홍길동 휴가")).isTrue();
        assertThat(TimeTreeService.isNoiseTitle("팀 워크숍")).isTrue();
        assertThat(TimeTreeService.isNoiseTitle("홍길동 - 가람정보기술 - 서버 점검")).isFalse();
    }

    @Test
    void delimiterWithoutSpaces() {
        ParsedTitle p = TimeTreeService.parseTitle("홍길동-가람정보기술-서버교체");
        assertThat(p.people()).containsExactly("홍길동");
        assertThat(p.customerText()).isEqualTo("가람정보기술");
        assertThat(p.workSummary()).isEqualTo("서버교체");
    }

    @Test
    void enDashDelimiter() {
        ParsedTitle p = TimeTreeService.parseTitle("홍길동 – 한울대학교 – 점검");
        assertThat(p.people()).containsExactly("홍길동");
        assertThat(p.normalizedCustomer()).isEqualTo("한울대학교");
        assertThat(p.workSummary()).isEqualTo("점검");
    }
}
