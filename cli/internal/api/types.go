package api

// The shapes of the server's answers. A JSON null becomes an empty string.

type User struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Email string `json:"email"`
}

type Me struct {
	User      User   `json:"user"`
	ExpiresAt string `json:"expiresAt"`
}

type Group struct {
	ID   int    `json:"id"`
	Name string `json:"name"`
}

type Member struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Email string `json:"email"`
	Role  string `json:"role"`
}

type Label struct {
	ID    int    `json:"id"`
	Name  string `json:"name"`
	Color string `json:"color"`
}

// Issue is a read issue. The answers to a create or an edit have no Labels,
// Author or Assignee, and their DueDate is a full timestamp.
type Issue struct {
	ID          int     `json:"id"`
	GroupID     int     `json:"groupId"`
	Title       string  `json:"title"`
	Description string  `json:"description"`
	Status      string  `json:"status"`
	Priority    string  `json:"priority"`
	DueDate     string  `json:"dueDate"`
	Labels      []Label `json:"labels"`
	Author      User    `json:"author"`
	Assignee    *User   `json:"assignee"`
	CreatedAt   string  `json:"createdAt"`
	UpdatedAt   string  `json:"updatedAt"`
}

type IssuePage struct {
	Issues []Issue `json:"issues"`
	Total  int     `json:"total"`
	Page   int     `json:"page"`
	Limit  int     `json:"limit"`
}

type Comment struct {
	ID      int    `json:"id"`
	Body    string `json:"body"`
	IssueID int    `json:"issueId"`
}

// ActivityItem is a comment (Type "comment") or a history entry (Type "change").
type ActivityItem struct {
	Type         string            `json:"type"`
	ID           int               `json:"id"`
	CreatedAt    string            `json:"createdAt"`
	Author       User              `json:"author"`
	Body         string            `json:"body"`
	Edited       bool              `json:"edited"`
	MentionNames map[string]string `json:"mentionNames"`
	Replies      []ActivityItem    `json:"replies"`
	Actor        User              `json:"actor"`
	Field        string            `json:"field"`
	OldValue     string            `json:"oldValue"`
	NewValue     string            `json:"newValue"`
}

type Activity struct {
	Items    []ActivityItem `json:"items"`
	HasOlder bool           `json:"hasOlder"`
}
