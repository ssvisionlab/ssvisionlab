# Stage 1: Builder
FROM golang:1.24-alpine AS builder

WORKDIR /app

# Copy go.mod and go.sum files
COPY go.mod go.sum ./

# Download all dependencies.
# Dependencies will be cached if the go.mod and go.sum files are not changed
RUN go mod download

# Copy the source code into the container
COPY . .

# Create a vendor directory with all dependencies

# Download dependencies (this caches them in the Docker layer)
RUN go mod download

# Copy the source code into the container
COPY . .

# Build the Go app (Removed the vendor commands)
RUN CGO_ENABLED=0 GOOS=linux go build -a -ldflags="-w -s" -o /engineering-kernel ./cmd/server

# ... (rest of the file) ...
# Stage 2: Final Production Image
# Use a slim Debian image which allows us to install toolchains.
FROM debian:bookworm-slim

# Install required open-source EDA toolchains
RUN apt-get update && apt-get install -y --no-install-recommends \
    iverilog \
    yosys \
    && rm -rf /var/lib/apt/lists/*

# Create a non-root user for security
RUN useradd -ms /bin/bash appuser
USER appuser

# Copy the static binary from the builder stage
COPY --from=builder /engineering-kernel /usr/local/bin/engineering-kernel

# Set the entrypoint for the container
ENTRYPOINT ["engineering-kernel"]
