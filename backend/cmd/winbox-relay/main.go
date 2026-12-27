// WinBox relay: every router gets its own port on this server's public address.
// Someone opens WinBox to <address>:<port>; the relay brings up that router's
// Back-To-Home WireGuard tunnel (only then, and it closes again when unused) and
// passes the connection on to the router's WinBox. No WireGuard on their PC.
//
// Two listeners:
//
//	:8291  plain: the router whose port is 8291
//	:8300  ports 20001-29999 of the public address, sent here by Fly with a PROXY
//	       header that says which port was asked for (and from which address)
package main

import (
	"bufio"
	"context"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"net/netip"
	"strconv"
	"strings"
	"sync"
	"time"

	"golang.zx2c4.com/wireguard/device"
	"golang.zx2c4.com/wireguard/tun/netstack"
)

const (
	controlAddr  = "127.0.0.1:4091"
	plainAddr    = "0.0.0.0:8291"
	plainPort    = 8291
	proxyAddr    = "0.0.0.0:8300"
	maxTunnels   = 12  // open at the same time (memory)
	maxPerRouter = 24  // connections to one router at the same time
	maxPerMinute = 30  // new connections from one address to one router
)

// Changed by the tests.
var (
	routerWinbox = "192.168.216.1:8291"
	idleClose    = 10 * time.Minute
	dialWait     = 12 * time.Second
)

type route struct {
	Port   int    `json:"port"`
	Token  string `json:"token"`
	Config string `json:"config"`
}

type syncRequest struct {
	Routes []route `json:"routes"`
}

type statusResponse struct {
	OK      bool   `json:"ok"`
	Armed   bool   `json:"armed"`
	Routes  int    `json:"routes"`
	Open    int    `json:"open"`
	Listen  string `json:"listen"`
	Seen    int    `json:"lastPort,omitempty"` // last public port someone connected to
	Error   string `json:"error,omitempty"`
}

type tunnel struct {
	dev  *device.Device
	tnet *netstack.Net
}

// entry is one router: its settings, its tunnel while open, and who is connected.
type entry struct {
	route
	opening sync.Mutex // one opens, the others wait for it
	tun     *tunnel
	conns   int
	pages   int // connections to devices behind it (device.go)
	lastUse time.Time
	gone    bool // removed or changed: its tunnel is not used again
}

type relay struct {
	mu      sync.Mutex
	byPort  map[int]*entry
	recent  map[string][]time.Time // "<port> <address>" -> new connections in the last minute
	last    int
	lastErr string
}

func newRelay() *relay {
	return &relay{byPort: map[int]*entry{}, recent: map[string][]time.Time{}}
}

func main() {
	log.SetFlags(log.LstdFlags | log.Lmsgprefix)
	log.SetPrefix("[winbox-relay] ")
	r := newRelay()

	plain, err := net.Listen("tcp", plainAddr)
	if err != nil {
		log.Fatalf("listen %s: %v", plainAddr, err)
	}
	ranged, err := net.Listen("tcp", proxyAddr)
	if err != nil {
		log.Fatalf("listen %s: %v", proxyAddr, err)
	}
	go r.serve(plain, false)
	go r.serve(ranged, true)
	go func() {
		for range time.Tick(30 * time.Second) {
			r.closeIdle()
		}
	}()

	log.Printf("control %s, WinBox on %s and %s", controlAddr, plainAddr, proxyAddr)
	log.Fatal(http.ListenAndServe(controlAddr, r.control()))
}

func (r *relay) control() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/health", func(w http.ResponseWriter, _ *http.Request) { r.writeStatus(w, http.StatusOK) })
	// The whole list of routers with remote access on. Routers that are not in it are closed.
	mux.HandleFunc("/sync", func(w http.ResponseWriter, req *http.Request) {
		if req.Method != http.MethodPost {
			http.Error(w, "POST only", http.StatusMethodNotAllowed)
			return
		}
		var body syncRequest
		if err := json.NewDecoder(io.LimitReader(req.Body, 64<<20)).Decode(&body); err != nil {
			http.Error(w, "bad json", http.StatusBadRequest)
			return
		}
		r.sync(body.Routes)
		r.writeStatus(w, http.StatusOK)
	})
	return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		if req.Method == http.MethodConnect {
			r.device(w, req)
			return
		}
		mux.ServeHTTP(w, req)
	})
}

func (r *relay) writeStatus(w http.ResponseWriter, code int) {
	r.mu.Lock()
	s := statusResponse{OK: true, Routes: len(r.byPort), Armed: len(r.byPort) > 0, Listen: plainAddr, Seen: r.last, Error: r.lastErr}
	for _, e := range r.byPort {
		if e.tun != nil {
			s.Open++
		}
	}
	r.mu.Unlock()
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(s)
}

func (r *relay) sync(routes []route) {
	var closing []*tunnel
	r.mu.Lock()
	next := map[int]*entry{}
	for _, x := range routes {
		if x.Port <= 0 || x.Port > 65535 || x.Token == "" || !strings.Contains(x.Config, "[Interface]") {
			continue
		}
		if old := r.byPort[x.Port]; old != nil && old.route == x {
			next[x.Port] = old
			continue
		}
		next[x.Port] = &entry{route: x}
	}
	for port, old := range r.byPort {
		if next[port] == old {
			continue
		}
		old.gone = true
		if old.tun != nil {
			closing = append(closing, old.tun)
			old.tun = nil
		}
	}
	r.byPort = next
	r.mu.Unlock()
	for _, t := range closing {
		t.dev.Close()
	}
}

func (r *relay) serve(ln net.Listener, header bool) {
	for {
		c, err := ln.Accept()
		if err != nil {
			if errors.Is(err, net.ErrClosed) {
				return
			}
			time.Sleep(100 * time.Millisecond)
			continue
		}
		go r.handle(c, header)
	}
}

func (r *relay) handle(c net.Conn, header bool) {
	defer c.Close()
	port, from := plainPort, ""
	var in io.Reader = c
	if header {
		_ = c.SetReadDeadline(time.Now().Add(10 * time.Second))
		br := bufio.NewReader(c)
		var err error
		from, port, err = readProxyHeader(br)
		if err != nil {
			log.Printf("no usable PROXY header: %v", err)
			return
		}
		_ = c.SetReadDeadline(time.Time{})
		in = br
	}

	r.mu.Lock()
	r.last = port
	e := r.byPort[port]
	if e == nil || e.conns >= maxPerRouter || !r.allow(port, from) {
		r.mu.Unlock()
		return
	}
	e.conns++
	e.lastUse = time.Now()
	r.mu.Unlock()
	defer func() {
		r.mu.Lock()
		e.conns--
		e.lastUse = time.Now()
		r.mu.Unlock()
	}()

	up, err := r.dial(e)
	if err != nil {
		r.mu.Lock()
		r.lastErr = err.Error()
		r.mu.Unlock()
		log.Printf("port %d: %v", port, err)
		return
	}
	defer up.Close()

	done := make(chan struct{}, 2)
	go func() { _, _ = io.Copy(up, in); done <- struct{}{} }()
	go func() { _, _ = io.Copy(c, up); done <- struct{}{} }()
	<-done
}

// allow keeps one address from trying passwords on a router at speed. Called with the lock held.
func (r *relay) allow(port int, from string) bool {
	if from == "" {
		return true
	}
	now := time.Now()
	if len(r.recent) > 5000 {
		r.recent = map[string][]time.Time{}
	}
	key := strconv.Itoa(port) + " " + from
	var keep []time.Time
	for _, at := range r.recent[key] {
		if now.Sub(at) < time.Minute {
			keep = append(keep, at)
		}
	}
	if len(keep) >= maxPerMinute {
		r.recent[key] = keep
		return false
	}
	r.recent[key] = append(keep, now)
	return true
}

// dial connects to the router's WinBox, opening the tunnel first when needed.
func (r *relay) dial(e *entry) (net.Conn, error) {
	e.opening.Lock()
	defer e.opening.Unlock()
	r.mu.Lock()
	t, gone := e.tun, e.gone
	r.mu.Unlock()
	if gone {
		return nil, errors.New("remote access was switched off")
	}
	if t != nil {
		if c, err := dialIn(t); err == nil {
			return c, nil
		}
		// The router moved or restarted: open a new tunnel.
		r.mu.Lock()
		if e.tun == t {
			e.tun = nil
		}
		r.mu.Unlock()
		t.dev.Close()
	}
	address, priv, peers, err := parseConf(e.Config)
	if err != nil {
		return nil, err
	}
	r.makeRoom()
	// Back To Home gives more than one way in (straight to the router, or through MikroTik's relay): the last is
	// tried first, then the others.
	var last error
	for i := len(peers) - 1; i >= 0; i-- {
		t, err := open(address, priv, peers[i])
		if err != nil {
			last = err
			continue
		}
		c, err := dialIn(t)
		if err != nil {
			last = fmt.Errorf("the router did not answer: %w", err)
			t.dev.Close()
			continue
		}
		r.mu.Lock()
		if e.gone {
			r.mu.Unlock()
			_ = c.Close()
			t.dev.Close()
			return nil, errors.New("remote access was switched off")
		}
		e.tun = t
		r.mu.Unlock()
		log.Printf("port %d: tunnel open", e.Port)
		return c, nil
	}
	return nil, last
}

func dialIn(t *tunnel) (net.Conn, error) {
	ctx, cancel := context.WithTimeout(context.Background(), dialWait)
	defer cancel()
	return t.tnet.DialContext(ctx, "tcp", routerWinbox)
}

// makeRoom closes the tunnel that was unused the longest when too many are open.
func (r *relay) makeRoom() {
	r.mu.Lock()
	open := 0
	var oldest *entry
	for _, e := range r.byPort {
		if e.tun == nil {
			continue
		}
		open++
		if e.conns+e.pages == 0 && (oldest == nil || e.lastUse.Before(oldest.lastUse)) {
			oldest = e
		}
	}
	var t *tunnel
	if open >= maxTunnels && oldest != nil {
		t = oldest.tun
		oldest.tun = nil
	}
	r.mu.Unlock()
	if t != nil {
		t.dev.Close()
	}
}

func (r *relay) closeIdle() {
	var closing []*tunnel
	r.mu.Lock()
	for _, e := range r.byPort {
		if e.tun != nil && e.conns+e.pages == 0 && time.Since(e.lastUse) > idleClose {
			closing = append(closing, e.tun)
			e.tun = nil
		}
	}
	r.mu.Unlock()
	for _, t := range closing {
		t.dev.Close()
	}
}

func open(address, priv string, p peer) (*tunnel, error) {
	client, err := netip.ParseAddr(address)
	if err != nil {
		return nil, fmt.Errorf("client address: %w", err)
	}
	endpoint, err := resolve(p.endpoint)
	if err != nil {
		return nil, err
	}
	tun, tnet, err := netstack.CreateNetTUN([]netip.Addr{client}, nil, 1420)
	if err != nil {
		return nil, fmt.Errorf("netstack: %w", err)
	}
	dev := device.NewDevice(tun, &udpBind{}, device.NewLogger(device.LogLevelError, "(wg) "))
	var ipc strings.Builder
	fmt.Fprintf(&ipc, "private_key=%s\npublic_key=%s\n", priv, p.key)
	if p.psk != "" {
		fmt.Fprintf(&ipc, "preshared_key=%s\n", p.psk)
	}
	fmt.Fprintf(&ipc, "endpoint=%s\npersistent_keepalive_interval=%d\n", endpoint, p.keepalive)
	// To the router itself, and to the devices behind it.
	for _, a := range p.allowed {
		fmt.Fprintf(&ipc, "allowed_ip=%s\n", a)
	}
	if err := dev.IpcSet(ipc.String()); err != nil {
		dev.Close()
		return nil, fmt.Errorf("wireguard settings: %w", err)
	}
	if err := dev.Up(); err != nil {
		dev.Close()
		return nil, fmt.Errorf("wireguard: %w", err)
	}
	return &tunnel{dev: dev, tnet: tnet}, nil
}

// resolve turns "name:port" into "address:port": WireGuard only takes addresses. Done at every opening,
// so a router whose address changed is found again.
func resolve(endpoint string) (string, error) {
	host, port, err := net.SplitHostPort(endpoint)
	if err != nil {
		return "", fmt.Errorf("endpoint: %w", err)
	}
	if ip, err := netip.ParseAddr(host); err == nil {
		return net.JoinHostPort(ip.String(), port), nil
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	ips, err := net.DefaultResolver.LookupNetIP(ctx, "ip", host)
	if err != nil || len(ips) == 0 {
		return "", fmt.Errorf("the router's address %s is not known: %v", host, err)
	}
	pick := ips[0].Unmap()
	for _, ip := range ips {
		if ip.Unmap().Is4() {
			pick = ip.Unmap()
			break
		}
	}
	return net.JoinHostPort(pick.String(), port), nil
}

// readProxyHeader reads "PROXY TCP4 <from> <to> <from port> <to port>\r\n".
func readProxyHeader(br *bufio.Reader) (from string, port int, err error) {
	line := make([]byte, 0, 108)
	for {
		b, err := br.ReadByte()
		if err != nil {
			return "", 0, err
		}
		line = append(line, b)
		if b == '\n' {
			break
		}
		if len(line) > 107 {
			return "", 0, errors.New("header too long")
		}
	}
	f := strings.Fields(string(line))
	if len(f) != 6 || f[0] != "PROXY" {
		return "", 0, errors.New("not a PROXY header")
	}
	port, err = strconv.Atoi(f[5])
	if err != nil {
		return "", 0, err
	}
	return f[2], port, nil
}

type peer struct {
	key, psk, endpoint string
	keepalive          int
	allowed            []string
}

func parseConf(conf string) (address, priv string, peers []peer, err error) {
	section := ""
	var cur *peer
	add := func() {
		if cur != nil && cur.key != "" && cur.endpoint != "" {
			if len(cur.allowed) == 0 {
				cur.allowed = []string{"0.0.0.0/0"}
			}
			if cur.keepalive == 0 {
				cur.keepalive = 25
			}
			peers = append(peers, *cur)
		}
		cur = nil
	}
	sc := bufio.NewScanner(strings.NewReader(conf))
	for sc.Scan() {
		line := strings.TrimSpace(sc.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		if strings.HasPrefix(line, "[") {
			add()
			section = strings.ToLower(strings.Trim(line, "[]"))
			if section == "peer" {
				cur = &peer{}
			}
			continue
		}
		key, val, ok := strings.Cut(line, "=")
		if !ok {
			continue
		}
		key = strings.ToLower(strings.TrimSpace(key))
		val = strings.TrimSpace(val)
		switch {
		case section == "interface" && key == "privatekey":
			if priv, err = keyToHex(val); err != nil {
				return
			}
		case section == "interface" && key == "address" && address == "":
			address = strings.TrimSpace(strings.Split(strings.Split(val, ",")[0], "/")[0])
		case cur == nil:
		case key == "publickey":
			if cur.key, err = keyToHex(val); err != nil {
				return
			}
		case key == "presharedkey":
			if cur.psk, err = keyToHex(val); err != nil {
				return
			}
		case key == "endpoint":
			cur.endpoint = val
		case key == "persistentkeepalive":
			cur.keepalive, _ = strconv.Atoi(val)
		case key == "allowedips":
			for _, part := range strings.Split(val, ",") {
				if part = strings.TrimSpace(part); part != "" {
					cur.allowed = append(cur.allowed, part)
				}
			}
		}
	}
	add()
	if priv == "" || len(peers) == 0 {
		err = errors.New("config missing PrivateKey or a Peer with PublicKey and Endpoint")
		return
	}
	if address == "" {
		address = "192.168.216.2"
	}
	return
}

func keyToHex(b64 string) (string, error) {
	raw, err := base64.StdEncoding.DecodeString(b64)
	if err != nil {
		return "", fmt.Errorf("key base64: %w", err)
	}
	if len(raw) != 32 {
		return "", fmt.Errorf("key length %d, want 32", len(raw))
	}
	return hex.EncodeToString(raw), nil
}
