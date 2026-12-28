// Package api talks to the issue tracker's HTTP API.
package api

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"strconv"
	"time"
)

// The server's longest activity list.
const activityLimit = 500

// Far above the largest real answer.
const maxAnswerBytes = 32 << 20

const maybeSaved = " The change may have been saved. Check before you try again."

// Error is a request the server, or the client on its behalf, refused.
type Error struct {
	Status  int
	Message string
}

func (e *Error) Error() string { return e.Message }

// Client sends requests with one token. Writes are never retried.
type Client struct {
	base, token, version string
	HTTP                 *http.Client
}

// New makes a client for the server at baseURL.
func New(baseURL, token, version string) *Client {
	return &Client{
		base:    baseURL,
		token:   token,
		version: version,
		HTTP: &http.Client{
			Timeout: 60 * time.Second,
			// The API never redirects, and the token must not follow one.
			CheckRedirect: func(*http.Request, []*http.Request) error {
				return http.ErrUseLastResponse
			},
		},
	}
}

func (c *Client) do(ctx context.Context, method, path string, body, out any) (json.RawMessage, error) {
	if c.token == "" {
		return nil, &Error{401, "Not signed in. Run: trk login"}
	}
	var payload io.Reader
	if body != nil {
		data, err := json.Marshal(body)
		if err != nil {
			return nil, err
		}
		payload = bytes.NewReader(data)
	}
	req, err := http.NewRequestWithContext(ctx, method, c.base+path, payload)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+c.token)
	req.Header.Set("User-Agent", "trk/"+c.version)
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	write := method != http.MethodGet

	res, err := c.HTTP.Do(req)
	if err != nil {
		message := fmt.Sprintf("Could not reach %s: %v.", c.base, err)
		// A connection that never opened carried nothing.
		var opErr *net.OpError
		if write && !(errors.As(err, &opErr) && opErr.Op == "dial") {
			message += maybeSaved
		}
		return nil, errors.New(message)
	}
	defer res.Body.Close()

	if res.StatusCode >= 300 && res.StatusCode < 400 {
		return nil, fmt.Errorf("%s redirected to %q. trk does not follow redirects; check the server address",
			c.base, res.Header.Get("Location"))
	}
	data, readErr := io.ReadAll(io.LimitReader(res.Body, maxAnswerBytes))
	lost := func(message string) error {
		if write {
			message += maybeSaved
		}
		return &Error{res.StatusCode, message}
	}
	if res.StatusCode >= 400 {
		var answer struct {
			Error string `json:"error"`
		}
		message := fmt.Sprintf("The server answered %d.", res.StatusCode)
		if json.Unmarshal(data, &answer) == nil && answer.Error != "" {
			message = answer.Error
		}
		// A server that failed may have failed after it saved.
		if res.StatusCode >= 500 {
			return nil, lost(message)
		}
		return nil, &Error{res.StatusCode, message}
	}
	if readErr != nil || json.Unmarshal(data, out) != nil {
		return nil, lost(fmt.Sprintf("The server answered %d with something that is not the API.", res.StatusCode))
	}
	return data, nil
}

func (c *Client) Me(ctx context.Context) (Me, json.RawMessage, error) {
	var me Me
	raw, err := c.do(ctx, http.MethodGet, "/api/me", nil, &me)
	return me, raw, err
}

func (c *Client) Groups(ctx context.Context) ([]Group, json.RawMessage, error) {
	var out struct{ Groups []Group }
	raw, err := c.do(ctx, http.MethodGet, "/api/groups", nil, &out)
	return out.Groups, raw, err
}

func (c *Client) Members(ctx context.Context, groupID int) ([]Member, json.RawMessage, error) {
	var out struct{ Members []Member }
	raw, err := c.do(ctx, http.MethodGet, "/api/groups/"+strconv.Itoa(groupID)+"/members", nil, &out)
	return out.Members, raw, err
}

func (c *Client) Labels(ctx context.Context, groupID int) ([]Label, json.RawMessage, error) {
	var out struct{ Labels []Label }
	raw, err := c.do(ctx, http.MethodGet, "/api/groups/"+strconv.Itoa(groupID)+"/labels", nil, &out)
	return out.Labels, raw, err
}

func (c *Client) ListIssues(ctx context.Context, q url.Values) (IssuePage, json.RawMessage, error) {
	var page IssuePage
	raw, err := c.do(ctx, http.MethodGet, "/api/issue?"+q.Encode(), nil, &page)
	return page, raw, err
}

func (c *Client) Issue(ctx context.Context, id int) (Issue, json.RawMessage, error) {
	var out struct{ Issue Issue }
	raw, err := c.do(ctx, http.MethodGet, "/api/issue/"+strconv.Itoa(id), nil, &out)
	return out.Issue, raw, err
}

func (c *Client) Activity(ctx context.Context, id int) (Activity, json.RawMessage, error) {
	var activity Activity
	path := fmt.Sprintf("/api/issue/%d/activity?limit=%d", id, activityLimit)
	raw, err := c.do(ctx, http.MethodGet, path, nil, &activity)
	return activity, raw, err
}

func (c *Client) CreateIssue(ctx context.Context, fields map[string]any) (Issue, json.RawMessage, error) {
	var out struct{ Issue Issue }
	raw, err := c.do(ctx, http.MethodPost, "/api/issue", fields, &out)
	return out.Issue, raw, err
}

func (c *Client) UpdateIssue(ctx context.Context, id int, fields map[string]any) (Issue, json.RawMessage, error) {
	var out struct{ Issue Issue }
	raw, err := c.do(ctx, http.MethodPatch, "/api/issue/"+strconv.Itoa(id), fields, &out)
	return out.Issue, raw, err
}

func (c *Client) AddComment(ctx context.Context, id int, body string) (Comment, json.RawMessage, error) {
	var out struct{ Comment Comment }
	raw, err := c.do(ctx, http.MethodPost, "/api/issue/"+strconv.Itoa(id)+"/comments",
		map[string]string{"body": body}, &out)
	return out.Comment, raw, err
}
