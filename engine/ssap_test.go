package webosdev

import (
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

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
	k, err := SsapConnect("tv", "127.0.0.1", "", 5)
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
	SsapDisconnect("tv")
	if SsapConnected("tv") {
		t.Fatal("still")
	}
}
