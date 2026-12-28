package cmd

import (
	"errors"
	"fmt"
	"io"
	"strings"

	"github.com/spf13/cobra"

	"github.com/duynhannguyen/issue-tracker/cli/internal/config"
)

func (a *app) readToken(url string) (string, error) {
	var token string
	var err error
	if a.env.StdinIsTerminal {
		fmt.Fprintf(a.env.Stderr, "Create a token at %s/settings/tokens\nPaste it here: ", url)
		token, err = a.env.ReadPassword()
		fmt.Fprintln(a.env.Stderr)
	} else {
		token, err = readText(a.env.Stdin)
	}
	token = strings.TrimSpace(token)
	if err == nil && !strings.HasPrefix(token, "trk_") {
		// Never echo it: it may be a password pasted by mistake.
		err = errors.New(`that is not a trk token, which starts with "trk_"`)
	}
	return token, err
}

func (a *app) login(cmd *cobra.Command, url string) error {
	file, err := config.Load(a.env.ConfigPath)
	if err != nil {
		return err
	}
	for _, next := range []string{a.env.Getenv("TRK_URL"), file.URL, config.DefaultURL} {
		if url == "" {
			url = next
		}
	}
	if url, err = config.NormalizeURL(url); err != nil {
		return err
	}
	token, err := a.readToken(url)
	if err != nil {
		return err
	}
	me, raw, err := a.client(url, token).Me(cmd.Context())
	if err != nil {
		return err
	}
	// The default group belongs to one server.
	saved := file.URL
	if saved == "" {
		saved = config.DefaultURL
	}
	if previous, err := config.NormalizeURL(saved); err != nil || previous != url {
		file.DefaultGroup = ""
	}
	file.URL, file.Token = url, token
	if err := file.Save(a.env.ConfigPath); err != nil {
		return err
	}
	return a.print(raw, func(w io.Writer) {
		fmt.Fprintf(w, "Signed in to %s as %s. The token expires on %s.\n",
			url, person(me.User), day(line(me.ExpiresAt)))
	})
}

func (a *app) authCommands() []*cobra.Command {
	var url string
	login := a.command("login", "Save a token", cobra.NoArgs, func(cmd *cobra.Command, _ []string) error {
		return a.login(cmd, url)
	})
	login.Flags().StringVar(&url, "url", "", "server address")

	logout := a.command("logout", "Forget the saved token", cobra.NoArgs, func(*cobra.Command, []string) error {
		file, err := config.Load(a.env.ConfigPath)
		if err != nil {
			return err
		}
		file.Token, file.DefaultGroup = "", ""
		if err := file.Save(a.env.ConfigPath); err != nil {
			return err
		}
		url := file.URL
		if url == "" {
			url = config.DefaultURL
		}
		return a.printValue(map[string]bool{"ok": true}, func(w io.Writer) {
			fmt.Fprintf(w, "Signed out. The token still works until you revoke it at %s/settings/tokens\n", url)
		})
	})

	whoami := a.command("whoami", "Show who the token belongs to", cobra.NoArgs,
		func(cmd *cobra.Command, _ []string) error {
			service, err := a.newService()
			if err != nil {
				return err
			}
			me, raw, err := service.API.Me(cmd.Context())
			if err != nil {
				return err
			}
			return a.print(raw, func(w io.Writer) {
				fmt.Fprintf(w, "%s <%s>\n", person(me.User), line(me.User.Email))
				if me.ExpiresAt != "" {
					fmt.Fprintf(w, "The token expires on %s.\n", day(line(me.ExpiresAt)))
				}
			})
		})

	version := a.command("version", "Show the version", cobra.NoArgs, func(*cobra.Command, []string) error {
		return a.printValue(map[string]string{"version": a.env.Version}, func(w io.Writer) {
			fmt.Fprintln(w, "trk", a.env.Version)
		})
	})
	return []*cobra.Command{login, logout, whoami, version}
}
