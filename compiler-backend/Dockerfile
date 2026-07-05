# --- Stage 1: Build the Go Compiler Binary ---
FROM golang:1.20-bookworm AS builder
WORKDIR /app
COPY go.mod ./
COPY main.go ./
RUN CGO_ENABLED=0 GOOS=linux go build -o compiler-server main.go

# --- Stage 2: Create the runtime environment with target compilers ---
FROM debian:bookworm-slim
WORKDIR /app

# Install target toolchains and compilers
RUN apt-get update && apt-get install -y --no-install-recommends \
    gcc-avr \
    avr-libc \
    gcc-arm-none-eabi \
    libnewlib-arm-none-eabi \
    iverilog \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Copy compiled Go server binary from builder stage
COPY --from=builder /app/compiler-server /app/compiler-server

# Expose the server port
EXPOSE 8080
ENV PORT=8080

# Run the server
CMD ["/app/compiler-server"]
