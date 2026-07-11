package eventbus_test

import (
	"sync"
	"testing"
	"time"

	"ssvisionlab/engineering-kernel/internal/infrastructure/eventbus"
)

func TestEventBusPublishSubscribe(t *testing.T) {
	bus := eventbus.New()

	var wg sync.WaitGroup
	wg.Add(1)

	var receivedPayload interface{}
	bus.Subscribe("test_event", func(payload interface{}) {
		receivedPayload = payload
		wg.Done()
	})

	bus.Publish("test_event", "hello_world")

	// Wait with timeout
	c := make(chan struct{})
	go func() {
		wg.Wait()
		close(c)
	}()

	select {
	case <-c:
		// Success
	case <-time.After(1 * time.Second):
		t.Fatal("timed out waiting for event subscriber")
	}

	if receivedPayload != "hello_world" {
		t.Errorf("expected payload 'hello_world', got '%v'", receivedPayload)
	}
}
