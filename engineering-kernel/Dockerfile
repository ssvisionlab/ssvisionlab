# Stage 1: Build the Go application
FROM golang:1.24-bookworm AS builder

WORKDIR /app

# Copy dependency files and download
COPY go.mod go.sum ./
RUN go mod download

# Copy the source code
COPY . .

# Build the binary
RUN CGO_ENABLED=0 GOOS=linux go build -o /app/server ./cmd/server/main.go

# Stage 2: Create the production runtime image
FROM debian:bookworm-slim

# Install system dependencies and the complete FPGA/HDL toolchain
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    iverilog \
    vvp \
    yosys \
    nextpnr-ice40 \
    nextpnr-ecp5 \
    openfpgaloader \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Copy the built Go binary from Stage 1
COPY --from=builder /app/server /app/server

# Create jobs, temp, uploads, and outputs directories
RUN mkdir -p jobs temp uploads outputs && chmod 755 jobs temp uploads outputs

# Define environment variables
ENV PORT=8080
ENV ENV=production
ENV WORKSPACE_ROOT=/app/jobs

# Expose server port
EXPOSE 8080

# Run the binary
ENTRYPOINT ["/app/server"]
