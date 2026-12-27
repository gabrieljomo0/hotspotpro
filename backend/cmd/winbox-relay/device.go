package main

import (
	"context"
	"errors"
	"io"
	"log"
	"net"
	"net/http"
	"net/netip"
	"strconv"
	"time"
)

// The settings page of a device behind a router (an access point, a switch). The server next to this relay asks
//
//	CONNECT <device address>:<80 or 443>
//	X-Route: <the router's port>
//
// and gets the connection through that router's tunnel. X-Failed says who did not answer: router or device.

const maxPages = 60 // connections to devices behind one router at the same time

// Changed by the tests.
var pageWait = 6 * time.Second

func (r *relay) device(w http.ResponseWriter, req *http.Request) {
	fail := func(code int, who string, err error) {
		w.Header().Set("X-Failed", who)
		http.Error(w, err.Error(), code)
	}
	addr, err := netip.ParseAddrPort(req.Host)
	if err != nil || !addr.Addr().Is4() || !addr.Addr().IsPrivate() || (addr.Port() != 80 && addr.Port() != 443) {
		fail(http.StatusBadRequest, "request", errors.New("only the web page of a device on the router's own network"))
		return
	}
	port, _ := strconv.Atoi(req.Header.Get("X-Route"))
	r.mu.Lock()
	e := r.byPort[port]
	if e == nil {
		r.mu.Unlock()
		fail(http.StatusNotFound, "router", errors.New("remote access is off for this router"))
		return
	}
	if e.pages >= maxPages {
		r.mu.Unlock()
		fail(http.StatusTooManyRequests, "request", errors.New("too many connections"))
		return
	}
	e.pages++
	e.lastUse = time.Now()
	r.mu.Unlock()
	defer func() {
		r.mu.Lock()
		e.pages--
		e.lastUse = time.Now()
		r.mu.Unlock()
	}()

	up, who, err := r.dialDevice(e, addr)
	if err != nil {
		fail(http.StatusBadGateway, who, err)
		return
	}
	defer up.Close()
	hj, ok := w.(http.Hijacker)
	if !ok {
		fail(http.StatusInternalServerError, "request", errors.New("no hijack"))
		return
	}
	c, buf, err := hj.Hijack()
	if err != nil {
		log.Printf("device page: %v", err)
		return
	}
	defer c.Close()
	if _, err := io.WriteString(c, "HTTP/1.1 200 OK\r\n\r\n"); err != nil {
		return
	}
	done := make(chan struct{}, 2)
	go func() { _, _ = io.Copy(up, buf.Reader); done <- struct{}{} }()
	go func() { _, _ = io.Copy(c, up); done <- struct{}{} }()
	<-done
}

// dialDevice goes through the open tunnel. When the device does not answer, the router is asked first
// (which also opens the tunnel again when it was lost), so it is known which of the two is silent.
func (r *relay) dialDevice(e *entry, addr netip.AddrPort) (net.Conn, string, error) {
	r.mu.Lock()
	t := e.tun
	r.mu.Unlock()
	if t != nil {
		if c, err := dialPage(t, addr); err == nil {
			return c, "", nil
		}
	}
	c, err := r.dial(e)
	if err != nil {
		return nil, "router", err
	}
	_ = c.Close()
	r.mu.Lock()
	now := e.tun
	r.mu.Unlock()
	if now == nil {
		return nil, "router", errors.New("the tunnel closed")
	}
	if now == t {
		return nil, "device", errors.New("the device did not answer")
	}
	up, err := dialPage(now, addr)
	if err != nil {
		return nil, "device", errors.New("the device did not answer")
	}
	return up, "", nil
}

func dialPage(t *tunnel, addr netip.AddrPort) (net.Conn, error) {
	ctx, cancel := context.WithTimeout(context.Background(), pageWait)
	defer cancel()
	return t.tnet.DialContext(ctx, "tcp", addr.String())
}
