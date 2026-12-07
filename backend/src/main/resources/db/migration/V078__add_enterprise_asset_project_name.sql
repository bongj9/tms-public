-- 엔터프라이즈 자산 '사업명' 컬럼 추가.
-- 엑셀 원본에는 사업명 칸이 없어 업로드 화면에서 입력받아 모든 행에 채운다.
-- NULL 허용 additive 변경이라 기존 데이터/쿼리에 영향 없음(기존 행은 NULL).
ALTER TABLE enterprise_asset ADD COLUMN project_name VARCHAR(255) NULL;
