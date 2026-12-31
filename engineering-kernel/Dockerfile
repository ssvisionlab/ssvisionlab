# Stage 1: Builder
# Use the official Golang image as a base.
# The 'alpine' variant is a lightweight version.
FROM golang:1.27-alpine AS builder

# Install build dependencies (git is needed for fetching modules from VCS).
RUN apk add --no-cache git

# Set the working directory inside the container.
WORKDIR /app

# Copy go.mod and go.sum files to leverage Docker's layer caching.
# This step will only be re-run if these files change.
COPY go.mod go.sum ./

# Download all dependencies into the module cache.
# Use HTTP/1.1 (http2client=0) and retries to avoid transient proxy.golang.org HTTP/2 stream errors.
RUN for i in 1 2 3; do \
        GODEBUG=http2client=0 go mod download && break || { \
            echo "go mod download attempt $i failed, retrying..." >&2; \
            sleep 5; \
            [ "$i" -eq 3 ] && exit 1; \
        }; \
    done

# Copy the entire source code into the container.
COPY . .

# Create the vendor directory.
# This ensures all dependencies are available in a self-contained directory,
# which is the most reliable way to build in Docker.
RUN go mod vendor

# Build the Go application.
# - CGO_ENABLED=0 creates a static binary with no C dependencies.
# - -mod=vendor tells the compiler to use the 'vendor' directory.
# - -ldflags="-w -s" strips debug information, reducing the binary size.
# We use the full package path for the main package to ensure the compiler
# correctly identifies the module.
RUN CGO_ENABLED=0 GOOS=linux go build -mod=vendor -a -ldflags="-w -s" -o /engineering-kernel ssvisionlab/engineering-kernel/cmd/server

# Stage 2: Final Production Image
# Use a slim Debian image which allows us to install toolchains.
FROM debian:bookworm-slim

# Install required open-source EDA toolchains (FPGA + optional MCU & SPICE).
# --no-install-recommends avoids installing unnecessary packages.
# We clean up the apt cache to keep the image small.
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    iverilog \
    yosys \
    graphviz \
    nextpnr-ice40 \
    openfpgaloader \
    gcc-avr \
    avr-libc \
    binutils-avr \
    avrdude \
    gcc-arm-none-eabi \
    binutils-arm-none-eabi \
    ngspice \
    python3 \
    python3-pip \
    && pip3 install --no-cache-dir --break-system-packages --prefer-binary esptool \
    && pip3 install --no-cache-dir --break-system-packages numpy \
    && rm -rf /var/lib/apt/lists/*

# Create a non-root user for security best practices.
RUN useradd --create-home --shell /bin/bash appuser

# Create the /app directory and set ownership to appuser
WORKDIR /app
RUN chown -R appuser:appuser /app

USER appuser

# Copy the compiled binary from the builder stage to a standard location.
COPY --from=builder /engineering-kernel /usr/local/bin/engineering-kernel
COPY --chown=appuser:appuser solver/solve_circuit_cli.py /app/solver/solve_circuit_cli.py

# Expose Gin API Server Port
EXPOSE 8080

# Enable Production Mode for Gin
ENV GIN_MODE=release
ENV ENV=production

# Set the entrypoint for the container.
ENTRYPOINT ["engineering-kernel"]
