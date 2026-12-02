# Stage 1: Build React + TypeScript + TailwindCSS Web Dashboard
FROM node:24-alpine AS web-builder
WORKDIR /src/server/web-dashboard
RUN corepack enable
COPY server/web-dashboard/package.json server/web-dashboard/pnpm-lock.yaml* ./
RUN pnpm install --frozen-lockfile || pnpm install
COPY server/web-dashboard/ ./
RUN pnpm build

# Stage 2: Build pure-Go Ubuntu Server binary (with embedded webdist)
FROM golang:1.24-alpine AS go-builder
WORKDIR /src
COPY shared/go ./shared/go
COPY server ./server
COPY --from=web-builder /src/server/cmd/time-friend-server/webdist ./server/cmd/time-friend-server/webdist
WORKDIR /src/server
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/time-friend-server ./cmd/time-friend-server

# Stage 3: Minimal runtime image
FROM alpine:3.21
RUN apk add --no-cache tzdata ca-certificates
WORKDIR /app
COPY --from=go-builder /out/time-friend-server /app/time-friend-server
VOLUME ["/app/data"]
EXPOSE 8080
ENV PORT=8080
ENV DB_PATH=/app/data/time-friend.db
ENV TZ=Asia/Shanghai
ENTRYPOINT ["/app/time-friend-server"]
