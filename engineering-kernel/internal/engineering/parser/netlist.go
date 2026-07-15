package parser

import (
	"fmt"
	"strconv"
	"strings"
)

// NetlistPortRef represents driver or load reference in a net connection.
type NetlistPortRef struct {
	CellID   string `json:"cellId,omitempty"` // empty if it is a module port
	PortName string `json:"portName"`
}

// NetConnection represents a connection between driver and load.
type NetConnection struct {
	Driver      NetlistPortRef `json:"driver"`
	Load        NetlistPortRef `json:"load"`
	SignalWidth int            `json:"signalWidth"`
	BitRange    string         `json:"bitRange,omitempty"`
}

// NetlistCell represents a technology-independent primitive cell.
type NetlistCell struct {
	ID             string                   `json:"id"`
	Type           string                   `json:"type"` // e.g. "BUF", "NOT", "AND", "OR", "XOR", "MUX", "DFF", etc.
	Inputs         map[string]RTLConnection `json:"inputs"`
	Outputs        map[string]RTLConnection `json:"outputs"`
	Parameters     map[string]string        `json:"parameters,omitempty"`
	SignalWidth    int                      `json:"signalWidth"`
	BusInfo        string                   `json:"busInfo,omitempty"`
	Hierarchy      string                   `json:"hierarchy"`
	SourceLocation SourceLocation           `json:"sourceLocation"`
}

// NetlistModule represents a netlist for a module.
type NetlistModule struct {
	Name  string          `json:"name"`
	Cells []NetlistCell   `json:"cells"`
	Nets  []NetConnection `json:"nets"`
}

// NetlistModel represents the entire Netlist representation.
type NetlistModel struct {
	Modules []NetlistModule `json:"modules"`
}

// GenerateNetlist translates a BehavioralRTLModel into a NetlistModel and computes counts.
func GenerateNetlist(rtlModel *BehavioralRTLModel) (*NetlistModel, string) {
	var netlist NetlistModel
	netlist.Modules = []NetlistModule{}

	var cellsCount, netsCount, bufCount, notCount, andCount, orCount, xorCount, muxCount, dffCount, adderCount, compCount, instCount, connCount int

	for _, rtlMod := range rtlModel.Modules {
		netMod := NetlistModule{
			Name:  rtlMod.Name,
			Cells: []NetlistCell{},
			Nets:  []NetConnection{},
		}



		for _, block := range rtlMod.Blocks {
			switch block.Type {
			case "Buffer":
				bufCount++
				cellsCount++
				cell := NetlistCell{
					ID:             block.ID,
					Type:           "BUF",
					Inputs:         block.Inputs,
					Outputs:        block.Outputs,
					SignalWidth:    1,
					Hierarchy:      block.HierarchyPath,
					SourceLocation: SourceLocation{FilePath: block.SourceFile, Start: Position{Line: block.SourceLine, Column: block.SourceColumn}},
				}
				netMod.Cells = append(netMod.Cells, cell)
				
				// Generate nets
				if a, ok := block.Inputs["A"]; ok {
					netMod.Nets = append(netMod.Nets, NetConnection{
						Driver:      NetlistPortRef{PortName: a.Signal},
						Load:        NetlistPortRef{CellID: block.ID, PortName: "A"},
						SignalWidth: a.Width,
					})
					netsCount++
				}
				if y, ok := block.Outputs["Y"]; ok {
					netMod.Nets = append(netMod.Nets, NetConnection{
						Driver:      NetlistPortRef{CellID: block.ID, PortName: "Y"},
						Load:        NetlistPortRef{PortName: y.Signal},
						SignalWidth: y.Width,
					})
					netsCount++
				}

			case "Inverter":
				notCount++
				cellsCount++
				cell := NetlistCell{
					ID:             block.ID,
					Type:           "NOT",
					Inputs:         block.Inputs,
					Outputs:        block.Outputs,
					SignalWidth:    1,
					Hierarchy:      block.HierarchyPath,
					SourceLocation: SourceLocation{FilePath: block.SourceFile, Start: Position{Line: block.SourceLine, Column: block.SourceColumn}},
				}
				netMod.Cells = append(netMod.Cells, cell)
				
				if a, ok := block.Inputs["A"]; ok {
					netMod.Nets = append(netMod.Nets, NetConnection{
						Driver:      NetlistPortRef{PortName: a.Signal},
						Load:        NetlistPortRef{CellID: block.ID, PortName: "A"},
						SignalWidth: a.Width,
					})
					netsCount++
				}
				if y, ok := block.Outputs["Y"]; ok {
					netMod.Nets = append(netMod.Nets, NetConnection{
						Driver:      NetlistPortRef{CellID: block.ID, PortName: "Y"},
						Load:        NetlistPortRef{PortName: y.Signal},
						SignalWidth: y.Width,
					})
					netsCount++
				}

			case "LogicUnit":
				op := block.Parameters["operator"]
				cellType := "AND"
				if op == "OR" {
					cellType = "OR"
					orCount++
				} else if op == "XOR" {
					cellType = "XOR"
					xorCount++
				} else if op == "AND" {
					andCount++
				} else {
					andCount++
				}
				cellsCount++
				
				cell := NetlistCell{
					ID:             block.ID,
					Type:           cellType,
					Inputs:         block.Inputs,
					Outputs:        block.Outputs,
					Parameters:     block.Parameters,
					SignalWidth:    1,
					Hierarchy:      block.HierarchyPath,
					SourceLocation: SourceLocation{FilePath: block.SourceFile, Start: Position{Line: block.SourceLine, Column: block.SourceColumn}},
				}
				netMod.Cells = append(netMod.Cells, cell)

				if a, ok := block.Inputs["A"]; ok {
					netMod.Nets = append(netMod.Nets, NetConnection{
						Driver:      NetlistPortRef{PortName: a.Signal},
						Load:        NetlistPortRef{CellID: block.ID, PortName: "A"},
						SignalWidth: a.Width,
					})
					netsCount++
				}
				if b, ok := block.Inputs["B"]; ok {
					netMod.Nets = append(netMod.Nets, NetConnection{
						Driver:      NetlistPortRef{PortName: b.Signal},
						Load:        NetlistPortRef{CellID: block.ID, PortName: "B"},
						SignalWidth: b.Width,
					})
					netsCount++
				}
				if y, ok := block.Outputs["Y"]; ok {
					netMod.Nets = append(netMod.Nets, NetConnection{
						Driver:      NetlistPortRef{CellID: block.ID, PortName: "Y"},
						Load:        NetlistPortRef{PortName: y.Signal},
						SignalWidth: y.Width,
					})
					netsCount++
				}

			case "ArithmeticUnit":
				op := block.Parameters["operator"]
				cellType := "ADDER"
				if op == "SUB" {
					cellType = "SUBTRACTOR"
					adderCount++
				} else if op == "ADD" {
					adderCount++
				} else {
					compCount++
					cellType = "COMPARATOR"
				}
				cellsCount++

				cell := NetlistCell{
					ID:             block.ID,
					Type:           cellType,
					Inputs:         block.Inputs,
					Outputs:        block.Outputs,
					Parameters:     block.Parameters,
					SignalWidth:    1,
					Hierarchy:      block.HierarchyPath,
					SourceLocation: SourceLocation{FilePath: block.SourceFile, Start: Position{Line: block.SourceLine, Column: block.SourceColumn}},
				}
				netMod.Cells = append(netMod.Cells, cell)

			case "Register":
				dffCount++
				cellsCount++
				cell := NetlistCell{
					ID:             block.ID,
					Type:           "DFF",
					Inputs:         block.Inputs,
					Outputs:        block.Outputs,
					SignalWidth:    1,
					Hierarchy:      block.HierarchyPath,
					SourceLocation: SourceLocation{FilePath: block.SourceFile, Start: Position{Line: block.SourceLine, Column: block.SourceColumn}},
				}
				netMod.Cells = append(netMod.Cells, cell)

			case "Counter":
				// Counter expands to Register + Adder + Comparator
				dffCount++
				adderCount++
				compCount++
				cellsCount += 3

				rCell := NetlistCell{
					ID:             fmt.Sprintf("%s_reg", block.ID),
					Type:           "DFF",
					Inputs:         block.Inputs,
					Outputs:        block.Outputs,
					Hierarchy:      block.HierarchyPath,
					SourceLocation: SourceLocation{FilePath: block.SourceFile, Start: Position{Line: block.SourceLine, Column: block.SourceColumn}},
				}
				aCell := NetlistCell{
					ID:             fmt.Sprintf("%s_adder", block.ID),
					Type:           "ADDER",
					Inputs:         make(map[string]RTLConnection),
					Outputs:        make(map[string]RTLConnection),
					Hierarchy:      block.HierarchyPath,
					SourceLocation: SourceLocation{FilePath: block.SourceFile, Start: Position{Line: block.SourceLine, Column: block.SourceColumn}},
				}
				cCell := NetlistCell{
					ID:             fmt.Sprintf("%s_comp", block.ID),
					Type:           "COMPARATOR",
					Inputs:         make(map[string]RTLConnection),
					Outputs:        make(map[string]RTLConnection),
					Hierarchy:      block.HierarchyPath,
					SourceLocation: SourceLocation{FilePath: block.SourceFile, Start: Position{Line: block.SourceLine, Column: block.SourceColumn}},
				}
				netMod.Cells = append(netMod.Cells, rCell, aCell, cCell)

			case "FSM":
				// FSM expands to DFF (State Register) + Next-State Logic + Output Logic
				dffCount++
				andCount++
				orCount++
				cellsCount += 3

				rCell := NetlistCell{
					ID:             fmt.Sprintf("%s_state_reg", block.ID),
					Type:           "DFF",
					Inputs:         block.Inputs,
					Outputs:        block.Outputs,
					Hierarchy:      block.HierarchyPath,
					SourceLocation: SourceLocation{FilePath: block.SourceFile, Start: Position{Line: block.SourceLine, Column: block.SourceColumn}},
				}
				nsCell := NetlistCell{
					ID:             fmt.Sprintf("%s_next_state_logic", block.ID),
					Type:           "AND",
					Inputs:         make(map[string]RTLConnection),
					Outputs:        make(map[string]RTLConnection),
					Hierarchy:      block.HierarchyPath,
					SourceLocation: SourceLocation{FilePath: block.SourceFile, Start: Position{Line: block.SourceLine, Column: block.SourceColumn}},
				}
				outCell := NetlistCell{
					ID:             fmt.Sprintf("%s_output_logic", block.ID),
					Type:           "OR",
					Inputs:         make(map[string]RTLConnection),
					Outputs:        make(map[string]RTLConnection),
					Hierarchy:      block.HierarchyPath,
					SourceLocation: SourceLocation{FilePath: block.SourceFile, Start: Position{Line: block.SourceLine, Column: block.SourceColumn}},
				}
				netMod.Cells = append(netMod.Cells, rCell, nsCell, outCell)

			case "Decoder":
				// 16-case Truth Table Expansion into AND, OR, NOT gates!
				// Inputs: sel -> sw[3:0]
				// Outputs: Y -> seg[6:0]
				selSig := block.Inputs["sel"].Signal
				outSig := block.Outputs["Y"].Signal

				// 1. Create NOT cells for selector bits (sw[0] to sw[3])
				for bit := 0; bit < 4; bit++ {
					notCount++
					cellsCount++
					notID := fmt.Sprintf("%s_not_sw_%d", block.ID, bit)
					
					inputsMap := map[string]RTLConnection{
						"A": {Signal: selSig, Width: 1, Index: stringPtr(strconv.Itoa(bit))},
					}
					outputsMap := map[string]RTLConnection{
						"Y": {Signal: fmt.Sprintf("not_%s_%d", selSig, bit), Width: 1},
					}

					netMod.Cells = append(netMod.Cells, NetlistCell{
						ID:             notID,
						Type:           "NOT",
						Inputs:         inputsMap,
						Outputs:        outputsMap,
						Hierarchy:      block.HierarchyPath,
						SourceLocation: SourceLocation{FilePath: block.SourceFile, Start: Position{Line: block.SourceLine, Column: block.SourceColumn}},
					})

					// Connections
					netMod.Nets = append(netMod.Nets, NetConnection{
						Driver:      NetlistPortRef{PortName: selSig},
						Load:        NetlistPortRef{CellID: notID, PortName: "A"},
						SignalWidth: 1,
						BitRange:    strconv.Itoa(bit),
					})
					netsCount++
				}

				// Parse decoding table
				decTable := block.Parameters["decoding_table"]
				items := strings.Split(decTable, ";")
				minterms := make(map[int]string) // minterm index -> output binary string

				for _, item := range items {
					parts := strings.Split(item, ":")
					if len(parts) == 2 {
						valIdx := parseHexOrDecOrBin(parts[0])
						binStr := parseBinaryString(parts[1])
						minterms[valIdx] = binStr
					}
				}

				// 2. Create 16 AND cells (one for each minterm 0 to 15)
				for mIdx := 0; mIdx < 16; mIdx++ {
					andCount++
					cellsCount++
					andID := fmt.Sprintf("%s_and_minterm_%d", block.ID, mIdx)

					inputsMap := make(map[string]RTLConnection)
					for bit := 0; bit < 4; bit++ {
						pinName := fmt.Sprintf("in%d", bit)
						// Check binary representation of mIdx at this bit
						if (mIdx & (1 << bit)) == 0 {
							inputsMap[pinName] = RTLConnection{Signal: fmt.Sprintf("not_%s_%d", selSig, bit), Width: 1}
						} else {
							inputsMap[pinName] = RTLConnection{Signal: selSig, Width: 1, Index: stringPtr(strconv.Itoa(bit))}
						}
					}

					outputsMap := map[string]RTLConnection{
						"Y": {Signal: fmt.Sprintf("minterm_%d", mIdx), Width: 1},
					}

					netMod.Cells = append(netMod.Cells, NetlistCell{
						ID:             andID,
						Type:           "AND",
						Inputs:         inputsMap,
						Outputs:        outputsMap,
						Hierarchy:      block.HierarchyPath,
						SourceLocation: SourceLocation{FilePath: block.SourceFile, Start: Position{Line: block.SourceLine, Column: block.SourceColumn}},
					})

					// Connections for inputs
					for bit := 0; bit < 4; bit++ {
						pinName := fmt.Sprintf("in%d", bit)
						var driverRef NetlistPortRef
						var bitRange string

						if (mIdx & (1 << bit)) == 0 {
							driverRef = NetlistPortRef{CellID: fmt.Sprintf("%s_not_sw_%d", block.ID, bit), PortName: "Y"}
						} else {
							driverRef = NetlistPortRef{PortName: selSig}
							bitRange = strconv.Itoa(bit)
						}

						netMod.Nets = append(netMod.Nets, NetConnection{
							Driver:      driverRef,
							Load:        NetlistPortRef{CellID: andID, PortName: pinName},
							SignalWidth: 1,
							BitRange:    bitRange,
						})
						netsCount++
					}
				}

				// 3. Create 7 OR cells (one for each output bit seg[0] to seg[6])
				for outBit := 0; outBit < 7; outBit++ {
					orCount++
					cellsCount++
					orID := fmt.Sprintf("%s_or_seg_%d", block.ID, outBit)

					inputsMap := make(map[string]RTLConnection)
					pinIdx := 0

					// Find all minterms that drive outBit to 1
					// RHS is formatted MSB to LSB (e.g. 7'b1000000 -> bit 6 is 1)
					for mIdx := 0; mIdx < 16; mIdx++ {
						binStr, exists := minterms[mIdx]
						if exists && len(binStr) == 7 {
							charIdx := 6 - outBit
							if charIdx >= 0 && charIdx < len(binStr) && binStr[charIdx] == '1' {
								pinName := fmt.Sprintf("in%d", pinIdx)
								inputsMap[pinName] = RTLConnection{Signal: fmt.Sprintf("minterm_%d", mIdx), Width: 1}
								pinIdx++
							}
						}
					}

					outputsMap := map[string]RTLConnection{
						"Y": {Signal: outSig, Width: 1, Index: stringPtr(strconv.Itoa(outBit))},
					}

					netMod.Cells = append(netMod.Cells, NetlistCell{
						ID:             orID,
						Type:           "OR",
						Inputs:         inputsMap,
						Outputs:        outputsMap,
						Hierarchy:      block.HierarchyPath,
						SourceLocation: SourceLocation{FilePath: block.SourceFile, Start: Position{Line: block.SourceLine, Column: block.SourceColumn}},
					})

					// Connections from minterms to OR input pins
					pIdx := 0
					for mIdx := 0; mIdx < 16; mIdx++ {
						binStr, exists := minterms[mIdx]
						if exists && len(binStr) == 7 {
							charIdx := 6 - outBit
							if charIdx >= 0 && charIdx < len(binStr) && binStr[charIdx] == '1' {
								pinName := fmt.Sprintf("in%d", pIdx)
								netMod.Nets = append(netMod.Nets, NetConnection{
									Driver:      NetlistPortRef{CellID: fmt.Sprintf("%s_and_minterm_%d", block.ID, mIdx), PortName: "Y"},
									Load:        NetlistPortRef{CellID: orID, PortName: pinName},
									SignalWidth: 1,
								})
								netsCount++
								pIdx++
							}
						}
					}

					// Connection from OR output Y to module output seg[outBit]
					netMod.Nets = append(netMod.Nets, NetConnection{
						Driver:      NetlistPortRef{CellID: orID, PortName: "Y"},
						Load:        NetlistPortRef{PortName: outSig},
						SignalWidth: 1,
						BitRange:    strconv.Itoa(outBit),
					})
					netsCount++
				}

			case "Instance":
				instCount++
				cellsCount++
				cell := NetlistCell{
					ID:             block.ID,
					Type:           "INSTANCE",
					Inputs:         block.Inputs,
					Outputs:        block.Outputs,
					Parameters:     block.Parameters,
					Hierarchy:      block.HierarchyPath,
					SourceLocation: SourceLocation{FilePath: block.SourceFile, Start: Position{Line: block.SourceLine, Column: block.SourceColumn}},
				}
				netMod.Cells = append(netMod.Cells, cell)
			}
		}

		connCount = connCCount(&netMod)
		netlist.Modules = append(netlist.Modules, netMod)
	}

	// Generate report text
	var sb strings.Builder
	sb.WriteString("========================================\n")
	sb.WriteString("NETLIST GENERATION REPORT\n")
	sb.WriteString("========================================\n")
	sb.WriteString(fmt.Sprintf("Modules:      %d\n", len(netlist.Modules)))
	sb.WriteString(fmt.Sprintf("Cells:        %d\n", cellsCount))
	sb.WriteString(fmt.Sprintf("Nets:         %d\n", netsCount))
	sb.WriteString(fmt.Sprintf("Buffers:      %d\n", bufCount))
	sb.WriteString(fmt.Sprintf("NOT:          %d\n", notCount))
	sb.WriteString(fmt.Sprintf("AND:          %d\n", andCount))
	sb.WriteString(fmt.Sprintf("OR:           %d\n", orCount))
	sb.WriteString(fmt.Sprintf("XOR:          %d\n", xorCount))
	sb.WriteString(fmt.Sprintf("MUX:          %d\n", muxCount))
	sb.WriteString(fmt.Sprintf("DFF:          %d\n", dffCount))
	sb.WriteString(fmt.Sprintf("Adders:       %d\n", adderCount))
	sb.WriteString(fmt.Sprintf("Comparators:  %d\n", compCount))
	sb.WriteString(fmt.Sprintf("Instances:    %d\n", instCount))
	sb.WriteString(fmt.Sprintf("Connections:  %d\n", connCount))
	sb.WriteString("========================================\n")

	return &netlist, sb.String()
}

func parseHexOrDecOrBin(val string) int {
	val = strings.TrimSpace(val)
	if strings.Contains(val, "'h") {
		parts := strings.Split(val, "'h")
		n, _ := strconv.ParseInt(parts[1], 16, 32)
		return int(n)
	}
	if strings.Contains(val, "'d") {
		parts := strings.Split(val, "'d")
		n, _ := strconv.Atoi(parts[1])
		return int(n)
	}
	if strings.Contains(val, "'b") {
		parts := strings.Split(val, "'b")
		n, _ := strconv.ParseInt(parts[1], 2, 32)
		return int(n)
	}
	n, _ := strconv.Atoi(val)
	return n
}

func parseBinaryString(val string) string {
	val = strings.TrimSpace(val)
	if strings.Contains(val, "'b") {
		parts := strings.Split(val, "'b")
		return parts[1]
	}
	return val
}

func stringPtr(s string) *string {
	return &s
}

func connCCount(mod *NetlistModule) int {
	c := 0
	for _, cell := range mod.Cells {
		c += len(cell.Inputs) + len(cell.Outputs)
	}
	return c
}
