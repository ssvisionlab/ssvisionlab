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
# Use a minimal, non-root, distroless image for security
FROM gcr.io/distroless/static-debian11

# Copy the static binary from the builder stage
COPY --from=builder /engineering-kernel /engineering-kernel

# Copy the .env.example file for reference (optional)
COPY .env.example /

# Set the entrypoint for the container
ENTRYPOINT ["/engineering-kernel"]
