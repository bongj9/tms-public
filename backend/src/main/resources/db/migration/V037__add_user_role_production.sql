-- app_user.role 에 PRODUCTION(생산팀) 역할 추가.
--   * 실제 컬럼은 MariaDB ENUM('ADMIN','ENGINEER','SALES') 이라 enum 값만 늘리면 DB 가 거부한다.
--     → ENUM 정의를 확장해 새 값을 허용한다. 기존 행 값은 그대로 유지된다(데이터 보존).
--   * PRODUCTION 은 ENGINEER 급 쓰기 권한(부품/카테고리/엔터프라이즈 import 등록·수정)을 갖는다 — SecurityConfig 참조.
ALTER TABLE app_user
    MODIFY role ENUM('ADMIN','ENGINEER','SALES','PRODUCTION') NOT NULL;
