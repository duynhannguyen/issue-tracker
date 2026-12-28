// Package cmd is the trk command line.
package cmd

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"slices"

	"github.com/spf13/cobra"

	"github.com/duynhannguyen/issue-tracker/cli/internal/api"
	"github.com/duynhannguyen/issue-tracker/cli/internal/config"
	"github.com/duynhannguyen/issue-tracker/cli/internal/core"
)

// Env is what the commands get from the outside.
type Env struct {
	Stdin           io.Reader
	Stdout, Stderr  io.Writer
	Getenv          func(string) string
	ConfigPath      string
	Version         string
	StdinIsTerminal bool
	ReadPassword    func() (string, error)
}

type app struct {
	env    Env
	asJSON bool
	// started is true once a command runs: errors before that are bad usage.
	started bool
}

func (a *app) load() (config.File, config.Settings, error) {
	file, err := config.Load(a.env.ConfigPath)
	if err != nil {
		return file, config.Settings{}, err
	}
	settings, err := config.Resolve(file, a.env.Getenv)
	return file, settings, err
}

func (a *app) client(url, token string) *api.Client {
	return api.New(url, token, a.env.Version)
}

// newService reads the config each time, so a new login is seen at once.
func (a *app) newService() (*core.Service, error) {
	_, s, err := a.load()
	if err != nil {
		return nil, err
	}
	return &core.Service{API: a.client(s.URL, s.Token), DefaultGroup: s.Group}, nil
}

// command makes a command that marks the app as started when it runs.
func (a *app) command(use, short string, args cobra.PositionalArgs,
	run func(cmd *cobra.Command, args []string) error) *cobra.Command {
	return &cobra.Command{
		Use: use, Short: short, Args: args,
		RunE: func(cmd *cobra.Command, args []string) error {
			a.started = true
			if err := refuseEmpty(cmd); err != nil {
				return err
			}
			return run(cmd, args)
		},
	}
}

// Flags that pick something. Given but empty, as from an unset variable in a
// script, they must not quietly mean "everything" or "the default".
var choosing = []string{"group", "status", "priority", "assignee", "label", "due", "search"}

func refuseEmpty(cmd *cobra.Command) error {
	for _, name := range choosing {
		flag := cmd.Flags().Lookup(name)
		if flag == nil || !flag.Changed {
			continue
		}
		// A repeatable flag shows one empty value as "[]".
		if value := flag.Value.String(); value == "" || value == "[]" {
			return &core.UsageError{Message: "--" + name + " is empty"}
		}
	}
	return nil
}

func (a *app) root() *cobra.Command {
	root := &cobra.Command{
		Use:           "trk",
		Short:         "Work with the issue tracker from a terminal",
		SilenceUsage:  true,
		SilenceErrors: true,
	}
	root.CompletionOptions.DisableDefaultCmd = true
	root.PersistentFlags().BoolVar(&a.asJSON, "json", false, "print JSON")
	root.AddCommand(a.authCommands()...)
	root.AddCommand(a.groupCommands()...)
	root.AddCommand(a.issueCommand(), a.mcpCommand())
	return root
}

func exitCode(err error, started bool) int {
	var usage *core.UsageError
	var partial *core.PartialCreateError
	var apiErr *api.Error
	switch {
	case !started, errors.As(err, &usage):
		return 2
	case errors.As(err, &partial):
		return 1
	case errors.As(err, &apiErr) && apiErr.Status == 401:
		return 3
	case errors.As(err, &apiErr) && apiErr.Status == 404:
		return 4
	}
	return 1
}

// Run runs one command and returns the exit code.
func Run(ctx context.Context, args []string, env Env) int {
	a := &app{env: env}
	root := a.root()
	root.SetArgs(args)
	root.SetIn(env.Stdin)
	root.SetOut(env.Stdout)
	root.SetErr(env.Stderr)

	err := root.ExecuteContext(ctx)
	if err == nil {
		return 0
	}
	// Parsing may have stopped before it reached --json.
	if a.asJSON || slices.Contains(args, "--json") {
		text, _ := json.Marshal(map[string]string{"error": err.Error()})
		fmt.Fprintln(env.Stderr, string(text))
	} else {
		fmt.Fprintln(env.Stderr, "Error:", clean(err.Error(), true))
	}
	return exitCode(err, a.started)
}
