// Package webosdev: SSH/SFTP client for LG webOS TVs in Developer Mode (built with gomobile).
//
// The TV runs an SSH server on port 9922 (user "prisoner"). Its private key is served,
// encrypted with the passphrase shown in the Developer Mode app, at http://<tv>:9991/webos_rsa.
// Apps are installed by uploading the .ipk to /media/developer/temp and calling
// luna://com.webos.appInstallService/dev/install, the same way the official ares tools do.
package webosdev

import (
	"bufio"
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"regexp"
	"strings"
	"sync"
	"time"

	"github.com/pkg/sftp"
	"golang.org/x/crypto/ssh"
)

type conn struct {
	mu     sync.Mutex
	client *ssh.Client
	cfg    *ssh.ClientConfig
	addr   string
}

var (
	mu       sync.Mutex
	conns    = map[string]*conn{}
	progress = map[string]string{} // id -> "copied/total"
	lunaLast = map[string]string{} // id -> last luna message
)

// Old webOS builds ship an old dropbear, so the legacy algorithms are allowed too
// (only for this LAN connection to the user's own TV).
var kex = []string{
	"curve25519-sha256", "curve25519-sha256@libssh.org",
	"ecdh-sha2-nistp256", "ecdh-sha2-nistp384", "ecdh-sha2-nistp521",
	"diffie-hellman-group14-sha256", "diffie-hellman-group16-sha512",
	"diffie-hellman-group14-sha1", "diffie-hellman-group1-sha1",
}
var ciphers = []string{
	"aes128-gcm@openssh.com", "aes256-gcm@openssh.com", "chacha20-poly1305@openssh.com",
	"aes128-ctr", "aes192-ctr", "aes256-ctr", "aes128-cbc", "3des-cbc",
}
var macs = []string{
	"hmac-sha2-256-etm@openssh.com", "hmac-sha2-512-etm@openssh.com",
	"hmac-sha2-256", "hmac-sha2-512", "hmac-sha1", "hmac-sha1-96",
}
var hostKeyAlgos = []string{
	ssh.KeyAlgoED25519, ssh.KeyAlgoECDSA256, ssh.KeyAlgoECDSA384, ssh.KeyAlgoECDSA521,
	ssh.KeyAlgoRSASHA512, ssh.KeyAlgoRSASHA256, ssh.KeyAlgoRSA,
}

func parseKey(keyPem, passphrase string) (ssh.Signer, error) {
	s, err := ssh.ParsePrivateKey([]byte(keyPem))
	if err == nil {
		return s, nil
	}
	var pm *ssh.PassphraseMissingError
	if !errors.As(err, &pm) {
		return nil, fmt.Errorf("BAD_KEY: %v", err)
	}
	if passphrase == "" {
		return nil, errors.New("PASSPHRASE_REQUIRED")
	}
	s, err = ssh.ParsePrivateKeyWithPassphrase([]byte(keyPem), []byte(passphrase))
	if err != nil {
		return nil, errors.New("BAD_PASSPHRASE")
	}
	return s, nil
}

// FetchKey downloads the TV's key from its Key Server (port 9991) and checks it opens with the passphrase.
func FetchKey(host string, passphrase string, timeoutSec int) (string, error) {
	if timeoutSec <= 0 {
		timeoutSec = 8
	}
	c := &http.Client{Timeout: time.Duration(timeoutSec) * time.Second}
	r, err := c.Get("http://" + net.JoinHostPort(host, "9991") + "/webos_rsa")
	if err != nil {
		return "", fmt.Errorf("KEY_SERVER_UNREACHABLE: %v", err)
	}
	defer r.Body.Close()
	if r.StatusCode != 200 {
		return "", fmt.Errorf("KEY_NOT_FOUND: HTTP %d", r.StatusCode)
	}
	b, err := io.ReadAll(io.LimitReader(r.Body, 64*1024))
	if err != nil {
		return "", err
	}
	key := string(b)
	if !strings.Contains(key, "PRIVATE KEY") {
		return "", errors.New("KEY_NOT_FOUND: not a key")
	}
	if _, err := parseKey(key, passphrase); err != nil {
		return "", err
	}
	return key, nil
}

// KeyFingerprint validates a key (with its passphrase) and returns the SHA256 fingerprint of its public key.
func KeyFingerprint(keyPem, passphrase string) (string, error) {
	s, err := parseKey(keyPem, passphrase)
	if err != nil {
		return "", err
	}
	return ssh.FingerprintSHA256(s.PublicKey()), nil
}

// Connect opens (or replaces) the session for id. expectedHostFP: the host key fingerprint saved on the
// first connection ("" accepts and returns it). A different key fails with HOSTKEY_CHANGED.
func Connect(id, host string, port int, user, keyPem, passphrase, expectedHostFP string, timeoutSec int) (string, error) {
	signer, err := parseKey(keyPem, passphrase)
	if err != nil {
		return "", err
	}
	if timeoutSec <= 0 {
		timeoutSec = 8
	}
	if port <= 0 {
		port = 9922
	}
	if user == "" {
		user = "prisoner"
	}
	var seen string
	var seenKey ssh.PublicKey
	cfg := &ssh.ClientConfig{
		User:              user,
		Auth:              []ssh.AuthMethod{ssh.PublicKeys(signer)},
		Timeout:           time.Duration(timeoutSec) * time.Second,
		HostKeyAlgorithms: hostKeyAlgos,
		HostKeyCallback: func(_ string, _ net.Addr, k ssh.PublicKey) error {
			seen = ssh.FingerprintSHA256(k)
			seenKey = k
			if expectedHostFP != "" && expectedHostFP != seen {
				return errors.New("HOSTKEY_CHANGED:" + seen)
			}
			return nil
		},
		Config: ssh.Config{KeyExchanges: kex, Ciphers: ciphers, MACs: macs},
	}
	addr := net.JoinHostPort(host, fmt.Sprint(port))
	cl, err := ssh.Dial("tcp", addr, cfg)
	if err != nil {
		if strings.Contains(err.Error(), "HOSTKEY_CHANGED:") {
			return "", errors.New("HOSTKEY_CHANGED:" + seen)
		}
		if strings.Contains(err.Error(), "unable to authenticate") {
			return "", fmt.Errorf("AUTH_FAILED: %v", err)
		}
		return "", fmt.Errorf("CONNECT_FAILED: %v", err)
	}
	cfg.HostKeyCallback = ssh.FixedHostKey(seenKey) // reconnects must see the same TV key
	mu.Lock()
	if old := conns[id]; old != nil && old.client != nil {
		old.client.Close()
	}
	conns[id] = &conn{client: cl, cfg: cfg, addr: addr}
	mu.Unlock()
	return seen, nil
}

func get(id string) (*conn, error) {
	mu.Lock()
	c := conns[id]
	mu.Unlock()
	if c == nil {
		return nil, errors.New("NOT_CONNECTED")
	}
	return c, nil
}

// session opens an SSH session, reconnecting once if the link dropped (TV slept, Wi-Fi changed).
func (c *conn) session() (*ssh.Session, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.client != nil {
		if s, err := c.client.NewSession(); err == nil {
			return s, nil
		}
		c.client.Close()
	}
	cl, err := ssh.Dial("tcp", c.addr, c.cfg)
	if err != nil {
		c.client = nil
		return nil, fmt.Errorf("CONNECT_FAILED: %v", err)
	}
	c.client = cl
	return cl.NewSession()
}

func (c *conn) sftp() (*sftp.Client, error) {
	s, err := c.session()
	if err != nil {
		return nil, err
	}
	s.Close()
	c.mu.Lock()
	cl := c.client
	c.mu.Unlock()
	if cl == nil {
		return nil, errors.New("NOT_CONNECTED")
	}
	return sftp.NewClient(cl)
}

type execResult struct {
	Out  string `json:"out"`
	Err  string `json:"err"`
	Code int    `json:"code"`
}

func run(c *conn, cmd string, stdin io.Reader, timeoutSec int) (execResult, error) {
	s, err := c.session()
	if err != nil {
		return execResult{}, err
	}
	defer s.Close()
	var o, e bytes.Buffer
	s.Stdout, s.Stderr = &o, &e
	if stdin != nil {
		s.Stdin = stdin
	}
	done := make(chan error, 1)
	go func() { done <- s.Run(cmd) }()
	if timeoutSec <= 0 {
		timeoutSec = 30
	}
	select {
	case err = <-done:
	case <-time.After(time.Duration(timeoutSec) * time.Second):
		s.Signal(ssh.SIGKILL)
		s.Close()
		return execResult{Out: o.String(), Err: e.String(), Code: -1}, errors.New("TIMEOUT")
	}
	res := execResult{Out: o.String(), Err: e.String()}
	if err != nil {
		var ee *ssh.ExitError
		if errors.As(err, &ee) {
			res.Code = ee.ExitStatus()
			return res, nil
		}
		var em *ssh.ExitMissingError
		if errors.As(err, &em) {
			res.Code = -1
			return res, nil
		}
		return res, err
	}
	return res, nil
}

// Exec runs a shell command on the TV. Returns JSON {"out","err","code"}.
func Exec(id, cmd string, timeoutSec int) (string, error) {
	c, err := get(id)
	if err != nil {
		return "", err
	}
	res, err := run(c, cmd, nil, timeoutSec)
	if err != nil {
		return "", err
	}
	b, _ := json.Marshal(res)
	return string(b), nil
}

func shq(s string) string { return "'" + strings.ReplaceAll(s, "'", `'\''`) + "'" }

var uriRe = regexp.MustCompile(`^luna://[A-Za-z0-9._\-/]+$`)

func lunaCmd(bin string, flags, uri, payload string) string {
	return bin + " " + flags + " " + uri + " " + shq(payload)
}

// Luna calls a luna service once (luna-send-pub, falling back to luna-send) and returns the raw JSON reply.
func Luna(id, uri, payload string, timeoutSec int) (string, error) {
	if !uriRe.MatchString(uri) {
		return "", errors.New("BAD_URI")
	}
	if payload == "" {
		payload = "{}"
	}
	c, err := get(id)
	if err != nil {
		return "", err
	}
	res, err := run(c, lunaCmd("luna-send-pub", "-n 1", uri, payload), nil, timeoutSec)
	if err == nil && res.Code == 127 {
		res, err = run(c, lunaCmd("luna-send", "-n 1", uri, payload), nil, timeoutSec)
	}
	if err != nil {
		return "", err
	}
	out := strings.TrimSpace(res.Out)
	if out == "" {
		return "", fmt.Errorf("LUNA_NO_REPLY: %s", strings.TrimSpace(res.Err))
	}
	return out, nil
}

// LunaWait subscribes to a luna call and waits until a reply's details.state matches okRegex or "SUCCESS"
// (returns that reply), or a failure (FAILED state / returnValue false -> error with the reply).
// LunaStatus(id) shows the latest reply while it waits.
func LunaWait(id, uri, payload, okRegex string, timeoutSec int) (string, error) {
	if !uriRe.MatchString(uri) {
		return "", errors.New("BAD_URI")
	}
	ok, err := regexp.Compile("(?i)" + okRegex)
	if err != nil {
		return "", err
	}
	c, err := get(id)
	if err != nil {
		return "", err
	}
	for _, bin := range []string{"luna-send-pub", "luna-send"} {
		r, missing, err := lunaWaitWith(c, id, bin, uri, payload, ok, timeoutSec)
		if missing {
			continue
		}
		return r, err
	}
	return "", errors.New("LUNA_MISSING")
}

func lunaWaitWith(c *conn, id, bin, uri, payload string, ok *regexp.Regexp, timeoutSec int) (string, bool, error) {
	s, err := c.session()
	if err != nil {
		return "", false, err
	}
	defer s.Close()
	pr, err := s.StdoutPipe()
	if err != nil {
		return "", false, err
	}
	var errBuf bytes.Buffer
	s.Stderr = &errBuf
	// "luna-send -i" stops as soon as its stdin hits EOF (ares-cli and dev-manager both keep stdin
	// open and send EOF only to end the call). A nil Stdin would close it at once and the TV would
	// exit before replying, so hold a pipe open until we are done.
	stdin, err := s.StdinPipe()
	if err != nil {
		return "", false, err
	}
	defer stdin.Close()
	if err := s.Start(lunaCmd(bin, "-i", uri, payload)); err != nil {
		return "", false, err
	}
	type res struct {
		msg string
		err error
	}
	out := make(chan res, 1)
	go func() {
		sc := bufio.NewScanner(pr)
		sc.Buffer(make([]byte, 64*1024), 1024*1024)
		for sc.Scan() {
			line := strings.TrimSpace(sc.Text())
			if line == "" {
				continue
			}
			mu.Lock()
			lunaLast[id] = line
			mu.Unlock()
			var v map[string]any
			if json.Unmarshal([]byte(line), &v) != nil {
				continue
			}
			state := ""
			if d, _ := v["details"].(map[string]any); d != nil {
				state, _ = d["state"].(string)
			}
			if strings.Contains(strings.ToUpper(state), "FAILED") {
				out <- res{line, errors.New("LUNA_FAILED: " + line)}
				return
			}
			if rv, has := v["returnValue"].(bool); has && !rv {
				out <- res{line, errors.New("LUNA_FAILED: " + line)}
				return
			}
			if state != "" && (strings.HasPrefix(strings.ToUpper(state), "SUCCESS") || ok.MatchString(state)) {
				out <- res{line, nil}
				return
			}
		}
		out <- res{"", io.EOF}
	}()
	if timeoutSec <= 0 {
		timeoutSec = 600
	}
	select {
	case r := <-out:
		s.Signal(ssh.SIGKILL)
		if r.err == io.EOF {
			werr := s.Wait()
			var ee *ssh.ExitError
			if errors.As(werr, &ee) && ee.ExitStatus() == 127 {
				return "", true, nil
			}
			mu.Lock()
			last := lunaLast[id]
			mu.Unlock()
			return "", false, fmt.Errorf("LUNA_CLOSED: exit=%v stderr=%q last=%s", werr, strings.TrimSpace(errBuf.String()), last)
		}
		return r.msg, false, r.err
	case <-time.After(time.Duration(timeoutSec) * time.Second):
		s.Signal(ssh.SIGKILL)
		return "", false, errors.New("TIMEOUT")
	}
}

// LunaStatus returns the latest message received by LunaWait for id.
func LunaStatus(id string) string {
	mu.Lock()
	defer mu.Unlock()
	return lunaLast[id]
}

type countingReader struct {
	r     io.Reader
	n     int64
	total int64
	id    string
}

func (cr *countingReader) Read(p []byte) (int, error) {
	n, err := cr.r.Read(p)
	cr.n += int64(n)
	mu.Lock()
	progress[cr.id] = fmt.Sprintf("%d/%d", cr.n, cr.total)
	mu.Unlock()
	return n, err
}

// Put uploads a local file to the TV (SFTP; streams through "cat" when the TV has no SFTP).
// PutProgress(id) returns "copied/total" while it runs.
func Put(id, localPath, remotePath string) error {
	c, err := get(id)
	if err != nil {
		return err
	}
	f, err := os.Open(localPath)
	if err != nil {
		return fmt.Errorf("LOCAL_FILE: %v", err)
	}
	defer f.Close()
	st, _ := f.Stat()
	cr := &countingReader{r: f, total: st.Size(), id: id}
	mu.Lock()
	progress[id] = fmt.Sprintf("0/%d", st.Size())
	mu.Unlock()

	if sc, err := c.sftp(); err == nil {
		defer sc.Close()
		dst, err := sc.Create(remotePath)
		if err == nil {
			_, err = io.Copy(dst, cr)
			cerr := dst.Close()
			if err == nil {
				err = cerr
			}
			if err != nil {
				sc.Remove(remotePath)
				return fmt.Errorf("UPLOAD_FAILED: %v", err)
			}
			return nil
		}
		// fall through to cat
	}
	res, err := run(c, "cat > "+shq(remotePath), cr, 1800)
	if err != nil || res.Code != 0 {
		run(c, "rm -f "+shq(remotePath), nil, 10)
		if err == nil {
			err = errors.New(strings.TrimSpace(res.Err))
		}
		return fmt.Errorf("UPLOAD_FAILED: %v", err)
	}
	return nil
}

// PutProgress returns "copied/total" for the running upload of id.
func PutProgress(id string) string {
	mu.Lock()
	defer mu.Unlock()
	return progress[id]
}

// ReadFileBase64 reads a small file from the TV (app icons), base64-encoded.
func ReadFileBase64(id, path string, maxBytes int) (string, error) {
	c, err := get(id)
	if err != nil {
		return "", err
	}
	if maxBytes <= 0 {
		maxBytes = 512 * 1024
	}
	if sc, err := c.sftp(); err == nil {
		defer sc.Close()
		if f, err := sc.Open(path); err == nil {
			defer f.Close()
			b, err := io.ReadAll(io.LimitReader(f, int64(maxBytes)))
			if err == nil {
				return base64.StdEncoding.EncodeToString(b), nil
			}
		}
	}
	res, err := run(c, "head -c "+fmt.Sprint(maxBytes)+" "+shq(path), nil, 20)
	if err != nil {
		return "", err
	}
	if res.Code != 0 {
		return "", errors.New("READ_FAILED: " + strings.TrimSpace(res.Err))
	}
	return base64.StdEncoding.EncodeToString([]byte(res.Out)), nil
}

// Disconnect closes the session for id.
func Disconnect(id string) {
	mu.Lock()
	c := conns[id]
	delete(conns, id)
	mu.Unlock()
	if c != nil {
		c.mu.Lock()
		if c.client != nil {
			c.client.Close()
		}
		c.mu.Unlock()
	}
}

// IsConnected reports whether id has an open session (does not probe the network).
func IsConnected(id string) bool {
	mu.Lock()
	defer mu.Unlock()
	c := conns[id]
	return c != nil && c.client != nil
}

// Sha256File returns the hex SHA-256 of a local file (shown before install).
func Sha256File(localPath string) (string, error) {
	f, err := os.Open(localPath)
	if err != nil {
		return "", err
	}
	defer f.Close()
	h := sha256.New()
	if _, err := io.Copy(h, f); err != nil {
		return "", err
	}
	return fmt.Sprintf("%x", h.Sum(nil)), nil
}
