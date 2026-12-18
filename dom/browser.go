//go:build js

package dom

import (
	_ "embed"
	"errors"
	"syscall/js"
	"unsafe"
)

type Value = js.Value

var (
	window   = js.Global()
	document = window.Get("document")
)

// --- values ---

func FromJSON(text string) Value { return window.Get("JSON").Call("parse", text) }

func at(path string, v Value) Value {
	for _, k := range steps(path) {
		if t := v.Type(); t != js.TypeObject && t != js.TypeFunction {
			return js.Undefined()
		}
		v = v.Get(k)
	}
	return v
}

func String(path string, v Value) string {
	if x := at(path, v); x.Type() == js.TypeString {
		return x.String()
	}
	return ""
}

func Number(path string, v Value) float64 {
	if x := at(path, v); x.Type() == js.TypeNumber {
		return x.Float()
	}
	return 0
}

func Bool(path string, v Value) bool {
	x := at(path, v)
	return x.Type() == js.TypeBoolean && x.Bool()
}

// --- the page ---

// Root is where the program is shown: the element whose id is vef, or one put
// at the end of the page. What it had is taken away.
func Root() Node {
	root := document.Call("getElementById", "vef")
	if root.IsNull() {
		root = document.Call("createElement", "div")
		root.Set("id", "vef")
		document.Get("body").Call("appendChild", root)
	}
	root.Set("textContent", "")
	rootValue = root
	editor = window.Get("Function").New(editorSource).Invoke(root)
	numbers = window.Get("Uint8Array").New(0)
	return 0
}

// editor makes the changes of a page that are written down (page.go).
//
//go:embed editor.js
var editorSource string

var editor, numbers, rootValue Value

func send(last bool) {
	if len(ops) == 0 {
		return
	}
	bytes := unsafe.Slice((*byte)(unsafe.Pointer(&ops[0])), len(ops)*4)
	if numbers.Length() < len(bytes) {
		numbers = window.Get("Uint8Array").New(2 * len(bytes))
	}
	js.CopyBytesToJS(numbers, bytes)
	editor.Invoke(numbers.Get("buffer"), len(ops), text.String(), last)
	ops = ops[:0]
	text.Reset()
}

// Flush makes the changes written down until now. The nodes they were about
// are no longer known by their numbers.
func Flush() {
	send(true)
	nodes = 1
}

// Real is an element itself, once what is written down is done.
func Real(n Node) Value {
	send(false)
	return editor.Invoke(js.Null(), int(n))
}

// Listen hears an event of any element in root: f is given it, where its
// element is (the position of each child from root's first, whose own is not
// said) and whether those around it hear it too. It does on the way down, when
// also those that do not bubble pass by root.
func Listen(_ Node, event string, f func(Value, []Int, bool)) {
	root := rootValue
	root.Call("addEventListener", event, js.FuncOf(func(_ Value, args []Value) any {
		e := args[0]
		var path []Int
		for n := e.Get("target"); ; {
			parent := n.Get("parentNode")
			if parent.IsNull() || n.Equal(root) {
				return nil
			}
			if parent.Equal(root) {
				break
			}
			i := 0
			for s := n.Get("previousSibling"); !s.IsNull(); s = s.Get("previousSibling") {
				i++
			}
			path = append([]Int{Int(i)}, path...)
			n = parent
		}
		f(e, path, e.Get("bubbles").Bool())
		return nil
	}), map[string]any{"capture": true, "passive": false})
}

func Prevent(e Value) { e.Call("preventDefault") }

// --- time and the window ---

// Off ends what On, Every and Frames began.
type Off struct{ stop func() }

func (o Off) Stop() { o.stop() }

// NextFrame runs f before the browser paints again.
func NextFrame(f func()) {
	var g js.Func
	g = js.FuncOf(func(Value, []Value) any {
		g.Release()
		f()
		return nil
	})
	window.Call("requestAnimationFrame", g)
}

// On hears an event of the window or the document.
func On(of, event string, f func(Value)) Off {
	from := window
	if of == "document" {
		from = document
	}
	g := js.FuncOf(func(_ Value, args []Value) any {
		f(args[0])
		return nil
	})
	from.Call("addEventListener", event, g)
	return Off{func() {
		from.Call("removeEventListener", event, g)
		g.Release()
	}}
}

// Every gives f the time, in milliseconds since 1970, each so many of them.
func Every(ms float64, f func(Value)) Off {
	g := js.FuncOf(func(Value, []Value) any {
		f(window.Get("Date").Call("now"))
		return nil
	})
	id := window.Call("setInterval", g, ms)
	return Off{func() {
		window.Call("clearInterval", id)
		g.Release()
	}}
}

// Frames gives f the time before each paint, and Deltas the milliseconds since
// the last one.
func Frames(f func(Value)) Off {
	return frames(func(float64) { f(window.Get("Date").Call("now")) })
}

func Deltas(f func(Value)) Off {
	last := -1.0
	return frames(func(now float64) {
		if last >= 0 {
			f(js.ValueOf(now - last))
		}
		last = now
	})
}

func frames(f func(float64)) Off {
	var g js.Func
	var id Value
	g = js.FuncOf(func(_ Value, args []Value) any {
		id = window.Call("requestAnimationFrame", g)
		f(args[0].Float())
		return nil
	})
	id = window.Call("requestAnimationFrame", g)
	return Off{func() {
		window.Call("cancelAnimationFrame", id)
		g.Release()
	}}
}

func Width() float64  { return window.Get("innerWidth").Float() }
func Height() float64 { return window.Get("innerHeight").Float() }

// Failed says on the page that the program failed, and why.
func Failed(why string) {
	window.Get("console").Call("error", why)
	box := document.Call("createElement", "pre")
	box.Set("textContent", "The program failed: "+why)
	box.Set("style", "position:fixed;inset:auto 0 0 0;margin:0;padding:14px 18px;white-space:pre-wrap;background:#7a1f1f;color:#fff;font:15px/1.45 ui-monospace,monospace;z-index:2147483647")
	box.Call("setAttribute", "role", "alert")
	document.Get("body").Call("appendChild", box)
}

// --- what takes a while ---

// wait is what a promise gives, or why it fails. It stops this goroutine, and
// not the page.
func wait(promise Value) (Value, error) {
	type result struct {
		v   Value
		err error
	}
	done := make(chan result, 1)
	ok := js.FuncOf(func(_ Value, args []Value) any {
		v := js.Undefined()
		if len(args) > 0 {
			v = args[0]
		}
		done <- result{v, nil}
		return nil
	})
	bad := js.FuncOf(func(_ Value, args []Value) any {
		done <- result{js.Undefined(), errors.New(window.Get("String").Invoke(args[0]).String())}
		return nil
	})
	defer ok.Release()
	defer bad.Release()
	promise.Call("then", ok, bad)
	r := <-done
	return r.v, r.err
}

type Response struct {
	Status Int
	Body   string
}

func Fetch(method, url, contentType, body string) (Response, error) {
	options := map[string]any{"method": method}
	if contentType != "" {
		options["headers"] = map[string]any{"Content-Type": contentType}
		options["body"] = body
	}
	r, err := wait(window.Call("fetch", url, options))
	if err != nil {
		return Response{}, err
	}
	text, err := wait(r.Call("text"))
	if err != nil {
		return Response{}, err
	}
	return Response{Int(r.Get("status").Int()), text.String()}, nil
}

// --- files ---

type JSFile struct{ v Value }

func (f JSFile) Name() string { return f.v.Get("name").String() }
func (f JSFile) Type() string { return f.v.Get("type").String() }
func (f JSFile) Size() Int    { return Int(f.v.Get("size").Int()) }

func list(files Value) Files {
	if files.Type() != js.TypeObject {
		return nil
	}
	fs := make(Files, files.Length())
	for i := range fs {
		fs[i] = JSFile{files.Index(i)}
	}
	return fs
}

func eventFiles(e Value) Files {
	if fs := list(at("dataTransfer.files", e)); fs != nil {
		return fs
	}
	return list(at("target.files", e))
}

func FileCount(e Value) Int      { return Int(len(eventFiles(e))) }
func File(e Value, i Int) JSFile { return eventFiles(e)[i] }

// Choose opens the browser's window to choose files, and waits for them.
func Choose(accept string, many bool) Files {
	in := document.Call("createElement", "input")
	in.Set("type", "file")
	in.Set("accept", accept)
	in.Set("multiple", many)
	chosen := make(chan Files, 1)
	var g js.Func
	g = js.FuncOf(func(Value, []Value) any {
		g.Release()
		chosen <- list(in.Get("files"))
		return nil
	})
	in.Call("addEventListener", "change", g)
	in.Call("click")
	return <-chosen
}

func ReadText(f JSFile) (string, error) {
	v, err := wait(f.v.Call("text"))
	if err != nil {
		return "", err
	}
	return v.String(), nil
}

func ReadURL(f JSFile) (string, error) {
	reader := window.Get("FileReader").New()
	done := make(chan error, 1)
	g := js.FuncOf(func(_ Value, args []Value) any {
		if args[0].Get("type").String() == "load" {
			done <- nil
		} else {
			done <- errors.New("cannot read " + f.Name())
		}
		return nil
	})
	defer g.Release()
	reader.Set("onload", g)
	reader.Set("onerror", g)
	reader.Call("readAsDataURL", f.v)
	if err := <-done; err != nil {
		return "", err
	}
	return reader.Get("result").String(), nil
}
