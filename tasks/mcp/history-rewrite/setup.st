"A rewrite over the whole package, through MCP's method_rewrite as an agent runs it: every printString became displayString, in three methods of three classes. Methods that sent displayString already are untouched, so rewriting the other way would not undo it. Then a later change, which stays."
| mcp |
EpMonitor current isEnabled ifFalse: [ Error signal: 'Epicea is not logging changes' ].
mcp := MCP new observabilityExportDirectory: nil; yourself.
mcp rpcToolCall: 'method_rewrite' withParams: (Dictionary new
		 at: 'rules' put: { (Dictionary new
				  at: 'match' put: '`@receiver printString';
				  at: 'replacement' put: '`@receiver displayString';
				  yourself) };
		 at: 'scope' put: (Dictionary new
				  at: 'packages' put: { 'Eval-Labels' };
				  yourself);
		 at: 'confirm' put: true;
		 yourself).
mcp rpcToolCall: 'method_compile' withParams: (Dictionary new
		 at: 'class' put: 'EvalTicket';
		 at: 'source' put: 'row ^seat first';
		 at: 'protocol' put: 'accessing';
		 yourself).
"What the task stands on: the three methods rewritten, and the later method there."
({ (EvalTicket >> #errorFor:). (EvalBadge >> #debugDescription). (EvalReceipt >> #auditLine) } allSatisfy: [ :each |
	 (each sourceCode includesSubstring: 'displayString') and: [ (each sourceCode includesSubstring: 'printString') not ] ])
	ifFalse: [ Error signal: 'method_rewrite did not rewrite the package' ].
(EvalTicket includesSelector: #row) ifFalse: [ Error signal: 'method_compile did not add EvalTicket>>row' ].
'set up'
