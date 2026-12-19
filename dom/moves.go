//go:build js

package dom

import (
	"strings"
	"syscall/js"
)

// --- the address of a program of several pages ---

// base is where the program's first address is, as the server has it: what the
// page's <base> says, or the directory it was loaded from, which is then said
// by a <base>, since the others are not in it.
var base string

// arriving is whether the program has been told of another address and has not
// shown its page yet, and where in it: at an element, or at the top. Where the
// browser goes back to it knows by itself.
var arriving bool

// Here is the address, from the program's first, which is "/".
func (p *Page) Here() string {
	if base == "" {
		if document.Call("querySelector", "base[href]").IsNull() {
			tag := document.Call("createElement", "base")
			tag.Set("href", window.Get("URL").New(".", document.Get("baseURI")).Get("pathname"))
			document.Get("head").Call("prepend", tag)
		}
		base = window.Get("URL").New(".", document.Get("baseURI")).Get("pathname").String()
		arriving = window.Get("location").Get("hash").String() != ""
		follow()
	}
	location := window.Get("location")
	path := location.Get("pathname").String()
	if len(path) >= len(base) && path[:len(base)] == base {
		path = path[len(base):]
	}
	return "/" + path + location.Get("search").String() + location.Get("hash").String()
}

// follow has the links of the program change the address, and not load a page,
// when they are pressed as a link is to go there: not to open it in another
// window, nor to keep it.
func follow() {
	document.Call("addEventListener", "click", js.FuncOf(func(_ Value, args []Value) any {
		e := args[0]
		for _, k := range []string{"defaultPrevented", "metaKey", "ctrlKey", "shiftKey", "altKey"} {
			if e.Get(k).Bool() {
				return nil
			}
		}
		if e.Get("button").Int() != 0 || e.Get("target").Get("closest").IsUndefined() {
			return nil
		}
		link := e.Get("target").Call("closest", "a[data-vef]")
		if link.IsNull() || link.Get("target").String() != "" || link.Call("hasAttribute", "download").Bool() {
			return nil
		}
		e.Call("preventDefault")
		move(link.Get("href").String(), false)
		return nil
	}))
}

// Move goes to an address, from the program's first: instead of the one there
// is, or after it.
func (p *Page) Move(to string, instead bool) { p.MoveNow(to, instead) }

func (p *Page) MoveNow(to string, instead bool) {
	here.Here()
	move(base+to[1:], instead)
}

func move(to string, instead bool) {
	history := window.Get("history")
	if instead || window.Get("URL").New(to, document.Get("baseURI")).Get("href").Equal(window.Get("location").Get("href")) {
		history.Call("replaceState", nil, "", to)
	} else {
		history.Call("pushState", nil, "", to)
	}
	arriving = !instead
	if told != nil {
		told(js.ValueOf(here.Here()))
	}
}

func (p *Page) Back() { window.Get("history").Call("back") }

// told is who hears of another address, by a link or by Move; of one the
// browser goes to by itself, it hears popstate.
var told func(Value)

// Moves gives f each address after the first.
func (p *Page) Moves(f func(Value)) Off {
	told = f
	back := p.On("window", "popstate", func(Value) { f(js.ValueOf(here.Here())) })
	return Off{func() {
		told = nil
		back.Stop()
	}}
}

// Arrive goes to where in the page the address says, once it is shown.
func (p *Page) Arrive() {
	if !arriving {
		return
	}
	arriving = false
	if hash := window.Get("location").Get("hash").String(); hash != "" {
		// which decodes it, and does not fail for what is not well written
		asked := window.Get("URLSearchParams").New("id=" + strings.ReplaceAll(strings.ReplaceAll(hash[1:], "+", "%2B"), "&", "%26"))
		if e := document.Call("getElementById", asked.Call("get", "id")); !e.IsNull() {
			e.Call("scrollIntoView")
			return
		}
	}
	window.Call("scrollTo", 0, 0)
}

func (p *Page) SetTitle(title string) {
	if document.Get("title").String() != title {
		document.Set("title", title)
	}
}
