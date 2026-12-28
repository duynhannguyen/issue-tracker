package cmd

import (
	"errors"
	"fmt"
	"io"
	"strconv"

	"github.com/spf13/cobra"

	"github.com/duynhannguyen/issue-tracker/cli/internal/config"
)

func (a *app) groupCommands() []*cobra.Command {
	groups := a.command("groups", "List your groups", cobra.NoArgs, func(cmd *cobra.Command, _ []string) error {
		service, err := a.newService()
		if err != nil {
			return err
		}
		list, raw, err := service.API.Groups(cmd.Context())
		if err != nil {
			return err
		}
		return a.print(raw, func(w io.Writer) {
			rows := [][]string{{"", "ID", "NAME"}}
			for _, g := range list {
				mark := " "
				if strconv.Itoa(g.ID) == service.DefaultGroup {
					mark = "*"
				}
				rows = append(rows, []string{mark, strconv.Itoa(g.ID), line(g.Name)})
			}
			table(w, rows)
		})
	})

	use := a.command("use <group>", "Set the default group", cobra.ExactArgs(1),
		func(cmd *cobra.Command, args []string) error {
			file, settings, err := a.load()
			if err != nil {
				return err
			}
			saved := file.URL
			if saved == "" {
				saved = config.DefaultURL
			}
			if normalized, err := config.NormalizeURL(saved); err != nil || normalized != settings.URL {
				return errors.New("TRK_URL is not the saved server, so there is nowhere to save the group. Use TRK_GROUP")
			}
			service, err := a.newService()
			if err != nil {
				return err
			}
			group, err := service.ResolveGroup(cmd.Context(), args[0])
			if err != nil {
				return err
			}
			file.DefaultGroup = strconv.Itoa(group.ID)
			if err := file.Save(a.env.ConfigPath); err != nil {
				return err
			}
			return a.printValue(group, func(w io.Writer) {
				fmt.Fprintf(w, "Default group: %s (%d)\n", line(group.Name), group.ID)
			})
		})

	var membersGroup, labelsGroup string
	members := a.command("members", "List the members of a group", cobra.NoArgs,
		func(cmd *cobra.Command, _ []string) error {
			service, err := a.newService()
			if err != nil {
				return err
			}
			group, err := service.ResolveGroup(cmd.Context(), membersGroup)
			if err != nil {
				return err
			}
			list, raw, err := service.API.Members(cmd.Context(), group.ID)
			if err != nil {
				return err
			}
			return a.print(raw, func(w io.Writer) {
				rows := [][]string{{"NAME", "EMAIL", "ROLE"}}
				for _, m := range list {
					rows = append(rows, []string{line(m.Name), line(m.Email), line(m.Role)})
				}
				table(w, rows)
			})
		})
	members.Flags().StringVar(&membersGroup, "group", "", "group id or name")

	labels := a.command("labels", "List the labels of a group", cobra.NoArgs,
		func(cmd *cobra.Command, _ []string) error {
			service, err := a.newService()
			if err != nil {
				return err
			}
			group, err := service.ResolveGroup(cmd.Context(), labelsGroup)
			if err != nil {
				return err
			}
			list, raw, err := service.API.Labels(cmd.Context(), group.ID)
			if err != nil {
				return err
			}
			return a.print(raw, func(w io.Writer) {
				rows := [][]string{{"ID", "NAME", "COLOR"}}
				for _, l := range list {
					rows = append(rows, []string{strconv.Itoa(l.ID), line(l.Name), line(l.Color)})
				}
				table(w, rows)
			})
		})
	labels.Flags().StringVar(&labelsGroup, "group", "", "group id or name")

	return []*cobra.Command{groups, use, members, labels}
}
