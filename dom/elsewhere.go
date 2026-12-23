//go:build !js

package dom

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"sync/atomic"
)

// Value is, where there is no browser, what a JSON text says: a test makes
// events of it, and a page whose browser is somewhere else has them from there.
type Value struct {
	v    any
	page *Page
}

// JSFile has its text in a test. One that a browser somewhere else has is asked
// for by its number there.
type JSFile struct {
	name, mime, text string
	size, id         int
	page             *Page
}

func (f JSFile) Name() string { return f.name }
func (f JSFile) Type() string { return f.mime }

func (f JSFile) Size() Int {
	if f.id > 0 {
		return Int(f.size)
	}
	return Int(len(f.text))
}

func (f JSFile) bytes() ([]byte, error) {
	if f.id == 0 {
		return []byte(f.text), nil
	}
	v, err := f.page.ask(context.Background(), "read", f.id)
	if err != nil {
		return nil, fmt.Errorf("cannot read %s: %w", f.name, err)
	}
	b, _ := v.([]byte)
	return b, nil
}

func FromJSON(text string) Value {
	var v any
	if err := json.Unmarshal([]byte(text), &v); err != nil {
		panic("fromJson: " + err.Error())
	}
	return Value{v: v}
}

func at(path string, v Value) any {
	x := v.v
	for _, k := range steps(path) {
		m, _ := x.(map[string]any)
		x = m[k]
	}
	return x
}

func String(path string, v Value) string  { s, _ := at(path, v).(string); return s }
func Number(path string, v Value) float64 { n, _ := at(path, v).(float64); return n }
func Bool(path string, v Value) bool      { b, _ := at(path, v).(bool); return b }

func FileCount(v Value) Int { return Int(len(files(v))) }

func File(v Value, i Int) JSFile {
	return fileOf(files(v)[i], v.page)
}

func fileOf(v any, p *Page) JSFile {
	f := Value{v: v}
	return JSFile{String("name", f), String("type", f), String("text", f), int(Number("size", f)), int(Number("id", f)), p}
}

func files(v Value) []any {
	for _, path := range []string{"dataTransfer.files", "target.files"} {
		if l, ok := at(path, v).([]any); ok {
			return l
		}
	}
	return nil
}

// ReadText has U+FFFD in the place of what is not UTF-8, as a browser's.
func ReadText(f JSFile) (string, error) {
	b, err := f.bytes()
	return strings.ToValidUTF8(strings.TrimPrefix(string(b), "\uFEFF"), "\uFFFD"), err
}

func ReadURL(f JSFile) (string, error) {
	b, err := f.bytes()
	if err != nil {
		return "", err
	}
	mime := f.mime
	if mime == "" {
		mime = "application/octet-stream"
	}
	return "data:" + mime + ";base64," + base64.StdEncoding.EncodeToString(b), nil
}

func needsBrowser() { panic("this needs a browser: build the program with vef web or vef serve") }

type Response struct {
	Status Int
	Body   string
}

func Prevent(Value) {}

// Choose and Window ask the browser of the page whose command calls them.
func Choose(ctx context.Context, accept string, many bool) (Files, error) {
	p := pageOf(ctx)
	v, err := p.ask(ctx, "choose", accept, many)
	l, _ := v.([]any)
	fs := make(Files, len(l))
	for i, f := range l {
		fs[i] = fileOf(f, p)
	}
	return fs, err
}

func Window(ctx context.Context) ([]float64, error) {
	v, err := pageOf(ctx).ask(ctx, "window")
	size := Value{v: v}
	return []float64{Number("width", size), Number("height", size)}, err
}

// answering is who answers Fetch here, for a test (Vef.Test).
var answering atomic.Pointer[func(method, url, body string) Response]

func Answering(f func(method, url, body string) Response) { answering.Store(&f) }

func Answered(status Int, body string) Response { return Response{status, body} }

func Fetch(_ context.Context, method, url, _, body string) (Response, error) {
	f := answering.Load()
	if f == nil {
		panic("there is no browser here to ask " + url + ": a test says who answers (Vef.Test's answering)")
	}
	r := (*f)(method, url, body)
	if r.Status == 0 {
		return r, errors.New(r.Body)
	}
	return r, nil
}
