//go:build !js

package dom

import (
	"bufio"
	"bytes"
	"context"
	"errors"
	"io"
	"net"
	"net/http"
	"strings"
	"time"
)

// What goes from one server to another (Vef.Server's liveAmong): what is said
// of a page here goes to the one that has it, and what it answers comes back.

var dialer = &net.Dialer{Timeout: 3 * time.Second}

// isGone is whether nobody was there to answer.
func isGone(err error) bool {
	var op *net.OpError
	return errors.As(err, &op) && op.Op == "dial"
}

// The others are near, so one that does not answer soon is not there.
var others = &http.Client{Transport: &http.Transport{
	Proxy:                 nil,
	ResponseHeaderTimeout: 20 * time.Second,
	MaxIdleConnsPerHost:   64,
	IdleConnTimeout:       time.Minute,
	DialContext:           dialer.DialContext,
}, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}

// Pass gives another server what the browser told, and is the status it
// answers: 410, a page that is not there any more, if there is no such server,
// and 502, which is told again, if it did not answer.
func Pass(ctx context.Context, url, contentType string, body []byte) Int {
	r, err := http.NewRequestWithContext(ctx, "POST", url, bytes.NewReader(body))
	if err != nil {
		return 410
	}
	r.Header.Set("Content-Type", contentType)
	a, err := others.Do(r)
	if err != nil {
		if isGone(err) {
			return 410
		}
		return 502
	}
	defer a.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(a.Body, 1<<16))
	return Int(a.StatusCode)
}

// Follow sends the messages that another server has for the browser, until
// either goes away.
func Follow(ctx context.Context, url string, send func(string)) {
	r, err := http.NewRequestWithContext(ctx, "GET", url, nil)
	if err != nil {
		send(Reload)
		return
	}
	a, err := others.Do(r)
	if err != nil {
		if isGone(err) {
			send(Reload)
		}
		return
	}
	defer a.Body.Close()
	if a.StatusCode != http.StatusOK {
		return
	}
	lines := bufio.NewReader(a.Body)
	for {
		line, err := lines.ReadString('\n')
		if err != nil {
			return
		}
		if data, ok := strings.CutPrefix(line, "data:"); ok {
			send(strings.TrimSpace(data))
		}
	}
}
