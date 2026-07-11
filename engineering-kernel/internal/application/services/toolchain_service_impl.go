package services

import (
	"bytes"
	"context"
	"os/exec"
)

type toolchainService struct{}

func NewToolchainService() ToolchainService {
	return &toolchainService{}
}

func (s *toolchainService) Execute(ctx context.Context, workDir, toolName string, args ...string) (stdout, stderr []byte, err error) {
	cmd := exec.CommandContext(ctx, toolName, args...)
	cmd.Dir = workDir

	var outBuf, errBuf bytes.Buffer
	cmd.Stdout = &outBuf
	cmd.Stderr = &errBuf

	err = cmd.Run()

	return outBuf.Bytes(), errBuf.Bytes(), err
}
