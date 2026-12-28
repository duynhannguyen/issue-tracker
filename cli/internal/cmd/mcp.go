package cmd

import (
	"context"
	"errors"
	"io"

	"github.com/modelcontextprotocol/go-sdk/mcp"
	"github.com/spf13/cobra"

	"github.com/duynhannguyen/issue-tracker/cli/internal/mcpserver"
)

func (a *app) mcpCommand() *cobra.Command {
	return a.command("mcp", "Run as an MCP server on standard input and output", cobra.NoArgs,
		func(cmd *cobra.Command, _ []string) error {
			err := mcpserver.New(a.env.Version, a.newService).Run(cmd.Context(), &mcp.StdioTransport{})
			// The client closing the pipe, or Ctrl+C, is the normal end.
			if errors.Is(err, io.EOF) || errors.Is(err, context.Canceled) {
				return nil
			}
			return err
		})
}
