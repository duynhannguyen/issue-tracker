// Command trk works with the issue tracker from a terminal and as an MCP server.
package main

import (
	"context"
	"fmt"
	"os"
	"os/signal"
	"path/filepath"

	"golang.org/x/term"

	"github.com/duynhannguyen/issue-tracker/cli/internal/cmd"
)

// Set by the release build.
var version = "dev"

func main() {
	dir, err := os.UserConfigDir()
	if err != nil {
		fmt.Fprintln(os.Stderr, "Error:", err)
		os.Exit(1)
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	fd := int(os.Stdin.Fd())
	code := cmd.Run(ctx, os.Args[1:], cmd.Env{
		Stdin:           os.Stdin,
		Stdout:          os.Stdout,
		Stderr:          os.Stderr,
		Getenv:          os.Getenv,
		ConfigPath:      filepath.Join(dir, "trk", "config.json"),
		Version:         version,
		StdinIsTerminal: term.IsTerminal(fd),
		ReadPassword: func() (string, error) {
			data, err := term.ReadPassword(fd)
			return string(data), err
		},
	})
	stop()
	os.Exit(code)
}
