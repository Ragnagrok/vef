//go:build !js

package dom

import "encoding/json"

// Value is, where there is no browser, what a JSON text says: a test makes
// events of it.
type Value struct{ v any }

type JSFile struct{ name, mime, text string }

func (f JSFile) Name() string { return f.name }
func (f JSFile) Type() string { return f.mime }
func (f JSFile) Size() Int    { return Int(len(f.text)) }

func FromJSON(text string) Value {
	var v any
	if err := json.Unmarshal([]byte(text), &v); err != nil {
		panic("fromJson: " + err.Error())
	}
	return Value{v}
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
	m, _ := files(v)[i].(map[string]any)
	f := Value{m}
	return JSFile{String("name", f), String("type", f), String("text", f)}
}

func files(v Value) []any {
	for _, path := range []string{"dataTransfer.files", "target.files"} {
		if l, ok := at(path, v).([]any); ok {
			return l
		}
	}
	return nil
}

func ReadText(f JSFile) (string, error) { return f.text, nil }

func needsBrowser() { panic("this needs a browser: build the program with vef web or vef serve") }

type Off struct{}

func (Off) Stop() {}

type Response struct {
	Status Int
	Body   string
}

func ReadURL(JSFile) (string, error)                { needsBrowser(); return "", nil }
func Choose(string, bool) Files                     { needsBrowser(); return nil }
func Root() Node                                    { needsBrowser(); return 0 }
func Flush()                                        {}
func Real(Node) Value                               { needsBrowser(); return Value{} }
func Listen(Node, string, func(Value, []Int, bool)) { needsBrowser() }
func Prevent(Value)                                 {}
func NextFrame(func())                              { needsBrowser() }
func On(string, string, func(Value)) Off            { needsBrowser(); return Off{} }
func Every(float64, func(Value)) Off                { needsBrowser(); return Off{} }
func Deltas(func(Value)) Off                        { needsBrowser(); return Off{} }
func Frames(func(Value)) Off                        { needsBrowser(); return Off{} }
func Width() float64                                { needsBrowser(); return 0 }
func Height() float64                               { needsBrowser(); return 0 }
func Failed(string)                                 {}
func Fetch(string, string, string, string) (Response, error) {
	needsBrowser()
	return Response{}, nil
}

func Here() string          { needsBrowser(); return "" }
func Moves(func(Value)) Off { needsBrowser(); return Off{} }
func Move(string, bool)     { needsBrowser() }
func Back()                 { needsBrowser() }
func Arrive()               {}
func SetTitle(string)       {}
