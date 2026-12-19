//go:build !js

package dom

import (
	"context"
	"crypto/rand"
	_ "embed"
	"encoding/json"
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

	// what follows is under out, which is never held for long
	out     sync.Mutex
	on      map[int]subscription
	nextOn  int
	message message
	ready   chan struct{} // has something when message does, or the page is closed
	sent    []string      // the last messages, for a browser that comes back
	count   int           // how many there have been
	closed  bool
	working int
	frames  []func()      // what is to be done in the next frame, the one that is being done first
	quiet   chan struct{} // closed when no command is working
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
	Number int      `json:"n"`
	Ops    []int32  `json:"ops,omitempty"`
	Text   string   `json:"text,omitempty"`
	Heard  int      `json:"heard,omitempty"`
	Title  *string  `json:"title,omitempty"`
	Listen []string `json:"listen,omitempty"`
	On     [][]any  `json:"on,omitempty"`
	Off    []int    `json:"off,omitempty"`
	Go     [][]any  `json:"go,omitempty"`
	Arrive bool     `json:"arrive,omitempty"`
	Focus  string   `json:"focus,omitempty"`
	Failed bool     `json:"failed,omitempty"`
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
	p.closed = true
	p.wake()
}

// Working counts the commands that have not ended, and Quiet waits for there
// to be none, so many milliseconds at most. It says whether there is none.
func (p *Page) Working(more Int) {
	p.out.Lock()
	defer p.out.Unlock()
	was := p.working
	p.working += int(more)
	if was == 0 && p.working > 0 {
		p.quiet = make(chan struct{})
	} else if was > 0 && p.working == 0 {
		close(p.quiet)
	}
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
	p.out.Lock()
	defer p.out.Unlock()
	p.message.Ops, p.message.Text = nil, ""
}

func (p *Page) Flush() {
	if len(p.ops) > 0 {
		p.say(func(m *message) {
			m.Ops = append(m.Ops, p.ops...)
			m.Text += p.text.String()
			m.Heard = p.heard
		})
		p.ops = p.ops[:0]
		p.text.Reset()
	}
	p.nodes = 1
}

// Draws says whether what paints a canvas is to be called.
func (p *Page) Draws() bool { return p.place.live }

func (p *Page) Real(Node) Value {
	panic("a canvas is painted in the browser, and this page's program is in the server: it has to run in the browser (Vef's pages)")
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
	case e.On > 0:
		p.out.Lock()
		s := p.on[e.On]
		p.out.Unlock()
		if s.f != nil {
			s.f(Value{e.Event})
		}
	default:
		if f := p.listeners[e.Name]; f != nil {
			f(Value{e.Event}, e.Path, e.Bubbles)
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
	p.say(func(m *message) { m.On = append(m.On, []any{id, of, event}) })
	return Off{func() {
		p.say(func(m *message) {
			delete(p.on, id)
			m.Off = append(m.Off, id)
		})
	}}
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
		f(Value{float64(now.UnixMilli())})
	})
}

// Frames and Deltas are thirty a second here: each goes through the network.
func (p *Page) Frames(f func(Value)) Off { return p.Every(1000.0/30, f) }

func (p *Page) Deltas(f func(Value)) Off {
	return p.ticking(time.Second/30, func(_ time.Time, delta float64) { f(Value{delta}) })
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
		p.told(Value{to})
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
