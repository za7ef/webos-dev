package webosdev

// LG "SSAP" remote control over the TV's WebSocket (port 3001 wss, or 3000 ws on older TVs).
// Works without Developer Mode. The first connection shows a pairing prompt on the TV; the
// returned client-key skips it next time.

import (
	"crypto/tls"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"strings"
	"sync"
	"time"

	"github.com/gorilla/websocket"
)

const registerJSON = `{"forcePairing": false, "manifest": {"appVersion": "1.1", "manifestVersion": 1, "permissions": ["LAUNCH", "LAUNCH_WEBAPP", "APP_TO_APP", "CLOSE", "TEST_OPEN", "TEST_PROTECTED", "CONTROL_AUDIO", "CONTROL_DISPLAY", "CONTROL_INPUT_JOYSTICK", "CONTROL_INPUT_MEDIA_RECORDING", "CONTROL_INPUT_MEDIA_PLAYBACK", "CONTROL_INPUT_TV", "CONTROL_POWER", "READ_APP_STATUS", "READ_CURRENT_CHANNEL", "READ_INPUT_DEVICE_LIST", "READ_NETWORK_STATE", "READ_RUNNING_APPS", "READ_TV_CHANNEL_LIST", "WRITE_NOTIFICATION_TOAST", "READ_POWER_STATE", "READ_COUNTRY_INFO", "READ_SETTINGS", "CONTROL_TV_SCREEN", "CONTROL_TV_STANBY", "CONTROL_FAVORITE_GROUP", "CONTROL_USER_INFO", "CHECK_BLUETOOTH_DEVICE", "CONTROL_BLUETOOTH", "CONTROL_TIMER_INFO", "STB_INTERNAL_CONNECTION", "CONTROL_RECORDING", "READ_RECORDING_STATE", "WRITE_RECORDING_LIST", "READ_RECORDING_LIST", "READ_RECORDING_SCHEDULE", "WRITE_RECORDING_SCHEDULE", "READ_STORAGE_DEVICE_LIST", "READ_TV_PROGRAM_INFO", "CONTROL_BOX_CHANNEL", "READ_TV_ACR_AUTH_TOKEN", "READ_TV_CONTENT_STATE", "READ_TV_CURRENT_TIME", "ADD_LAUNCHER_CHANNEL", "SET_CHANNEL_SKIP", "RELEASE_CHANNEL_SKIP", "CONTROL_CHANNEL_BLOCK", "DELETE_SELECT_CHANNEL", "CONTROL_CHANNEL_GROUP", "SCAN_TV_CHANNELS", "CONTROL_TV_POWER", "CONTROL_WOL"], "signatures": [{"signature": "eyJhbGdvcml0aG0iOiJSU0EtU0hBMjU2Iiwia2V5SWQiOiJ0ZXN0LXNpZ25pbmctY2VydCIsInNpZ25hdHVyZVZlcnNpb24iOjF9.hrVRgjCwXVvE2OOSpDZ58hR+59aFNwYDyjQgKk3auukd7pcegmE2CzPCa0bJ0ZsRAcKkCTJrWo5iDzNhMBWRyaMOv5zWSrthlf7G128qvIlpMT0YNY+n/FaOHE73uLrS/g7swl3/qH/BGFG2Hu4RlL48eb3lLKqTt2xKHdCs6Cd4RMfJPYnzgvI4BNrFUKsjkcu+WD4OO2A27Pq1n50cMchmcaXadJhGrOqH5YmHdOCj5NSHzJYrsW0HPlpuAx/ECMeIZYDh6RMqaFM2DXzdKX9NmmyqzJ3o/0lkk/N97gfVRLW5hA29yeAwaCViZNCP8iC9aO0q9fQojoa7NQnAtw==", "signatureVersion": 1}], "signed": {"appId": "com.lge.test", "created": "20140509", "localizedAppNames": {"": "LG Remote App", "ko-KR": "리모컨 앱", "zxx-XX": "ЛГ Rэмotэ AПП"}, "localizedVendorNames": {"": "LG Electronics"}, "permissions": ["TEST_SECURE", "CONTROL_INPUT_TEXT", "CONTROL_MOUSE_AND_KEYBOARD", "READ_INSTALLED_APPS", "READ_LGE_SDX", "READ_NOTIFICATIONS", "SEARCH", "WRITE_SETTINGS", "WRITE_NOTIFICATION_ALERT", "CONTROL_POWER", "READ_CURRENT_CHANNEL", "READ_RUNNING_APPS", "READ_UPDATE_INFO", "UPDATE_FROM_REMOTE_APP", "READ_LGE_TV_INPUT_EVENTS", "READ_TV_CURRENT_TIME"], "serial": "2f930e2d2cfe083771f68e4fe7bb07", "vendorId": "com.lge"}}, "pairingType": "PROMPT"}`

var wssPort, wsPort = "3001", "3000" // fixed by LG; variables only for tests

type ssapConn struct {
	mu      sync.Mutex // writes
	ws      *websocket.Conn
	secure  bool
	host    string
	nextID  int
	waiters map[string]chan map[string]any
	wmu     sync.Mutex
	ptrMu   sync.Mutex
	ptr     *websocket.Conn
	closed  bool
}

var (
	ssapMu    sync.Mutex
	ssapConns = map[string]*ssapConn{}
)

func dialer() *websocket.Dialer {
	return &websocket.Dialer{
		HandshakeTimeout: 6 * time.Second,
		// The TV uses a self-signed certificate; this only ever talks to the user's own TV on the LAN.
		TLSClientConfig: &tls.Config{InsecureSkipVerify: true},
	}
}

func (c *ssapConn) send(v any) error {
	c.mu.Lock()
	defer c.mu.Unlock()
	c.ws.SetWriteDeadline(time.Now().Add(8 * time.Second))
	return c.ws.WriteJSON(v)
}

func (c *ssapConn) waiter(id string) chan map[string]any {
	ch := make(chan map[string]any, 4)
	c.wmu.Lock()
	c.waiters[id] = ch
	c.wmu.Unlock()
	return ch
}

func (c *ssapConn) drop(id string) {
	c.wmu.Lock()
	delete(c.waiters, id)
	c.wmu.Unlock()
}

func (c *ssapConn) readLoop() {
	for {
		_, b, err := c.ws.ReadMessage()
		if err != nil {
			c.wmu.Lock()
			c.closed = true
			for _, ch := range c.waiters {
				close(ch)
			}
			c.waiters = map[string]chan map[string]any{}
			c.wmu.Unlock()
			return
		}
		var m map[string]any
		if json.Unmarshal(b, &m) != nil {
			continue
		}
		id, _ := m["id"].(string)
		c.wmu.Lock()
		ch := c.waiters[id]
		c.wmu.Unlock()
		if ch != nil {
			select {
			case ch <- m:
			default:
			}
		}
	}
}

var pendingPin = map[string]*ssapConn{} // id -> connection waiting for a PIN (guarded by ssapMu)

// SsapConnect connects and registers. clientKey "" asks the TV to pair: pairingType "PROMPT" shows an
// accept prompt, "PIN" shows a code on the TV that is sent with SsapSendPin while this call waits.
// Tries wss:3001 first, then ws:3000 (also when the TV refuses the pairing on one of them).
// Returns the client-key to store. Errors keep the TV's own text after the code.
func SsapConnect(id, host, clientKey, pairingType string, timeoutSec int) (string, error) {
	if timeoutSec <= 0 {
		timeoutSec = 90
	}
	if pairingType == "" {
		pairingType = "PROMPT"
	}
	var errs []string
	var lastErr error
	for _, u := range []string{"wss://" + net.JoinHostPort(host, wssPort), "ws://" + net.JoinHostPort(host, wsPort)} {
		unsigned := unsignedHosts[host]
		key, err := ssapTry(id, u, clientKey, pairingType, unsigned, timeoutSec)
		// Newer firmware blacklists the well-known signed manifest ("403 ... blacklisted certificate").
		// Same fix as lgtv2 2.0.1 / aiowebostv: register again without the signed block.
		if err != nil && !unsigned && strings.Contains(strings.ToLower(err.Error()), "blacklisted") {
			errs = append(errs, u+" (signed) → "+err.Error())
			key, err = ssapTry(id, u, clientKey, pairingType, true, timeoutSec)
			if err == nil {
				ssapMu.Lock()
				unsignedHosts[host] = true
				ssapMu.Unlock()
			}
		}
		if err == nil {
			return key, nil
		}
		lastErr = err
		errs = append(errs, u+" → "+err.Error())
		// The user saw the prompt and waited: don't make them wait twice.
		if strings.HasPrefix(err.Error(), "PAIRING_TIMEOUT") {
			break
		}
	}
	code := "REMOTE_ERROR"
	if m := strings.SplitN(lastErr.Error(), ":", 2); len(m) > 0 && strings.ToUpper(m[0]) == m[0] {
		code = m[0]
	}
	return "", fmt.Errorf("%s: %s", code, strings.Join(errs, " | "))
}

var unsignedHosts = map[string]bool{} // hosts that need the unsigned manifest (this app session)

// unsignedManifest drops "signed"/"signatures" and asks for the signed block's permissions directly,
// otherwise the pointer socket, text input and app list answer 401.
func unsignedManifest(m map[string]any) map[string]any {
	seen := map[string]bool{}
	var perms []any
	add := func(v any) {
		l, _ := v.([]any)
		for _, p := range l {
			if s, _ := p.(string); s != "" && !seen[s] {
				seen[s] = true
				perms = append(perms, s)
			}
		}
	}
	if sg, _ := m["signed"].(map[string]any); sg != nil {
		add(sg["permissions"])
	}
	add(m["permissions"])
	add([]any{"CONTROL_INPUT_TEXT", "CONTROL_MOUSE_AND_KEYBOARD", "READ_INSTALLED_APPS", "READ_LGE_SDX", "READ_NOTIFICATIONS", "SEARCH", "WRITE_SETTINGS", "WRITE_NOTIFICATION_ALERT", "CONTROL_POWER", "READ_CURRENT_CHANNEL", "READ_RUNNING_APPS", "READ_UPDATE_INFO", "UPDATE_FROM_REMOTE_APP", "READ_LGE_TV_INPUT_EVENTS", "READ_TV_CURRENT_TIME", "READ_NETWORK_STATE", "READ_INPUT_DEVICE_LIST", "READ_APP_STATUS", "READ_POWER_STATE", "READ_COUNTRY_INFO", "READ_SETTINGS"})
	return map[string]any{"manifestVersion": m["manifestVersion"], "appVersion": "1.0", "permissions": perms}
}

func ssapTry(id, u, clientKey, pairingType string, unsigned bool, timeoutSec int) (string, error) {
	ws, _, err := dialer().Dial(u, nil)
	if err != nil {
		return "", fmt.Errorf("REMOTE_UNREACHABLE: %v", err)
	}
	c := &ssapConn{ws: ws, secure: strings.HasPrefix(u, "wss"), waiters: map[string]chan map[string]any{}}
	go c.readLoop()

	var payload map[string]any
	json.Unmarshal([]byte(registerJSON), &payload)
	payload["pairingType"] = pairingType
	if unsigned {
		if m, _ := payload["manifest"].(map[string]any); m != nil {
			payload["manifest"] = unsignedManifest(m)
		}
	}
	if clientKey != "" {
		payload["client-key"] = clientKey
	}
	ch := c.waiter("reg0")
	if err := c.send(map[string]any{"type": "register", "id": "reg0", "payload": payload}); err != nil {
		ws.Close()
		return "", fmt.Errorf("REMOTE_UNREACHABLE: %v", err)
	}
	defer func() {
		ssapMu.Lock()
		if pendingPin[id] == c {
			delete(pendingPin, id)
		}
		ssapMu.Unlock()
	}()
	deadline := time.After(time.Duration(timeoutSec) * time.Second)
	for {
		select {
		case m, ok := <-ch:
			if !ok {
				return "", errors.New("REMOTE_CLOSED: the TV closed the connection")
			}
			switch m["type"] {
			case "registered":
				p, _ := m["payload"].(map[string]any)
				key, _ := p["client-key"].(string)
				c.drop("reg0")
				ssapMu.Lock()
				if old := ssapConns[id]; old != nil {
					old.close()
				}
				ssapConns[id] = c
				ssapMu.Unlock()
				if key == "" {
					key = clientKey
				}
				return key, nil
			case "error":
				ws.Close()
				e, _ := m["error"].(string)
				raw, _ := json.Marshal(m)
				le := strings.ToLower(e)
				if strings.Contains(le, "cancel") || strings.Contains(le, "reject") || strings.Contains(le, "denied") {
					return "", fmt.Errorf("PAIRING_REJECTED: %s", raw)
				}
				return "", fmt.Errorf("REMOTE_ERROR: %s", raw)
			case "response":
				p, _ := m["payload"].(map[string]any)
				if pt, _ := p["pairingType"].(string); pt == "PIN" {
					ssapMu.Lock()
					pendingPin[id] = c
					ssapMu.Unlock()
				}
				// PROMPT / PIN shown on the TV: keep waiting
			}
		case <-deadline:
			ws.Close()
			return "", errors.New("PAIRING_TIMEOUT: no answer on the TV")
		}
	}
}

// SsapSendPin sends the code shown on the TV while SsapConnect waits in PIN mode.
func SsapSendPin(id, pin string) error {
	ssapMu.Lock()
	c := pendingPin[id]
	ssapMu.Unlock()
	if c == nil {
		return errors.New("PIN_NOT_EXPECTED")
	}
	return c.send(map[string]any{"type": "request", "id": "pin1", "uri": "ssap://pairing/setPin", "payload": map[string]any{"pin": pin}})
}

func (c *ssapConn) close() {
	c.ptrMu.Lock()
	if c.ptr != nil {
		c.ptr.Close()
		c.ptr = nil
	}
	c.ptrMu.Unlock()
	c.ws.Close()
}

func getSsap(id string) (*ssapConn, error) {
	ssapMu.Lock()
	c := ssapConns[id]
	ssapMu.Unlock()
	if c == nil {
		return nil, errors.New("REMOTE_NOT_CONNECTED")
	}
	c.wmu.Lock()
	closed := c.closed
	c.wmu.Unlock()
	if closed {
		return nil, errors.New("REMOTE_NOT_CONNECTED")
	}
	return c, nil
}

// SsapRequest sends one SSAP request (uri like "ssap://audio/volumeUp") and returns the reply JSON.
func SsapRequest(id, uri, payloadJSON string, timeoutSec int) (string, error) {
	c, err := getSsap(id)
	if err != nil {
		return "", err
	}
	if timeoutSec <= 0 {
		timeoutSec = 10
	}
	var payload any = map[string]any{}
	if payloadJSON != "" {
		if err := json.Unmarshal([]byte(payloadJSON), &payload); err != nil {
			return "", fmt.Errorf("BAD_PAYLOAD: %v", err)
		}
	}
	c.wmu.Lock()
	c.nextID++
	rid := fmt.Sprintf("r%d", c.nextID)
	c.wmu.Unlock()
	ch := c.waiter(rid)
	defer c.drop(rid)
	if err := c.send(map[string]any{"type": "request", "id": rid, "uri": uri, "payload": payload}); err != nil {
		return "", fmt.Errorf("REMOTE_CLOSED: %v", err)
	}
	select {
	case m, ok := <-ch:
		if !ok {
			return "", errors.New("REMOTE_CLOSED")
		}
		if m["type"] == "error" {
			e, _ := m["error"].(string)
			return "", errors.New("REMOTE_ERROR: " + e)
		}
		b, _ := json.Marshal(m["payload"])
		return string(b), nil
	case <-time.After(time.Duration(timeoutSec) * time.Second):
		return "", errors.New("TIMEOUT")
	}
}

// SsapPointer sends one message on the pointer input socket (buttons, move, click, scroll), e.g.
// "type:button\nname:UP\n\n" or "type:move\ndx:4\ndy:-2\ndown:0\n\n". The socket is opened on first use.
func SsapPointer(id, msg string) error {
	c, err := getSsap(id)
	if err != nil {
		return err
	}
	c.ptrMu.Lock()
	defer c.ptrMu.Unlock()
	for attempt := 0; attempt < 2; attempt++ {
		if c.ptr == nil {
			r, err := SsapRequest(id, "ssap://com.webos.service.networkinput/getPointerInputSocket", "{}", 8)
			if err != nil {
				return err
			}
			var p struct {
				SocketPath string `json:"socketPath"`
			}
			json.Unmarshal([]byte(r), &p)
			if p.SocketPath == "" {
				return errors.New("POINTER_UNAVAILABLE")
			}
			w, _, err := dialer().Dial(p.SocketPath, nil)
			if err != nil {
				return fmt.Errorf("POINTER_UNAVAILABLE: %v", err)
			}
			c.ptr = w
			go func(w *websocket.Conn) { // drain; the TV rarely sends anything here
				for {
					if _, _, err := w.ReadMessage(); err != nil {
						return
					}
				}
			}(w)
		}
		c.ptr.SetWriteDeadline(time.Now().Add(5 * time.Second))
		if err := c.ptr.WriteMessage(websocket.TextMessage, []byte(msg)); err == nil {
			return nil
		}
		c.ptr.Close()
		c.ptr = nil
	}
	return errors.New("POINTER_FAILED")
}

// SsapDisconnect closes the remote session for id.
func SsapDisconnect(id string) {
	ssapMu.Lock()
	c := ssapConns[id]
	delete(ssapConns, id)
	ssapMu.Unlock()
	if c != nil {
		c.close()
	}
}

// SsapConnected reports whether the remote session for id is open.
func SsapConnected(id string) bool {
	_, err := getSsap(id)
	return err == nil
}

// ---- Smooth pointer: moves are added to an accumulator and a native ticker sends them. ----
// JS used to await every send (bridge round trip + a "sending" gate), so moves queued up and went
// out in bursts whenever the JS thread or Wi-Fi stalled. Now JS only adds numbers (sync, no
// promise) and the ticker flushes at a steady rate off the JS thread.

type ptrAcc struct {
	mu             sync.Mutex
	dx, dy, sx, sy float64
	lastErr        string
	running        bool
}

var ptrAccs = map[string]*ptrAcc{}
var ptrAccMu sync.Mutex

func accFor(id string) *ptrAcc {
	ptrAccMu.Lock()
	defer ptrAccMu.Unlock()
	a := ptrAccs[id]
	if a == nil {
		a = &ptrAcc{}
		ptrAccs[id] = a
	}
	if !a.running {
		a.running = true
		go a.loop(id)
	}
	return a
}

func (a *ptrAcc) loop(id string) {
	t := time.NewTicker(8 * time.Millisecond)
	defer t.Stop()
	idle := 0
	for range t.C {
		a.mu.Lock()
		dx, dy, sx, sy := int(a.dx), int(a.dy), int(a.sx), int(a.sy)
		a.dx -= float64(dx)
		a.dy -= float64(dy)
		a.sx -= float64(sx)
		a.sy -= float64(sy)
		a.mu.Unlock()
		if dx == 0 && dy == 0 && sx == 0 && sy == 0 {
			// stop the ticker after ~3 s idle; the next move restarts it
			if idle++; idle > 375 {
				ptrAccMu.Lock()
				a.running = false
				ptrAccMu.Unlock()
				return
			}
			continue
		}
		idle = 0
		var err error
		if dx != 0 || dy != 0 {
			err = SsapPointer(id, fmt.Sprintf("type:move\ndx:%d\ndy:%d\ndown:0\n\n", dx, dy))
		}
		if err == nil && (sx != 0 || sy != 0) {
			err = SsapPointer(id, fmt.Sprintf("type:scroll\ndx:%d\ndy:%d\n\n", sx, sy))
		}
		a.mu.Lock()
		if err != nil {
			a.lastErr = err.Error()
		} else {
			a.lastErr = ""
		}
		a.mu.Unlock()
	}
}

// SsapPtrAdd queues a move (dx,dy) and scroll (sx,sy). Never blocks.
func SsapPtrAdd(id string, dx, dy, sx, sy float64) {
	a := accFor(id)
	a.mu.Lock()
	a.dx += dx
	a.dy += dy
	a.sx += sx
	a.sy += sy
	a.mu.Unlock()
}

// SsapPtrError returns the last send error ("" when fine).
func SsapPtrError(id string) string {
	ptrAccMu.Lock()
	a := ptrAccs[id]
	ptrAccMu.Unlock()
	if a == nil {
		return ""
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	return a.lastErr
}
