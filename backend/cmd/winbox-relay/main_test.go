package main

// Runs while the server is built (Dockerfile): two make-believe routers behind real WireGuard tunnels.
// When any of this fails the new version is not published.

import (
	"bufio"
	"crypto/ecdh"
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/netip"
	"testing"
	"time"

	"golang.zx2c4.com/wireguard/device"
	"golang.zx2c4.com/wireguard/tun/netstack"
)

func key(t *testing.T) (priv, pub []byte) {
	k, err := ecdh.X25519().GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	return k.Bytes(), k.PublicKey().Bytes()
}

// fakeRouter answers with its name on 192.168.216.1:8291 behind WireGuard, and returns its Back To Home file.
func fakeRouter(t *testing.T, name string) string {
	priv, pub := key(t)
	cpriv, cpub := key(t)
	tun, tnet, err := netstack.CreateNetTUN([]netip.Addr{netip.MustParseAddr("192.168.216.1"), netip.MustParseAddr("10.5.50.7")}, nil, 1420)
	if err != nil {
		t.Fatal(err)
	}
	probe, err := net.ListenUDP("udp", &net.UDPAddr{IP: net.IPv4(127, 0, 0, 1)})
	if err != nil {
		t.Fatal(err)
	}
	port := probe.LocalAddr().(*net.UDPAddr).Port
	probe.Close()
	dev := device.NewDevice(tun, &udpBind{}, device.NewLogger(device.LogLevelError, name+" "))
	if err := dev.IpcSet(fmt.Sprintf("private_key=%s\nlisten_port=%d\npublic_key=%s\nallowed_ip=192.168.216.2/32\n", hex.EncodeToString(priv), port, hex.EncodeToString(cpub))); err != nil {
		t.Fatal(err)
	}
	if err := dev.Up(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(dev.Close)
	ln, err := tnet.ListenTCP(&net.TCPAddr{Port: 8291})
	if err != nil {
		t.Fatal(err)
	}
	go func() {
		for {
			c, err := ln.Accept()
			if err != nil {
				return
			}
			go func() {
				buf := make([]byte, 5)
				_, _ = io.ReadFull(c, buf)
				_, _ = c.Write([]byte(name + ":" + string(buf)))
				c.Close()
			}()
		}
	}()
	// An access point behind it, with a web page on port 80.
	page, err := tnet.ListenTCPAddrPort(netip.MustParseAddrPort("10.5.50.7:80"))
	if err != nil {
		t.Fatal(err)
	}
	go func() {
		for {
			c, err := page.Accept()
			if err != nil {
				return
			}
			go func() {
				buf := make([]byte, 5)
				_, _ = io.ReadFull(c, buf)
				_, _ = c.Write([]byte("page of " + name + ":" + string(buf)))
				c.Close()
			}()
		}
	}()
	b := base64.StdEncoding.EncodeToString
	// The second way in works by name; the last one, tried first, goes nowhere.
	return fmt.Sprintf("[Interface]\nPrivateKey = %s\nAddress = 192.168.216.2/32\n\n[Peer]\nPublicKey = %s\nAllowedIPs = 0.0.0.0/0\nEndpoint = localhost:%d\n\n[Peer]\nPublicKey = %s\nAllowedIPs = 0.0.0.0/0\nEndpoint = 127.0.0.1:9\n", b(cpriv), b(pub), port, b(pub))
}

func ask(t *testing.T, addr, header string) string {
	c, err := net.Dial("tcp", addr)
	if err != nil {
		t.Fatal(err)
	}
	defer c.Close()
	_ = c.SetDeadline(time.Now().Add(20 * time.Second))
	_, _ = c.Write([]byte(header + "hello"))
	out, _ := io.ReadAll(c)
	return string(out)
}

func TestEveryRouterHasItsOwnPort(t *testing.T) {
	dialWait = 2 * time.Second
	idleClose = 0
	r := newRelay()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	plain, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	go r.serve(ln, true)
	go r.serve(plain, false)
	one, two := fakeRouter(t, "one"), fakeRouter(t, "two")
	routes := []route{{Port: 8291, Token: "a", Config: one}, {Port: 20001, Token: "b", Config: two}}
	r.sync(routes)

	to := func(port int) string { return fmt.Sprintf("PROXY TCP4 198.51.100.7 203.0.113.1 5555 %d\r\n", port) }
	if got := ask(t, plain.Addr().String(), ""); got != "one:hello" {
		t.Fatalf("port 8291: %q", got)
	}
	if got := ask(t, ln.Addr().String(), to(20001)); got != "two:hello" {
		t.Fatalf("port 20001: %q", got)
	}
	start := time.Now()
	if got := ask(t, ln.Addr().String(), to(20001)); got != "two:hello" || time.Since(start) > time.Second {
		t.Fatalf("again, the tunnel is open: %q in %v", got, time.Since(start))
	}
	if got := ask(t, ln.Addr().String(), to(20002)); got != "" {
		t.Fatalf("a port nobody has: %q", got)
	}
	if got := ask(t, ln.Addr().String(), "GET / HTTP/1.1\r\n\r\n"); got != "" {
		t.Fatalf("without a header: %q", got)
	}
	r.sync(routes[:1])
	if got := ask(t, ln.Addr().String(), to(20001)); got != "" {
		t.Fatalf("switched off: %q", got)
	}
	time.Sleep(50 * time.Millisecond)
	r.closeIdle()
	if r.byPort[8291].tun != nil {
		t.Fatal("an unused tunnel stays open")
	}
	if got := ask(t, plain.Addr().String(), ""); got != "one:hello" {
		t.Fatalf("opens again by itself: %q", got)
	}
	for i := 0; i < maxPerMinute; i++ {
		r.allow(1, "x")
	}
	if r.allow(1, "x") || !r.allow(1, "y") {
		t.Fatal("too many tries from one address must stop, others go on")
	}
}

// connect asks the relay for a device's page, the way the server does.
func connect(t *testing.T, control, route, target string) (status, failed, body string) {
	c, err := net.Dial("tcp", control)
	if err != nil {
		t.Fatal(err)
	}
	defer c.Close()
	_ = c.SetDeadline(time.Now().Add(20 * time.Second))
	fmt.Fprintf(c, "CONNECT %s HTTP/1.1\r\nHost: %s\r\nX-Route: %s\r\n\r\n", target, target, route)
	br := bufio.NewReader(c)
	res, err := http.ReadResponse(br, &http.Request{Method: http.MethodConnect})
	if err != nil {
		t.Fatal(err)
	}
	if res.StatusCode != http.StatusOK {
		return res.Status, res.Header.Get("X-Failed"), ""
	}
	_, _ = c.Write([]byte("hello"))
	out, _ := io.ReadAll(br)
	return res.Status, "", string(out)
}

func TestPageOfADeviceBehindTheRouter(t *testing.T) {
	dialWait, pageWait = 2*time.Second, 2*time.Second
	r := newRelay()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	go func() { _ = http.Serve(ln, r.control()) }()
	r.sync([]route{{Port: 20001, Token: "a", Config: fakeRouter(t, "one")}, {Port: 20002, Token: "b", Config: fakeRouter(t, "two")}})
	at := ln.Addr().String()
	for i := 0; i < 2; i++ { // the tunnel is opened for it, then used again
		if _, failed, got := connect(t, at, "20001", "10.5.50.7:80"); got != "page of one:hello" {
			t.Fatalf("page %d: %q %q", i, failed, got)
		}
	}
	if _, _, got := connect(t, at, "20002", "10.5.50.7:80"); got != "page of two:hello" {
		t.Fatalf("the same address behind another router: %q", got)
	}
	if _, failed, _ := connect(t, at, "20001", "10.5.50.7:443"); failed != "device" {
		t.Fatalf("a device that does not answer: %q", failed)
	}
	if _, failed, _ := connect(t, at, "20009", "10.5.50.7:80"); failed != "router" {
		t.Fatalf("a router without remote access: %q", failed)
	}
	for _, target := range []string{"8.8.8.8:80", "127.0.0.1:80", "10.5.50.7:22", "example.com:80"} {
		if _, failed, _ := connect(t, at, "20001", target); failed != "request" {
			t.Fatalf("%s must be refused: %q", target, failed)
		}
	}
}
