-- 엔터프라이즈 A/S 요청 '사업명' 컬럼 추가.
-- 대상 서버를 모르는 자유 접수 건도 사업 단위로 묶어 보기 위해 요청 자체에 사업명을 둔다.
-- 서버가 연결된 건은 비워두면 화면에서 서버(enterprise_asset.project_name)의 사업명을 대신 보여준다.
-- NULL 허용 additive 변경이라 기존 데이터/쿼리에 영향 없음(기존 행은 NULL).
ALTER TABLE enterprise_as_request ADD COLUMN project_name VARCHAR(255) NULL;
