FROM node:22-alpine AS builder
WORKDIR /app

COPY frontend-web/package*.json ./
RUN npm ci

COPY frontend-web/ .
RUN npm run build

# 화면 파일(dist)만 담는다. 배포 스크립트가 'docker build --target dist --output' 으로 꺼내
# ops/bluegreen/web 에 넣으면, 계속 떠 있는 nginx 가 그 폴더를 바로 서빙한다.
# nginx 컨테이너를 다시 만들지 않으므로 화면을 바꿔도 접속이 끊기지 않는다.
FROM scratch AS dist
COPY --from=builder /app/dist /
