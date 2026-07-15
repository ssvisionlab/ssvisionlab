package parser

import (
	"fmt"
	"strconv"
	"strings"
)

// ElaborateSource parses the Verilog code string and returns the elaborated module model.
// This preserves compatibility with the unit tests.
func ElaborateSource(code, filePath string) (*ElaboratedDesignModel, error) {
	lexer := NewLexer(code, filePath)
	parser := NewParser(lexer)
	ast, err := parser.ParseDesign()
	if err != nil {
		return nil, err
	}
	return Elaborate(ast)
}

// Elaborate receives the raw AST and resolves port/signal widths, sensitivity lists, and bitMetadata, returning ElaboratedDesignModel.
func Elaborate(ast *AST) (*ElaboratedDesignModel, error) {
	if ast == nil {
		return nil, fmt.Errorf("nil ast provided for elaboration")
	}

	var elabModel ElaboratedDesignModel
	elabModel.Modules = make([]ElaboratedModule, len(ast.Modules))

	for mIdx, astMod := range ast.Modules {
		elabMod := astMod // shallow copy

		// 1. Resolve ports
		elabMod.Ports = make([]Port, len(astMod.Ports))
		for pIdx, p := range astMod.Ports {
			elabPort := p
			// Resolve width
			msb, err1 := strconv.Atoi(p.MSB)
			lsb, err2 := strconv.Atoi(p.LSB)
			if err1 == nil && err2 == nil {
				elabPort.Width = abs(msb-lsb) + 1
			} else {
				elabPort.Width = 1
			}
			elabMod.Ports[pIdx] = elabPort
		}

		// 2. Resolve signals
		elabMod.Signals = make([]Signal, len(astMod.Signals))
		for sIdx, s := range astMod.Signals {
			elabSig := s
			// Resolve width
			msb, err1 := strconv.Atoi(s.MSB)
			lsb, err2 := strconv.Atoi(s.LSB)
			if err1 == nil && err2 == nil {
				elabSig.Width = abs(msb-lsb) + 1
			} else {
				elabSig.Width = 1
			}
			// Generate bitMetadata
			elabSig.BitMetadata = generateBitMetadata(elabSig.Width, s.MSB, s.LSB)
			elabMod.Signals[sIdx] = elabSig
		}

		// 3. Resolve always block sensitivities
		elabMod.AlwaysBlocks = make([]AlwaysBlock, len(astMod.AlwaysBlocks))
		for aIdx, ab := range astMod.AlwaysBlocks {
			elabBlock := ab
			// Resolve sensitivity
			elabBlock.Sensitivity = ab.ParsedSensitivity
			if elabBlock.Sensitivity == "" {
				elabBlock.Sensitivity = "*"
			}
			elabMod.AlwaysBlocks[aIdx] = elabBlock
		}

		elabModel.Modules[mIdx] = elabMod
	}

	return &elabModel, nil
}

// GenerateVerificationReport creates a summary report of the preserved HDL constructs in the model.
func GenerateVerificationReport(model *ElaboratedDesignModel) string {
	var alwaysCount, caseCount, ifCount, paramCount, instCount, busCount int

	var details []string

	for _, mod := range model.Modules {
		alwaysCount += len(mod.AlwaysBlocks)
		paramCount += len(mod.Parameters) + len(mod.LocalParams)
		instCount += len(mod.Instances)

		modBuses := 0
		for _, sig := range mod.Signals {
			if sig.Width > 1 {
				busCount++
				modBuses++
			}
		}

		modCases := 0
		modIfs := 0
		for _, block := range mod.AlwaysBlocks {
			cases, ifs := countStatements(&block.Body)
			caseCount += cases
			ifCount += ifs
			modCases += cases
			modIfs += ifs
		}

		for _, gen := range mod.GenerateBlocks {
			for _, stmt := range gen.Body {
				cases, ifs := countStatements(&stmt)
				caseCount += cases
				ifCount += ifs
				modCases += cases
				modIfs += ifs
			}
		}

		details = append(details, fmt.Sprintf("- Module: %s\n  * Always Blocks: %d\n  * Case Statements: %d\n  * If Statements: %d\n  * Parameters: %d\n  * Instances: %d\n  * Bus Signals: %d",
			mod.Name, len(mod.AlwaysBlocks), modCases, modIfs, len(mod.Parameters)+len(mod.LocalParams), len(mod.Instances), modBuses))
	}

	var sb strings.Builder
	sb.WriteString("==================================================\n")
	sb.WriteString("SSVISIONLAB ELABORATION VERIFICATION REPORT\n")
	sb.WriteString("==================================================\n")
	sb.WriteString(fmt.Sprintf("Always Blocks Preserved:   %d\n", alwaysCount))
	sb.WriteString(fmt.Sprintf("Case Statements Preserved: %d\n", caseCount))
	sb.WriteString(fmt.Sprintf("If Statements Preserved:   %d\n", ifCount))
	sb.WriteString(fmt.Sprintf("Parameters Preserved:      %d\n", paramCount))
	sb.WriteString(fmt.Sprintf("Instances Preserved:       %d\n", instCount))
	sb.WriteString(fmt.Sprintf("Bus Metadata Preserved:    %d\n", busCount))
	sb.WriteString("==================================================\n")
	sb.WriteString("Detailed Module Breakdown:\n")
	sb.WriteString(strings.Join(details, "\n") + "\n")
	sb.WriteString("==================================================\n")

	return sb.String()
}

func countStatements(stmt *Statement) (cases, ifs int) {
	if stmt == nil {
		return
	}
	switch stmt.Type {
	case StmtIf:
		ifs++
		if stmt.TrueBranch != nil {
			c, i := countStatements(stmt.TrueBranch)
			cases += c
			ifs += i
		}
		if stmt.FalseBranch != nil {
			c, i := countStatements(stmt.FalseBranch)
			cases += c
			ifs += i
		}
	case StmtCase:
		cases++
		for _, item := range stmt.CaseItems {
			c, i := countStatements(&item.Body)
			cases += c
			ifs += i
		}
		if stmt.DefaultBranch != nil {
			c, i := countStatements(stmt.DefaultBranch)
			cases += c
			ifs += i
		}
	case StmtBlock:
		for _, sub := range stmt.Statements {
			c, i := countStatements(&sub)
			cases += c
			ifs += i
		}
	case StmtFor, StmtWhile, StmtRepeat:
		if stmt.TrueBranch != nil {
			c, i := countStatements(stmt.TrueBranch)
			cases += c
			ifs += i
		}
	}
	return
}
