//go:build !js

package dom

import (
	"context"
	"crypto/rand"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"strings"
	"sync"
	"time"
)

// place is what a page has whose program runs here, in a server, and is seen
// in a browser somewhere else (Vef.Server). What the program does to the page
// goes in messages, which live.js makes there; and what happens there comes to
// Hear.
type place struct {
	// held while the program hears of something, or paints
	sync.Mutex
	address   string
	live      bool // and not only made once, to be sent as HTML
	heard     int  // the number of the last thing heard of
	listeners map[string]func(Value, []Int, bool)
	told      func(Value)
	again     func()
	prevents  []func(Value) bool // of the subscription that is beginning
	paints    []*Painting        // of the canvases, in the order of their opPaint
	given     map[any]int        // what the browser has to paint with

	// what follows is under out, which is never held for long
	out     sync.Mutex
	on      map[int]subscription
	nextOn  int
	message message
	ready   chan struct{} // has something when message does, or the page is closed
	sent    []string      // the last messages, for a browser that comes back
	count   int           // how many there have been
	closed  bool
	working int // the commands that have not ended, and how many wait for the browser
	waiting int
	frames  []func()            // what is to be done in the next frame, the one that is being done first
	quiet   chan struct{}       // closed when no command is working
	asked   map[int]chan answer // what the browser was asked, by its number
	asks    int
	ended   chan struct{} // closed with the page
	streams int
	left    time.Time // when the last stream ended, or the page was made
	title   string    // what it was last told
	focused string
}

type subscription struct {
	of, event string
	f         func(Value)
}

// message is what the browser is to do since the last one.
type message struct {
	Number int       `json:"n"`
	Ops    []int32   `json:"ops,omitempty"`
	Text   string    `json:"text,omitempty"`
	Heard  int       `json:"heard,omitempty"`
	Title  *string   `json:"title,omitempty"`
	Listen []string  `json:"listen,omitempty"`
	On     [][]any   `json:"on,omitempty"`
	Off    []int     `json:"off,omitempty"`
	Go     [][]any   `json:"go,omitempty"`
	Arrive bool      `json:"arrive,omitempty"`
	Focus  string    `json:"focus,omitempty"`
	Ask    [][]any   `json:"ask,omitempty"`
	Paint  [][][]any `json:"paint,omitempty"`
	Failed bool      `json:"failed,omitempty"`
	some   bool
}

// Live is a page of a server, whose browser is at an address of the
// program's; or one that is only made once.
func Live(live bool, address string) *Page {
	p := newPage()
	p.place.live = live
	p.address = address
	p.listeners = map[string]func(Value, []Int, bool){}
	p.on = map[int]subscription{}
	p.ready = make(chan struct{}, 1)
	p.quiet = make(chan struct{})
	close(p.quiet)
	p.asked = map[int]chan answer{}
	p.ended = make(chan struct{})
	p.given = map[any]int{}
	p.left = time.Now()
	return p
}

func Browser() *Page        { needsBrowser(); return nil }
func Given(struct{}) string { return "" }

// NewID is a name for a page that nobody can guess.
func NewID() string { return rand.Text() }

// say adds to what the browser is to do.
func (p *Page) say(add func(*message)) {
	p.out.Lock()
	defer p.out.Unlock()
	add(&p.message)
	p.message.some = true
	p.wake()
}

func (p *Page) wake() {
	select {
	case p.ready <- struct{}{}:
	default:
	}
}

// Next waits for the message after that many, or gives again one that was
// sent and may not have arrived. One that is no longer here is a page to load
// again; after the last one, of a page that is closed, there is "".
func (p *Page) Next(ctx context.Context, after Int) (string, error) {
	for {
		p.out.Lock()
		first := p.count - len(p.sent)
		switch {
		case int(after) < first || int(after) > p.count:
			p.out.Unlock()
			return Reload, nil
		case int(after) < p.count:
			defer p.out.Unlock()
			return p.sent[int(after)-first], nil
		case p.message.some:
			defer p.out.Unlock()
			p.count++
			p.message.Number = p.count
			b, err := json.Marshal(p.message)
			if err != nil {
				return "", err
			}
			p.message = message{}
			if len(p.sent) == 64 {
				p.sent = append(p.sent[:0], p.sent[1:]...)
			}
			p.sent = append(p.sent, string(b))
			return string(b), nil
		case p.closed:
			p.out.Unlock()
			return "", nil
		}
		p.out.Unlock()
		select {
		case <-p.ready:
		case <-ctx.Done():
			return "", ctx.Err()
		}
	}
}

const Reload = `{"reload":true}`

// Stream counts the streams of messages there are, and Idle says for how many
// seconds there has been none.
func (p *Page) Stream(more Int) {
	p.out.Lock()
	defer p.out.Unlock()
	p.streams += int(more)
	p.left = time.Now()
}

func (p *Page) Idle() float64 {
	p.out.Lock()
	defer p.out.Unlock()
	if p.streams > 0 {
		return 0
	}
	return time.Since(p.left).Seconds()
}

func (p *Page) Close() {
	p.out.Lock()
	defer p.out.Unlock()
	if !p.closed {
		close(p.ended)
	}
	p.closed = true
	p.wake()
}

// --- what the program asks the browser ---

type answer struct {
	v   any
	err error
}

type pageKey struct{}

// Context is that of the commands of a page, by which what asks the browser
// something knows which one.
func (p *Page) Context() context.Context {
	return context.WithValue(context.Background(), pageKey{}, p)
}

func pageOf(ctx context.Context) *Page {
	p, _ := ctx.Value(pageKey{}).(*Page)
	return p
}

var errGone = errors.New("the page was closed")

// ask waits for what the browser answers, which goes on until the page is
// closed: one that has no network now may come back.
func (p *Page) ask(ctx context.Context, what string, args ...any) (any, error) {
	if p == nil || !p.live {
		needsBrowser()
	}
	c := make(chan answer, 1)
	p.out.Lock()
	p.asks++
	id := p.asks
	p.asked[id] = c
	p.waits(1)
	p.out.Unlock()
	defer func() {
		p.out.Lock()
		delete(p.asked, id)
		p.waits(-1)
		p.out.Unlock()
	}()
	p.say(func(m *message) { m.Ask = append(m.Ask, append([]any{id, what}, args...)) })
	select {
	case a := <-c:
		return a.v, a.err
	case <-p.ended:
		return nil, errGone
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}

// Answer is given what the browser answers: a value, or the bytes of a file.
func (p *Page) Answer(id Int, body []byte) { p.answered(int(id), answer{body, nil}) }

func (p *Page) answered(id int, a answer) {
	p.out.Lock()
	c := p.asked[id]
	p.out.Unlock()
	if c != nil {
		select {
		case c <- a:
		default: // it was answered, and is told again
		}
	}
}

// --- what is painted in a canvas ---

// Painting is what the browser is to do in a canvas, in order: each has a name
// and what it takes, which who paints (package gl) and its script agree on.
type Painting struct {
	page *Page
	do   [][]any
}

// PaintingOf is that of a canvas, which Real gave.
func PaintingOf(canvas Value) *Painting {
	p, ok := canvas.v.(*Painting)
	if !ok {
		needsBrowser()
	}
	return p
}

func (p *Painting) Do(what ...any) { p.do = append(p.do, what) }

// Once is the number of something that is sent to the browser one time, with
// what makes it there.
func (p *Painting) Once(what any, make func(id int) []any) int {
	id, ok := p.page.given[what]
	if !ok {
		id = len(p.page.given)
		p.page.given[what] = id
		p.Do(make(id)...)
	}
	return id
}

// Load asks the browser of a command's page for an image to paint with, and is
// its number there.
func Load(ctx context.Context, url string, pixels bool) (int, error) {
	v, err := pageOf(ctx).ask(ctx, "image", url, pixels)
	n, _ := v.(float64)
	return int(n), err
}

// Working counts the commands that have not ended, and Quiet waits for there
// to be none, so many milliseconds at most. It says whether there is none.
func (p *Page) Working(more Int) {
	p.out.Lock()
	defer p.out.Unlock()
	was := p.working > p.waiting
	p.working += int(more)
	p.settled(was)
}

// settled is said that what is working, or waiting for the browser, changed:
// one that waits for it is as one that ended, for a page that has to go to the
// browser first.
func (p *Page) settled(was bool) {
	switch busy := p.working > p.waiting; {
	case busy && !was:
		p.quiet = make(chan struct{})
	case !busy && was:
		close(p.quiet)
	}
}

func (p *Page) waits(more int) {
	was := p.working > p.waiting
	p.waiting += more
	p.settled(was)
}

func (p *Page) Quiet(ms Int) bool {
	p.out.Lock()
	quiet := p.quiet
	p.out.Unlock()
	select {
	case <-quiet:
		return true
	case <-time.After(time.Duration(ms) * time.Millisecond):
		return false
	}
}

// --- what the program does to the page ---

func (p *Page) Server() bool { return true }
func (p *Page) Root() bool   { return true }

// Forget drops what is written down, since the browser is to be given the page
// whole; and with it the names, which it will not know.
func (p *Page) Forget() {
	p.ops, p.nodes = nil, 1
	p.text.Reset()
	clear(p.names)
	clear(p.given)
	p.paints = nil
	p.out.Lock()
	defer p.out.Unlock()
	p.message.Ops, p.message.Text, p.message.Paint = nil, "", nil
}

func (p *Page) Flush() {
	if len(p.ops) > 0 {
		p.say(func(m *message) {
			m.Ops = append(m.Ops, p.ops...)
			m.Text += p.text.String()
			for _, painting := range p.paints {
				m.Paint = append(m.Paint, painting.do)
			}
			m.Heard = p.heard
		})
		p.ops, p.paints = p.ops[:0], nil
		p.text.Reset()
	}
	p.nodes = 1
}

// Draws says whether what paints a canvas is to be called.
func (p *Page) Draws() bool { return p.place.live }

// Real is, of a canvas, where what is painted in it is written down.
func (p *Page) Real(n Node) Value {
	painting := &Painting{page: p}
	p.ops = append(p.ops, opPaint, int32(n))
	p.paints = append(p.paints, painting)
	return Value{v: painting, page: p}
}

func (p *Page) Listen(event string, f func(Value, []Int, bool)) {
	p.listeners[event] = f
	p.say(func(m *message) { m.Listen = append(m.Listen, event) })
}

// Again has f make the whole page, for a browser whose HTML was not the page.
func (p *Page) Again(f func()) { p.again = f }

func (p *Page) SetTitle(title string) {
	p.say(func(m *message) { m.Title, p.title = &title, title })
}
func (p *Page) Arrive() { p.say(func(m *message) { m.Arrive = true }) }

// Focus goes after what is being painted.
func (p *Page) Focus(id string) {
	p.out.Lock()
	p.focused = id
	p.out.Unlock()
	p.NextFrame(func() {
		p.say(func(m *message) { m.Focus = id })
	})
}

// Titled and Focused are what the page was last told, for Vef.Test.
func (p *Page) Titled() string {
	p.out.Lock()
	defer p.out.Unlock()
	return p.title
}

func (p *Page) Focused() string {
	p.out.Lock()
	defer p.out.Unlock()
	return p.focused
}

// Happens is one thing more that happens in the page, as JSON, for Vef.Test;
// and Key, a key that is pressed, wherever it is.
func (p *Page) Happens(text string) error {
	var e event
	if err := json.Unmarshal([]byte(text), &e); err != nil {
		return err
	}
	p.hear(p.heard+1, e)
	return nil
}

func (p *Page) Key(key string) {
	p.out.Lock()
	var ids []int
	for id, s := range p.on {
		if s.event == "keydown" {
			ids = append(ids, id)
		}
	}
	p.out.Unlock()
	for _, id := range ids {
		p.hear(p.heard+1, event{On: id, Event: map[string]any{"key": key}})
	}
}

// Failed has the reason said here, and not to who sees the page.
func (p *Page) Failed(why string) {
	fmt.Fprintln(os.Stderr, "the program of a page failed: "+why)
	p.say(func(m *message) { m.Failed = true })
}

// --- what the page tells the program ---

// event is something that happened in the browser: to an element, to the
// window or the document, or that the address is another.
type event struct {
	Name    string         `json:"l"`
	Path    []Int          `json:"p"`
	Bubbles bool           `json:"b"`
	On      int            `json:"on"`
	Move    string         `json:"m"`
	Again   bool           `json:"again"`
	Event   map[string]any `json:"e"`
	Answer  int            `json:"a"`   // what was asked with this number is this value,
	Value   any            `json:"v"`   // or could not be, and why; which with no number is
	Bad     string         `json:"bad"` // something else that failed there
}

// Hear is given what happened, as JSON, with the number of the first. What was
// heard of already, sent again by who did not know, is nothing.
func (p *Page) Hear(text string) error {
	var all struct {
		From   int     `json:"from"`
		Events []event `json:"events"`
	}
	if err := json.Unmarshal([]byte(text), &all); err != nil {
		return err
	}
	for i, e := range all.Events {
		p.hear(all.From+i, e)
	}
	return nil
}

func (p *Page) hear(number int, e event) {
	p.Lock()
	defer p.Unlock()
	if number <= p.heard {
		return
	}
	p.heard = number
	switch {
	case e.Again:
		if p.again != nil {
			p.again()
		}
	case e.Move != "":
		p.moved(e.Move)
	case e.Answer > 0:
		a := answer{v: e.Value}
		if e.Bad != "" {
			a.err = errors.New(e.Bad)
		}
		p.answered(e.Answer, a)
	case e.Bad != "":
		p.Failed(e.Bad)
	case e.On > 0:
		p.out.Lock()
		s := p.on[e.On]
		p.out.Unlock()
		if s.f != nil {
			s.f(Value{e.Event, p})
		}
	default:
		if f := p.listeners[e.Name]; f != nil {
			f(Value{e.Event, p}, e.Path, e.Bubbles)
		}
	}
}

// Off ends what On, Every and Frames began.
type Off struct{ stop func() }

// OffOf ends what is waited for (Vef's await).
func OffOf(stop func()) Off { return Off{stop} }

func (o Off) Stop() { o.stop() }

func (p *Page) On(of, event string, f func(Value)) Off {
	p.out.Lock()
	p.nextOn++
	id := p.nextOn
	p.on[id] = subscription{of, event, f}
	p.out.Unlock()
	on := []any{id, of, event}
	if marks := p.marks(event); marks != nil {
		on = append(on, marks)
	}
	p.say(func(m *message) { m.On = append(m.On, on) })
	return Off{func() {
		p.say(func(m *message) {
			delete(p.on, id)
			m.Off = append(m.Off, id)
		})
	}}
}

// Preventing says which of the events of what is heard next the browser is not
// to do what it does by itself with, until Prevented.
func (p *Page) Preventing(which func(Value) bool) { p.prevents = append(p.prevents, which) }
func (p *Page) Prevented()                        { p.prevents = p.prevents[:len(p.prevents)-1] }

// marks are the events that are prevented, as live.js names them: the browser
// has to know before one happens, so which is asked now, for each key and each
// button there is, with each of the keys that are held with another. A mark is
// those (1 for Ctrl, 2 for Shift, 4 for Alt, 8 for Meta), or * for any, and the
// key.
func (p *Page) marks(event string) []string {
	if len(p.prevents) == 0 {
		return nil
	}
	keyboard := strings.HasPrefix(event, "key")
	samples := []string{"", "0", "1", "2", "3", "4"}
	if keyboard {
		samples = keys()
	}
	marks, all := []string{}, true
	for _, k := range samples {
		var some []string
		for held := range 16 {
			e := map[string]any{"ctrlKey": held&1 != 0, "shiftKey": held&2 != 0, "altKey": held&4 != 0, "metaKey": held&8 != 0}
			if keyboard {
				e["key"], e["code"] = k, codeOf(k)
			} else if k != "" {
				e["button"] = float64(k[0] - '0')
			}
			for _, which := range p.prevents {
				if which(Value{e, p}) {
					some = append(some, fmt.Sprint(held, " ", k))
					break
				}
			}
		}
		if len(some) == 16 {
			some = []string{"* " + k}
		} else {
			all = false
		}
		marks = append(marks, some...)
	}
	if all {
		return []string{"*"}
	}
	return marks
}

func keys() []string {
	ks := strings.Fields("Enter Tab Backspace Delete Insert Escape ArrowUp ArrowDown ArrowLeft ArrowRight Home End PageUp PageDown " +
		"Shift Control Alt Meta CapsLock ContextMenu F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 F11 F12")
	for c := ' '; c <= '~'; c++ {
		ks = append(ks, string(c))
	}
	return ks
}

// codeOf is the key where it is, for those that are in one place.
func codeOf(key string) string {
	switch c := key[0]; {
	case len(key) > 1:
		return key
	case c == ' ':
		return "Space"
	case c >= '0' && c <= '9':
		return "Digit" + key
	case c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z':
		return "Key" + strings.ToUpper(key)
	}
	return ""
}

func (p *Page) NextFrame(f func()) {
	p.Working(1)
	p.out.Lock()
	defer p.out.Unlock()
	p.frames = append(p.frames, f)
	if len(p.frames) == 1 {
		go p.paint()
	}
}

// paint does what was asked for the next frame, in the order it was asked: the
// focus is given once the element is there.
func (p *Page) paint() {
	for more := true; more; {
		p.Lock()
		p.out.Lock()
		f := p.frames[0]
		p.out.Unlock()
		f()
		p.Unlock()
		p.out.Lock()
		p.frames = p.frames[1:]
		more = len(p.frames) > 0
		p.out.Unlock()
		p.Working(-1)
	}
}

func (p *Page) Every(ms float64, f func(Value)) Off {
	return p.ticking(time.Duration(ms*float64(time.Millisecond)), func(now time.Time, _ float64) {
		f(Value{v: float64(now.UnixMilli())})
	})
}

// Frames and Deltas are thirty a second here: each goes through the network.
func (p *Page) Frames(f func(Value)) Off { return p.Every(1000.0/30, f) }

func (p *Page) Deltas(f func(Value)) Off {
	return p.ticking(time.Second/30, func(_ time.Time, delta float64) { f(Value{v: delta}) })
}

func (p *Page) ticking(d time.Duration, f func(time.Time, float64)) Off {
	ended, once := make(chan struct{}), sync.Once{}
	t := time.NewTicker(max(d, time.Millisecond))
	go func() {
		defer t.Stop()
		last := time.Now()
		for {
			select {
			case <-ended:
				return
			case now := <-t.C:
				p.Lock()
				select {
				case <-ended: // while it waited
				default:
					f(now, float64(now.Sub(last).Microseconds())/1000)
				}
				p.Unlock()
				last = now
			}
		}
	}()
	return Off{func() { once.Do(func() { close(ended) }) }}
}

// --- its address ---

func (p *Page) Here() string { return p.address }

func (p *Page) Moves(f func(Value)) Off {
	p.told = f
	return Off{func() { p.told = nil }}
}

// Move is for who does not hold the page, a test; and MoveNow for who does, the
// program: so the message that the address is another comes before any other.
func (p *Page) Move(to string, instead bool) {
	p.Lock()
	defer p.Unlock()
	p.MoveNow(to, instead)
}

func (p *Page) MoveNow(to string, instead bool) {
	p.say(func(m *message) { m.Go = append(m.Go, []any{to, instead}) })
	p.moved(to)
}

func (p *Page) moved(to string) {
	p.address = to
	if p.told != nil {
		p.told(Value{v: to})
	}
}

func (p *Page) Back() { p.say(func(m *message) { m.Go = append(m.Go, []any{"", false}) }) }

// --- the browser's side ---

//go:embed editor.js
var editorSource string

//go:embed adopt.js
var adoptSource string

//go:embed live.js
var liveSource string

// Script is what a page whose program is in a server has.
var Script = small("(()=>{\nconst editorOf=function(){\n" + editorSource + "};\nconst adopt=function(){\n" + adoptSource + "};\n" + liveSource + "})();\n")

// Painter is what live.js brings when a page paints a canvas.
var Painter = small(paintSource)

//go:embed paint.js
var paintSource string

// small leaves out the comments that have a line of their own and the indents.
func small(js string) string {
	var out strings.Builder
	for line := range strings.Lines(js) {
		line = strings.TrimSpace(line)
		if line != "" && !strings.HasPrefix(line, "//") {
			out.WriteString(line + "\n")
		}
	}
	return out.String()
}
