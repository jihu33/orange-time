# Stage 1: Build React + TypeScript + TailwindCSS Web Dashboard
FROM node:24-alpine AS web-builder
WORKDIR /src/server/web-dashboard
RUN npm install -g pnpm@10
COPY shared/theme /src/shared/theme
COPY shared/ui /src/shared/ui
COPY server/web-dashboard/package.json server/web-dashboard/pnpm-lock.yaml* ./
RUN pnpm install --frozen-lockfile
COPY server/web-dashboard/ ./
RUN pnpm run build

# Stage 2: Build pure-Go Ubuntu Server binary (with embedded webdist)
FROM golang:1.26-alpine AS go-builder
WORKDIR /src
COPY shared/go ./shared/go
COPY server ./server
COPY --from=web-builder /src/server/cmd/orange-time-server/webdist ./server/cmd/orange-time-server/webdist
WORKDIR /src/server
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/orange-time-server ./cmd/orange-time-server

# Stage 3: Minimal runtime image
FROM alpine:3.21
RUN apk add --no-cache tzdata ca-certificates
WORKDIR /app
COPY --from=go-builder /out/orange-time-server /app/orange-time-server
VOLUME ["/app/data"]
EXPOSE 9003
ENV PORT=9003
ENV DB_PATH=/app/data/orange-time.db
ENV TZ=Asia/Shanghai
ENTRYPOINT ["/app/orange-time-server"]
