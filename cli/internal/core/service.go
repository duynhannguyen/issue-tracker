// Package core holds what the command line and the MCP server both do. The server
// decides what is allowed; this package only turns names into ids.
package core

import (
	"context"
	"encoding/json"
	"fmt"
	"net/url"
	"slices"
	"strconv"
	"strings"

	"github.com/duynhannguyen/issue-tracker/cli/internal/api"
)

// Service works with one server and one token.
type Service struct {
	API          *api.Client
	DefaultGroup string
}

// UsageError is bad input, found before any write.
type UsageError struct{ Message string }

func (e *UsageError) Error() string { return e.Message }

// PartialCreateError is an issue that was created but not assigned.
type PartialCreateError struct {
	Issue api.Issue
	Raw   json.RawMessage
	Err   error
}

func (e *PartialCreateError) Error() string {
	return fmt.Sprintf("Issue #%d was created, but it was not assigned: %v", e.Issue.ID, e.Err)
}

func (e *PartialCreateError) Unwrap() error { return e.Err }

// IssueView is an issue with its comments and history.
type IssueView struct {
	Issue    api.Issue
	Activity api.Activity
}

// The zero value of a field means it was not given.
type ListInput struct {
	Group, Status, Priority, Assignee, Label, Due, Search string
	Page, Limit                                           int
}

type CreateInput struct {
	Group, Title, Body, Priority, Assignee, Due string
	Labels                                      []string
}

// EditInput changes what is not nil. An Assignee or Due of "none" clears it.
type EditInput struct {
	Title, Body, Status, Priority, Assignee, Due *string
	AddLabels, RemoveLabels                      []string
}

var (
	statuses   = []string{"open", "in_progress", "closed"}
	priorities = []string{"low", "medium", "high"}
	dues       = []string{"overdue", "soon", "none"}
)

// word checks a value against the accepted ones, in any case.
func word(name, value string, accepted []string) (string, error) {
	lower := strings.ToLower(value)
	if !slices.Contains(accepted, lower) {
		return "", &UsageError{fmt.Sprintf("%s must be one of: %s", name, strings.Join(accepted, ", "))}
	}
	return lower, nil
}

func (s *Service) ListIssues(ctx context.Context, in ListInput) (api.IssuePage, json.RawMessage, error) {
	var none api.IssuePage
	q := url.Values{}
	for _, f := range []struct {
		name, value, key string
		accepted         []string
		upper            bool
	}{
		{"Status", in.Status, "status", statuses, true},
		{"Priority", in.Priority, "priority", priorities, true},
		{"Due", in.Due, "due", dues, false},
	} {
		if f.value == "" {
			continue
		}
		value, err := word(f.name, f.value, f.accepted)
		if err != nil {
			return none, nil, err
		}
		if f.upper {
			value = strings.ToUpper(value)
		}
		q.Set(f.key, value)
	}
	if in.Page < 0 || in.Limit < 0 {
		return none, nil, &UsageError{"Page and limit start at 1"}
	}

	group, err := s.ResolveGroup(ctx, in.Group)
	if err != nil {
		return none, nil, err
	}
	q.Set("groupId", strconv.Itoa(group.ID))
	if in.Assignee != "" {
		assignee, err := s.memberRef(ctx, group.ID, in.Assignee)
		if err != nil {
			return none, nil, err
		}
		if assignee == "none" {
			assignee = "unassigned"
		}
		q.Set("assignee", assignee)
	}
	if in.Label != "" {
		ids, err := s.labelIDs(ctx, group.ID, []string{in.Label})
		if err != nil {
			return none, nil, err
		}
		q.Set("label", strconv.Itoa(ids[0]))
	}
	if in.Search != "" {
		q.Set("q", in.Search)
	}
	if in.Page > 0 {
		q.Set("page", strconv.Itoa(in.Page))
	}
	if in.Limit > 0 {
		q.Set("limit", strconv.Itoa(in.Limit))
	}
	return s.API.ListIssues(ctx, q)
}

func (s *Service) ViewIssue(ctx context.Context, id int) (IssueView, json.RawMessage, error) {
	issue, issueRaw, err := s.API.Issue(ctx, id)
	if err != nil {
		return IssueView{}, nil, err
	}
	activity, activityRaw, err := s.API.Activity(ctx, id)
	if err != nil {
		return IssueView{}, nil, err
	}
	var wrapped struct {
		Issue json.RawMessage `json:"issue"`
	}
	if err := json.Unmarshal(issueRaw, &wrapped); err != nil {
		return IssueView{}, nil, err
	}
	raw, err := json.Marshal(map[string]json.RawMessage{"issue": wrapped.Issue, "activity": activityRaw})
	return IssueView{issue, activity}, raw, err
}

// CreateIssue resolves every name first, so a typo creates nothing.
func (s *Service) CreateIssue(ctx context.Context, in CreateInput) (api.Issue, json.RawMessage, error) {
	var none api.Issue
	if in.Priority == "" {
		in.Priority = "medium"
	}
	priority, err := word("Priority", in.Priority, priorities)
	if err != nil {
		return none, nil, err
	}
	group, err := s.ResolveGroup(ctx, in.Group)
	if err != nil {
		return none, nil, err
	}
	fields := map[string]any{
		"groupId":     group.ID,
		"title":       in.Title,
		"description": in.Body,
		"priority":    strings.ToUpper(priority),
	}
	labels, err := s.labelIDs(ctx, group.ID, in.Labels)
	if err != nil {
		return none, nil, err
	}
	if len(labels) > 0 {
		fields["labelIds"] = labels
	}
	if in.Due != "" && in.Due != "none" {
		fields["dueDate"] = in.Due
	}
	assignee := ""
	if in.Assignee != "" && in.Assignee != "none" {
		if assignee, err = s.userID(ctx, group.ID, in.Assignee); err != nil {
			return none, nil, err
		}
	}

	issue, raw, err := s.API.CreateIssue(ctx, fields)
	if err != nil || assignee == "" {
		return issue, raw, err
	}
	assigned, assignedRaw, err := s.API.UpdateIssue(ctx, issue.ID, map[string]any{"assignedToUserId": assignee})
	if err != nil {
		return issue, raw, &PartialCreateError{issue, raw, err}
	}
	return assigned, assignedRaw, nil
}

// EditIssue reads the issue first only when a label or a person must be found.
func (s *Service) EditIssue(ctx context.Context, id int, in EditInput) (api.Issue, json.RawMessage, error) {
	var none api.Issue
	fields := map[string]any{}
	if in.Title != nil {
		fields["title"] = *in.Title
	}
	if in.Body != nil {
		fields["description"] = *in.Body
	}
	if in.Status != nil {
		status, err := word("Status", *in.Status, statuses)
		if err != nil {
			return none, nil, err
		}
		fields["status"] = strings.ToUpper(status)
	}
	if in.Priority != nil {
		priority, err := word("Priority", *in.Priority, priorities)
		if err != nil {
			return none, nil, err
		}
		fields["priority"] = strings.ToUpper(priority)
	}
	if in.Due != nil {
		if *in.Due == "none" {
			fields["dueDate"] = nil
		} else {
			fields["dueDate"] = *in.Due
		}
	}
	if in.Assignee != nil && *in.Assignee == "none" {
		fields["assignedToUserId"] = nil
	}
	assign := in.Assignee != nil && *in.Assignee != "none"
	relabel := len(in.AddLabels) > 0 || len(in.RemoveLabels) > 0
	if len(fields) == 0 && !assign && !relabel {
		return none, nil, &UsageError{"Nothing to change"}
	}

	if assign || relabel {
		issue, _, err := s.API.Issue(ctx, id)
		if err != nil {
			return none, nil, err
		}
		if assign {
			userID, err := s.userID(ctx, issue.GroupID, *in.Assignee)
			if err != nil {
				return none, nil, err
			}
			fields["assignedToUserId"] = userID
		}
		if relabel {
			ids, err := s.relabel(ctx, issue, in.AddLabels, in.RemoveLabels)
			if err != nil {
				return none, nil, err
			}
			fields["labelIds"] = ids
		}
	}
	return s.API.UpdateIssue(ctx, id, fields)
}

// relabel returns the whole new set of labels, which is what the server takes.
func (s *Service) relabel(ctx context.Context, issue api.Issue, add, remove []string) ([]int, error) {
	added, err := s.labelIDs(ctx, issue.GroupID, add)
	if err != nil {
		return nil, err
	}
	removed, err := s.labelIDs(ctx, issue.GroupID, remove)
	if err != nil {
		return nil, err
	}
	for _, id := range added {
		if slices.Contains(removed, id) {
			return nil, &UsageError{"The same label cannot be added and removed"}
		}
	}
	ids := []int{}
	for _, label := range issue.Labels {
		if !slices.Contains(removed, label.ID) {
			ids = append(ids, label.ID)
		}
	}
	for _, id := range added {
		if !slices.Contains(ids, id) {
			ids = append(ids, id)
		}
	}
	return ids, nil
}
