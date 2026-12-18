// vef builds a page written in Hago with Vef.
//
//	vef web DIR [-o OUT]      build the program in DIR as a web page into OUT (DIR/web by default)
//	vef serve DIR [PORT]      build it and show it on localhost (8080 by default)
//
// With -base /PATH/, the page says that its first address is that one of the
// server, as a program of several pages has to (Vef's pages), for the browser
// to find it and what it asks for when it begins at another. serve says / by
// itself, and gives the page at each address that has no file.
//
// With -tinygo, either builds the page with TinyGo, which makes it a sixth of
// the size, and takes some seconds more: TINYGO is the command, tinygo on the
// PATH if it is not set. Its int has 32 bits there, so hago is asked for Go
// whose Int is int64 (HAGO_INT=64).
//
// DIR has the program, Main.hgo, with the modules it imports and the files the
// page asks for (images, data), which are copied next to it. If there is an
// index.html it is the page; if not, one that only starts the program, in the
// element whose id is vef. HAGO is the Hago compiler, hago on the PATH if it
// is not set.
package main

import (
	_ "embed"
	"errors"
	"fmt"
	"html"
	"io/fs"
	"net/http"
	"os"
	"os/exec"
	"path"
	"path/filepath"
	"strings"
)

//go:embed index.html
var index string

const usage = `usage: vef web DIR [-o OUT] [-base /PATH/] [-tinygo]    build the program in DIR as a web page
       vef serve DIR [PORT] [-tinygo]                  build it and show it on localhost (8080)
-base says where in the server its first address is, for a program of several pages
-tinygo builds it with TinyGo: a sixth of the size, and slower to build`

// whether the page is built with TinyGo, and where its first address is, if it
// says it
var (
	tiny bool
	base string
)

func main() {
	var args []string
	for given := os.Args[1:]; len(given) > 0; given = given[1:] {
		switch {
		case given[0] == "-tinygo":
			tiny = true
		case given[0] == "-base" && len(given) > 1:
			given = given[1:]
			base = "/" + strings.Trim(given[0], "/") + "/"
			if base == "//" {
				base = "/"
			}
		default:
			args = append(args, given[0])
		}
	}
	var err error
	switch {
	case len(args) == 2 && args[0] == "web":
		err = web(args[1], filepath.Join(args[1], "web"))
	case len(args) == 4 && args[0] == "web" && args[2] == "-o":
		err = web(args[1], args[3])
	case (len(args) == 2 || len(args) == 3) && args[0] == "serve":
		err = serve(args[1], append(args, "8080")[2])
	default:
		fmt.Fprintln(os.Stderr, usage)
		os.Exit(2)
	}
	if err != nil {
		// what hago and go say is already there
		if !errors.As(err, new(*exec.ExitError)) {
			fmt.Fprintln(os.Stderr, "vef:", err)
		}
		os.Exit(1)
	}
}

func web(dir, out string) error {
	program := filepath.Join(dir, "Main.hgo")
	if _, err := os.Stat(program); err != nil {
		return fmt.Errorf("%s has no Main.hgo", dir)
	}
	// the Go is built in the program's Go module, for the packages it uses
	root, err := output(dir, "go", "env", "GOMOD")
	if err != nil {
		return err
	}
	if root == "" || root == os.DevNull {
		return fmt.Errorf("%s is in no Go module: go mod init, and then go get github.com/Ragnagrok/vef", dir)
	}
	root = filepath.Dir(root)
	build := filepath.Join(dir, ".vef")
	if err := os.MkdirAll(build, 0o755); err != nil {
		return err
	}
	defer os.RemoveAll(build)
	hago := os.Getenv("HAGO")
	if hago == "" {
		hago = "hago"
	}
	compile := []string{"build"}
	if _, err := os.Stat(filepath.Join(root, "Vef.hgo")); err == nil {
		compile = append(compile, "-i", root) // one of Vef's own examples
	}
	main := filepath.Join(build, "main.go")
	// GOOS also for hago: the Go of a program with threads is another for a browser
	hagoEnv := []string{"GOOS=js"}
	if tiny {
		hagoEnv = append(hagoEnv, "HAGO_INT=64")
	}
	if err := run("", hagoEnv, hago, append(compile, program, "-o", main)...); err != nil {
		return err
	}
	if err := os.MkdirAll(out, 0o755); err != nil {
		return err
	}
	out, err = filepath.Abs(out)
	if err != nil {
		return err
	}
	var start []byte
	if tiny {
		tinygo := os.Getenv("TINYGO")
		if tinygo == "" {
			tinygo = "tinygo"
		}
		if _, err := exec.LookPath(tinygo); err != nil {
			return errors.New("-tinygo needs TinyGo (tinygo.org), which is not on the PATH; TINYGO says where it is")
		}
		// more stack than its 64 KB, as deep as a browser lets calls go
		c := exec.Command(tinygo, "build", "-target=wasm", "-no-debug", "-opt=2", "-stack-size=1MB", "-o", filepath.Join(out, "page.wasm"), "main.go")
		c.Dir = build
		if said, err := c.CombinedOutput(); err != nil {
			if strings.Contains(string(said), "ProfLabel") {
				return errors.New("this page stops threads (with timeout, race, withAsync or cancel), which needs something of Go that TinyGo does not have: build it without -tinygo")
			}
			os.Stderr.Write(said)
			return err
		}
		root, err := output(dir, tinygo, "env", "TINYGOROOT")
		if err != nil {
			return err
		}
		// TinyGo's own, which its programs need
		if start, err = os.ReadFile(filepath.Join(root, "targets", "wasm_exec.js")); err != nil {
			return err
		}
	} else {
		// without this machine's paths or a build ID, so that the same program is the same bytes
		if err := run(build, []string{"GOOS=js", "GOARCH=wasm"}, "go", "build", "-trimpath", "-ldflags=-s -w -buildid=", "-o", filepath.Join(out, "page.wasm"), "main.go"); err != nil {
			return err
		}
		goroot, err := output(dir, "go", "env", "GOROOT")
		if err != nil {
			return err
		}
		if start, err = os.ReadFile(filepath.Join(goroot, "lib", "wasm", "wasm_exec.js")); err != nil {
			return err
		}
	}
	if err := os.WriteFile(filepath.Join(out, "wasm_exec.js"), start, 0o644); err != nil {
		return err
	}
	full, err := filepath.Abs(dir)
	if err != nil {
		return err
	}
	page := strings.ReplaceAll(index, "VEF_TITLE", filepath.Base(full))
	if err := os.WriteFile(filepath.Join(out, "index.html"), []byte(page), 0o644); err != nil {
		return err
	}
	if err := files(full, out); err != nil {
		return err
	}
	if base == "" {
		return nil
	}
	// in the program's own index.html too, if it has one
	at := filepath.Join(out, "index.html")
	b, err := os.ReadFile(at)
	if err != nil {
		return err
	}
	page = string(b)
	if strings.Contains(page, "<base ") {
		return nil
	}
	before, after, ok := strings.Cut(page, "<head>")
	if !ok {
		return errors.New("index.html has no <head>, where -base says the first address")
	}
	return os.WriteFile(at, []byte(before+"<head>\n<base href=\""+html.EscapeString(base)+"\">"+after), 0o644)
}

// files copies those the page asks for: all but Hago's and Go's source, what
// is hidden, and the pages built.
func files(dir, out string) error {
	return filepath.WalkDir(dir, func(path string, d fs.DirEntry, err error) error {
		if err != nil || path == dir {
			return err
		}
		name := d.Name()
		if d.IsDir() {
			if name[0] == '.' || path == out || path == filepath.Join(dir, "web") {
				return fs.SkipDir
			}
			return nil
		}
		ext := filepath.Ext(name)
		if name[0] == '.' || ext == ".hgo" || ext == ".go" || name == "go.mod" || name == "go.sum" {
			return nil
		}
		rel, err := filepath.Rel(dir, path)
		if err != nil {
			return err
		}
		b, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		to := filepath.Join(out, rel)
		if err := os.MkdirAll(filepath.Dir(to), 0o755); err != nil {
			return err
		}
		return os.WriteFile(to, b, 0o644)
	})
}

func serve(dir, port string) error {
	out, err := os.MkdirTemp("", "vef-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(out)
	base = "/"
	if err := web(dir, out); err != nil {
		return err
	}
	at := "localhost:" + port
	fmt.Println("http://" + at)
	server := http.FileServer(http.Dir(out))
	return http.ListenAndServe(at, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// a page just built is not the one the browser has
		w.Header().Set("Cache-Control", "no-store")
		// an address of the program's own, and not a file
		if _, err := os.Stat(filepath.Join(out, filepath.FromSlash(path.Clean(r.URL.Path)))); err != nil && path.Ext(r.URL.Path) == "" {
			r.URL.Path = "/"
		}
		server.ServeHTTP(w, r)
	}))
}

func run(dir string, env []string, name string, args ...string) error {
	c := exec.Command(name, args...)
	c.Dir, c.Env, c.Stderr = dir, append(os.Environ(), env...), os.Stderr
	return c.Run()
}

func output(dir, name string, args ...string) (string, error) {
	c := exec.Command(name, args...)
	c.Dir, c.Stderr = dir, os.Stderr
	b, err := c.Output()
	return strings.TrimSpace(string(b)), err
}
