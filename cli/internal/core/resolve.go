package core

import (
	"context"
	"fmt"
	"slices"
	"strconv"
	"strings"

	"github.com/duynhannguyen/issue-tracker/cli/internal/api"
)

// pick finds one item by id, or else by name without regard to case.
func pick[T any](kind, ref string, items []T, id func(T) int, name func(T) string) (T, error) {
	var zero T
	for _, item := range items {
		if strconv.Itoa(id(item)) == ref {
			return item, nil
		}
	}
	var found []T
	for _, item := range items {
		if strings.EqualFold(name(item), ref) {
			found = append(found, item)
		}
	}
	if len(found) == 1 {
		return found[0], nil
	}
	choices, problem := items, "No "+kind+" called"
	if len(found) > 1 {
		choices, problem = found, "More than one "+kind+" is called"
	}
	list := make([]string, len(choices))
	for i, item := range choices {
		list[i] = fmt.Sprintf("%s (%d)", name(item), id(item))
	}
	if len(list) == 0 {
		list = []string{"none"}
	}
	return zero, &UsageError{fmt.Sprintf("%s %q. Choices: %s", problem, ref, strings.Join(list, ", "))}
}

// ResolveGroup turns an id or a name into a group. Empty means the default.
func (s *Service) ResolveGroup(ctx context.Context, ref string) (api.Group, error) {
	if ref == "" {
		ref = s.DefaultGroup
	}
	if ref == "" {
		return api.Group{}, &UsageError{"Which group? Give --group, or set a default with: trk use <group>"}
	}
	groups, _, err := s.API.Groups(ctx)
	if err != nil {
		return api.Group{}, err
	}
	return pick("group", ref, groups,
		func(g api.Group) int { return g.ID }, func(g api.Group) string { return g.Name })
}

func (s *Service) labelIDs(ctx context.Context, groupID int, refs []string) ([]int, error) {
	if len(refs) == 0 {
		return nil, nil
	}
	labels, _, err := s.API.Labels(ctx, groupID)
	if err != nil {
		return nil, err
	}
	var ids []int
	for _, ref := range refs {
		label, err := pick("label", ref, labels,
			func(l api.Label) int { return l.ID }, func(l api.Label) string { return l.Name })
		if err != nil {
			return nil, err
		}
		if !slices.Contains(ids, label.ID) {
			ids = append(ids, label.ID)
		}
	}
	return ids, nil
}

// memberRef turns "me", "none", an email or a user id into "me", "none" or an id.
func (s *Service) memberRef(ctx context.Context, groupID int, ref string) (string, error) {
	if ref == "me" || ref == "none" {
		return ref, nil
	}
	members, _, err := s.API.Members(ctx, groupID)
	if err != nil {
		return "", err
	}
	emails := make([]string, len(members))
	for i, m := range members {
		if m.ID == ref || strings.EqualFold(m.Email, ref) {
			return m.ID, nil
		}
		emails[i] = m.Email
	}
	return "", &UsageError{fmt.Sprintf("No member %q. Choices: me, none, %s", ref, strings.Join(emails, ", "))}
}

// userID is memberRef for a write, where the server needs a real id.
func (s *Service) userID(ctx context.Context, groupID int, ref string) (string, error) {
	id, err := s.memberRef(ctx, groupID, ref)
	if err != nil || id != "me" {
		return id, err
	}
	me, _, err := s.API.Me(ctx)
	return me.User.ID, err
}
