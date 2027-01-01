package api

import (
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestHydrateInternalPortsResolvesRepeatedCustomICReferencesOnce(t *testing.T) {
	internal := CustomICInternal{
		Components: json.RawMessage(`[
			{"type":"custom_ic","icId":"d_latch"},
			{"type":"custom_ic","icId":"D-LATCH"},
			{"type":"custom_ic","icId":"d_latch"}
		]`),
	}
	resolveCalls := 0
	hydrated := hydrateInternalPortsWithResolver(internal, nil, func(string) (*CustomICResolvedVersion, error) {
		resolveCalls++
		return &CustomICResolvedVersion{
			Ports: []CustomICPort{{Name: "D", Direction: "in", Side: "left"}},
		}, nil
	})

	require.Equal(t, 1, resolveCalls)
	var components []map[string]any
	require.NoError(t, json.Unmarshal(hydrated.Components, &components))
	require.Len(t, components, 3)
	for _, component := range components {
		require.Equal(t, "D", component["ports"].([]any)[0].(map[string]any)["name"])
	}
}
