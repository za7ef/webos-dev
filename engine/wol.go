package webosdev

import (
	"encoding/hex"
	"errors"
	"fmt"
	"net"
	"strings"
)

// Wake sends a Wake-on-LAN magic packet for mac ("AA:BB:CC:DD:EE:FF").
// It goes to the global broadcast, the /24 broadcast of host, and host itself, on ports 9 and 7.
// Returns how many sends succeeded (iOS may block broadcasts without the multicast entitlement;
// the unicast copy still reaches the TV when the network remembers its address).
func Wake(mac, host string) (int, error) {
	clean := strings.NewReplacer(":", "", "-", "", ".", "", " ", "").Replace(mac)
	hw, err := hex.DecodeString(clean)
	if err != nil || len(hw) != 6 {
		return 0, errors.New("BAD_MAC")
	}
	pkt := make([]byte, 0, 102)
	for i := 0; i < 6; i++ {
		pkt = append(pkt, 0xFF)
	}
	for i := 0; i < 16; i++ {
		pkt = append(pkt, hw...)
	}
	targets := []string{"255.255.255.255"}
	if ip := net.ParseIP(host).To4(); ip != nil {
		targets = append(targets, fmt.Sprintf("%d.%d.%d.255", ip[0], ip[1], ip[2]), ip.String())
	}
	sent := 0
	var last error
	for _, t := range targets {
		for _, port := range []int{9, 7} {
			c, err := net.DialUDP("udp4", nil, &net.UDPAddr{IP: net.ParseIP(t), Port: port})
			if err != nil {
				last = err
				continue
			}
			if setBroadcast(c) == nil || t == host {
				if _, err := c.Write(pkt); err == nil {
					sent++
				} else {
					last = err
				}
			}
			c.Close()
		}
	}
	if sent == 0 {
		return 0, fmt.Errorf("WAKE_FAILED: %v", last)
	}
	return sent, nil
}
