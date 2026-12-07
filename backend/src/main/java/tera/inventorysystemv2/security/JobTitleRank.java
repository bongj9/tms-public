package tera.inventorysystemv2.security;

import java.util.Map;

/**
 * 직급(jobTitle) 문자열을 권한 판단용 레벨(rank)로 매핑한다.
 *
 * <p>AppUser.jobTitle 은 enum 이 아니라 자유 텍스트 String 컬럼이므로, 문자열 완전일치
 * 화이트리스트 대신 "레벨 임계값" 으로 권한을 비교하기 위한 매핑 테이블을 한 곳에 둔다.
 * DB 스키마는 그대로 String 을 유지하고(마이그레이션 없음) 이 헬퍼만 계산에 쓴다.
 *
 * <p>정책: 매칭되지 않는 값(null/공백/오타/미등록 직급)은 0 을 반환해 권한을 주지 않는다
 * (fail-closed). 입력 문자열은 trim 후 비교한다.
 */
public final class JobTitleRank {

    /** 직급 문자열 → 레벨. 값이 클수록 상위 직급. 없는 직급은 0(권한 없음). */
    private static final Map<String, Integer> RANKS = Map.of(
            "사원", 10,
            "대리", 20,
            "과장", 30,
            "차장", 40,
            "부장", 50,
            "소장", 55,
            "실장", 55,
            "상무", 60);

    private JobTitleRank() {}

    /**
     * 직급 문자열의 레벨을 반환한다. null/공백/미등록 직급은 0(권한 없음, fail-closed).
     */
    public static int rankOf(String jobTitle) {
        if (jobTitle == null) return 0;
        return RANKS.getOrDefault(jobTitle.trim(), 0);
    }
}
