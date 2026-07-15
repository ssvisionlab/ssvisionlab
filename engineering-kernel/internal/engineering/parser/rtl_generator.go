package parser

import (
	"fmt"
	"math"
	"strconv"
	"strings"
)

// GenerateBehavioralRTL translates ElaboratedDesignModel to BehavioralRTLModel.
func GenerateBehavioralRTL(elabModel *ElaboratedDesignModel) *BehavioralRTLModel {
	var rtlModel BehavioralRTLModel
	rtlModel.Modules = []RTLModule{}

	var decodersCount, multiplexersCount, registersCount, countersCount, fsmsCount, arithCount, logicCount, instCount, connCount int

	for _, mod := range elabModel.Modules {
		rtlMod := RTLModule{
			Name:           mod.Name,
			Blocks:         []RTLBlock{},
			SourceLocation: mod.SourceLocation,
		}

		blockCounter := 0
		hierarchyPath := "/" + mod.Name

		// 1. Module Instances
		for _, inst := range mod.Instances {
			instCount++
			inputs := make(map[string]RTLConnection)
			outputs := make(map[string]RTLConnection)

			// Try to find the submodule to determine port directions
			submod := findModuleInDesign(elabModel, inst.ModuleName)

			for portName, connExpr := range inst.PortConnections {
				connCount++
				conn := makeConnection(&mod, connExpr)
				direction := "input" // default fallback
				if submod != nil {
					for _, p := range submod.Ports {
						if p.Name == portName {
							direction = p.Direction
							break
						}
					}
				}
				if direction == "output" {
					outputs[portName] = conn
				} else {
					inputs[portName] = conn
				}
			}

			rtlMod.Blocks = append(rtlMod.Blocks, RTLBlock{
				ID:            inst.InstanceName,
				Type:          "Instance",
				Inputs:        inputs,
				Outputs:       outputs,
				Parameters:    inst.Parameters,
				SourceFile:    inst.SourceLocation.FilePath,
				SourceLine:    inst.SourceLocation.Start.Line,
				SourceColumn:  inst.SourceLocation.Start.Column,
				HierarchyPath: hierarchyPath + "/" + inst.InstanceName,
			})
		}

		// 2. Continuous Assignments
		for _, assign := range mod.Assignments {
			blockID := fmt.Sprintf("assign_%d", blockCounter)
			blockCounter++

			rhs := strings.TrimSpace(assign.RHS)
			var blockType string
			inputs := make(map[string]RTLConnection)
			outputs := make(map[string]RTLConnection)
			params := make(map[string]string)

			lhsConn := RTLConnection{
				Signal: assign.LHS.Name,
				Width:  getSignalWidth(&mod, assign.LHS.Name),
			}
			if assign.LHS.Index != nil {
				lhsConn.Index = assign.LHS.Index
				lhsConn.Width = 1
			}
			if assign.LHS.Slice != nil {
				lhsConn.Slice = assign.LHS.Slice
				lhsConn.Width = getSliceWidth(assign.LHS.Slice)
			}
			outputs["Y"] = lhsConn

			// Detect operators
			if strings.HasPrefix(rhs, "~") {
				blockType = "Inverter"
				inputs["A"] = makeConnection(&mod, rhs[1:])
				logicCount++
			} else if strings.Contains(rhs, "&") {
				blockType = "LogicUnit"
				parts := strings.Split(rhs, "&")
				inputs["A"] = makeConnection(&mod, parts[0])
				inputs["B"] = makeConnection(&mod, parts[1])
				params["operator"] = "AND"
				logicCount++
			} else if strings.Contains(rhs, "|") {
				blockType = "LogicUnit"
				parts := strings.Split(rhs, "|")
				inputs["A"] = makeConnection(&mod, parts[0])
				inputs["B"] = makeConnection(&mod, parts[1])
				params["operator"] = "OR"
				logicCount++
			} else if strings.Contains(rhs, "^") {
				blockType = "LogicUnit"
				parts := strings.Split(rhs, "^")
				inputs["A"] = makeConnection(&mod, parts[0])
				inputs["B"] = makeConnection(&mod, parts[1])
				params["operator"] = "XOR"
				logicCount++
			} else if strings.Contains(rhs, "+") {
				blockType = "ArithmeticUnit"
				parts := strings.Split(rhs, "+")
				inputs["A"] = makeConnection(&mod, parts[0])
				inputs["B"] = makeConnection(&mod, parts[1])
				params["operator"] = "ADD"
				arithCount++
			} else if strings.Contains(rhs, "-") {
				blockType = "ArithmeticUnit"
				parts := strings.Split(rhs, "-")
				inputs["A"] = makeConnection(&mod, parts[0])
				inputs["B"] = makeConnection(&mod, parts[1])
				params["operator"] = "SUB"
				arithCount++
			} else if strings.Contains(rhs, "*") {
				blockType = "ArithmeticUnit"
				parts := strings.Split(rhs, "*")
				inputs["A"] = makeConnection(&mod, parts[0])
				inputs["B"] = makeConnection(&mod, parts[1])
				params["operator"] = "MUL"
				arithCount++
			} else if strings.Contains(rhs, "/") {
				blockType = "ArithmeticUnit"
				parts := strings.Split(rhs, "/")
				inputs["A"] = makeConnection(&mod, parts[0])
				inputs["B"] = makeConnection(&mod, parts[1])
				params["operator"] = "DIV"
				arithCount++
			} else if strings.Contains(rhs, "%") {
				blockType = "ArithmeticUnit"
				parts := strings.Split(rhs, "%")
				inputs["A"] = makeConnection(&mod, parts[0])
				inputs["B"] = makeConnection(&mod, parts[1])
				params["operator"] = "MOD"
				arithCount++
			} else {
				blockType = "Buffer"
				inputs["A"] = makeConnection(&mod, rhs)
			}

			connCount += len(inputs) + len(outputs)

			rtlMod.Blocks = append(rtlMod.Blocks, RTLBlock{
				ID:            blockID,
				Type:          blockType,
				Inputs:        inputs,
				Outputs:       outputs,
				Parameters:    params,
				SourceFile:    assign.SourceLocation.FilePath,
				SourceLine:    assign.SourceLocation.Start.Line,
				SourceColumn:  assign.SourceLocation.Start.Column,
				HierarchyPath: hierarchyPath,
			})
		}

		// 3. Always Blocks (Extracting Registers, Counters, FSMs, Decoders, Muxes)
		for _, alwaysBlock := range mod.AlwaysBlocks {
			// Check if it is a sequential block
			isSeq := strings.Contains(alwaysBlock.Sensitivity, "posedge") || strings.Contains(alwaysBlock.Sensitivity, "negedge")

			var clkConn *RTLConnection
			if isSeq {
				clkName := "clk"
				parts := strings.Fields(alwaysBlock.Sensitivity)
				for i, p := range parts {
					if (p == "posedge" || p == "negedge") && i+1 < len(parts) {
						clkName = parts[i+1]
						break
					}
				}
				clkVal := makeConnection(&mod, clkName)
				clkConn = &clkVal
			}

			// Traverse the body statement recursively to extract RTL blocks
			var resetConn *RTLConnection
			var enableConn *RTLConnection

			translateStatement(&mod, &alwaysBlock.Body, clkConn, resetConn, enableConn, &rtlMod.Blocks, &blockCounter, hierarchyPath, &registersCount, &countersCount, &fsmsCount, &decodersCount, &multiplexersCount, &logicCount, &arithCount, &connCount)
		}

		rtlModel.Modules = append(rtlModel.Modules, rtlMod)
	}

	return &rtlModel
}

// GenerateBehavioralRTLReport produces the verification report from the BehavioralRTLModel.
func GenerateBehavioralRTLReport(model *BehavioralRTLModel) string {
	var decodersCount, multiplexersCount, registersCount, countersCount, fsmsCount, arithCount, logicCount, instCount, connCount int

	for _, mod := range model.Modules {
		for _, block := range mod.Blocks {
			connCount += len(block.Inputs) + len(block.Outputs)
			switch block.Type {
			case "Instance":
				instCount++
			case "Multiplexer":
				multiplexersCount++
			case "Decoder":
				decodersCount++
			case "Counter":
				countersCount++
			case "Register":
				registersCount++
			case "ArithmeticUnit":
				arithCount++
			case "LogicUnit", "Inverter":
				logicCount++
			case "FSM":
				fsmsCount++
			}
		}
	}

	var sb strings.Builder
	sb.WriteString("==================================================\n")
	sb.WriteString("SSVISIONLAB BEHAVIORAL RTL VERIFICATION REPORT\n")
	sb.WriteString("==================================================\n")
	sb.WriteString(fmt.Sprintf("Modules Processed:     %d\n", len(model.Modules)))
	sb.WriteString(fmt.Sprintf("RTL Blocks Generated:  %d\n", decodersCount+multiplexersCount+registersCount+countersCount+fsmsCount+arithCount+logicCount+instCount))
	sb.WriteString(fmt.Sprintf("  * Decoders:          %d\n", decodersCount))
	sb.WriteString(fmt.Sprintf("  * Multiplexers:      %d\n", multiplexersCount))
	sb.WriteString(fmt.Sprintf("  * Registers:         %d\n", registersCount))
	sb.WriteString(fmt.Sprintf("  * Counters:          %d\n", countersCount))
	sb.WriteString(fmt.Sprintf("  * FSMs:              %d\n", fsmsCount))
	sb.WriteString(fmt.Sprintf("  * Arithmetic Units:  %d\n", arithCount))
	sb.WriteString(fmt.Sprintf("  * Logic Units:       %d\n", logicCount))
	sb.WriteString(fmt.Sprintf("  * Instances:         %d\n", instCount))
	sb.WriteString(fmt.Sprintf("  * Connections:       %d\n", connCount))
	sb.WriteString("==================================================\n")

	return sb.String()
}

func translateStatement(mod *ElaboratedModule, stmt *Statement, clkConn, resetConn, enableConn *RTLConnection, blocks *[]RTLBlock, blockCounter *int, hierarchyPath string, regC, countC, fsmC, decC, muxC, logC, ariC, connC *int) {
	if stmt == nil {
		return
	}

	switch stmt.Type {
	case StmtBlock:
		for i := range stmt.Statements {
			translateStatement(mod, &stmt.Statements[i], clkConn, resetConn, enableConn, blocks, blockCounter, hierarchyPath, regC, countC, fsmC, decC, muxC, logC, ariC, connC)
		}

	case StmtIf:
		// Check for reset/enable pattern in sequential blocks
		cond := strings.TrimSpace(stmt.Condition)
		if clkConn != nil && resetConn == nil && (strings.Contains(cond, "reset") || strings.Contains(cond, "rst")) {
			rst := makeConnection(mod, cond)
			resetConn = &rst
			// Recurse into branches
			translateStatement(mod, stmt.TrueBranch, clkConn, resetConn, enableConn, blocks, blockCounter, hierarchyPath, regC, countC, fsmC, decC, muxC, logC, ariC, connC)
			translateStatement(mod, stmt.FalseBranch, clkConn, resetConn, enableConn, blocks, blockCounter, hierarchyPath, regC, countC, fsmC, decC, muxC, logC, ariC, connC)
			return
		}

		if clkConn != nil && enableConn == nil && (strings.Contains(cond, "enable") || strings.Contains(cond, "en")) {
			en := makeConnection(mod, cond)
			enableConn = &en
			translateStatement(mod, stmt.TrueBranch, clkConn, resetConn, enableConn, blocks, blockCounter, hierarchyPath, regC, countC, fsmC, decC, muxC, logC, ariC, connC)
			translateStatement(mod, stmt.FalseBranch, clkConn, resetConn, enableConn, blocks, blockCounter, hierarchyPath, regC, countC, fsmC, decC, muxC, logC, ariC, connC)
			return
		}

		// Otherwise, this is a Multiplexer block!
		muxID := fmt.Sprintf("mux_%d", *blockCounter)
		*blockCounter++
		*muxC++

		inputs := make(map[string]RTLConnection)
		outputs := make(map[string]RTLConnection)

		inputs["sel"] = makeConnection(mod, stmt.Condition)
		*connC++

		// Find what signal is assigned in this branch to connect as output
		outSigName := "out"
		if stmt.TrueBranch != nil {
			if assignStmt := findFirstAssignment(stmt.TrueBranch); assignStmt != nil && assignStmt.LHS != nil {
				outSigName = assignStmt.LHS.Name
				lhsConn := RTLConnection{
					Signal: outSigName,
					Width:  getSignalWidth(mod, outSigName),
				}
				if assignStmt.LHS.Index != nil {
					lhsConn.Index = assignStmt.LHS.Index
					lhsConn.Width = 1
				}
				if assignStmt.LHS.Slice != nil {
					lhsConn.Slice = assignStmt.LHS.Slice
					lhsConn.Width = getSliceWidth(assignStmt.LHS.Slice)
				}
				outputs["Y"] = lhsConn
				*connC++
			}
		}

		// True branch expression -> in1
		if stmt.TrueBranch != nil {
			if assignStmt := findFirstAssignment(stmt.TrueBranch); assignStmt != nil {
				inputs["in1"] = makeConnection(mod, assignStmt.RHS)
				*connC++
			} else {
				// Nested true branch
				translateStatement(mod, stmt.TrueBranch, clkConn, resetConn, enableConn, blocks, blockCounter, hierarchyPath, regC, countC, fsmC, decC, muxC, logC, ariC, connC)
			}
		}
		// False branch expression -> in0
		if stmt.FalseBranch != nil {
			if assignStmt := findFirstAssignment(stmt.FalseBranch); assignStmt != nil {
				inputs["in0"] = makeConnection(mod, assignStmt.RHS)
				*connC++
			} else {
				// Nested false branch
				translateStatement(mod, stmt.FalseBranch, clkConn, resetConn, enableConn, blocks, blockCounter, hierarchyPath, regC, countC, fsmC, decC, muxC, logC, ariC, connC)
			}
		}

		*blocks = append(*blocks, RTLBlock{
			ID:            muxID,
			Type:          "Multiplexer",
			Inputs:        inputs,
			Outputs:       outputs,
			SourceFile:    stmt.SourceLocation.FilePath,
			SourceLine:    stmt.SourceLocation.Start.Line,
			SourceColumn:  stmt.SourceLocation.Start.Column,
			HierarchyPath: hierarchyPath,
		})

	case StmtCase:
		// Check if selector is "state" -> Finite State Machine!
		sel := strings.TrimSpace(stmt.Selector)
		if strings.Contains(sel, "state") {
			*fsmC++
			fsmID := "fsm_state"
			inputs := make(map[string]RTLConnection)
			outputs := make(map[string]RTLConnection)
			params := make(map[string]string)

			resolvedClk := clkConn
			if resolvedClk == nil {
				for _, p := range mod.Ports {
					if p.Name == "clk" || p.Name == "clock" {
						c := makeConnection(mod, p.Name)
						resolvedClk = &c
						break
					}
				}
			}
			resolvedReset := resetConn
			if resolvedReset == nil {
				for _, p := range mod.Ports {
					if p.Name == "rst" || p.Name == "reset" {
						r := makeConnection(mod, p.Name)
						resolvedReset = &r
						break
					}
				}
			}

			if resolvedClk != nil {
				inputs["clk"] = *resolvedClk
				*connC++
			}
			if resolvedReset != nil {
				inputs["reset"] = *resolvedReset
				*connC++
			}
			outputs["state"] = makeConnection(mod, sel)
			*connC++

			// Extract states and transition strings
			var states []string
			var transitions []string
			for _, item := range stmt.CaseItems {
				for _, val := range item.Values {
					states = append(states, val)
					// Look for next_state assignment
					if nextAssign := findAssignmentTo(item.Body, "next_state"); nextAssign != "" {
						transitions = append(transitions, fmt.Sprintf("%s -> %s", val, nextAssign))
					}
				}
			}

			params["states"] = strings.Join(states, ", ")
			params["transitions"] = strings.Join(transitions, "; ")

			*blocks = append(*blocks, RTLBlock{
				ID:            fsmID,
				Type:          "FSM",
				Inputs:        inputs,
				Outputs:       outputs,
				Parameters:    params,
				SourceFile:    stmt.SourceLocation.FilePath,
				SourceLine:    stmt.SourceLocation.Start.Line,
				SourceColumn:  stmt.SourceLocation.Start.Column,
				HierarchyPath: hierarchyPath,
			})
			return
		}

		// Otherwise, it is a Decoder!
		decID := fmt.Sprintf("dec_%d", *blockCounter)
		*blockCounter++
		*decC++

		inputs := make(map[string]RTLConnection)
		outputs := make(map[string]RTLConnection)
		params := make(map[string]string)

		inputs["sel"] = makeConnection(mod, stmt.Selector)
		*connC++

		// Gather outputs and case items mapping
		var caseMap []string
		outSigName := "out"
		caseItemsCountVal := 0
		for _, item := range stmt.CaseItems {
			caseItemsCountVal += len(item.Values)
			if assignStmt := findFirstAssignment(&item.Body); assignStmt != nil && assignStmt.LHS != nil {
				outSigName = assignStmt.LHS.Name
				lhsConn := RTLConnection{
					Signal: outSigName,
					Width:  getSignalWidth(mod, outSigName),
				}
				if assignStmt.LHS.Index != nil {
					lhsConn.Index = assignStmt.LHS.Index
					lhsConn.Width = 1
				}
				if assignStmt.LHS.Slice != nil {
					lhsConn.Slice = assignStmt.LHS.Slice
					lhsConn.Width = getSliceWidth(assignStmt.LHS.Slice)
				}
				outputs["Y"] = lhsConn
				*connC++

				caseMap = append(caseMap, fmt.Sprintf("%s:%s", strings.Join(item.Values, ","), assignStmt.RHS))
			}
		}
		params["decoding_table"] = strings.Join(caseMap, "; ")

		// Print traversal log
		fmt.Println("\nAlways Block")
		fmt.Println("↓")
		fmt.Println("Case Statement")
		fmt.Printf("Selector : %s\n", stmt.Selector)
		fmt.Printf("Output : %s\n", outSigName)
		fmt.Printf("Case Items : %d\n", caseItemsCountVal)
		fmt.Println("↓")
		fmt.Println("Generated RTL Block")
		fmt.Println("Type : Decoder")
		fmt.Printf("Inputs : %s\n", stmt.Selector)
		fmt.Printf("Outputs : %s\n", outSigName)

		*blocks = append(*blocks, RTLBlock{
			ID:            decID,
			Type:          "Decoder",
			Inputs:        inputs,
			Outputs:       outputs,
			Parameters:    params,
			SourceFile:    stmt.SourceLocation.FilePath,
			SourceLine:    stmt.SourceLocation.Start.Line,
			SourceColumn:  stmt.SourceLocation.Start.Column,
			HierarchyPath: hierarchyPath,
		})

	case StmtAssign:
		lhsName := stmt.LHS.Name
		rhs := strings.TrimSpace(stmt.RHS)

		// If this signal is driven by a Decoder inside this module, do not generate any block for it
		if hasDecoderForSignal(mod, lhsName) {
			return
		}

		// Check for Counter Pattern, e.g. count <= count + 1
		isCounter := false
		isUpDown := "UP"
		if strings.Contains(rhs, lhsName) && (strings.Contains(rhs, "+") || strings.Contains(rhs, "-")) {
			isCounter = true
			if strings.Contains(rhs, "-") {
				isUpDown = "DOWN"
			}
		}

		inputs := make(map[string]RTLConnection)
		outputs := make(map[string]RTLConnection)
		params := make(map[string]string)

		if clkConn != nil {
			inputs["clk"] = *clkConn
			*connC++
		}
		if resetConn != nil {
			inputs["reset"] = *resetConn
			*connC++
		}
		if enableConn != nil {
			inputs["enable"] = *enableConn
			*connC++
		}

		lhsConn := RTLConnection{
			Signal: lhsName,
			Width:  getSignalWidth(mod, lhsName),
		}
		if stmt.LHS.Index != nil {
			lhsConn.Index = stmt.LHS.Index
			lhsConn.Width = 1
		}
		if stmt.LHS.Slice != nil {
			lhsConn.Slice = stmt.LHS.Slice
			lhsConn.Width = getSliceWidth(stmt.LHS.Slice)
		}

		if isCounter {
			*countC++
			outputs["q"] = lhsConn
			*connC++

			params["direction"] = isUpDown
			params["width"] = strconv.Itoa(lhsConn.Width)

			*blocks = append(*blocks, RTLBlock{
				ID:            fmt.Sprintf("counter_%s", lhsName),
				Type:          "Counter",
				Inputs:        inputs,
				Outputs:       outputs,
				Parameters:    params,
				SourceFile:    stmt.SourceLocation.FilePath,
				SourceLine:    stmt.SourceLocation.Start.Line,
				SourceColumn:  stmt.SourceLocation.Start.Column,
				HierarchyPath: hierarchyPath,
			})
		} else {
			// Register block
			*regC++
			inputs["d"] = makeConnection(mod, rhs)
			*connC++
			outputs["q"] = lhsConn
			*connC++

			params["width"] = strconv.Itoa(lhsConn.Width)

			*blocks = append(*blocks, RTLBlock{
				ID:            fmt.Sprintf("reg_%s", lhsName),
				Type:          "Register",
				Inputs:        inputs,
				Outputs:       outputs,
				Parameters:    params,
				SourceFile:    stmt.SourceLocation.FilePath,
				SourceLine:    stmt.SourceLocation.Start.Line,
				SourceColumn:  stmt.SourceLocation.Start.Column,
				HierarchyPath: hierarchyPath,
			})
		}
	}
}

func findModuleInDesign(model *ElaboratedDesignModel, name string) *ElaboratedModule {
	for i := range model.Modules {
		if model.Modules[i].Name == name {
			return &model.Modules[i]
		}
	}
	return nil
}

func getSignalWidth(mod *ElaboratedModule, name string) int {
	for _, p := range mod.Ports {
		if p.Name == name {
			return p.Width
		}
	}
	for _, s := range mod.Signals {
		if s.Name == name {
			return s.Width
		}
	}
	return 1
}

func getSliceWidth(slice *SliceRange) int {
	msb, err1 := strconv.Atoi(slice.MSB)
	lsb, err2 := strconv.Atoi(slice.LSB)
	if err1 == nil && err2 == nil {
		return int(math.Abs(float64(msb-lsb))) + 1
	}
	return 1
}

func makeConnection(mod *ElaboratedModule, expr string) RTLConnection {
	expr = strings.TrimSpace(expr)
	if expr == "" {
		return RTLConnection{Signal: "", Width: 1}
	}
	// Check if it's a binary constant, e.g., 4'b1010
	if strings.Contains(expr, "'") {
		parts := strings.Split(expr, "'")
		if len(parts) == 2 {
			w, err := strconv.Atoi(parts[0])
			if err == nil {
				return RTLConnection{Signal: expr, Width: w}
			}
		}
		return RTLConnection{Signal: expr, Width: 1}
	}
	// Check if it's a decimal number
	if _, err := strconv.Atoi(expr); err == nil {
		return RTLConnection{Signal: expr, Width: 32}
	}
	// Check if it has brackets
	if strings.HasSuffix(expr, "]") {
		idx := strings.Index(expr, "[")
		if idx != -1 {
			name := strings.TrimSpace(expr[:idx])
			inner := expr[idx+1 : len(expr)-1]
			inner = strings.ReplaceAll(inner, " ", "")
			if strings.Contains(inner, ":") {
				parts := strings.Split(inner, ":")
				w := 1
				msbVal, err1 := strconv.Atoi(parts[0])
				lsbVal, err2 := strconv.Atoi(parts[1])
				if err1 == nil && err2 == nil {
					w = int(math.Abs(float64(msbVal-lsbVal))) + 1
				}
				return RTLConnection{
					Signal: name,
					Width:  w,
					Slice:  &SliceRange{MSB: parts[0], LSB: parts[1]},
				}
			} else {
				return RTLConnection{
					Signal: name,
					Width:  1,
					Index:  &inner,
				}
			}
		}
	}
	// Simple identifier
	return RTLConnection{
		Signal: expr,
		Width:  getSignalWidth(mod, expr),
	}
}

func findFirstAssignment(stmt *Statement) *Statement {
	if stmt == nil {
		return nil
	}
	if stmt.Type == StmtAssign {
		return stmt
	}
	if stmt.Type == StmtBlock {
		for i := range stmt.Statements {
			if res := findFirstAssignment(&stmt.Statements[i]); res != nil {
				return res
			}
		}
	}
	if stmt.Type == StmtIf {
		if res := findFirstAssignment(stmt.TrueBranch); res != nil {
			return res
		}
		if res := findFirstAssignment(stmt.FalseBranch); res != nil {
			return res
		}
	}
	return nil
}

func findAssignmentTo(stmt Statement, varName string) string {
	if stmt.Type == StmtAssign && stmt.LHS != nil && stmt.LHS.Name == varName {
		return stmt.RHS
	}
	if stmt.Type == StmtBlock {
		for i := range stmt.Statements {
			if res := findAssignmentTo(stmt.Statements[i], varName); res != "" {
				return res
			}
		}
	}
	if stmt.Type == StmtIf {
		if res := findAssignmentTo(*stmt.TrueBranch, varName); res != "" {
			return res
		}
		if stmt.FalseBranch != nil {
			if res := findAssignmentTo(*stmt.FalseBranch, varName); res != "" {
				return res
			}
		}
	}
	return ""
}

func hasDecoderForSignal(mod *ElaboratedModule, signalName string) bool {
	for _, ab := range mod.AlwaysBlocks {
		if hasDecoderInStatement(&ab.Body, signalName) {
			return true
		}
	}
	return false
}

func hasDecoderInStatement(stmt *Statement, signalName string) bool {
	if stmt == nil {
		return false
	}
	if stmt.Type == StmtCase {
		sel := strings.TrimSpace(stmt.Selector)
		if !strings.Contains(sel, "state") {
			for _, item := range stmt.CaseItems {
				if assignStmt := findFirstAssignment(&item.Body); assignStmt != nil && assignStmt.LHS != nil {
					if assignStmt.LHS.Name == signalName {
						return true
					}
				}
			}
		}
	}
	for _, sub := range stmt.Statements {
		if hasDecoderInStatement(&sub, signalName) {
			return true
		}
	}
	if stmt.TrueBranch != nil && hasDecoderInStatement(stmt.TrueBranch, signalName) {
		return true
	}
	if stmt.FalseBranch != nil && hasDecoderInStatement(stmt.FalseBranch, signalName) {
		return true
	}
	for _, item := range stmt.CaseItems {
		if hasDecoderInStatement(&item.Body, signalName) {
			return true
		}
	}
	if stmt.DefaultBranch != nil && hasDecoderInStatement(stmt.DefaultBranch, signalName) {
		return true
	}
	return false
}
