package webosdev

import (
	"crypto/ed25519"
	"crypto/rand"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"strings"
	"testing"

	"github.com/pkg/sftp"
	"golang.org/x/crypto/ssh"
)

const wt = "/tmp/quest/agent/wt"

func startServer(t *testing.T, clientPub ssh.PublicKey) string {
	_, hk, _ := ed25519.GenerateKey(rand.Reader)
	hs, _ := ssh.NewSignerFromKey(hk)
	cfg := &ssh.ServerConfig{PublicKeyCallback: func(c ssh.ConnMetadata, k ssh.PublicKey) (*ssh.Permissions, error) {
		if c.User() == "prisoner" && string(k.Marshal()) == string(clientPub.Marshal()) {
			return nil, nil
		}
		return nil, fmt.Errorf("no")
	}}
	cfg.AddHostKey(hs)
	ln, _ := net.Listen("tcp", "127.0.0.1:0")
	go func() {
		for {
			nc, err := ln.Accept()
			if err != nil {
				return
			}
			go func() {
				_, chans, reqs, err := ssh.NewServerConn(nc, cfg)
				if err != nil {
					return
				}
				go ssh.DiscardRequests(reqs)
				for nch := range chans {
					ch, rq, _ := nch.Accept()
					go func() {
						for r := range rq {
							switch r.Type {
							case "subsystem":
								r.Reply(true, nil)
								s, _ := sftp.NewServer(ch)
								s.Serve()
								ch.Close()
							case "exec":
								r.Reply(true, nil)
								cmd := string(r.Payload[4:])
								c := exec.Command("/bin/sh", "-c", cmd)
								c.Env = append(os.Environ(), "PATH="+wt+"/bin:/usr/bin:/bin")
								c.Stdin, c.Stdout, c.Stderr = ch, ch, ch.Stderr()
								err := c.Run()
								code := 0
								if ee, ok := err.(*exec.ExitError); ok {
									code = ee.ExitCode()
								}
								ch.SendRequest("exit-status", false, ssh.Marshal(struct{ C uint32 }{uint32(code)}))
								ch.Close()
							default:
								r.Reply(false, nil)
							}
						}
					}()
				}
			}()
		}
	}()
	return ln.Addr().String()
}

func TestAll(t *testing.T) {
	if _, err := os.Stat(wt + "/webos_rsa"); err != nil {
		t.Skip("local fixtures only")
	}
	keyB, _ := os.ReadFile(wt + "/webos_rsa")
	// key server
	ks, _ := net.Listen("tcp", "127.0.0.1:9991")
	go http.Serve(ks, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.Write(keyB) }))
	if _, err := FetchKey("127.0.0.1", "WRONG", 3); err == nil || err.Error() != "BAD_PASSPHRASE" {
		t.Fatal("want bad pass", err)
	}
	key, err := FetchKey("127.0.0.1", "A1B2C3", 3)
	if err != nil {
		t.Fatal(err)
	}
	signer, _ := parseKey(key, "A1B2C3")
	addr := startServer(t, signer.PublicKey())
	host, port, _ := net.SplitHostPort(addr)
	var p int
	fmt.Sscan(port, &p)
	fp, err := Connect("tv", host, p, "", key, "A1B2C3", "", 5)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := Connect("tv2", host, p, "", key, "A1B2C3", "SHA256:other", 5); err == nil || !strings.HasPrefix(err.Error(), "HOSTKEY_CHANGED") {
		t.Fatal("want hostkey changed", err)
	}
	out, err := Luna("tv", "luna://com.webos.applicationManager/dev/listApps", "{}", 10)
	t.Log(fp, out, err)
	if !strings.Contains(out, "com.x") {
		t.Fatal(out)
	}
	out, _ = Luna("tv", "luna://com.webos.applicationManager/launch", `{"id":"it's"}`, 10)
	t.Log(out)
	os.WriteFile("/tmp/quest/agent/wt/a.ipk", make([]byte, 3<<20), 0644)
	os.MkdirAll("/tmp/quest/agent/wt/remote", 0755)
	if err := Put("tv", "/tmp/quest/agent/wt/a.ipk", "/tmp/quest/agent/wt/remote/a.ipk"); err != nil {
		t.Fatal(err)
	}
	t.Log("progress", PutProgress("tv"))
	r, err := LunaWait("tv", "luna://com.webos.appInstallService/dev/install", `{"id":"com.ares.defaultName","ipkUrl":"/x","subscribe":true}`, "installed", 20)
	t.Log("wait", r, err)
	if err != nil {
		t.Fatal(err)
	}
	b, err := ReadFileBase64("tv", "/tmp/quest/agent/wt/remote/a.ipk", 10)
	t.Log("b64", b, err)
	// reconnect after drop
	c, _ := get("tv")
	c.client.Close()
	e, err := Exec("tv", "echo hi", 5)
	t.Log("after drop", e, err)
	if !strings.Contains(e, "hi") {
		t.Fatal(e, err)
	}
	_ = io.EOF
}

func TestWake(t *testing.T) {
	n, err := Wake("aa:bb:cc:dd:ee:ff", "127.0.0.1")
	t.Log(n, err)
	if _, err := Wake("zz", ""); err == nil {
		t.Fatal("want bad mac")
	}
}
