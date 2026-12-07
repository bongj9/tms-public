# syntax=docker/dockerfile:1
FROM eclipse-temurin:21-jdk-alpine AS builder
WORKDIR /app
COPY gradlew .
COPY gradle gradle
COPY build.gradle .
COPY settings.gradle .
COPY src src
# test 먼저 실행(H2 인메모리, 외부 DB 불필요) → 실패하면 이미지 빌드가 실패해
# 배포가 중단된다(깨진 코드가 운영에 올라가지 않는 게이트). test 통과 후 bootJar 만 생성(단일 jar).
RUN --mount=type=cache,target=/root/.gradle \
    chmod +x gradlew && ./gradlew test bootJar

FROM eclipse-temurin:21-jre-alpine
WORKDIR /app
# 헬스체크에서 curl 사용. tzdata 는 OS 시간대(Asia/Seoul) 적용을 위해 필요(alpine 기본 미포함).
RUN apk add --no-cache curl tzdata
# 컨테이너 OS 시간대를 한국시간으로 고정. JVM 은 docker-compose JAVA_OPTS 의
# -Duser.timezone=Asia/Seoul 로도 고정하므로, LocalDateTime.now()/로그가 모두 KST 로 기록된다.
ENV TZ=Asia/Seoul
COPY --from=builder /app/build/libs/*.jar app.jar
# JAVA_OPTS 환경변수를 받아 JVM에 전달 (docker-compose에서 -Xmx 등 지정)
ENTRYPOINT ["sh", "-c", "exec java $JAVA_OPTS -jar app.jar"]
