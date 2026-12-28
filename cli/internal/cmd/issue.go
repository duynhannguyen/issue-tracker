package cmd

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"strconv"
	"strings"

	"github.com/spf13/cobra"

	"github.com/duynhannguyen/issue-tracker/cli/internal/core"
)

func usage(message string) error { return &core.UsageError{Message: message} }

func issueID(arg string) (int, error) {
	id, err := strconv.Atoi(strings.TrimPrefix(arg, "#"))
	if err != nil || id < 1 {
		return 0, usage(fmt.Sprintf("%q is not an issue id", arg))
	}
	return id, nil
}

// written reports a create, an edit or a comment.
func (a *app) written(raw json.RawMessage, what string, id int) error {
	_, settings, err := a.load()
	if err != nil {
		return err
	}
	return a.print(raw, func(w io.Writer) {
		fmt.Fprintf(w, "%s issue #%d\n%s/issues/%d\n", what, id, settings.URL, id)
	})
}

func bodyFlags(cmd *cobra.Command, text, file *string) {
	cmd.Flags().StringVar(text, "body", "", `text, or "-" for standard input (Windows PowerShell 5.1: use --body-file)`)
	cmd.Flags().StringVar(file, "body-file", "", "file with the text")
	cmd.MarkFlagsMutuallyExclusive("body", "body-file")
}

func (a *app) listCommand() *cobra.Command {
	var in core.ListInput
	var mine bool
	list := a.command("list", "List issues", cobra.NoArgs, func(cmd *cobra.Command, _ []string) error {
		flags := cmd.Flags()
		if flags.Changed("page") && in.Page < 1 || flags.Changed("limit") && in.Limit < 1 {
			return usage("Page and limit start at 1")
		}
		if mine {
			in.Assignee = "me"
		}
		service, err := a.newService()
		if err != nil {
			return err
		}
		page, raw, err := service.ListIssues(cmd.Context(), in)
		if err != nil {
			return err
		}
		return a.print(raw, func(w io.Writer) { printIssues(w, page) })
	})
	f := list.Flags()
	f.StringVar(&in.Group, "group", "", "group id or name")
	f.StringVar(&in.Status, "status", "", "open, in_progress or closed")
	f.StringVar(&in.Priority, "priority", "", "low, medium or high")
	f.StringVar(&in.Assignee, "assignee", "", "me, none, an email or a user id")
	f.BoolVar(&mine, "mine", false, "only issues assigned to you")
	f.StringVar(&in.Label, "label", "", "label id or name")
	f.StringVar(&in.Due, "due", "", "overdue, soon or none")
	f.StringVar(&in.Search, "search", "", "text in the title or description")
	f.IntVar(&in.Page, "page", 0, "page number")
	f.IntVar(&in.Limit, "limit", 0, "issues per page, up to 50")
	list.MarkFlagsMutuallyExclusive("mine", "assignee")
	return list
}

func (a *app) viewCommand() *cobra.Command {
	return a.command("view <id>", "Show an issue with its comments and history", cobra.ExactArgs(1),
		func(cmd *cobra.Command, args []string) error {
			id, err := issueID(args[0])
			if err != nil {
				return err
			}
			service, err := a.newService()
			if err != nil {
				return err
			}
			view, raw, err := service.ViewIssue(cmd.Context(), id)
			if err != nil {
				return err
			}
			return a.print(raw, func(w io.Writer) { printIssue(w, view) })
		})
}

func (a *app) createCommand() *cobra.Command {
	var in core.CreateInput
	var text, file string
	create := a.command("create", "Create an issue", cobra.NoArgs, func(cmd *cobra.Command, _ []string) error {
		flags := cmd.Flags()
		if !flags.Changed("body") && !flags.Changed("body-file") {
			return usage("Give --body or --body-file")
		}
		var err error
		if in.Body, err = a.body(text, file, flags.Changed("body-file")); err != nil {
			return err
		}
		service, err := a.newService()
		if err != nil {
			return err
		}
		issue, raw, err := service.CreateIssue(cmd.Context(), in)
		var partial *core.PartialCreateError
		if errors.As(err, &partial) && a.asJSON {
			// The issue exists, so a script still needs it.
			if printErr := a.print(partial.Raw, nil); printErr != nil {
				return printErr
			}
		}
		if err != nil {
			return err
		}
		return a.written(raw, "Created", issue.ID)
	})
	f := create.Flags()
	f.StringVar(&in.Group, "group", "", "group id or name")
	f.StringVar(&in.Title, "title", "", "title")
	f.StringVar(&in.Priority, "priority", "", "low, medium (default) or high")
	f.StringVar(&in.Assignee, "assignee", "", "me, an email or a user id")
	f.StringArrayVar(&in.Labels, "label", nil, "label id or name; can be repeated")
	f.StringVar(&in.Due, "due", "", "due date, YYYY-MM-DD")
	bodyFlags(create, &text, &file)
	create.MarkFlagRequired("title")
	return create
}

func (a *app) editCommand() *cobra.Command {
	var title, text, file, status, priority, assignee, due string
	var noDue bool
	var add, remove []string
	edit := a.command("edit <id>", "Change an issue", cobra.ExactArgs(1),
		func(cmd *cobra.Command, args []string) error {
			id, err := issueID(args[0])
			if err != nil {
				return err
			}
			flags := cmd.Flags()
			in := core.EditInput{AddLabels: add, RemoveLabels: remove}
			// A flag that was given counts, even when it is empty.
			given := func(name string, value *string) *string {
				if flags.Changed(name) {
					return value
				}
				return nil
			}
			in.Title = given("title", &title)
			in.Status = given("status", &status)
			in.Priority = given("priority", &priority)
			in.Assignee = given("assignee", &assignee)
			in.Due = given("due", &due)
			if noDue {
				none := "none"
				in.Due = &none
			}
			if flags.Changed("body") || flags.Changed("body-file") {
				body, err := a.body(text, file, flags.Changed("body-file"))
				if err != nil {
					return err
				}
				in.Body = &body
			}
			service, err := a.newService()
			if err != nil {
				return err
			}
			_, raw, err := service.EditIssue(cmd.Context(), id, in)
			if err != nil {
				return err
			}
			return a.written(raw, "Updated", id)
		})
	f := edit.Flags()
	f.StringVar(&title, "title", "", "new title")
	f.StringVar(&status, "status", "", "open, in_progress or closed")
	f.StringVar(&priority, "priority", "", "low, medium or high")
	f.StringVar(&assignee, "assignee", "", "me, none, an email or a user id")
	f.StringVar(&due, "due", "", "due date, YYYY-MM-DD")
	f.BoolVar(&noDue, "no-due", false, "remove the due date")
	f.StringArrayVar(&add, "add-label", nil, "label to add; can be repeated")
	f.StringArrayVar(&remove, "remove-label", nil, "label to remove; can be repeated")
	bodyFlags(edit, &text, &file)
	edit.MarkFlagsMutuallyExclusive("due", "no-due")
	return edit
}

func (a *app) commentCommand() *cobra.Command {
	var text, file string
	comment := a.command("comment <id>", "Comment on an issue", cobra.ExactArgs(1),
		func(cmd *cobra.Command, args []string) error {
			id, err := issueID(args[0])
			if err != nil {
				return err
			}
			flags := cmd.Flags()
			if !flags.Changed("body") && !flags.Changed("body-file") {
				return usage("Give --body or --body-file")
			}
			body, err := a.body(text, file, flags.Changed("body-file"))
			if err != nil {
				return err
			}
			service, err := a.newService()
			if err != nil {
				return err
			}
			_, raw, err := service.API.AddComment(cmd.Context(), id, body)
			if err != nil {
				return err
			}
			return a.written(raw, "Commented on", id)
		})
	bodyFlags(comment, &text, &file)
	return comment
}

func (a *app) issueCommand() *cobra.Command {
	// Runnable, or cobra would print help and exit 0 for `trk issue nope`.
	issue := a.command("issue", "Work with issues", cobra.NoArgs, func(*cobra.Command, []string) error {
		return usage("Give a subcommand: list, view, create, edit or comment")
	})
	issue.AddCommand(a.listCommand(), a.viewCommand(), a.createCommand(), a.editCommand(), a.commentCommand())
	return issue
}
