//go:build js

package dom

import (
	"context"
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

// place is what a page of the browser's has besides: nothing, since there is
// only one, and what is of it is the browser's.
type place struct{}

// The page the program is in.
var here = newPage()

func Browser() *Page { return here }

// These are for a page of a server (live.go).
func (p *Page) Server() bool { return false }
func (p *Page) Draws() bool  { return true }
func (p *Page) Lock()        {}
func (p *Page) Unlock()      {}
func (p *Page) Working(Int)  {}
func (p *Page) Again(func()) {}
func (p *Page) Forget()      {}
func (p *Page) Close()       {}

// Root makes the place where the program is shown: the element whose id is
// vef, or one put at the end of the page. It says whether what it has is what
// a server already put there (Vef.Server), and is the program's to go on with;
// if not, it is taken away.
func (p *Page) Root() bool {
	root := document.Call("getElementById", "vef")
	if root.IsNull() {
		root = document.Call("createElement", "div")
		root.Set("id", "vef")
		document.Get("body").Call("appendChild", root)
	}
	rootValue = root
	editor = window.Get("Function").New(editorSource).Invoke(root)
	numbers = window.Get("Uint8Array").New(0)
	given := root.Call("getAttribute", "data-vef-nodes")
	if !given.IsNull() {
		root.Call("removeAttribute", "data-vef-nodes")
		if window.Get("Function").New(adoptSource).Invoke(root, given).Bool() {
			return true
		}
	}
	root.Set("textContent", "")
	return false
}

// editor makes the changes of a page that are written down (page.go), and
// adopt finds whether a page that came as HTML is the one the program sees.
//
//go:embed editor.js
var editorSource string

//go:embed adopt.js
var adoptSource string

var editor, numbers, rootValue Value

// Given is the model that came in the page, as JSON, or "".
func Given(struct{}) string {
	at := document.Call("getElementById", "vef-model")
	if at.IsNull() {
		return ""
	}
	return at.Get("textContent").String()
}

func (p *Page) send(last bool) {
	if len(p.ops) == 0 {
		return
	}
	bytes := unsafe.Slice((*byte)(unsafe.Pointer(&p.ops[0])), len(p.ops)*4)
	if numbers.Length() < len(bytes) {
		numbers = window.Get("Uint8Array").New(2 * len(bytes))
	}
	js.CopyBytesToJS(numbers, bytes)
	editor.Invoke(numbers.Get("buffer"), len(p.ops), p.text.String(), last)
	p.ops = p.ops[:0]
	p.text.Reset()
}

// Flush makes the changes written down until now. The nodes they were about
// are no longer known by their numbers.
func (p *Page) Flush() {
	p.send(true)
	p.nodes = 1
}

// Real is an element itself, once what is written down is done.
func (p *Page) Real(n Node) Value {
	p.send(false)
	return editor.Invoke(js.Null(), int(n))
}

// Listen hears an event of any element in root: f is given it, where its
// element is (the position of each child from root's first, whose own is not
// said) and whether those around it hear it too. It does on the way down, when
// also those that do not bubble pass by root.
func (p *Page) Listen(event string, f func(Value, []Int, bool)) {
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

// Preventing and Prevented are for a page of a server, where it is late to
// prevent something when it is heard.
func (p *Page) Preventing(func(Value) bool) {}
func (p *Page) Prevented()                  {}
func (p *Page) Context() context.Context    { return context.Background() }

// --- time and the window ---

// Off ends what On, Every and Frames began.
type Off struct{ stop func() }

// OffOf ends what is waited for (Vef's await).
func OffOf(stop func()) Off { return Off{stop} }

func (o Off) Stop() { o.stop() }

// NextFrame runs f before the browser paints again.
func (p *Page) NextFrame(f func()) {
	var g js.Func
	g = js.FuncOf(func(Value, []Value) any {
		g.Release()
		f()
		return nil
	})
	window.Call("requestAnimationFrame", g)
}

// On hears an event of the window or the document.
func (p *Page) On(of, event string, f func(Value)) Off {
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
func (p *Page) Every(ms float64, f func(Value)) Off {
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

// Focus gives the focus to the element with this id, once the page has what the
// message that asked for it changed.
func (p *Page) Focus(id string) {
	p.NextFrame(func() {
		p.NextFrame(func() {
			if e := document.Call("getElementById", id); !e.IsNull() {
				e.Call("focus")
			}
		})
	})
}

// Frames gives f the time before each paint, and Deltas the milliseconds since
// the last one.
func (p *Page) Frames(f func(Value)) Off {
	return frames(func(float64) { f(window.Get("Date").Call("now")) })
}

func (p *Page) Deltas(f func(Value)) Off {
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

// Window is the width and the height of the window.
func Window(context.Context) ([]float64, error) {
	return []float64{window.Get("innerWidth").Float(), window.Get("innerHeight").Float()}, nil
}

// Failed says on the page that the program failed, and why.
func (p *Page) Failed(why string) {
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
func wait(promise Value) (Value, error) { return waitUntil(nil, promise) }

var errEnded = errors.New("the thread that asked was cancelled")

// waitUntil also stops waiting when ended is closed.
func waitUntil(ended <-chan struct{}, promise Value) (Value, error) {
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
	release := func() {
		ok.Release()
		bad.Release()
	}
	promise.Call("then", ok, bad)
	select {
	case r := <-done:
		release()
		return r.v, r.err
	case <-ended:
		go func() { // one of them is still called
			<-done
			release()
		}()
		return js.Undefined(), errEnded
	}
}

type Response struct {
	Status Int
	Body   string
}

// Fetch stops asking when ctx ends.
func Fetch(ctx context.Context, method, url, contentType, body string) (Response, error) {
	stop := window.Get("AbortController").New()
	asked := func(promise Value) (Value, error) {
		v, err := waitUntil(ctx.Done(), promise)
		if err == errEnded {
			stop.Call("abort")
		}
		return v, err
	}
	options := map[string]any{"method": method, "signal": stop.Get("signal")}
	if contentType != "" {
		options["headers"] = map[string]any{"Content-Type": contentType}
		options["body"] = body
	}
	r, err := asked(window.Call("fetch", url, options))
	if err != nil {
		return Response{}, err
	}
	text, err := asked(r.Call("text"))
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
func Choose(_ context.Context, accept string, many bool) (Files, error) {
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
	return <-chosen, nil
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
