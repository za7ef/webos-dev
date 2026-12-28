package webosdev

import (
	"fmt"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

var reject, blacklist bool

func TestSsap(t *testing.T) {
	up := websocket.Upgrader{}
	got := make(chan string, 4)
	mux := http.NewServeMux()
	mux.HandleFunc("/ptr", func(w http.ResponseWriter, r *http.Request) {
		c, _ := up.Upgrade(w, r, nil)
		for {
			_, b, err := c.ReadMessage()
			if err != nil {
				return
			}
			got <- string(b)
		}
	})
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		c, _ := up.Upgrade(w, r, nil)
		for {
			var m map[string]any
			if c.ReadJSON(&m) != nil {
				return
			}
			switch m["type"] {
			case "register":
				if mf, _ := m["payload"].(map[string]any)["manifest"].(map[string]any); blacklist && mf["signed"] != nil {
					c.WriteJSON(map[string]any{"type": "error", "id": m["id"], "error": "403 Pairing rejected: blacklisted certificate detected", "payload": map[string]any{}})
					continue
				}
				if reject {
					c.WriteJSON(map[string]any{"type": "error", "id": m["id"], "error": "403 cancelled", "payload": map[string]any{}})
					continue
				}
				c.WriteJSON(map[string]any{"type": "response", "id": m["id"], "payload": map[string]any{"pairingType": "PROMPT"}})
				time.Sleep(200 * time.Millisecond)
				c.WriteJSON(map[string]any{"type": "registered", "id": m["id"], "payload": map[string]any{"client-key": "KEY1"}})
			case "request":
				if strings.Contains(m["uri"].(string), "getPointer") {
					c.WriteJSON(map[string]any{"type": "response", "id": m["id"], "payload": map[string]any{"socketPath": "ws://127.0.0.1:39300/ptr", "returnValue": true}})
				} else {
					c.WriteJSON(map[string]any{"type": "response", "id": m["id"], "payload": map[string]any{"returnValue": true, "echo": m["payload"]}})
				}
			}
		}
	})
	wssPort, wsPort = "39301", "39300"
	go http.ListenAndServe("127.0.0.1:39300", mux)
	time.Sleep(100 * time.Millisecond)
	k, err := SsapConnect("tv", "127.0.0.1", "", "PROMPT", 5)
	if err != nil || k != "KEY1" {
		t.Fatal(k, err)
	}
	r, err := SsapRequest("tv", "ssap://audio/volumeUp", `{"a":1}`, 5)
	t.Log(r, err)
	if err := SsapPointer("tv", "type:button\nname:UP\n\n"); err != nil {
		t.Fatal(err)
	}
	if s := <-got; !strings.Contains(s, "UP") {
		t.Fatal(s)
	}
	// many tiny moves coalesce into few messages carrying the full distance
	for i := 0; i < 100; i++ {
		SsapPtrAdd("tv", 0.5, -0.25, 0, 0)
	}
	sx, sy, n := 0, 0, 0
	deadline := time.After(2 * time.Second)
	for sx < 50 {
		select {
		case s := <-got:
			var a, b int
			fmt.Sscanf(strings.ReplaceAll(s, "\n", " "), "type:move dx:%d dy:%d", &a, &b)
			sx += a
			sy += b
			n++
		case <-deadline:
			t.Fatal("moves lost", sx, sy, n)
		}
	}
	t.Log("moves sent:", n, "total", sx, sy, "err", SsapPtrError("tv"))
	if sx != 50 || sy != -25 || n > 20 {
		t.Fatal(sx, sy, n)
	}
	SsapDisconnect("tv")
	// blacklisted signature -> unsigned retry succeeds
	blacklist = true
	if _, err := SsapConnect("tv", "127.0.0.1", "", "PROMPT", 5); err != nil {
		t.Fatal("unsigned fallback:", err)
	}
	SsapDisconnect("tv")
	blacklist = false
	// rejected on both endpoints -> raw text kept
	reject = true
	_, err = SsapConnect("tv", "127.0.0.1", "", "PROMPT", 5)
	t.Log(err)
	if err == nil || !strings.HasPrefix(err.Error(), "PAIRING_REJECTED") || !strings.Contains(err.Error(), "403") {
		t.Fatal(err)
	}
	if SsapConnected("tv") {
		t.Fatal("still")
	}
}
