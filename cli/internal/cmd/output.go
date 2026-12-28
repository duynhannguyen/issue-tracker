package cmd

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"strings"
	"text/tabwriter"
	"unicode"

	"github.com/duynhannguyen/issue-tracker/cli/internal/api"
	"github.com/duynhannguyen/issue-tracker/cli/internal/core"
)

// clean removes what would control the terminal. Other people write this text.
func clean(s string, multiline bool) string {
	return strings.Map(func(r rune) rune {
		switch {
		case r == '\n' || r == '\t':
			if multiline {
				return r
			}
			return ' '
		// Cc holds the escape codes; Cf holds the marks that reorder text.
		case unicode.IsControl(r), unicode.Is(unicode.Bidi_Control, r):
			return -1
		}
		return r
	}, s)
}

func line(s string) string { return clean(s, false) }

// print writes the server's JSON with --json, and otherwise calls human.
func (a *app) print(raw json.RawMessage, human func(w io.Writer)) error {
	if !a.asJSON {
		human(a.env.Stdout)
		return nil
	}
	var out bytes.Buffer
	if err := json.Indent(&out, raw, "", "  "); err != nil {
		return err
	}
	fmt.Fprintln(a.env.Stdout, out.String())
	return nil
}

func (a *app) printValue(value any, human func(w io.Writer)) error {
	raw, err := json.Marshal(value)
	if err != nil {
		return err
	}
	return a.print(raw, human)
}

func table(w io.Writer, rows [][]string) {
	t := tabwriter.NewWriter(w, 0, 0, 2, ' ', 0)
	for _, row := range rows {
		fmt.Fprintln(t, strings.Join(row, "\t"))
	}
	t.Flush()
}

// day cuts a timestamp down to its date.
func day(s string) string {
	if len(s) > 10 {
		return s[:10]
	}
	return s
}

func person(u api.User) string {
	if u.Name != "" {
		return line(u.Name)
	}
	return line(u.Email)
}

func labelNames(labels []api.Label) string {
	names := make([]string, len(labels))
	for i, l := range labels {
		names[i] = line(l.Name)
	}
	return strings.Join(names, ", ")
}

func printIssues(w io.Writer, page api.IssuePage) {
	rows := [][]string{{"ID", "STATUS", "PRIORITY", "ASSIGNEE", "DUE", "LABELS", "TITLE"}}
	for _, i := range page.Issues {
		assignee := ""
		if i.Assignee != nil {
			assignee = person(*i.Assignee)
		}
		rows = append(rows, []string{fmt.Sprint(i.ID), line(i.Status), line(i.Priority), assignee,
			day(line(i.DueDate)), labelNames(i.Labels), line(i.Title)})
	}
	table(w, rows)
	fmt.Fprintf(w, "Page %d, %d of %d issues\n", page.Page, len(page.Issues), page.Total)
}

func printIssue(w io.Writer, view core.IssueView) {
	i := view.Issue
	assignee := "none"
	if i.Assignee != nil {
		assignee = person(*i.Assignee) + " <" + line(i.Assignee.Email) + ">"
	}
	fmt.Fprintf(w, "#%d %s\n\n", i.ID, line(i.Title))
	table(w, [][]string{
		{"Status", line(i.Status)},
		{"Priority", line(i.Priority)},
		{"Assignee", assignee},
		{"Due", day(line(i.DueDate))},
		{"Labels", labelNames(i.Labels)},
		{"Author", person(i.Author)},
		{"Created", day(line(i.CreatedAt))},
		{"Updated", day(line(i.UpdatedAt))},
	})
	fmt.Fprintf(w, "\n%s\n", clean(i.Description, true))

	if len(view.Activity.Items) == 0 {
		return
	}
	fmt.Fprint(w, "\nComments and history\n")
	if view.Activity.HasOlder {
		fmt.Fprintln(w, "Older entries are not shown.")
	}
	for _, item := range view.Activity.Items {
		if item.Type == "change" {
			fmt.Fprintf(w, "\n%s %s %s\n", day(line(item.CreatedAt)), person(item.Actor), changeText(item))
			continue
		}
		printComment(w, item, "")
		for _, reply := range item.Replies {
			printComment(w, reply, "    ")
		}
	}
}

func printComment(w io.Writer, c api.ActivityItem, indent string) {
	fmt.Fprintf(w, "\n%s%s %s:\n", indent, day(line(c.CreatedAt)), person(c.Author))
	for _, text := range strings.Split(clean(c.Body, true), "\n") {
		fmt.Fprintln(w, indent+text)
	}
}

func changeText(c api.ActivityItem) string {
	field := map[string]string{"TITLE": "title", "DESCRIPTION": "description", "STATUS": "status",
		"PRIORITY": "priority", "ASSIGNEE": "assignee", "DUE_DATE": "due date"}[c.Field]
	if field == "" {
		field = line(c.Field)
	}
	if c.Field == "DESCRIPTION" {
		return "edited the description"
	}
	value := func(s string) string {
		if s == "" {
			return "none"
		}
		return line(s)
	}
	return fmt.Sprintf("changed %s from %s to %s", field, value(c.OldValue), value(c.NewValue))
}
