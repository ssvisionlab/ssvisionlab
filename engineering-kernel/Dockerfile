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
RUN go mod vendor

# Build the Go app
# CGO_ENABLED=0 is important for a static binary
# -ldflags="-w -s" strips debug information to reduce binary size
RUN CGO_ENABLED=0 GOOS=linux go build -mod=vendor -a -ldflags="-w -s" -o /engineering-kernel ssvisionlab/engineering-kernel/cmd/server

# Stage 2: Final Production Image
# Use a minimal, non-root, distroless image for security
FROM gcr.io/distroless/static-debian11

# Copy the static binary from the builder stage
COPY --from=builder /engineering-kernel /engineering-kernel

# Copy the .env.example file for reference (optional)
COPY .env.example /

# Set the entrypoint for the container
ENTRYPOINT ["/engineering-kernel"]
