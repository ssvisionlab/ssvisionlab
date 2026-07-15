package parser

import (
	"fmt"
	"strconv"
	"strings"
	"unicode"
)

// TokenType represents the category of a lexical token.
type TokenType string

const (
	TokEOF         TokenType = "EOF"
	TokError       TokenType = "Error"
	TokIdentifier  TokenType = "Identifier"
	TokNumber      TokenType = "Number"
	TokKeyword     TokenType = "Keyword"
	TokOperator    TokenType = "Operator"
	TokPunctuation TokenType = "Punctuation"
	TokString      TokenType = "String"
)

// Token represents a scanned token with source position.
type Token struct {
	Type     TokenType
	Value    string
	Line     int
	Col      int
	EndLine  int
	EndCol   int
}

// Lexer tokenizes the Verilog source code.
type Lexer struct {
	source   string
	filePath string
	pos      int
	line     int
	col      int
}

func NewLexer(source, filePath string) *Lexer {
	return &Lexer{
		source:   source,
		filePath: filePath,
		pos:      0,
		line:     1,
		col:      1,
	}
}

func (l *Lexer) peek() byte {
	if l.pos >= len(l.source) {
		return 0
	}
	return l.source[l.pos]
}

func (l *Lexer) peekN(n int) byte {
	if l.pos+n >= len(l.source) {
		return 0
	}
	return l.source[l.pos+n]
}

func (l *Lexer) consume() byte {
	if l.pos >= len(l.source) {
		return 0
	}
	ch := l.source[l.pos]
	l.pos++
	if ch == '\n' {
		l.line++
		l.col = 1
	} else {
		l.col++
	}
	return ch
}

func (l *Lexer) skipWhitespaceAndComments() {
	for {
		ch := l.peek()
		if ch == 0 {
			break
		}
		if unicode.IsSpace(rune(ch)) {
			l.consume()
			continue
		}
		// Check for line comment
		if ch == '/' && l.peekN(1) == '/' {
			l.consume()
			l.consume()
			for l.peek() != '\n' && l.peek() != 0 {
				l.consume()
			}
			continue
		}
		// Check for block comment
		if ch == '/' && l.peekN(1) == '*' {
			l.consume()
			l.consume()
			for {
				curr := l.peek()
				if curr == 0 {
					break
				}
				if curr == '*' && l.peekN(1) == '/' {
					l.consume()
					l.consume()
					break
				}
				l.consume()
			}
			continue
		}
		// Check for attributes (* keep *)
		if ch == '(' && l.peekN(1) == '*' {
			isAttrib := true
			offset := 2
			for {
				nextCh := l.peekN(offset)
				if nextCh == 0 {
					break
				}
				if nextCh == ' ' || nextCh == '\t' || nextCh == '\n' || nextCh == '\r' {
					offset++
					continue
				}
				if nextCh == ')' {
					isAttrib = false
				}
				break
			}
			if isAttrib {
				l.consume()
				l.consume()
				for {
					curr := l.peek()
					if curr == 0 {
						break
					}
					if curr == '*' && l.peekN(1) == ')' {
						l.consume()
						l.consume()
						break
					}
					l.consume()
				}
				continue
			}
		}
		// Check for compiler directives starting with `
		if ch == '`' {
			l.consume()
			for l.peek() != '\n' && l.peek() != 0 {
				l.consume()
			}
			continue
		}
		break
	}
}

func (l *Lexer) NextToken() Token {
	l.skipWhitespaceAndComments()

	startLine := l.line
	startCol := l.col

	ch := l.peek()
	if ch == 0 {
		return Token{Type: TokEOF, Value: "", Line: startLine, Col: startCol, EndLine: startLine, EndCol: startCol}
	}

	// String literal
	if ch == '"' {
		l.consume() // "
		var sb strings.Builder
		for {
			curr := l.peek()
			if curr == 0 || curr == '"' {
				break
			}
			if curr == '\\' {
				sb.WriteByte(l.consume())
			}
			sb.WriteByte(l.consume())
		}
		if l.peek() == '"' {
			l.consume()
		}
		return Token{Type: TokString, Value: sb.String(), Line: startLine, Col: startCol, EndLine: l.line, EndCol: l.col}
	}

	// Operators and Punctuation
	// Check multi-character operators first
	if (ch == '<' && l.peekN(1) == '=') || (ch == '>' && l.peekN(1) == '=') || (ch == '=' && l.peekN(1) == '=') || (ch == '!' && l.peekN(1) == '=') {
		op := string([]byte{l.consume(), l.consume()})
		return Token{Type: TokOperator, Value: op, Line: startLine, Col: startCol, EndLine: l.line, EndCol: l.col}
	}

	// Single char punctuation or operator
	puncs := ";,()[]{}#@?:"
	if strings.ContainsRune(puncs, rune(ch)) {
		val := string([]byte{l.consume()})
		return Token{Type: TokPunctuation, Value: val, Line: startLine, Col: startCol, EndLine: l.line, EndCol: l.col}
	}

	ops := "=+-*/&|^~!<>"
	if strings.ContainsRune(ops, rune(ch)) {
		val := string([]byte{l.consume()})
		return Token{Type: TokOperator, Value: val, Line: startLine, Col: startCol, EndLine: l.line, EndCol: l.col}
	}

	// Numbers (supporting Verilog literals like 4'b1010, 8'd12, etc.)
	if unicode.IsDigit(rune(ch)) {
		var sb strings.Builder
		for unicode.IsDigit(rune(l.peek())) {
			sb.WriteByte(l.consume())
		}
		// Check for Verilog sized/based literal, e.g. 4'b1010
		if l.peek() == '\'' {
			sb.WriteByte(l.consume()) // '
			base := l.peek()
			if base == 'b' || base == 'd' || base == 'h' || base == 'o' || base == 'B' || base == 'D' || base == 'H' || base == 'O' {
				sb.WriteByte(l.consume()) // base specifier
				for isBaseChar(l.peek(), base) {
					sb.WriteByte(l.consume())
				}
			}
		}
		return Token{Type: TokNumber, Value: sb.String(), Line: startLine, Col: startCol, EndLine: l.line, EndCol: l.col}
	}

	// Unsized Verilog base literals, e.g. 'b1010
	if ch == '\'' {
		var sb strings.Builder
		sb.WriteByte(l.consume()) // '
		base := l.peek()
		if base == 'b' || base == 'd' || base == 'h' || base == 'o' || base == 'B' || base == 'D' || base == 'H' || base == 'O' {
			sb.WriteByte(l.consume()) // base specifier
			for isBaseChar(l.peek(), base) {
				sb.WriteByte(l.consume())
			}
		}
		return Token{Type: TokNumber, Value: sb.String(), Line: startLine, Col: startCol, EndLine: l.line, EndCol: l.col}
	}

	// Identifiers and Keywords
	if ch == '_' || unicode.IsLetter(rune(ch)) || ch == '\\' {
		var sb strings.Builder
		sb.WriteByte(l.consume())
		// SystemVerilog identifiers can contain digits, letters, underscores, dollar signs (for system tasks, but we don't treat $ as identifier unless needed)
		for {
			curr := l.peek()
			if curr == '_' || curr == '$' || unicode.IsLetter(rune(curr)) || unicode.IsDigit(rune(curr)) {
				sb.WriteByte(l.consume())
			} else {
				break
			}
		}
		val := sb.String()
		if isKeyword(val) {
			return Token{Type: TokKeyword, Value: val, Line: startLine, Col: startCol, EndLine: l.line, EndCol: l.col}
		}
		return Token{Type: TokIdentifier, Value: val, Line: startLine, Col: startCol, EndLine: l.line, EndCol: l.col}
	}

	// Unknown character error
	val := string([]byte{l.consume()})
	return Token{Type: TokError, Value: val, Line: startLine, Col: startCol, EndLine: l.line, EndCol: l.col}
}

func isBaseChar(ch byte, base byte) bool {
	chLower := unicode.ToLower(rune(ch))
	baseLower := unicode.ToLower(rune(base))
	if ch == '_' || ch == 'x' || ch == 'z' || ch == 'X' || ch == 'Z' || ch == '?' {
		return true
	}
	switch baseLower {
	case 'b':
		return ch == '0' || ch == '1'
	case 'o':
		return ch >= '0' && ch <= '7'
	case 'd':
		return unicode.IsDigit(rune(ch))
	case 'h':
		return unicode.IsDigit(rune(ch)) || (chLower >= 'a' && chLower <= 'f')
	}
	return false
}

func isKeyword(val string) bool {
	keywords := map[string]bool{
		"module":       true,
		"endmodule":    true,
		"input":        true,
		"output":       true,
		"inout":        true,
		"wire":         true,
		"reg":          true,
		"logic":        true,
		"integer":      true,
		"parameter":    true,
		"localparam":   true,
		"assign":       true,
		"always":       true,
		"always_comb":  true,
		"always_ff":    true,
		"always_latch": true,
		"begin":        true,
		"end":          true,
		"if":           true,
		"else":         true,
		"case":         true,
		"casez":        true,
		"casex":        true,
		"endcase":      true,
		"for":          true,
		"while":        true,
		"repeat":       true,
		"generate":     true,
		"endgenerate":  true,
		"posedge":      true,
		"negedge":      true,
		"or":           true,
		"default":      true,
		"initial":      true,
	}
	return keywords[val]
}

// Parser parses Verilog token stream into ast structures.
type Parser struct {
	lexer    *Lexer
	tokens   []Token
	pos      int
	filePath string
}

func NewParser(lexer *Lexer) *Parser {
	// Pre-scan all tokens to make parsing simple
	var tokens []Token
	for {
		tok := lexer.NextToken()
		tokens = append(tokens, tok)
		if tok.Type == TokEOF {
			break
		}
	}
	return &Parser{
		lexer:    lexer,
		tokens:   tokens,
		pos:      0,
		filePath: lexer.filePath,
	}
}

func (p *Parser) peek() Token {
	if p.pos >= len(p.tokens) {
		return Token{Type: TokEOF, Value: "", Line: p.lexer.line, Col: p.lexer.col}
	}
	return p.tokens[p.pos]
}

func (p *Parser) peekN(n int) Token {
	if p.pos+n >= len(p.tokens) {
		return Token{Type: TokEOF, Value: "", Line: p.lexer.line, Col: p.lexer.col}
	}
	return p.tokens[p.pos+n]
}

func (p *Parser) consume() Token {
	tok := p.peek()
	if p.pos < len(p.tokens) {
		p.pos++
	}
	return tok
}

func (p *Parser) expect(expected string) (Token, error) {
	tok := p.peek()
	if tok.Value != expected {
		return tok, fmt.Errorf("%s:%d:%d: expected '%s', got '%s'", p.filePath, tok.Line, tok.Col, expected, tok.Value)
	}
	return p.consume(), nil
}

func (p *Parser) expectType(expected TokenType) (Token, error) {
	tok := p.peek()
	if tok.Type != expected {
		return tok, fmt.Errorf("%s:%d:%d: expected token type %s, got %s ('%s')", p.filePath, tok.Line, tok.Col, expected, tok.Type, tok.Value)
	}
	return p.consume(), nil
}

func (p *Parser) makeLoc(start, end Token) SourceLocation {
	return SourceLocation{
		FilePath: p.filePath,
		Start:    Position{Line: start.Line, Column: start.Col},
		End:      Position{Line: end.EndLine, Column: end.EndCol},
	}
}

func (p *Parser) ParseDesign() (*ElaboratedDesignModel, error) {
	var model ElaboratedDesignModel
	model.Modules = []ElaboratedModule{}

	for p.peek().Type != TokEOF {
		tok := p.peek()
		if tok.Value == "module" {
			mod, err := p.parseModule()
			if err != nil {
				// To be resilient, we scan until endmodule on error and continue
				for p.peek().Type != TokEOF && p.peek().Value != "endmodule" {
					p.consume()
				}
				if p.peek().Value == "endmodule" {
					p.consume()
				}
				continue
			}
			model.Modules = append(model.Modules, *mod)
		} else {
			p.consume() // skip non-module top-level elements like initial, functions, etc.
		}
	}
	return &model, nil
}

func (p *Parser) parseModule() (*ElaboratedModule, error) {
	startTok := p.peek()
	_, err := p.expect("module")
	if err != nil {
		return nil, err
	}

	nameTok, err := p.expectType(TokIdentifier)
	if err != nil {
		return nil, err
	}

	mod := &ElaboratedModule{
		Name:           nameTok.Value,
		Ports:          []Port{},
		Signals:        []Signal{},
		Parameters:     []Parameter{},
		LocalParams:    []LocalParam{},
		Assignments:    []Assignment{},
		AlwaysBlocks:   []AlwaysBlock{},
		Instances:      []ModuleInstance{},
		GenerateBlocks: []GenerateBlock{},
	}

	// Check for module parameters in header: module top #(parameter MY_PARAM = 8) (...)
	if p.peek().Value == "#" {
		p.consume() // #
		_, _ = p.expect("(")
		for p.peek().Value != ")" && p.peek().Type != TokEOF {
			if p.peek().Value == "parameter" || p.peek().Value == "localparam" {
				isLocal := p.peek().Value == "localparam"
				p.consume()
				// Type or range might exist
				_ = p.skipTypeAndRange()
				paramNameTok, err := p.expectType(TokIdentifier)
				if err == nil {
					_, _ = p.expect("=")
					valStr := p.parseExpressionString()
					loc := p.makeLoc(paramNameTok, p.peek())
					if isLocal {
						mod.LocalParams = append(mod.LocalParams, LocalParam{Name: paramNameTok.Value, Value: valStr, SourceLocation: loc})
					} else {
						mod.Parameters = append(mod.Parameters, Parameter{Name: paramNameTok.Value, Value: valStr, SourceLocation: loc})
					}
				}
			} else {
				p.consume()
			}
			if p.peek().Value == "," {
				p.consume()
			}
		}
		_, _ = p.expect(")")
	}

	// Module port list block
	if p.peek().Value == "(" {
		p.consume() // (
		// Parse ANSI style port list
		for p.peek().Value != ")" && p.peek().Type != TokEOF {
			if isDirection(p.peek().Value) {
				dir := p.peek().Value
				p.consume()
				var portType string = "wire"
				if p.peek().Value == "reg" || p.peek().Value == "logic" || p.peek().Value == "wire" {
					portType = p.peek().Value
					p.consume()
				}
				// Parse range [MSB:LSB]
				width := 1
				msbStr := "0"
				lsbStr := "0"
				if p.peek().Value == "[" {
					width, msbStr, lsbStr = p.parseRange()
				}
				portNameTok, err := p.expectType(TokIdentifier)
				if err == nil {
					loc := p.makeLoc(portNameTok, portNameTok)
					mod.Ports = append(mod.Ports, Port{
						Name:           portNameTok.Value,
						Direction:      dir,
						Type:           portType,
						Width:          width,
						MSB:            msbStr,
						LSB:            lsbStr,
						SourceLocation: loc,
					})
					// ANSI ports are also implicit signals
					mod.Signals = append(mod.Signals, Signal{
						Name:           portNameTok.Value,
						Type:           portType,
						Width:          width,
						MSB:            msbStr,
						LSB:            lsbStr,
						BitMetadata:    generateBitMetadata(width, msbStr, lsbStr),
						SourceLocation: loc,
					})
				}
			} else if p.peek().Type == TokIdentifier {
				// Non-ANSI port reference in header, e.g. top(clk, sw)
				portNameTok := p.consume()
				loc := p.makeLoc(portNameTok, portNameTok)
				mod.Ports = append(mod.Ports, Port{
					Name:           portNameTok.Value,
					Direction:      "unknown", // filled in module body
					Type:           "wire",
					Width:          1,
					MSB:            "0",
					LSB:            "0",
					SourceLocation: loc,
				})
			} else {
				p.consume()
			}
			if p.peek().Value == "," {
				p.consume()
			}
		}
		_, _ = p.expect(")")
	}

	_, _ = p.expect(";")

	// Parse module body items
	for p.peek().Value != "endmodule" && p.peek().Type != TokEOF {
		tok := p.peek()
		switch tok.Value {
		case "input", "output", "inout":
			// Non-ANSI port definition
			dir := p.consume().Value
			var portType string = "wire"
			if p.peek().Value == "reg" || p.peek().Value == "logic" || p.peek().Value == "wire" {
				portType = p.peek().Value
				p.consume()
			}
			width := 1
			msbStr := "0"
			lsbStr := "0"
			if p.peek().Value == "[" {
				width, msbStr, lsbStr = p.parseRange()
			}
			portNameTok, err := p.expectType(TokIdentifier)
			if err == nil {
				loc := p.makeLoc(portNameTok, portNameTok)
				// Update existing port if defined in header, or add new
				found := false
				for idx, port := range mod.Ports {
					if port.Name == portNameTok.Value {
						mod.Ports[idx].Direction = dir
						mod.Ports[idx].Type = portType
						mod.Ports[idx].Width = width
						mod.Ports[idx].MSB = msbStr
						mod.Ports[idx].LSB = lsbStr
						found = true
						break
					}
				}
				if !found {
					mod.Ports = append(mod.Ports, Port{
						Name:           portNameTok.Value,
						Direction:      dir,
						Type:           portType,
						Width:          width,
						MSB:            msbStr,
						LSB:            lsbStr,
						SourceLocation: loc,
					})
				}
				// Register signal
				sigFound := false
				for idx, sig := range mod.Signals {
					if sig.Name == portNameTok.Value {
						mod.Signals[idx].Type = portType
						mod.Signals[idx].Width = width
						mod.Signals[idx].MSB = msbStr
						mod.Signals[idx].LSB = lsbStr
						mod.Signals[idx].BitMetadata = generateBitMetadata(width, msbStr, lsbStr)
						sigFound = true
						break
					}
				}
				if !sigFound {
					mod.Signals = append(mod.Signals, Signal{
						Name:           portNameTok.Value,
						Type:           portType,
						Width:          width,
						MSB:            msbStr,
						LSB:            lsbStr,
						BitMetadata:    generateBitMetadata(width, msbStr, lsbStr),
						SourceLocation: loc,
					})
				}
			}
			_, _ = p.expect(";")

		case "wire", "reg", "logic", "integer":
			sigType := p.consume().Value
			width := 1
			msbStr := "0"
			lsbStr := "0"
			if p.peek().Value == "[" {
				width, msbStr, lsbStr = p.parseRange()
			}
			for p.peek().Type != TokEOF {
				sigNameTok, err := p.expectType(TokIdentifier)
				if err == nil {
					loc := p.makeLoc(sigNameTok, sigNameTok)
					// Handle inline initialization if present, e.g. wire clk = sw[0];
					if p.peek().Value == "=" {
						p.consume() // =
						rhs := p.parseExpressionStringUntil([]string{",", ";"})
						mod.Assignments = append(mod.Assignments, Assignment{
							LHS:            SignalRef{Name: sigNameTok.Value},
							RHS:            rhs,
							SourceLocation: loc,
						})
					}
					// Only add if not already registered (e.g. from port definition)
					found := false
					for idx, sig := range mod.Signals {
						if sig.Name == sigNameTok.Value {
							mod.Signals[idx].Type = sigType
							mod.Signals[idx].Width = width
							mod.Signals[idx].MSB = msbStr
							mod.Signals[idx].LSB = lsbStr
							mod.Signals[idx].BitMetadata = generateBitMetadata(width, msbStr, lsbStr)
							found = true
							break
						}
					}
					if !found {
						mod.Signals = append(mod.Signals, Signal{
							Name:           sigNameTok.Value,
							Type:           sigType,
							Width:          width,
							MSB:            msbStr,
							LSB:            lsbStr,
							BitMetadata:    generateBitMetadata(width, msbStr, lsbStr),
							SourceLocation: loc,
						})
					}
				}
				if p.peek().Value == "," {
					p.consume()
					continue
				}
				break
			}
			_, _ = p.expect(";")

		case "parameter", "localparam":
			isLocal := p.consume().Value == "localparam"
			_ = p.skipTypeAndRange()
			for p.peek().Type != TokEOF {
				paramNameTok, err := p.expectType(TokIdentifier)
				if err == nil {
					_, _ = p.expect("=")
					valStr := p.parseExpressionStringUntil([]string{",", ";"})
					loc := p.makeLoc(paramNameTok, p.peek())
					if isLocal {
						mod.LocalParams = append(mod.LocalParams, LocalParam{Name: paramNameTok.Value, Value: valStr, SourceLocation: loc})
					} else {
						mod.Parameters = append(mod.Parameters, Parameter{Name: paramNameTok.Value, Value: valStr, SourceLocation: loc})
					}
				}
				if p.peek().Value == "," {
					p.consume()
					continue
				}
				break
			}
			_, _ = p.expect(";")

		case "assign":
			startAssign := p.consume()
			lhsRef, err := p.parseSignalRef()
			if err == nil {
				_, _ = p.expect("=")
				rhs := p.parseExpressionString()
				loc := p.makeLoc(startAssign, p.peek())
				mod.Assignments = append(mod.Assignments, Assignment{
					LHS:            *lhsRef,
					RHS:            rhs,
					SourceLocation: loc,
				})
			} else {
				p.consume()
			}
			_, _ = p.expect(";")

		case "always", "always_comb", "always_ff", "always_latch":
			alwaysBlock, err := p.parseAlwaysBlock()
			if err == nil {
				mod.AlwaysBlocks = append(mod.AlwaysBlocks, *alwaysBlock)
			}

		case "generate":
			genBlock, err := p.parseGenerateBlock()
			if err == nil {
				mod.GenerateBlocks = append(mod.GenerateBlocks, *genBlock)
			}

		case "initial":
			// Skip initial blocks since we only care about behavioral statements inside always/generates/assigns.
			p.consume()
			_ = p.skipStatement()

		default:
			// Could be submodule instance
			if tok.Type == TokIdentifier {
				inst, err := p.parseModuleInstance()
				if err == nil {
					mod.Instances = append(mod.Instances, *inst)
				} else {
					p.consume() // error recovery
				}
			} else {
				p.consume()
			}
		}
	}

	endTok, _ := p.expect("endmodule")
	mod.SourceLocation = p.makeLoc(startTok, endTok)
	return mod, nil
}

func isDirection(val string) bool {
	return val == "input" || val == "output" || val == "inout"
}

func (p *Parser) parseAlwaysBlock() (*AlwaysBlock, error) {
	startTok := p.consume() // always keyword
	sens := "*"
	if p.peek().Value == "@" {
		p.consume() // @
		if p.peek().Value == "*" {
			p.consume()
			sens = "*"
		} else if p.peek().Value == "(" {
			p.consume() // (
			var sb strings.Builder
			for p.peek().Value != ")" && p.peek().Type != TokEOF {
				sb.WriteString(p.consume().Value)
				sb.WriteString(" ")
			}
			_, _ = p.expect(")")
			sens = strings.TrimSpace(sb.String())
		}
	}
	body, err := p.parseStatement()
	if err != nil {
		return nil, err
	}
	loc := p.makeLoc(startTok, p.peek())
	return &AlwaysBlock{
		Type:           startTok.Value,
		Sensitivity:    sens,
		Body:           *body,
		SourceLocation: loc,
	}, nil
}

func (p *Parser) parseStatement() (*Statement, error) {
	startTok := p.peek()
	switch startTok.Value {
	case "begin":
		p.consume() // begin
		var stmts []Statement
		for p.peek().Value != "end" && p.peek().Type != TokEOF {
			stmt, err := p.parseStatement()
			if err == nil {
				stmts = append(stmts, *stmt)
			} else {
				// Recovery: skip until next statement delimiter
				for p.peek().Value != ";" && p.peek().Value != "end" && p.peek().Type != TokEOF {
					p.consume()
				}
				if p.peek().Value == ";" {
					p.consume()
				}
			}
		}
		endTok, _ := p.expect("end")
		loc := p.makeLoc(startTok, endTok)
		return &Statement{
			Type:           StmtBlock,
			BlockType:      "begin",
			Statements:     stmts,
			SourceLocation: loc,
		}, nil

	case "if":
		p.consume() // if
		_, _ = p.expect("(")
		cond := p.parseExpressionString()
		_, _ = p.expect(")")
		trueBranch, err := p.parseStatement()
		if err != nil {
			return nil, err
		}
		var falseBranch *Statement
		if p.peek().Value == "else" {
			p.consume() // else
			fb, err := p.parseStatement()
			if err == nil {
				falseBranch = fb
			}
		}
		loc := p.makeLoc(startTok, p.peek())
		return &Statement{
			Type:           StmtIf,
			Condition:      cond,
			TrueBranch:     trueBranch,
			FalseBranch:    falseBranch,
			SourceLocation: loc,
		}, nil

	case "case", "casez", "casex":
		p.consume() // case
		_, _ = p.expect("(")
		selector := p.parseExpressionString()
		_, _ = p.expect(")")
		var items []CaseItem
		var defBranch *Statement
		for p.peek().Value != "endcase" && p.peek().Type != TokEOF {
			itemTok := p.peek()
			if itemTok.Value == "default" {
				p.consume() // default
				if p.peek().Value == ":" {
					p.consume()
				}
				stmt, err := p.parseStatement()
				if err == nil {
					defBranch = stmt
				}
			} else {
				var vals []string
				for {
					val := p.parseExpressionStringUntil([]string{",", ":"})
					vals = append(vals, val)
					if p.peek().Value == "," {
						p.consume()
						continue
					}
					break
				}
				_, _ = p.expect(":")
				stmt, err := p.parseStatement()
				if err == nil {
					items = append(items, CaseItem{
						Values:         vals,
						Body:           *stmt,
						SourceLocation: p.makeLoc(itemTok, p.peek()),
					})
				}
			}
		}
		endcaseTok, _ := p.expect("endcase")
		loc := p.makeLoc(startTok, endcaseTok)
		return &Statement{
			Type:          StmtCase,
			Selector:      selector,
			CaseItems:     items,
			DefaultBranch: defBranch,
			SourceLocation: loc,
		}, nil

	case "for":
		p.consume() // for
		_, _ = p.expect("(")
		initStr := p.parseExpressionStringUntil([]string{";"})
		_, _ = p.expect(";")
		condStr := p.parseExpressionStringUntil([]string{";"})
		_, _ = p.expect(";")
		incStr := p.parseExpressionStringUntil([]string{")"})
		_, _ = p.expect(")")
		body, err := p.parseStatement()
		if err != nil {
			return nil, err
		}
		loc := p.makeLoc(startTok, p.peek())
		return &Statement{
			Type:        StmtFor,
			Initializer: initStr,
			Condition:   condStr,
			Increment:   incStr,
			TrueBranch:  body, // store body inside TrueBranch for convenience
			SourceLocation: loc,
		}, nil

	case "while":
		p.consume() // while
		_, _ = p.expect("(")
		cond := p.parseExpressionString()
		_, _ = p.expect(")")
		body, err := p.parseStatement()
		if err != nil {
			return nil, err
		}
		loc := p.makeLoc(startTok, p.peek())
		return &Statement{
			Type:           StmtWhile,
			Condition:      cond,
			TrueBranch:     body,
			SourceLocation: loc,
		}, nil

	case "repeat":
		p.consume() // repeat
		_, _ = p.expect("(")
		cond := p.parseExpressionString()
		_, _ = p.expect(")")
		body, err := p.parseStatement()
		if err != nil {
			return nil, err
		}
		loc := p.makeLoc(startTok, p.peek())
		return &Statement{
			Type:           StmtRepeat,
			Condition:      cond, // stores repeat count expression
			TrueBranch:     body,
			SourceLocation: loc,
		}, nil

	default:
		// Assignment or task call
		lhsRef, err := p.parseSignalRef()
		if err == nil {
			opTok := p.peek()
			if opTok.Value == "=" || opTok.Value == "<=" {
				p.consume() // = or <=
				isNonBlocking := opTok.Value == "<="
				rhs := p.parseExpressionString()
				_, _ = p.expect(";")
				loc := p.makeLoc(startTok, p.peek())
				return &Statement{
					Type:          StmtAssign,
					LHS:           lhsRef,
					RHS:           rhs,
					IsNonBlocking: isNonBlocking,
					SourceLocation: loc,
				}, nil
			}
		}
		// Fallback for random statements or function calls
		var sb strings.Builder
		for p.peek().Value != ";" && p.peek().Type != TokEOF {
			sb.WriteString(p.consume().Value)
			sb.WriteString(" ")
		}
		_, _ = p.expect(";")
		loc := p.makeLoc(startTok, p.peek())
		return &Statement{
			Type:           StmtProcedural,
			RHS:            strings.TrimSpace(sb.String()),
			SourceLocation: loc,
		}, nil
	}
}

func (p *Parser) parseSignalRef() (*SignalRef, error) {
	nameTok, err := p.expectType(TokIdentifier)
	if err != nil {
		return nil, err
	}
	ref := &SignalRef{Name: nameTok.Value}
	if p.peek().Value == "[" {
		p.consume() // [
		expr1 := p.parseExpressionStringUntil([]string{":", "]"})
		if p.peek().Value == ":" {
			p.consume() // :
			expr2 := p.parseExpressionStringUntil([]string{"]"})
			_, _ = p.expect("]")
			ref.Slice = &SliceRange{MSB: expr1, LSB: expr2}
		} else {
			_, _ = p.expect("]")
			ref.Index = &expr1
		}
	}
	return ref, nil
}

func (p *Parser) parseModuleInstance() (*ModuleInstance, error) {
	startTok := p.peek()
	modNameTok := p.consume() // module identifier
	params := make(map[string]string)

	// Check parameter overrides: submodule #( .PARAM(1) ) inst ( .port(sig) );
	if p.peek().Value == "#" {
		p.consume() // #
		_, _ = p.expect("(")
		for p.peek().Value != ")" && p.peek().Type != TokEOF {
			if p.peek().Value == "." {
				p.consume() // .
				pName, err := p.expectType(TokIdentifier)
				if err == nil {
					_, _ = p.expect("(")
					pVal := p.parseExpressionString()
					_, _ = p.expect(")")
					params[pName.Value] = pVal
				}
			} else {
				p.consume()
			}
			if p.peek().Value == "," {
				p.consume()
			}
		}
		_, _ = p.expect(")")
	}

	instNameTok, err := p.expectType(TokIdentifier)
	if err != nil {
		return nil, err
	}

	connections := make(map[string]string)
	_, _ = p.expect("(")
	for p.peek().Value != ")" && p.peek().Type != TokEOF {
		if p.peek().Value == "." {
			p.consume() // .
			portNameTok, err := p.expectType(TokIdentifier)
			if err == nil {
				_, _ = p.expect("(")
				sigStr := p.parseExpressionString()
				_, _ = p.expect(")")
				connections[portNameTok.Value] = sigStr
			}
		} else {
			p.consume()
		}
		if p.peek().Value == "," {
			p.consume()
		}
	}
	_, _ = p.expect(")")
	_, _ = p.expect(";")

	loc := p.makeLoc(startTok, p.peek())
	return &ModuleInstance{
		ModuleName:     modNameTok.Value,
		InstanceName:   instNameTok.Value,
		Parameters:     params,
		PortConnections: connections,
		SourceLocation: loc,
	}, nil
}

func (p *Parser) parseGenerateBlock() (*GenerateBlock, error) {
	startTok := p.consume() // generate
	var stmts []Statement
	for p.peek().Value != "endgenerate" && p.peek().Type != TokEOF {
		tok := p.peek()
		if tok.Value == "if" || tok.Value == "for" {
			stmt, err := p.parseStatement()
			if err == nil {
				stmts = append(stmts, *stmt)
			}
		} else {
			p.consume()
		}
	}
	endTok, _ := p.expect("endgenerate")
	return &GenerateBlock{
		Type:           "named",
		Body:           stmts,
		SourceLocation: p.makeLoc(startTok, endTok),
	}, nil
}

func (p *Parser) skipTypeAndRange() error {
	// Skip wire/reg/logic types
	if p.peek().Value == "wire" || p.peek().Value == "reg" || p.peek().Value == "logic" || p.peek().Value == "integer" {
		p.consume()
	}
	if p.peek().Value == "[" {
		p.consume()
		for p.peek().Value != "]" && p.peek().Type != TokEOF {
			p.consume()
		}
		_, _ = p.expect("]")
	}
	return nil
}

func (p *Parser) parseRange() (int, string, string) {
	p.consume() // [
	msbTok := p.consume()
	msbStr := msbTok.Value
	lsbStr := "0"
	if p.peek().Value == ":" {
		p.consume() // :
		lsbTok := p.consume()
		lsbStr = lsbTok.Value
	}
	_, _ = p.expect("]")

	msb, err1 := strconv.Atoi(msbStr)
	lsb, err2 := strconv.Atoi(lsbStr)
	if err1 == nil && err2 == nil {
		width := abs(msb-lsb) + 1
		return width, msbStr, lsbStr
	}
	return 1, msbStr, lsbStr
}

func (p *Parser) parseExpressionString() string {
	// Parse a parenthesized or standard expression as a string representation
	var sb strings.Builder
	parenDepth := 0
	bracketDepth := 0
	for p.peek().Type != TokEOF {
		tok := p.peek()
		if tok.Value == "(" {
			parenDepth++
		} else if tok.Value == ")" {
			if parenDepth == 0 {
				break
			}
			parenDepth--
		} else if tok.Value == "[" {
			bracketDepth++
		} else if tok.Value == "]" {
			bracketDepth--
		} else if parenDepth == 0 && bracketDepth == 0 && (tok.Value == ";" || tok.Value == "end") {
			break
		}
		sb.WriteString(p.consume().Value)
		sb.WriteString(" ")
	}
	return strings.TrimSpace(sb.String())
}

func (p *Parser) parseExpressionStringUntil(delims []string) string {
	var sb strings.Builder
	parenDepth := 0
	bracketDepth := 0
	for p.peek().Type != TokEOF {
		tok := p.peek()
		if tok.Value == "(" {
			parenDepth++
		} else if tok.Value == ")" {
			if parenDepth == 0 && contains(delims, ")") {
				break
			}
			if parenDepth > 0 {
				parenDepth--
			}
		} else if tok.Value == "[" {
			bracketDepth++
		} else if tok.Value == "]" {
			if bracketDepth == 0 && contains(delims, "]") {
				break
			}
			if bracketDepth > 0 {
				bracketDepth--
			}
		} else if parenDepth == 0 && bracketDepth == 0 && contains(delims, tok.Value) {
			break
		}
		sb.WriteString(p.consume().Value)
		sb.WriteString(" ")
	}
	return strings.TrimSpace(sb.String())
}

func contains(arr []string, s string) bool {
	for _, a := range arr {
		if a == s {
			return true
		}
	}
	return false
}

func (p *Parser) skipStatement() error {
	tok := p.peek()
	if tok.Value == "begin" {
		p.consume()
		for p.peek().Value != "end" && p.peek().Type != TokEOF {
			_ = p.skipStatement()
		}
		_, _ = p.expect("end")
	} else {
		for p.peek().Value != ";" && p.peek().Type != TokEOF {
			p.consume()
		}
		_, _ = p.expect(";")
	}
	return nil
}

func generateBitMetadata(width int, msbStr, lsbStr string) []string {
	msb, err1 := strconv.Atoi(msbStr)
	lsb, err2 := strconv.Atoi(lsbStr)
	var metadata []string
	if err1 == nil && err2 == nil {
		if msb >= lsb {
			for i := msb; i >= lsb; i-- {
				metadata = append(metadata, fmt.Sprintf("[%d]", i))
			}
		} else {
			for i := msb; i <= lsb; i++ {
				metadata = append(metadata, fmt.Sprintf("[%d]", i))
			}
		}
	} else {
		for i := 0; i < width; i++ {
			metadata = append(metadata, fmt.Sprintf("[%d]", i))
		}
	}
	return metadata
}

func abs(x int) int {
	if x < 0 {
		return -x
	}
	return x
}
