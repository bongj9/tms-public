package tera.inventorysystemv2.dto;

import java.util.List;

/** 서버 등록 입력칸 자동완성 후보 — 최신 리비전(삭제 제외)에 실제로 쓰인 값, 가나다순. */
public record EnterpriseAssetFieldValuesDto(
        List<String> projectNames,
        List<String> sites,
        List<String> zones,
        List<String> owners,
        List<String> maintenanceCompanies,
        List<String> manufacturers,
        List<String> models
) {
}
